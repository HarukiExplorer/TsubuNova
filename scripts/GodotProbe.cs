using Godot;
using TsubuNova;
using System;
using System.Threading.Tasks;

// Compiled by the managed check and run only in a temporary Godot export.
public partial class GodotProbe : Node3D
{
    public override async void _Ready()
    {
        try {
            await CheckPreviewControls();
            var camera = new Camera3D { Fov = 35.489f, Near = .01f };
            AddChild(camera);
            camera.MakeCurrent();
            var packed = GD.Load<PackedScene>("res://addons/tsubunova/TsubuNovaEffect.tscn");
            var effect = packed.Instantiate<TsubuNovaEffect>();
            effect.Paused = true;
            AddChild(effect);
            await CheckAudio(camera, effect);
            await CheckPool(camera);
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
            int skills = 0;
            for (int i=0; i<effect.EffectCount; ++i) {
                var clip = Library.Clips[i];
                if (clip.FindEvent("guard") == null) continue;
                effect.EffectIndex = i;
                effect.Seek(0f);
                float seconds = clip.FindEvent("charge").End;
                if (effect.TriggerSkill("hit") || !effect.TriggerSkill("charge") ||
                    effect.TriggerSkill("Charge") || !effect.UpdateSkillCharge(seconds*.5f) ||
                    !Mathf.IsEqualApprox(effect.GetSkillPower(),.5f)) throw new Exception("Invalid charge.");
                effect._Process(seconds+.1);
                if (!Mathf.IsEqualApprox(effect.Seconds,.1f) || !effect.TriggerSkill("cancel",seconds*.5f))
                    throw new Exception("The charge did not loop or cancel.");
                foreach (var outcome in new[] { "guard", "hit", "ground", "cancel" }) {
                    if (!effect.TriggerSkill("charge") || !effect.TriggerSkill("release",seconds*.5f) ||
                        effect.TriggerSkill("release",seconds) || effect.UpdateSkillCharge(seconds))
                        throw new Exception("Unexpected release state.");
                    effect._Process(2.0);
                    if (effect.Visible || effect.IsQueuedForDeletion() ||
                        !effect.TriggerSkill(outcome) || !effect.Visible ||
                        !Mathf.IsEqualApprox(effect.Seconds,clip.FindEvent(outcome).Start) ||
                        !Mathf.IsEqualApprox(effect.GetSkillVolume(),.94f*.74f) || effect.TriggerSkill("hit"))
                        throw new Exception($"Invalid {outcome} on skill {i}.");
                    effect._Process(.185);
                    if (!effect.Visible || ((ArrayMesh)effect.Mesh).CustomAabb.Size.Length() < .02f)
                        throw new Exception("Missing outcome geometry.");
                }
                effect.Play();
                if (effect.GetSkillVolume()!=1f || effect.GetSkillPower()!=0f || effect.TriggerSkill("hit"))
                    throw new Exception("Ordinary playback inherited a charge.");
                skills++;
            }
            if (skills>0) GD.Print("Verified ",skills," playable skills");
            effect.EffectIndex = effect.EffectCount - 1;
            effect.Paused = true;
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
                if (!effect.TriggerEvent("charge")) throw new Exception("Missing charge event.");
                effect._Process(.73);
                if (!Mathf.IsEqualApprox(effect.Seconds,.23f) || effect.TriggerEvent("missing") ||
                    !Mathf.IsEqualApprox(effect.Seconds,.23f)) throw new Exception("Event loop or no-op failed.");
                if (!effect.TriggerEvent("release") || effect.Seconds != .5f)
                    throw new Exception("Could not leave the event loop.");
                effect._Process(.76);
                if (effect.Visible) throw new Exception("Release should stop at the authored out point.");
                effect.Play();
                effect._Process(.51);
                if (!effect.Visible || !Mathf.IsEqualApprox(effect.Seconds,.51f))
                    throw new Exception("Ordinary replay retained a range.");
                GD.Print("Verified named event loop, release, stop and ordinary replay.");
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
            int blade = Library.FindEffectIndex("blade-test");
            if (blade >= 0) {
                effect.EffectIndex = blade;
                effect.ResetParameters();
                effect.SetRadius(.55f);
                effect.SetTargetLocation(moved);
                Vector3 tipA = new Vector3(-1.6f,1.4f,-1f);
                Vector3 tipB = new Vector3(1.7f,1.1f,-1f);
                Vector3 parent = effect.Position;
                effect.SetWeaponEndpoints(target,tipA);
                effect.Seek(.3f);
                effect.Paused = false;
                effect.Position += new Vector3(1f,-.06f,0f);
                effect.SetWeaponEndpoints(moved,tipB);
                effect._Process(.2);
                effect.Paused = true;
                Aabb bounds = ((ArrayMesh)effect.Mesh).CustomAabb.Grow(.02f);
                if (!bounds.HasPoint(effect.ToLocal(tipA)) || !bounds.HasPoint(effect.ToLocal(tipB)))
                    throw new Exception("Socket trail did not span both world positions across parent motion.");
                effect.Position = parent;
                effect.ClearWeaponEndpoints();
                effect.ResetParameters();
                effect.Seek(.6f);
                if (((ArrayMesh)effect.Mesh).CustomAabb.Size.Length() < .1f)
                    throw new Exception("Clearing sockets did not restore the swing.");
                GD.Print("Verified world-space socket history under a changing parent.");
            }
            int beam = Library.FindEffectIndex("helix-beam");
            if (beam >= 0) {
                effect.EffectIndex = beam;
                effect.ResetParameters();
                effect.SetRadius(.35f);
                foreach (Vector3 point in new[] { target, moved }) {
                    effect.SetTargetLocation(point);
                    effect.Seek(.8f);
                    Aabb bounds = ((ArrayMesh)effect.Mesh).CustomAabb;
                    if (!bounds.HasPoint(Vector3.Zero) || !bounds.HasPoint(effect.ToLocal(point)))
                        throw new Exception("Beam lost its origin or world target.");
                    if ((bounds.GetCenter() - effect.ToLocal(point) * .5f).Length() > .13f)
                        throw new Exception("Beam translated instead of spanning its endpoints.");
                }
                effect.ResetParameters();
                GD.Print("Verified a beam from the transformed effect origin to two world targets.");
            }
            foreach (var index in new[] { 0, Math.Min(5, effect.EffectCount - 1), effect.EffectCount - 2 }) {
                effect.EffectIndex = index;
                effect.ResetParameters();
                var hit = Library.Clips[index].FindEvent("hit");
                float seconds = hit!=null ? hit.Start+.24f : Library.Clips[index].Cast ? 1.64f : .51f;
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

    private async Task CheckPreviewControls()
    {
        var preview = GD.Load<PackedScene>("res://Preview.tscn").Instantiate<Preview>();
        AddChild(preview);
        var label = preview.GetNode<Label>("Controls");
        var effect = preview.GetNode<TsubuNovaEffect>("Effect");
        void Press(Godot.Key key)
        {
            using var input = new InputEventKey { Keycode = key, Pressed = true };
            preview._UnhandledInput(input);
        }
        void Instruction(string value)
        {
            if (!label.Text.Contains(value))
                throw new Exception("Missing preview control " + value);
        }
        try {
            await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
            if (PreviewMix.Available) Instruction("Sound OFF");
            Press(Godot.Key.Space);
            Press(Godot.Key.S);
            if (!effect.Paused) throw new Exception("S must preserve pause.");
            if (PreviewMix.Available) Instruction("Sound ON");
            else if (label.Text.Contains("Sound")) throw new Exception("Sound shortcut without audio.");
            Press(Godot.Key.Right);
            if (effect.EffectIndex != 1) throw new Exception("Preview selection did not advance.");
            Press(Godot.Key.Left);
            Press(Godot.Key.R);
            if (effect.EffectIndex != 0 || effect.Seconds != 0) throw new Exception("Preview did not restart.");
#if TOOLS
            Press(Godot.Key.L);
            Press(Godot.Key.S);
            if (PreviewMix.Available) Instruction("muted during Live Link");
            Press(Godot.Key.L);
            if (PreviewMix.Available) Instruction("Sound ON");
#endif
            Press(Godot.Key.S);
            if (PreviewMix.Available) Instruction("Sound OFF");
            GD.Print("Verified preview shortcuts and audio labels.");
        } finally {
            RemoveChild(preview);
            preview.QueueFree();
        }
    }

    private async Task CheckPool(Camera3D camera)
    {
        if (CueMap.First < 0) return;
        var pool = new TsubuNovaSkillPool { Capacity = 1, EnableSound = true, TargetCamera = camera };
        AddChild(pool);
        pool.SetProcess(false);
        var a = new Vector3(-1,1,0);
        var b = new Vector3(1,1,0);
        // Both fixtures start from the Thunder Lance timeline.
        var first = Library.FindEffectIndex("arc-furnace") >= 0 ? "arc-furnace" : "thunder-lance";
        var id = pool.BeginShot(first, a, b);
        if (id == 0 || pool.GetActiveShots()!=1 || !pool.HasShotAudio(id) ||
            pool.BeginShot("",a,b) != 0 || pool.ResolveShot(id,"guard",a) ||
            !Mathf.IsEqualApprox(pool.GetFlightSeconds(id),.34f))
            throw new Exception("Invalid pool start or audio.");
        pool._Process(.55);
        if (!pool.AimShot(id,b+Vector3.Up) || !pool.ReleaseShot(id) ||
            pool.AimShot(id,b) || !pool.HasShotAudio(id))
            throw new Exception("Invalid pooled release.");
        pool._Process(.4);
        if (pool.HasShotAudio(id) || !pool.ResolveShot(id,"ground",b) ||
            !pool.HasShotAudio(id) || pool.ResolveShot(id,"hit",b))
            throw new Exception("Invalid pooled contact.");
        var slot = pool.GetChild<TsubuNovaEffect>(0);
        var source = slot.GetChild<AudioStreamPlayer3D>(0);
        var wave = source.Stream as AudioStreamWav;
        if (wave == null || wave.Data.Length!=74400*2 || wave.LoopMode!=AudioStreamWav.LoopModeEnum.Disabled)
            throw new Exception("Unexpected audio slice.");
        pool._Process(2);
        long reuse = pool.BeginShot("",a,b);
        if (reuse==0 || id==reuse || pool.StopShot(id) || !pool.InterruptShot(reuse) ||
            !pool.StopShot(reuse) || pool.GetChildCount()!=1 || pool.GetActiveShots()!=0)
            throw new Exception("Bad ticket retirement or reuse.");
        pool.QueueFree();
        var scene = GD.Load<PackedScene>("res://SkillArena.tscn").Instantiate<Node3D>();
        AddChild(scene);
        await ToSignal(GetTree(),SceneTree.SignalName.ProcessFrame);
        var example = scene.GetNode<TsubuNovaSkillPool>("SkillPool");
        if (example.GetActiveShots()!=1) throw new Exception("GDScript example did not play.");
        void Press(Godot.Key key, bool pressed = true)
        {
            using var evt = new InputEventKey { Keycode = key, Pressed = pressed };
            scene.Call("_unhandled_key_input",evt);
        }
        example.StopShot(scene.Get("latest").AsInt64());
        Press(Godot.Key.S);
        Press(Godot.Key.Key3);
        Press(Godot.Key.Space);
        var ticket = scene.Get("held").AsInt64();
        if (ticket == 0 || !example.HasShotAudio(ticket) || example.GetActiveShots()!=1)
            throw new Exception("GDScript input did not start the charge.");
        Press(Godot.Key.Space,false);
        await ToSignal(GetTree().CreateTimer(.47),SceneTreeTimer.SignalName.Timeout);
        var shot = example.GetChild<TsubuNovaEffect>(0);
        var impact = shot.GetChild<AudioStreamPlayer3D>(0).Stream as AudioStreamWav;
        if (impact == null || impact.Data.Length!=74400*2 || scene.Get("held").AsInt64()!=0)
            throw new Exception("GDScript did not resolve ground on release.");
        Press(Godot.Key.Space);
        Press(Godot.Key.Escape);
        if (scene.Get("held").AsInt64()!=0 || example.ReleaseShot(scene.Get("latest").AsInt64()))
            throw new Exception("GDScript input did not cancel the charge.");
        scene.QueueFree();
        await ToSignal(GetTree(),SceneTree.SignalName.ProcessFrame);
        camera.MakeCurrent();
        GD.Print("Verified GDScript, pooled contacts, reuse and 74400-frame game sound.");
    }

    private async Task CheckAudio(Camera3D camera, TsubuNovaEffect effect)
    {
        const string path = "res://TsubuNova.audio.json";
        if (!PreviewMix.Available) {
            if (FileAccess.FileExists(path)) throw new Exception("Unexpected audio sheet.");
            return;
        }
        using var sheet = System.Text.Json.JsonDocument.Parse(FileAccess.GetFileAsBytes(path));
        var info = sheet.RootElement;
        int channels = info.GetProperty("channels").GetInt32();
        var tracks = info.GetProperty("clips");
        if (tracks.GetArrayLength() != effect.EffectCount || channels != Framing.AudioChannels ||
            info.GetProperty("sampleRate").GetInt32() != 48000)
            throw new Exception("Invalid game sound mapping.");
        foreach (var row in tracks.EnumerateArray()) {
            int i = row.GetProperty("index").GetInt32();
            var id = row.GetProperty("effectId").GetString();
            if (Library.FindEffectIndex(id) != i ||
                row.GetProperty("file").GetString() != $"Audio/Clip{(Framing.SharedMix ? 0 : i)}.wav")
                throw new Exception($"Wrong game sound slot {i}.");
            using var clip = PreviewMix.Load(i);
            int frames = row.GetProperty("frames").GetInt32();
            if (clip == null || clip.Data.Length != frames * channels * 2)
                throw new Exception($"Invalid PCM for clip {i}.");
            foreach (bool hit in new[]{false,true}) {
                var time = Library.Clips[i].EventTime(hit);
                var sample = row.GetProperty("events").GetProperty(hit ? "hitSample" : "launchSample");
                if (time < 0 ? sample.ValueKind != System.Text.Json.JsonValueKind.Null :
                        Math.Abs(sample.GetInt32() - time * 48000.0) > 1.01)
                    throw new Exception($"Invalid Cast time on clip {i}.");
            }
        }
        if (channels == 1 && (PreviewMix.Level(0) != 1f || PreviewMix.Level(Framing.FarMeters) != 0f ||
            Math.Abs(PreviewMix.Level((Framing.NearMeters + Framing.FarMeters) * .5f) - .5f) > .001f))
            throw new Exception("Invalid attenuation.");
        var mix = new PreviewMix();
        effect.EffectIndex = 0;
        effect.Paused = false;
        effect.Restart();
        mix.Sync(effect, camera);
        if (mix.Enabled || mix.Playing) throw new Exception("Sound must stay off on startup.");
        effect.Paused = true;
        mix.Toggle();
        mix.Sync(effect, camera);
        await ToSignal(GetTree(), SceneTree.SignalName.PhysicsFrame);
        await ToSignal(GetTree(), SceneTree.SignalName.PhysicsFrame);
        if (mix.Playing) throw new Exception("Enabling audio during pause must stay silent.");
        effect.Paused = false;
        mix.Sync(effect, camera);
        await ToSignal(GetTree(), SceneTree.SignalName.PhysicsFrame);
        await ToSignal(GetTree(), SceneTree.SignalName.PhysicsFrame);
        if (!mix.Playing) throw new Exception("Expected game sound.");
        effect.Paused = true;
        mix.Sync(effect, camera);
        if (!mix.Paused) throw new Exception("Sound did not follow pause.");
        mix.Toggle();
        mix.Toggle();
        mix.Sync(effect, camera);
        if (mix.Playing) throw new Exception("Re-enabling audio during pause started playback.");
        effect.EffectIndex = effect.EffectCount - 1;
        effect.Restart();
        mix.Sync(effect, camera);
        effect.Paused = false;
        mix.Sync(effect, camera);
        await ToSignal(GetTree(), SceneTree.SignalName.PhysicsFrame);
        await ToSignal(GetTree(), SceneTree.SignalName.PhysicsFrame);
        if (mix.Paused || !mix.Playing) throw new Exception("Sound did not follow resume.");
#if TOOLS
        effect.LiveLinkEnabled = true;
        mix.Sync(effect, camera);
        if (mix.Playing) throw new Exception("Live Link must silence the baked mix.");
        effect.LiveLinkEnabled = false;
        mix.Sync(effect, camera);
#endif
        mix.Toggle();
        if (mix.Enabled || mix.Playing) throw new Exception("Sound did not stop.");
        effect.Paused = true;
        GD.Print("Verified game sound on ", effect.EffectCount, " clips, channels ", channels);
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
