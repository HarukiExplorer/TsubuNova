using Godot;
using TsubuNova;

// This orbit camera belongs to the demo, not to the reusable effect.
public partial class Preview : Node3D
{
    private TsubuNovaEffect effect;
    private Camera3D camera;
    private Label help;
    private float yaw, pitch = .19f, zoom = 1;
    private bool spinning = true;
    private readonly PreviewMix sound = new PreviewMix();

    public override void _Ready()
    {
        effect = GetNode<TsubuNovaEffect>("Effect");
        camera = GetNode<Camera3D>("Camera3D");
        help = GetNode<Label>("Controls");
        effect.Finished += Restart;
        Select(0);
    }

    private void Restart()
    {
        sound.Stop();
        effect.Restart();
    }

    private void Select(int step)
    {
        int n = Library.Clips.Length;
        effect.EffectIndex = (effect.EffectIndex + step + n) % n;
        Restart();
        Instructions();
        PositionCamera();
    }

    private void Instructions()
    {
        int n = Library.Clips.Length;
        int index = effect.EffectIndex;
        help.Text = $"TsubuNova    {index + 1}/{n}    " +
            (n > 1 ? "Left / Right   Switch     " : "") +
            "Drag   Orbit     Wheel   Zoom     A   Auto-orbit     Space   Pause     R   Restart";
#if TOOLS
        help.Text += "     L   Live Link " + (effect.LiveLinkEnabled ? "ON" : "OFF");
#endif
        if (!PreviewMix.Available) return;
#if TOOLS
        if (effect.LiveLinkEnabled) {
            help.Text += "\nSound muted during Live Link";
            return;
        }
#endif
        help.Text += "\nS   Sound " + (sound.Enabled ? "ON" : "OFF");
    }

    private void PositionCamera()
    {
        int index = effect.EffectIndex;
        Vector3 center = Vector3.Up * (Framing.Focus[index] * .01f);
        float radius = Framing.Span[index] * .01f / (.64f * zoom);
        Vector3 eye = new Vector3(-Mathf.Sin(yaw)*Mathf.Cos(pitch), Mathf.Sin(pitch),
                                   Mathf.Cos(yaw)*Mathf.Cos(pitch));
        camera.LookAtFromPosition(center + eye * radius, center, Vector3.Up);
    }

    public override void _Process(double delta)
    {
        if (spinning) yaw += (float)delta * .32f;
        PositionCamera();
        bool wasEnabled = sound.Enabled;
        sound.Sync(effect, camera);
        if (wasEnabled != sound.Enabled) Instructions();
    }

    public override void _UnhandledInput(InputEvent input)
    {
        if (input is InputEventMouseMotion move && move.ButtonMask.HasFlag(MouseButtonMask.Left)) {
            spinning = false;
            yaw += move.Relative.X * .009f;
            pitch = Mathf.Clamp(pitch + move.Relative.Y * .009f, -1.569f, 1.569f);
        }
        if (input is InputEventMouseButton mouse && mouse.Pressed) {
            if (mouse.ButtonIndex == MouseButton.WheelUp) zoom = Mathf.Min(3f, zoom * 1.1f);
            if (mouse.ButtonIndex == MouseButton.WheelDown) zoom = Mathf.Max(.3f, zoom / 1.1f);
        }
        if (input is InputEventKey key && key.Pressed && !key.Echo) {
            switch (key.Keycode) {
                case Godot.Key.Right: Select(1); break;
                case Godot.Key.Left: Select(-1); break;
                case Godot.Key.Space: effect.Paused = !effect.Paused; break;
                case Godot.Key.A: spinning = !spinning; break;
                case Godot.Key.R: Restart(); break;
                case Godot.Key.S:
#if TOOLS
                    if (effect.LiveLinkEnabled) break;
#endif
                    sound.Toggle();
                    Instructions();
                    break;
#if TOOLS
                case Godot.Key.L: effect.LiveLinkEnabled = !effect.LiveLinkEnabled; Select(0); break;
#endif
            }
        }
    }
}
