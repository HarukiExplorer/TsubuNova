using Godot;
using TsubuNova;
using System;
using System.Threading.Tasks;

// Compiled only by verify-godot.mjs in a temporary export.
public partial class GodotProbe : Node3D
{
    public override async void _Ready()
    {
        try {
            var camera = new Camera3D { Fov = 35.489f, Near = .01f };
            AddChild(camera);
            camera.MakeCurrent();
            var packed = GD.Load<PackedScene>("res://addons/tsubunova/TsubuNovaEffect.tscn");
            var effect = packed.Instantiate<TsubuNovaEffect>();
            effect.Paused = true;
            AddChild(effect);
            var capture = DisplayServer.GetName() != "headless";
            for (int i = 0; i < effect.EffectCount; i++) {
                effect.EffectIndex = i;
                Vector3 center = Vector3.Up * Framing.Focus[i] * .01f;
                float radius = Framing.Span[i] * .01f / .64f;
                foreach (var axis in new[] { Vector3.Back, Vector3.Right, Vector3.Up }) {
                    camera.LookAtFromPosition(center + axis * radius, center,
                                              axis == Vector3.Up ? Vector3.Forward : Vector3.Up);
                    float seconds = Mathf.Min(1.2f, .48f * effect.Duration);
                    effect.Seek(seconds);
                    var mesh = (ArrayMesh)effect.Mesh;
                    if (!effect.Visible || mesh.GetSurfaceCount() != 1 || mesh.SurfaceGetArrayLen(0) < 4 ||
                        mesh.CustomAabb.Size.Length() < .02f || !mesh.CustomAabb.IsFinite())
                        throw new Exception($"Invalid mesh at clip {i}, axis {axis}");
                    if (capture) {
                        string view = axis == Vector3.Up ? "top" : axis == Vector3.Right ? "side" : "front";
                        await Capture($"{i}-{view}");
                    }
                }
                if (Library.Clips[i].LodEnd > 0f) {
                    int slots = ((ArrayMesh)effect.Mesh).SurfaceGetArrayLen(0);
                    effect.UseParticleLod = false;
                    effect.Seek(.45f);
                    if (slots != ((ArrayMesh)effect.Mesh).SurfaceGetArrayLen(0))
                        throw new Exception("Particle fade changed the mesh allocation.");
                    effect.UseParticleLod = true;
                }
                if (Library.Clips[i].Baked) {
                    int cached = ((ArrayMesh)effect.Mesh).SurfaceGetArrayLen(0);
                    effect.UseVolumeCache = false;
                    effect.Seek(.2f);
                    if (cached <= ((ArrayMesh)effect.Mesh).SurfaceGetArrayLen(0))
                        throw new Exception("Volume texture did not load.");
                    effect.UseVolumeCache = true;
                }
            }
            effect.Restart();
            if (effect.Seconds != 0f) throw new Exception("Restart did not rewind.");
            GD.Print("TSUBUNOVA_VERIFIED ", effect.EffectCount, " clips x 3 views");
            GetTree().Quit();
        } catch (Exception e) {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    private async Task Capture(string name)
    {
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        using var image = GetViewport().GetTexture().GetImage();
        if (image.SavePng("res://" + name + ".png") != Error.Ok)
            throw new Exception("Could not save " + name);
        int visible = 0;
        for (int y = 0; y < image.GetHeight(); y += 3)
            for (int x = 0; x < image.GetWidth(); x += 3)
                if (image.GetPixel(x, y).V > .12f) visible++;
        GD.Print(name, " lit samples ", visible);
        if (visible < 8) throw new Exception("Unexpectedly dark frame " + name);
    }
}
