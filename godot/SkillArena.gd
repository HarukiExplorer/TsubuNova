extends Node3D

# An explicit contact stands in for a collision callback. Use your game's
# raycast or projectile instead of the timer when wiring up real hits.
@onready var pool = $SkillPool
@onready var hint: Label = $HUD/Hint
const START := Vector3(-1.2, 0.65, 0)
const GOAL := Vector3(1.2, 0.8, 0)
var contact := "hit"
var held := 0
var latest := 0

func _ready() -> void:
    $Camera3D.look_at(Vector3(0, 0.9, 0))
    latest = pool.PlayExample(START, GOAL, contact)
    if latest == 0:
        hint.text = "Export a playable skill such as Thunder Lance to try this scene."
        set_process_unhandled_key_input(false)
    else:
        _refresh()

func _refresh() -> void:
    hint.text = "Hold Space and release   |   1 Hit   2 Guard   3 Ground   |   Esc Cancel   |   S Sound\n%s   ·   Sound %s" % [contact, "on" if pool.EnableSound else "off"]

func _unhandled_key_input(event: InputEvent) -> void:
    if not event is InputEventKey or event.echo:
        return
    if event.pressed:
        match event.keycode:
            KEY_1: contact = "hit"
            KEY_2: contact = "guard"
            KEY_3: contact = "ground"
            KEY_S: pool.EnableSound = not pool.EnableSound
            KEY_SPACE:
                if held == 0:
                    held = pool.BeginShot("", START, GOAL)
                    if held != 0:
                        latest = held
            KEY_ESCAPE:
                pool.InterruptShot(latest)
                held = 0
        _refresh()
    elif event.keycode == KEY_SPACE and held != 0:
        var ticket := held
        held = 0
        var target := GOAL if contact != "ground" else Vector3(1.2, 0, 0)
        pool.AimShot(ticket, target)
        if pool.ReleaseShot(ticket):
            _demo_contact(ticket, contact, target)

func _demo_contact(ticket: int, branch: String, point: Vector3) -> void:
    await get_tree().create_timer(pool.GetFlightSeconds(ticket)).timeout
    if is_instance_valid(pool):
        pool.ResolveShot(ticket, branch, point)
