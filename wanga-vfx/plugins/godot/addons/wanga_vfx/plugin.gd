@tool
extends EditorPlugin

## Editor companion for the Wanga VFX GDExtension. The runtime class `WangaEffect`
## (RefCounted) is registered by bin/wanga_godot.dll / libwanga_godot.so itself;
## this script only prints a hint when the native library is missing.

const _LIBRARIES := {
	"Windows": "res://addons/wanga_vfx/bin/wanga_godot.dll",
	"Linux": "res://addons/wanga_vfx/bin/libwanga_godot.so",
	"macOS": "res://addons/wanga_vfx/bin/libwanga_godot.dylib",
}

const _MCP_BRIDGE := preload("res://addons/wanga_vfx/wanga_mcp_bridge.gd")
var _bridge = null

func _enter_tree() -> void:
	if not ClassDB.class_exists("WangaEffect"):
		var so_name: String = OS.get_name()
		var path: String = _LIBRARIES.get(so_name, "")
		if path != "" and not FileAccess.file_exists(path):
			push_warning("Wanga VFX: native library missing at %s. Build it with `cargo build --release --manifest-path crates/wanga-godot/Cargo.toml` from wanga-vfx/ and copy crates/wanga-godot/target/release/wanga_godot.dll to addons/wanga_vfx/bin/." % path)
	_bridge = _MCP_BRIDGE.new()
	_bridge.editor_interface = get_editor_interface()
	_bridge.undo_redo = get_undo_redo()
	add_child(_bridge)


func _exit_tree() -> void:
	if _bridge != null:
		_bridge.queue_free()
		_bridge = null
