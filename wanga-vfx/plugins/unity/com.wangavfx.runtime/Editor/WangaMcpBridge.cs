// Wanga VFX Studio — Unity Editor Live MCP Bridge (127.0.0.1:47702).
// Place under com.wangavfx.runtime/Editor/ so Unity auto-starts the loopback bridge
// when the Editor loads, enabling live push from `wanga mcp` / `wanga bridge unity`.
//
// Socket accept/read/write and all file work (writing .wfx.json/.shader files, copying
// baked PNG maps) run on background threads. EditorApplication.update only drains prepared
// requests on the main thread for Unity API calls (AssetDatabase.Refresh, scene lookup,
// renderer LoadEffect/Set*/events), so a slow client or a large map push never blocks the
// Editor UI. Each connection buffers partial lines and answers every newline-delimited
// request in order.
//
// Methods: ping, push_effect, push_material, set_param (active params only: intensity float,
// tint color), trigger_event (playback incl. tier, or custom events). ABI revision 3.

#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using UnityEditor;
using UnityEngine;

namespace WangaVfx.Editor
{
    [InitializeOnLoad]
    public static class WangaMcpBridge
    {
        private const int DefaultPort = 47702;
        private const int MaxRequestBytes = 8 * 1024 * 1024;
        private static readonly HashSet<string> AllowedShaderExts = new HashSet<string>
        {
            "wgsl", "frag", "glsl", "hlsl", "shader", "usf", "gdshader", "mjs", "js"
        };
        private const string ValueShapeError =
            "value must be a number or [r,g,b,a] / {r,g,b,a} color (active parameters: intensity, tint)";

        private static string _dataPath;
        private static string _unityVersion;
        private static int _port = DefaultPort;
        private static TcpListener _listener;
        private static volatile bool _running;
        private static readonly ConcurrentQueue<BridgeJob> _jobs = new ConcurrentQueue<BridgeJob>();

        private sealed class BridgeJob
        {
            public readonly string RequestIdJson;
            public readonly string Method;
            public readonly object Args;
            public readonly ManualResetEventSlim Done = new ManualResetEventSlim(false);
            public volatile string Reply;

            public BridgeJob(string requestIdJson, string method, object args)
            {
                RequestIdJson = requestIdJson;
                Method = method;
                Args = args;
            }
        }

        private sealed class BridgeException : Exception
        {
            public readonly int Code;
            public BridgeException(int code, string message) : base(message) { Code = code; }
        }

        private sealed class PushEffectArgs
        {
            public string Id;
            public string Wfx;
            public bool Spawn;
            public string WrittenAssetPath;
        }

        private sealed class PushMaterialArgs
        {
            public string Ext;
            public string WrittenAssetPath;
            public string MapsAssetDir;
            public List<string> Copied;
        }

        private sealed class SetParamArgs
        {
            public string EffectId;
            public string Name;
            public string Kind;
            public float F;
            public Color C;
        }

        private sealed class TriggerEventArgs
        {
            public string EffectId;
            public string EventName;
            public string Key;
            public bool Playback;
            public double Number;
            public bool Bool;
            public string PayloadText;
        }

        static WangaMcpBridge()
        {
            // Read Unity API values once on the main thread; worker threads only use these copies.
            _dataPath = Application.dataPath;
            _unityVersion = Application.unityVersion;
            Start();
            AssemblyReloadEvents.beforeAssemblyReload += Stop;
            EditorApplication.quitting += Stop;
        }

        /// <summary>
        /// Same environment contract as the MCP client: WANGA_BRIDGE_UNITY_ADDR (host:port,
        /// loopback only) wins over WANGA_BRIDGE_UNITY_PORT, which wins over 47702.
        /// </summary>
        private static int ResolvePort()
        {
            string addr = (Environment.GetEnvironmentVariable("WANGA_BRIDGE_UNITY_ADDR") ?? "").Trim();
            if (addr.Length > 0)
            {
                int colon = addr.LastIndexOf(':');
                if (colon > 0)
                {
                    string host = addr.Substring(0, colon).Trim().Trim('[', ']').ToLowerInvariant();
                    int parsedAddrPort;
                    if ((host == "127.0.0.1" || host == "localhost" || host == "::1")
                        && int.TryParse(addr.Substring(colon + 1).Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out parsedAddrPort)
                        && parsedAddrPort > 0 && parsedAddrPort <= 65535)
                    {
                        return parsedAddrPort;
                    }
                    Debug.LogWarning($"[WangaMCP] Ignoring WANGA_BRIDGE_UNITY_ADDR '{addr}' (loopback 127.0.0.1:port only)");
                }
            }
            string portText = (Environment.GetEnvironmentVariable("WANGA_BRIDGE_UNITY_PORT") ?? "").Trim();
            int parsedPort;
            if (int.TryParse(portText, NumberStyles.Integer, CultureInfo.InvariantCulture, out parsedPort)
                && parsedPort > 0 && parsedPort <= 65535)
            {
                return parsedPort;
            }
            return DefaultPort;
        }

        [MenuItem("Wanga VFX/MCP Bridge/Restart Bridge")]
        public static void Start()
        {
            Stop();
            try
            {
                _port = ResolvePort();
                var listener = new TcpListener(IPAddress.Loopback, _port);
                listener.Server.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
                listener.Start();
                _listener = listener;
                _running = true;
                var worker = new Thread(() => AcceptLoop(listener));
                worker.IsBackground = true;
                worker.Name = "WangaMcpBridge";
                worker.Start();
                EditorApplication.update += Poll;
                Debug.Log($"[WangaMCP] Unity bridge listening on 127.0.0.1:{_port}");
            }
            catch (Exception ex)
            {
                _running = false;
                _listener = null;
                Debug.LogWarning($"[WangaMCP] Could not start Unity bridge: {ex.Message}");
            }
        }

        [MenuItem("Wanga VFX/MCP Bridge/Stop Bridge")]
        public static void Stop()
        {
            _running = false;
            EditorApplication.update -= Poll;
            var listener = _listener;
            _listener = null;
            if (listener != null)
            {
                try { listener.Stop(); } catch { }
            }
            BridgeJob job;
            while (_jobs.TryDequeue(out job))
            {
                job.Reply = "";
                job.Done.Set();
            }
        }

        // ------------------------------------------------------------------
        // Background socket I/O + request preparation (never touches the Unity API)
        // ------------------------------------------------------------------

        private static void AcceptLoop(TcpListener listener)
        {
            while (_running)
            {
                TcpClient client;
                try
                {
                    client = listener.AcceptTcpClient();
                }
                catch (SocketException) { break; }
                catch (ObjectDisposedException) { break; }
                catch (InvalidOperationException) { break; }
                catch (Exception)
                {
                    if (!_running) break;
                    continue;
                }
                ThreadPool.QueueUserWorkItem(ServeClient, client);
            }
        }

        private static void ServeClient(object state)
        {
            var client = (TcpClient)state;
            try
            {
                using (client)
                using (var stream = client.GetStream())
                using (var writer = new StreamWriter(stream, new UTF8Encoding(false)) { AutoFlush = true })
                {
                    client.ReceiveTimeout = 5000;
                    client.SendTimeout = 5000;
                    var chunk = new byte[8192];
                    var lineBytes = new List<byte>(1024);
                    bool open = true;
                    while (_running && open)
                    {
                        int read;
                        try { read = stream.Read(chunk, 0, chunk.Length); }
                        catch (IOException) { break; }
                        if (read <= 0) break;
                        for (int i = 0; i < read && open; i++)
                        {
                            byte b = chunk[i];
                            if (b == (byte)'\n')
                            {
                                string text = Encoding.UTF8.GetString(lineBytes.ToArray()).Trim();
                                lineBytes.Clear();
                                if (text.Length == 0) continue;
                                open = ProcessClientLine(writer, text);
                            }
                            else
                            {
                                lineBytes.Add(b);
                                if (lineBytes.Count > MaxRequestBytes)
                                {
                                    writer.WriteLine(ErrorReply("null", -32600, "request exceeds the 8 MiB bridge limit"));
                                    open = false;
                                }
                            }
                        }
                    }
                    if (open && _running && lineBytes.Count > 0)
                    {
                        string text = Encoding.UTF8.GetString(lineBytes.ToArray()).Trim();
                        if (text.Length > 0) ProcessClientLine(writer, text);
                    }
                }
            }
            catch (Exception ex)
            {
                if (_running) Debug.LogWarning($"[WangaMCP] Bridge connection failed: {ex.Message}");
            }
        }

        private static bool ProcessClientLine(StreamWriter writer, string line)
        {
            BridgeJob job;
            string reply = PrepareRequest(line, out job);
            if (job == null)
            {
                if (string.IsNullOrEmpty(reply)) return false;
                writer.WriteLine(reply);
                return true;
            }
            _jobs.Enqueue(job);
            if (!job.Done.Wait(30000))
            {
                writer.WriteLine(ErrorReply("null", -32000, "bridge main thread did not answer in time"));
                return false;
            }
            reply = job.Reply;
            if (string.IsNullOrEmpty(reply)) return false;
            writer.WriteLine(reply);
            return true;
        }

        /// <summary>
        /// Runs on a worker thread. Returns an immediate reply (parse errors, ping, unknown
        /// method) or prepares files on disk and returns null with a job for the main thread.
        /// </summary>
        private static string PrepareRequest(string line, out BridgeJob job)
        {
            job = null;
            Dictionary<string, object> request;
            try
            {
                request = JsonReader.Parse(line) as Dictionary<string, object>;
            }
            catch (Exception)
            {
                request = null;
            }
            if (request == null) return ErrorReply("null", -32700, "parse error");

            string idJson = JsonValue(Field(request, "id"));
            string method = StringField(request, "method");
            object rawParams;
            var p = request.TryGetValue("params", out rawParams) ? rawParams as Dictionary<string, object> : null;
            try
            {
                if (method == "ping")
                {
                    return ResultReply(
                        idJson,
                        "{\"engine\":\"unity\",\"version\":" + JsonValue(_unityVersion) + ",\"abi\":3,\"port\":" + _port + "}");
                }
                if (method == "push_effect")
                {
                    job = new BridgeJob(idJson, method, PreparePushEffect(p));
                    return null;
                }
                if (method == "push_material")
                {
                    job = new BridgeJob(idJson, method, PreparePushMaterial(p));
                    return null;
                }
                if (method == "set_param")
                {
                    job = new BridgeJob(idJson, method, PrepareSetParam(p));
                    return null;
                }
                if (method == "trigger_event")
                {
                    job = new BridgeJob(idJson, method, PrepareTriggerEvent(p));
                    return null;
                }
                return ErrorReply(idJson, -32601, "unknown method " + method);
            }
            catch (BridgeException ex)
            {
                return ErrorReply(idJson, ex.Code, ex.Message);
            }
            catch (Exception ex)
            {
                return ErrorReply(idJson, -32603, "internal error: " + ex.Message);
            }
        }

        private static PushEffectArgs PreparePushEffect(Dictionary<string, object> p)
        {
            string id = SafeId(StringField(p, "id"));
            string wfx = StringField(p, "wfx_json");
            if (string.IsNullOrWhiteSpace(wfx)) throw new BridgeException(-32602, "missing wfx_json");
            bool spawn = BoolField(p, "spawn", true);

            string dir = Path.Combine(_dataPath, "WangaVFX", "Generated", "Effects");
            Directory.CreateDirectory(dir);
            string fileName = id + ".wfx.json";
            File.WriteAllText(Path.Combine(dir, fileName), wfx, new UTF8Encoding(false));
            return new PushEffectArgs
            {
                Id = id,
                Wfx = wfx,
                Spawn = spawn,
                WrittenAssetPath = "Assets/WangaVFX/Generated/Effects/" + fileName,
            };
        }

        private static PushMaterialArgs PreparePushMaterial(Dictionary<string, object> p)
        {
            string id = SafeId(StringField(p, "id"));
            string code = StringField(p, "shader_code");
            if (string.IsNullOrWhiteSpace(code)) throw new BridgeException(-32602, "missing shader_code");
            string ext = SafeExt(StringField(p, "shader_ext"), "shader");

            string mapsAssetDir = null;
            var copied = new List<string>();
            string mapsSource = StringField(p, "maps_dir");
            if (!string.IsNullOrEmpty(mapsSource))
            {
                if (!Directory.Exists(mapsSource)) throw new BridgeException(-32602, "maps_dir does not exist: " + mapsSource);
                string destDir = Path.Combine(_dataPath, "WangaVFX", "Generated", "Textures", id);
                Directory.CreateDirectory(destDir);
                foreach (string src in Directory.GetFiles(mapsSource))
                {
                    if (!string.Equals(Path.GetExtension(src), ".png", StringComparison.OrdinalIgnoreCase)) continue;
                    string name = Path.GetFileName(src);
                    File.Copy(src, Path.Combine(destDir, name), true);
                    copied.Add(name);
                }
                copied.Sort(StringComparer.Ordinal);
                if (copied.Count == 0) throw new BridgeException(-32602, "maps_dir contains no PNG maps: " + mapsSource);
                mapsAssetDir = "Assets/WangaVFX/Generated/Textures/" + id;
            }

            string dir = Path.Combine(_dataPath, "WangaVFX", "Generated", "Shaders");
            Directory.CreateDirectory(dir);
            string fileName = id + "." + ext;
            File.WriteAllText(Path.Combine(dir, fileName), code, new UTF8Encoding(false));
            return new PushMaterialArgs
            {
                Ext = ext,
                WrittenAssetPath = "Assets/WangaVFX/Generated/Shaders/" + fileName,
                MapsAssetDir = mapsAssetDir,
                Copied = copied,
            };
        }

        private static SetParamArgs PrepareSetParam(Dictionary<string, object> p)
        {
            string effectId = StringField(p, "effect_id");
            string name = StringField(p, "name");
            if (string.IsNullOrEmpty(name)) throw new BridgeException(-32602, "missing 'name'");
            object raw;
            if (p == null || !p.TryGetValue("value", out raw) || raw == null)
            {
                throw new BridgeException(-32602, "missing 'value'");
            }
            var args = new SetParamArgs { EffectId = effectId, Name = name };
            ParseParamValue(raw, out args.Kind, out args.F, out args.C);
            return args;
        }

        private static TriggerEventArgs PrepareTriggerEvent(Dictionary<string, object> p)
        {
            string effectId = StringField(p, "effect_id");
            string eventName = StringField(p, "event");
            if (string.IsNullOrEmpty(eventName)) throw new BridgeException(-32602, "missing 'event'");
            object payload;
            if (p == null || !p.TryGetValue("payload", out payload)) payload = null;

            string key = eventName.Trim().ToLowerInvariant();
            bool playback = key == "play" || key == "pause" || key == "toggle" || key == "stop" || key == "restart"
                || key == "seek" || key == "prewarm" || key == "loop" || key == "set_loop" || key == "tier";
            var args = new TriggerEventArgs
            {
                EffectId = effectId,
                EventName = eventName,
                Key = key,
                Playback = playback,
            };
            if (playback)
            {
                args.Number = NumberValue(payload, 0.0);
                args.Bool = BoolValue(payload, true);
            }
            else
            {
                args.PayloadText = payload == null ? "" : (payload as string ?? JsonValue(payload));
            }
            return args;
        }

        // ------------------------------------------------------------------
        // Main-thread dispatch (called from EditorApplication.update)
        // ------------------------------------------------------------------

        private static void Poll()
        {
            if (_listener == null) return;
            BridgeJob job;
            while (_jobs.TryDequeue(out job))
            {
                string reply;
                try
                {
                    reply = ResultReply(job.RequestIdJson, ExecuteJob(job));
                }
                catch (BridgeException ex)
                {
                    reply = ErrorReply(job.RequestIdJson, ex.Code, ex.Message);
                }
                catch (Exception ex)
                {
                    Debug.LogWarning($"[WangaMCP] Bridge request failed: {ex}");
                    reply = ErrorReply(job.RequestIdJson, -32603, "internal error: " + ex.Message);
                }
                job.Reply = reply;
                job.Done.Set();
            }
        }

        private static string ExecuteJob(BridgeJob job)
        {
            if (job.Method == "push_effect") return ApplyPushEffect((PushEffectArgs)job.Args);
            if (job.Method == "push_material") return ApplyPushMaterial((PushMaterialArgs)job.Args);
            if (job.Method == "set_param") return ApplySetParam((SetParamArgs)job.Args);
            if (job.Method == "trigger_event") return ApplyTriggerEvent((TriggerEventArgs)job.Args);
            throw new BridgeException(-32601, "unknown method " + job.Method);
        }

        private static string ApplyPushEffect(PushEffectArgs a)
        {
            AssetDatabase.Refresh();
            TextAsset asset = AssetDatabase.LoadAssetAtPath<TextAsset>(a.WrittenAssetPath);

            int matched = 0;
            int reloaded = 0;
            string reloadError = null;
            foreach (var renderer in FindSceneRenderers())
            {
                if (renderer == null || !EffectIdMatches(renderer, a.Id)) continue;
                matched++;
                Undo.RecordObject(renderer, "Reload Wanga Effect");
                TextAsset previousAsset = renderer.effectJson;
                if (asset != null) renderer.effectJson = asset;
                if (renderer.LoadEffect(asset != null ? asset.text : a.Wfx))
                {
                    EditorUtility.SetDirty(renderer);
                    reloaded++;
                }
                else
                {
                    // Parse-before-swap in WangaEffectRenderer kept the old live effect; restore
                    // the asset reference so later set_param/trigger_event target the old effect.
                    renderer.effectJson = previousAsset;
                    EditorUtility.SetDirty(renderer);
                    reloadError = "runtime rejected the pushed effect document";
                }
            }
            if (matched > 0 && reloaded < matched)
            {
                throw new BridgeException(-32000, "pushed effect was written but failed to reload in " + (matched - reloaded) + " of " + matched + " live renderer(s): " + (reloadError ?? "unknown error"));
            }

            int spawned = 0;
            if (a.Spawn && matched == 0)
            {
                if (asset == null)
                {
                    throw new BridgeException(-32000, "pushed effect was not imported as a TextAsset: " + a.WrittenAssetPath);
                }
                var go = new GameObject("WangaEffect_" + a.Id);
                var renderer = go.AddComponent<WangaEffectRenderer>();
                renderer.effectJson = asset;
                renderer.autoPlay = true;
                if (!renderer.LoadEffect(asset.text))
                {
                    UnityEngine.Object.DestroyImmediate(go);
                    throw new BridgeException(-32000, "spawned renderer rejected the pushed effect document: " + a.WrittenAssetPath);
                }
                Undo.RegisterCreatedObjectUndo(go, "Wanga Spawn Effect");
                EditorUtility.SetDirty(renderer);
                spawned = 1;
            }

            return "{\"ok\":true,\"written\":" + JsonValue(a.WrittenAssetPath)
                + ",\"effect_id\":" + JsonValue(a.Id)
                + ",\"spawned\":" + spawned
                + ",\"reloaded\":" + reloaded + "}";
        }

        private static string ApplyPushMaterial(PushMaterialArgs a)
        {
            AssetDatabase.Refresh();
            return "{\"ok\":true,\"written\":" + JsonValue(a.WrittenAssetPath)
                + ",\"shader_ext\":" + JsonValue(a.Ext)
                + ",\"maps_dir\":" + (a.MapsAssetDir == null ? "null" : JsonValue(a.MapsAssetDir))
                + ",\"maps_copied\":" + JsonValue(a.Copied) + "}";
        }

        private static string ApplySetParam(SetParamArgs a)
        {
            int matched = 0;
            int updated = 0;
            foreach (var renderer in FindSceneRenderers())
            {
                if (!EffectIdMatches(renderer, a.EffectId)) continue;
                matched++;
                if (renderer.Effect == null && renderer.effectJson != null
                    && !renderer.LoadEffect(renderer.effectJson.text))
                {
                    throw new BridgeException(-32000, "could not load effect document for set_param");
                }
                bool ok;
                if (a.Kind == "float") ok = renderer.SetFloat(a.Name, a.F);
                else ok = renderer.SetColor(a.Name, a.C);
                if (ok) updated++;
            }
            if (matched == 0) throw new BridgeException(-32000, "no live Wanga effect matches effect_id '" + a.EffectId + "'");
            if (updated == 0) throw new BridgeException(-32000, "parameter '" + a.Name + "' was rejected (unknown name or type mismatch)");

            return "{\"ok\":true,\"effect_id\":" + JsonValue(a.EffectId)
                + ",\"name\":" + JsonValue(a.Name)
                + ",\"value_type\":" + JsonValue(a.Kind)
                + ",\"updated\":" + updated + "}";
        }

        private static string ApplyTriggerEvent(TriggerEventArgs a)
        {
            var renderers = new List<WangaEffectRenderer>();
            foreach (var renderer in FindSceneRenderers())
            {
                if (EffectIdMatches(renderer, a.EffectId)) renderers.Add(renderer);
            }
            if (renderers.Count == 0) throw new BridgeException(-32000, "no live Wanga effect matches effect_id '" + a.EffectId + "'");

            if (a.Playback)
            {
                int updated = 0;
                foreach (var renderer in renderers)
                {
                    if (renderer.Effect == null && renderer.effectJson != null
                        && !renderer.LoadEffect(renderer.effectJson.text))
                    {
                        throw new BridgeException(-32000, "could not load effect document for trigger_event");
                    }
                    switch (a.Key)
                    {
                        case "play": renderer.Play(); break;
                        case "pause": renderer.Pause(); break;
                        case "toggle": renderer.Toggle(); break;
                        case "stop": renderer.Stop(); break;
                        case "restart": renderer.Restart(); break;
                        case "seek": renderer.Seek((float)a.Number); break;
                        case "prewarm": renderer.Prewarm((int)Math.Round(a.Number)); break;
                        case "loop":
                        case "set_loop": renderer.SetLoop(a.Bool); break;
                        case "tier": renderer.SetTier((int)Math.Round(a.Number)); break;
                    }
                    if (renderer.Effect != null) updated++;
                }
                if (updated == 0) throw new BridgeException(-32000, "no live Wanga effect could be loaded for effect_id '" + a.EffectId + "'");
                return "{\"ok\":true,\"effect_id\":" + JsonValue(a.EffectId)
                    + ",\"event\":" + JsonValue(a.EventName)
                    + ",\"mode\":\"playback\",\"updated\":" + updated + "}";
            }

            foreach (var renderer in renderers)
            {
                if (renderer.onWangaEvent != null) renderer.onWangaEvent.Invoke(a.EventName, a.PayloadText);
            }
            return "{\"ok\":true,\"effect_id\":" + JsonValue(a.EffectId)
                + ",\"event\":" + JsonValue(a.EventName)
                + ",\"mode\":\"custom\",\"updated\":" + renderers.Count + "}";
        }

        // ------------------------------------------------------------------
        // Scene lookups and value parsing
        // ------------------------------------------------------------------

        private static List<WangaEffectRenderer> FindSceneRenderers()
        {
            var list = new List<WangaEffectRenderer>();
            foreach (var renderer in Resources.FindObjectsOfTypeAll<WangaEffectRenderer>())
            {
                if (renderer == null) continue;
                GameObject go = renderer.gameObject;
                if (go == null) continue;
                if (EditorUtility.IsPersistent(go)) continue;
                if (!go.scene.IsValid()) continue;
                list.Add(renderer);
            }
            return list;
        }

        private static bool EffectIdMatches(WangaEffectRenderer renderer, string effectId)
        {
            if (renderer == null) return false;
            string wanted = (effectId ?? "").Trim();
            if (wanted.Length == 0 || wanted == "*") return renderer.effectJson != null || renderer.Effect != null;
            if (renderer.effectJson == null) return false;
            string id = EffectIdFromAssetPath(AssetDatabase.GetAssetPath(renderer.effectJson));
            return string.Equals(id, wanted, StringComparison.OrdinalIgnoreCase);
        }

        private static string EffectIdFromAssetPath(string assetPath)
        {
            if (string.IsNullOrEmpty(assetPath)) return "";
            string fileName = Path.GetFileName(assetPath);
            if (fileName.EndsWith(".wfx.json", StringComparison.OrdinalIgnoreCase))
            {
                return fileName.Substring(0, fileName.Length - 9);
            }
            if (fileName.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
            {
                return fileName.Substring(0, fileName.Length - 5);
            }
            return Path.GetFileNameWithoutExtension(fileName);
        }

        private static void ParseParamValue(object raw, out string kind, out float f, out Color c)
        {
            kind = "";
            f = 0f;
            c = Color.white;
            if (raw is bool)
            {
                kind = "float";
                f = (bool)raw ? 1f : 0f;
                return;
            }
            if (raw is double)
            {
                kind = "float";
                f = (float)(double)raw;
                return;
            }
            if (raw is string)
            {
                double parsed;
                if (double.TryParse((string)raw, NumberStyles.Float, CultureInfo.InvariantCulture, out parsed))
                {
                    kind = "float";
                    f = (float)parsed;
                    return;
                }
                throw new BridgeException(-32602, ValueShapeError);
            }
            var list = raw as List<object>;
            if (list != null)
            {
                var nums = new List<double>();
                foreach (object item in list)
                {
                    double n;
                    if (!TryNumeric(item, out n)) throw new BridgeException(-32602, ValueShapeError);
                    nums.Add(n);
                }
                if (nums.Count == 4)
                {
                    kind = "color";
                    c = new Color((float)nums[0], (float)nums[1], (float)nums[2], (float)nums[3]);
                    return;
                }
                throw new BridgeException(-32602, ValueShapeError);
            }
            var dict = raw as Dictionary<string, object>;
            if (dict != null)
            {
                object rv, gv, bv, av;
                double r, g, b, a = 1.0;
                if (dict.TryGetValue("r", out rv) && dict.TryGetValue("g", out gv) && dict.TryGetValue("b", out bv)
                    && TryNumeric(rv, out r) && TryNumeric(gv, out g) && TryNumeric(bv, out b)
                    && (!dict.TryGetValue("a", out av) || TryNumeric(av, out a)))
                {
                    kind = "color";
                    c = new Color((float)r, (float)g, (float)b, (float)a);
                    return;
                }
            }
            throw new BridgeException(-32602, ValueShapeError);
        }

        private static bool TryNumeric(object value, out double number)
        {
            if (value is double)
            {
                number = (double)value;
                return true;
            }
            number = 0.0;
            return false;
        }

        private static double NumberValue(object value, double fallback)
        {
            if (value is double) return (double)value;
            if (value is bool) return (bool)value ? 1.0 : 0.0;
            if (value is string)
            {
                double parsed;
                if (double.TryParse((string)value, NumberStyles.Float, CultureInfo.InvariantCulture, out parsed)) return parsed;
            }
            return fallback;
        }

        private static bool BoolValue(object value, bool fallback)
        {
            if (value is bool) return (bool)value;
            if (value is double) return (double)value != 0.0;
            if (value is string)
            {
                string text = ((string)value).Trim().ToLowerInvariant();
                if (text == "true" || text == "1" || text == "on" || text == "yes") return true;
                if (text == "false" || text == "0" || text == "off" || text == "no") return false;
            }
            return fallback;
        }

        // ------------------------------------------------------------------
        // Minimal JSON reader/writer (no dependency on JsonUtility)
        // ------------------------------------------------------------------

        /// <summary>
        /// Minimal JSON reader for one bridge request. A substring search is not enough:
        /// `"id"` also appears in the JSON-RPC envelope and inside escaped `wfx_json` text,
        /// which used to make every push write to the envelope id ("1.wfx.json").
        /// </summary>
        private sealed class JsonReader
        {
            private readonly string _text;
            private int _pos;

            private JsonReader(string text) { _text = text; }

            public static object Parse(string text)
            {
                var reader = new JsonReader(text);
                var value = reader.ReadValue();
                reader.SkipWhitespace();
                if (reader._pos != reader._text.Length) throw new FormatException("trailing characters");
                return value;
            }

            private void SkipWhitespace()
            {
                while (_pos < _text.Length && char.IsWhiteSpace(_text[_pos])) _pos++;
            }

            private object ReadValue()
            {
                SkipWhitespace();
                if (_pos >= _text.Length) throw new FormatException("unexpected end of JSON");
                char c = _text[_pos];
                if (c == '{') return ReadObject();
                if (c == '[') return ReadArray();
                if (c == '"') return ReadString();
                if (c == 't' && Match("true")) return true;
                if (c == 'f' && Match("false")) return false;
                if (c == 'n' && Match("null")) return null;
                return ReadNumber();
            }

            private bool Match(string word)
            {
                if (string.CompareOrdinal(_text, _pos, word, 0, word.Length) != 0) return false;
                _pos += word.Length;
                return true;
            }

            private Dictionary<string, object> ReadObject()
            {
                var obj = new Dictionary<string, object>(StringComparer.Ordinal);
                _pos++; // {
                SkipWhitespace();
                if (_pos < _text.Length && _text[_pos] == '}') { _pos++; return obj; }
                while (true)
                {
                    SkipWhitespace();
                    if (_pos >= _text.Length || _text[_pos] != '"') throw new FormatException("expected object key");
                    string key = ReadString();
                    SkipWhitespace();
                    if (_pos >= _text.Length || _text[_pos] != ':') throw new FormatException("expected ':'");
                    _pos++;
                    obj[key] = ReadValue();
                    SkipWhitespace();
                    if (_pos >= _text.Length) throw new FormatException("unterminated object");
                    if (_text[_pos] == ',') { _pos++; continue; }
                    if (_text[_pos] == '}') { _pos++; return obj; }
                    throw new FormatException("expected ',' or '}'");
                }
            }

            private List<object> ReadArray()
            {
                var list = new List<object>();
                _pos++; // [
                SkipWhitespace();
                if (_pos < _text.Length && _text[_pos] == ']') { _pos++; return list; }
                while (true)
                {
                    list.Add(ReadValue());
                    SkipWhitespace();
                    if (_pos >= _text.Length) throw new FormatException("unterminated array");
                    if (_text[_pos] == ',') { _pos++; continue; }
                    if (_text[_pos] == ']') { _pos++; return list; }
                    throw new FormatException("expected ',' or ']'");
                }
            }

            private string ReadString()
            {
                var sb = new StringBuilder();
                _pos++; // opening quote
                while (_pos < _text.Length)
                {
                    char c = _text[_pos++];
                    if (c == '"') return sb.ToString();
                    if (c != '\\') { sb.Append(c); continue; }
                    if (_pos >= _text.Length) break;
                    char esc = _text[_pos++];
                    switch (esc)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (_pos + 4 > _text.Length) throw new FormatException("bad unicode escape");
                            sb.Append((char)Convert.ToInt32(_text.Substring(_pos, 4), 16));
                            _pos += 4;
                            break;
                        default: throw new FormatException("bad escape");
                    }
                }
                throw new FormatException("unterminated string");
            }

            private object ReadNumber()
            {
                int start = _pos;
                while (_pos < _text.Length)
                {
                    char c = _text[_pos];
                    if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') _pos++;
                    else break;
                }
                if (_pos == start) throw new FormatException("unexpected token");
                double number;
                if (!double.TryParse(_text.Substring(start, _pos - start), NumberStyles.Float, CultureInfo.InvariantCulture, out number))
                    throw new FormatException("invalid number");
                return number;
            }
        }

        private static object Field(Dictionary<string, object> obj, string key)
        {
            object value;
            if (obj != null && obj.TryGetValue(key, out value)) return value;
            return null;
        }

        private static string StringField(Dictionary<string, object> obj, string key)
        {
            return Field(obj, key) as string ?? "";
        }

        private static bool BoolField(Dictionary<string, object> obj, string key, bool fallback)
        {
            return BoolValue(Field(obj, key), fallback);
        }

        private static string SafeId(string raw)
        {
            // Reject blank or unsafe ids instead of mapping them to a shared or colliding asset
            // name that would silently overwrite a previously generated effect or shader.
            if (string.IsNullOrWhiteSpace(raw)) throw new BridgeException(-32602, "missing id");
            foreach (char c in raw)
            {
                bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
                    || (c >= '0' && c <= '9') || c == '_' || c == '-';
                if (!ok) throw new BridgeException(-32602, "id may contain only letters, digits, '_' and '-'");
            }
            return raw;
        }

        private static string SafeExt(string raw, string fallback)
        {
            string text = (raw ?? "").Trim().TrimStart('.').ToLowerInvariant();
            if (text.Length == 0) return fallback;
            if (!AllowedShaderExts.Contains(text))
            {
                throw new BridgeException(-32602, "unsupported shader_ext '" + raw + "' (allowed: wgsl, frag, glsl, hlsl, shader, usf, gdshader, mjs, js)");
            }
            return text;
        }

        private static string JsonEscape(string text)
        {
            if (string.IsNullOrEmpty(text)) return "";
            var sb = new StringBuilder(text.Length);
            foreach (char c in text)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        private static string NumberJson(double value)
        {
            if (double.IsNaN(value) || double.IsInfinity(value)) return "null";
            if (value == Math.Floor(value) && Math.Abs(value) < 1e15) return ((long)value).ToString(CultureInfo.InvariantCulture);
            return value.ToString("R", CultureInfo.InvariantCulture);
        }

        private static string JsonValue(object value)
        {
            if (value == null) return "null";
            if (value is string) return "\"" + JsonEscape((string)value) + "\"";
            if (value is bool) return (bool)value ? "true" : "false";
            if (value is double) return NumberJson((double)value);
            var dict = value as Dictionary<string, object>;
            if (dict != null)
            {
                var sb = new StringBuilder("{");
                bool first = true;
                foreach (var pair in dict)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append('"').Append(JsonEscape(pair.Key)).Append("\":").Append(JsonValue(pair.Value));
                }
                sb.Append('}');
                return sb.ToString();
            }
            var enumerable = value as IEnumerable;
            if (enumerable != null)
            {
                var sb = new StringBuilder("[");
                bool first = true;
                foreach (object item in enumerable)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    sb.Append(JsonValue(item));
                }
                sb.Append(']');
                return sb.ToString();
            }
            return "null";
        }

        private static string ResultReply(string idJson, string resultJson)
        {
            return "{\"jsonrpc\":\"2.0\",\"id\":" + idJson + ",\"result\":" + resultJson + "}";
        }

        private static string ErrorReply(string idJson, int code, string message)
        {
            return "{\"jsonrpc\":\"2.0\",\"id\":" + idJson + ",\"error\":{\"code\":" + code
                + ",\"message\":\"" + JsonEscape(message) + "\"}}";
        }
    }
}
#endif
