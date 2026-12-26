//! Loopback TCP JSON-RPC 2.0 client for live Unreal, Unity, and Godot editor bridges.
//!
//! Each engine runs a tiny companion bridge plugin listening on `127.0.0.1`:
//! - Unreal Engine 5: `127.0.0.1:47701` (`WANGA_BRIDGE_UNREAL_ADDR` or `WANGA_BRIDGE_UNREAL_PORT`)
//! - Unity Editor:    `127.0.0.1:47702` (`WANGA_BRIDGE_UNITY_ADDR` or `WANGA_BRIDGE_UNITY_PORT`)
//! - Godot 4 Editor:  `127.0.0.1:47703` (`WANGA_BRIDGE_GODOT_ADDR` or `WANGA_BRIDGE_GODOT_PORT`)
//!
//! `_ADDR` is a `host:port` string and wins over `_PORT`; `_PORT` always binds/connects on
//! `127.0.0.1`. Every engine bridge reads the same two variables, so the MCP client and the
//! engine-side listener agree on the address.
//!
//! Transport: one newline-delimited JSON-RPC request per connection (the client sends
//! `{"jsonrpc":"2.0","id":1,"method":...,"params":{...}}\n` and reads one reply line).
//! The engine bridges echo the request id, run socket I/O off the editor UI thread and buffer
//! partial or pipelined lines. Methods are `ping`, `push_effect`, `push_material`,
//! `set_param` and `trigger_event`; JSON-RPC errors (`-32601` unknown method, `-32602` bad
//! arguments, `-32000` engine/effect failure) come back as `error` and are returned as `Err`
//! with the engine's message.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineTarget {
    Unreal,
    Unity,
    Godot,
}

impl EngineTarget {
    pub const ALL: [EngineTarget; 3] = [EngineTarget::Unreal, EngineTarget::Unity, EngineTarget::Godot];

    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "unreal" | "ue" | "ue5" => Some(EngineTarget::Unreal),
            "unity" => Some(EngineTarget::Unity),
            "godot" | "godot4" => Some(EngineTarget::Godot),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            EngineTarget::Unreal => "unreal",
            EngineTarget::Unity => "unity",
            EngineTarget::Godot => "godot",
        }
    }

    pub fn default_addr(self) -> &'static str {
        match self {
            EngineTarget::Unreal => "127.0.0.1:47701",
            EngineTarget::Unity => "127.0.0.1:47702",
            EngineTarget::Godot => "127.0.0.1:47703",
        }
    }

    pub fn env_var(self) -> &'static str {
        match self {
            EngineTarget::Unreal => "WANGA_BRIDGE_UNREAL_ADDR",
            EngineTarget::Unity => "WANGA_BRIDGE_UNITY_ADDR",
            EngineTarget::Godot => "WANGA_BRIDGE_GODOT_ADDR",
        }
    }

    pub fn env_port_var(self) -> &'static str {
        match self {
            EngineTarget::Unreal => "WANGA_BRIDGE_UNREAL_PORT",
            EngineTarget::Unity => "WANGA_BRIDGE_UNITY_PORT",
            EngineTarget::Godot => "WANGA_BRIDGE_GODOT_PORT",
        }
    }

    pub fn shader_target(self) -> wanga_material::ShaderExportTarget {
        match self {
            EngineTarget::Unreal => wanga_material::ShaderExportTarget::UnrealUsf,
            EngineTarget::Unity => wanga_material::ShaderExportTarget::UnityShaderLab,
            EngineTarget::Godot => wanga_material::ShaderExportTarget::GodotSpatial,
        }
    }

    pub fn bridge_script_hint(self) -> &'static str {
        match self {
            EngineTarget::Unreal => "plugins/unreal/WangaVFX/Scripts/WangaMcpBridge.py",
            EngineTarget::Unity => "plugins/unity/com.wangavfx.runtime/Editor/WangaMcpBridge.cs",
            EngineTarget::Godot => "plugins/godot/addons/wanga_vfx/wanga_mcp_bridge.gd",
        }
    }
}

/// Resolve and enforce loopback-only TCP target (prevents unintended remote traffic).
pub fn resolve_loopback_addr(raw: &str) -> Result<SocketAddr, String> {
    let addrs: Vec<SocketAddr> = raw
        .to_socket_addrs()
        .map_err(|e| format!("invalid bridge address '{raw}': {e}"))?
        .collect();
    let addr = addrs
        .into_iter()
        .find(|a| a.ip().is_loopback())
        .ok_or_else(|| format!("refusing non-loopback bridge address '{raw}' (loopback 127.0.0.1/::1 only)"))?;
    Ok(addr)
}

fn resolve_addr_env(addr_env: Option<&str>, port_env: Option<&str>, default_addr: &str) -> String {
    if let Some(addr) = addr_env.map(str::trim).filter(|a| !a.is_empty()) {
        return addr.to_string();
    }
    if let Some(port) = port_env.map(str::trim).filter(|p| !p.is_empty()) {
        if let Ok(port) = port.parse::<u16>() {
            return format!("127.0.0.1:{port}");
        }
    }
    default_addr.to_string()
}

pub fn engine_addr_string(engine: EngineTarget, override_addr: Option<&str>) -> String {
    if let Some(a) = override_addr {
        if !a.trim().is_empty() {
            return a.trim().to_string();
        }
    }
    let addr = std::env::var(engine.env_var()).ok();
    let port = std::env::var(engine.env_port_var()).ok();
    resolve_addr_env(addr.as_deref(), port.as_deref(), engine.default_addr())
}

/// Send one JSON-RPC 2.0 call over newline-delimited loopback TCP.
pub fn call_bridge_at(raw_addr: &str, method: &str, params: Value) -> Result<Value, String> {
    let addr = resolve_loopback_addr(raw_addr)?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(650))
        .map_err(|e| format!("bridge offline at {addr}: {e}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));

    let req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": method,
        "params": params,
    });
    let mut payload = serde_json::to_string(&req).map_err(|e| e.to_string())?;
    payload.push('\n');
    stream
        .write_all(payload.as_bytes())
        .map_err(|e| format!("bridge write error ({addr}): {e}"))?;
    let _ = stream.flush();

    let mut line = String::new();
    let mut reader = BufReader::new(stream);
    let n = reader
        .read_line(&mut line)
        .map_err(|e| format!("bridge read error ({addr}): {e}"))?;
    if n == 0 {
        return Err(format!("bridge at {addr} closed connection without a reply"));
    }
    let resp: Value =
        serde_json::from_str(line.trim()).map_err(|e| format!("invalid JSON from bridge at {addr}: {e}"))?;
    if let Some(err) = resp.get("error") {
        let msg = err.get("message").and_then(Value::as_str).unwrap_or("bridge error");
        return Err(format!("bridge error ({method}): {msg}"));
    }
    Ok(resp.get("result").cloned().unwrap_or(Value::Null))
}

pub fn call_bridge(
    engine: EngineTarget,
    override_addr: Option<&str>,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let raw = engine_addr_string(engine, override_addr);
    call_bridge_at(&raw, method, params)
}

pub fn probe_engine(engine: EngineTarget, override_addr: Option<&str>) -> Value {
    let addr = engine_addr_string(engine, override_addr);
    match call_bridge_at(&addr, "ping", json!({})) {
        Ok(info) => json!({
            "engine": engine.name(),
            "address": addr,
            "connected": true,
            "info": info,
            "script": engine.bridge_script_hint(),
        }),
        Err(err) => json!({
            "engine": engine.name(),
            "address": addr,
            "connected": false,
            "error": err,
            "script": engine.bridge_script_hint(),
        }),
    }
}

pub fn probe_all() -> Value {
    let statuses: Vec<Value> = EngineTarget::ALL.iter().map(|&e| probe_engine(e, None)).collect();
    json!({ "bridges": statuses })
}
