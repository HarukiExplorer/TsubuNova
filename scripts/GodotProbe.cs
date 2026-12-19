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
                        await Capture($"{i}-{view}", i == Library.FindEffectIndex("sakura-drift"));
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
            if (capture && effect.SelectEffect("depth-test"))
                await CheckDepth(camera, effect);
            if (effect.EffectCount == 5) {
                string[] levels = { "cinematic", "ultra", "high", "medium", "low" };
                for (int i = 0; i < levels.Length; i++) {
                    if (!effect.SelectEffect("solar-vortex-" + levels[i]) || effect.EffectIndex != i)
                        throw new Exception($"Could not select {levels[i]} by ID.");
                }
            }
            if (effect.SelectEffect("missing-id") || effect.Hit() || effect.ChargeComplete())
                throw new Exception("Unexpected game cue on an ordinary clip.");
            if (Library.Clips[effect.EffectCount - 2].Cast) {
                var cast = Library.Clips[effect.EffectCount - 2];
                if (!effect.SelectEffect("storm-bolt") || effect.EffectIndex != effect.EffectCount - 2 ||
                    !effect.ChargeComplete() || !Mathf.IsEqualApprox(effect.Seconds, cast.Layers[2].Delay) ||
                    !effect.Hit() || !Mathf.IsEqualApprox(effect.Seconds, cast.Layers[2].Delay + cast.Layers[2].Life))
                    throw new Exception("Cast events did not select their authored times.");
                effect.Cancel();
                effect._Process(.2);
                if (effect.Visible || effect.IsQueuedForDeletion()) throw new Exception("Cancel did not hold.");
                effect.Play();
                effect._Process(.125);
                if (!effect.Visible || effect.Seconds != .125f) throw new Exception("Could not reuse cancelled Cast.");
                effect.Paused = true;
                GD.Print("Verified selection, launch, hit, cancellation and replay.");
            }
            var peer = packed.Instantiate<TsubuNovaEffect>();
            peer.Paused = true;
            AddChild(peer);
            if (peer.MaterialOverride == effect.MaterialOverride) throw new Exception("Shared material.");
            effect.Position = new Vector3(.5f, .3f, .1f);
            effect.Rotation = new Vector3(0f, .75f, 0f);
            effect.Scale = Vector3.One * 1.5f;
            Vector3 target = new Vector3(.4f, 1.6f, -2f);
            Vector3 moved = target + new Vector3(1f, -.2f, .3f);
            foreach (var index in new[] { 0, Math.Min(5, effect.EffectCount - 1), effect.EffectCount - 2 }) {
                effect.EffectIndex = index;
                effect.ResetParameters();
                float seconds = Library.Clips[index].Cast ? 1.64f : .51f;
                effect.Seek(seconds);
                Aabb original = ((ArrayMesh)effect.Mesh).CustomAabb;
                effect.SetIntensity(2f);
                effect.SetColor(new Color(.25f, .5f, 1f));
                effect.SetRadius(1.5f);
                effect.SetTargetLocation(target);
                effect.Play();
                if (effect.Seconds != 0f || effect.Paused) throw new Exception("Play failed.");
                effect.Paused = true;
                effect.Seek(seconds);
                var tint = ((ShaderMaterial)effect.MaterialOverride).GetShaderParameter("runtime_response").AsVector4();
                if (tint != new Vector4(.5f, 1f, 2f, 1f)) throw new Exception("Wrong tint.");
                Aabb aimed = ((ArrayMesh)effect.Mesh).CustomAabb;
                if ((aimed.Size - (original.Size - Vector3.One * .02f) * 1.5f - Vector3.One * .02f).Length() > .002f)
                    throw new Exception($"Radius did not scale clip {index}.");
                effect.SetTargetLocation(moved);
                effect.SetTargetLocation(new Vector3(float.NaN, 0f, 0f));
                effect.Seek(seconds);
                var delta = effect.ToGlobal(((ArrayMesh)effect.Mesh).CustomAabb.GetCenter()) - effect.ToGlobal(aimed.GetCenter());
                if ((delta - (moved - target)).Length() > .001f) throw new Exception($"World target lost on clip {index}.");
                effect.ResetParameters();
                effect.Seek(seconds);
                if (!((ArrayMesh)effect.Mesh).CustomAabb.IsEqualApprox(original)) throw new Exception("Reset changed geometry.");
            }
            if (((ShaderMaterial)peer.MaterialOverride).GetShaderParameter("runtime_response").AsVector4() != Vector4.One)
                throw new Exception("Instance controls affected another player.");
            GD.Print("Verified independent color, intensity, radius and world targets under a transformed parent space.");
            effect.Restart();
            if (effect.Seconds != 0f) throw new Exception("Restart did not rewind.");
            effect.EffectIndex = 0;
            effect.Paused = false;
            effect.Seek(.375f);
            var baseline = ((ArrayMesh)effect.Mesh).CustomAabb;
            effect.LiveLinkEnabled = true;
            effect.Restart();
            effect._Process(.25);
            if (effect.Seconds != .375f || !effect.Visible) throw new Exception("Live frame not held.");
            var patched = ((ArrayMesh)effect.Mesh).CustomAabb;
            if (Math.Abs(patched.End.Y - baseline.End.Y - .25f) > .001f)
                throw new Exception("Live 25 cm offset did not reach the mesh.");
            effect.EffectIndex = 1;
            effect.Restart();
            if (effect.Seconds != 0f) throw new Exception("Live frame crossed clip boundary.");
            effect.EffectIndex = 0;
            effect.Restart();
            if (effect.Seconds != .375f) throw new Exception("Live frame missing on return.");
            effect.LiveLinkEnabled = false;
            effect.Seek(.375f);
            if (!((ArrayMesh)effect.Mesh).CustomAabb.IsEqualApprox(baseline))
                throw new Exception("Turning Live Link off did not restore the original mesh.");
            effect.LiveLinkEnabled = true;
            effect.Seek(.375f);
            if (!((ArrayMesh)effect.Mesh).CustomAabb.IsEqualApprox(patched))
                throw new Exception("Reconnecting did not restore the live mesh.");
            // Test-only temporary project. Replace the active packet with the idle
            // marker from this export, just as Stop updates does in the browser.
            var marker = ProjectSettings.GlobalizePath("res://TsubuNova.tnlive");
            System.IO.File.Copy(ProjectSettings.GlobalizePath("res://Live/0/TsubuNova.tnlive"), marker, true);
            effect.Paused = true;
            // The reader polls monotonic time. The first scene frame can advance
            // a simulation timer by the cost of checking all preceding clips.
            ulong changedAt = Time.GetTicksMsec();
            while (Time.GetTicksMsec() - changedAt < 165)
                await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
            effect.Seek(.375f);
            if (!((ArrayMesh)effect.Mesh).CustomAabb.IsEqualApprox(baseline))
                throw new Exception("The idle marker did not stop live transfers.");
            effect.LiveLinkEnabled = false;
            effect.Play();
            effect._Process(.25);
            if (effect.Seconds != .25f) throw new Exception("Playback did not resume.");
            GD.Print("Verified 25 cm live offset, scrubbing, isolation, file disconnect and normal playback.");
            GD.Print("TSUBUNOVA_VERIFIED ", effect.EffectCount, " clips x 3 views");
            GetTree().Quit();
        } catch (Exception e) {
            GD.PrintErr(e);
            GetTree().Quit(1);
        }
    }

    private async Task CheckDepth(Camera3D camera, TsubuNovaEffect effect)
    {
        var wall = new MeshInstance3D {
            Mesh = new BoxMesh { Size = new Vector3(10f, 10f, .01f) },
            MaterialOverride = new StandardMaterial3D {
                ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, AlbedoColor = Colors.Black
            }
        };
        AddChild(wall);
        camera.LookAtFromPosition(new Vector3(0f, 0f, 2f), Vector3.Zero);
        effect.Paused = true;
        effect.SetProcess(false);
        var material = (ShaderMaterial)effect.MaterialOverride;
        async Task<double> Energy(float separation, float fade)
        {
            wall.Position = new Vector3(0f, 0f, -separation - .005f);
            material.SetShaderParameter("contact_distance", fade);
            await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
            using var image = GetViewport().GetTexture().GetImage();
            double sum = 0;
            for (int y = 0; y < image.GetHeight(); y += 3)
                for (int x = 0; x < image.GetWidth(); x += 3) sum += image.GetPixel(x, y).R;
            return sum;
        }
        camera.Size = 1.3f;
        foreach (var projection in new[] { Camera3D.ProjectionType.Perspective, Camera3D.ProjectionType.Orthogonal }) {
            camera.Projection = projection;
            effect.Seek(.48f);
            float fade = material.GetShaderParameter("contact_distance").AsSingle();
            if (!Mathf.IsEqualApprox(fade, .12f)) throw new Exception("Contact units changed.");
            double hard = await Energy(.03f, 0f), soft = await Energy(.03f, fade), away = await Energy(.4f, fade);
            GD.Print($"Contact {projection}  hard {hard:F2}  soft {soft:F2}  distant {away:F2}");
            if (hard < 5 || soft < 1 || soft >= hard * .8 || Math.Abs(away - hard) > hard * .03)
                throw new Exception("Contact fade did not follow the opaque wall.");
        }
        wall.QueueFree();
        camera.Projection = Camera3D.ProjectionType.Perspective;
        effect.SetProcess(true);
        GD.Print("Verified opaque contact in perspective and orthographic views.");
    }

    // A tag interpolated just below its boundary selects a different sprite.
    // Count isolated dark pixels inside the bright pink petals, away from edges.
    private static void CheckPetals(Image image, string name)
    {
        int w = image.GetWidth(), h = image.GetHeight();
        var red = new float[w * h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) red[y*w + x] = image.GetPixel(x, y).R;
        int inside = 0, holes = 0;
        for (int y = 1; y < h-1; y++)
            for (int x = 1; x < w-1; x++) {
                int i = y*w + x;
                int bright = (red[i-1] > .25f ? 1 : 0) + (red[i+1] > .25f ? 1 : 0)
                           + (red[i-w] > .25f ? 1 : 0) + (red[i+w] > .25f ? 1 : 0);
                if (bright < 3) continue;
                inside++;
                if (red[i] < .06f) holes++;
            }
        GD.Print($"Petal coverage {name}  gaps {holes} / {inside}");
        if (inside < 100 || holes > inside * .03)
            throw new Exception($"Check Sakura Drift for missing pixels in {name}");
    }

    private async Task Capture(string name, bool petals)
    {
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        using var image = GetViewport().GetTexture().GetImage();
        if (image.SavePng("res://" + name + ".png") != Error.Ok)
            throw new Exception("Could not save " + name);
        int visible = 0;
        for (int y = 0; y < image.GetHeight(); y += 3)
            for (int x = 0; x < image.GetWidth(); x += 3)
                if (image.GetPixel(x, y).V > .12f) visible++;
        if (petals) CheckPetals(image, name);
        GD.Print(name, " lit samples ", visible);
        if (visible < 8) throw new Exception("Unexpectedly dark frame " + name);
    }
}
