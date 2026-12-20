using Godot;
using System;
using System.Runtime.InteropServices;

namespace TsubuNova
{
    /// <summary>One local-space 3D effect. Instance TsubuNovaEffect.tscn in a Node3D.</summary>
    public partial class TsubuNovaEffect : MeshInstance3D
    {
        [Export] public int EffectIndex { get; set; }
        [Export] public float PlayRate { get; set; } = 1f;
        [Export] public bool Paused { get; set; }
        [Export] public bool FreeOnFinish { get; set; }
        [Export] public Camera3D TargetCamera { get; set; }
        [Export] public Shader ParticleShader { get; set; }
        [Export] public bool UseVolumeCache { get; set; } = true;
        [Export] public float VolumeLodDistance { get; set; } = 18f;
        [Export] public bool UseParticleLod { get; set; } = true;
#if TOOLS
        [Export] public bool LiveLinkEnabled { get; set; }
        private LiveFrame link;
        private string liveRoot;
#endif
        [Signal] public delegate void FinishedEventHandler();

        public float Seconds { get; private set; }
        public int EffectCount => Library.Clips.Length;
        public float Duration => Library.Clips[Index].Duration;
        private int Index => Mathf.Clamp(EffectIndex, 0, EffectCount - 1);

        private Clip clip;
        private Bake cache;
        private bool wantedCache, finished, cancelled;
        private Image atlas;
        private ImageTexture volume;
        private ArrayMesh mesh;
        private ShaderMaterial material;
        private Spatial[] states;
        private Vertex[] frame;
        private Vector3[] positions;
        private int[] order;
        private float[] depth, attributes;
        private int stride, uvOffset, infoOffset, colorOffset;
        private static readonly StringName Slope = "disk_slope";
        private static readonly StringName VolumeMap = "volume_map";

        private readonly Controls controls = new Controls();
        private WeaponTrail<Vector3> weapon;
        private bool targeted;
        private Vector3 target;
        private static readonly StringName ContactDistance = "contact_distance";
        private static readonly StringName Response = "runtime_response";

        /// <summary>Linear RGB multipliers, 0–4. Alpha is ignored.</summary>
        public void SetColor(Color color) { controls.SetColor(color.R,color.G,color.B); }
        public void SetIntensity(float multiplier) { controls.SetIntensity(multiplier); }
        public void SetRadius(float multiplier) { controls.SetRadius(multiplier); }
        /// <summary>World space. Casts launch from this instance and land at point.</summary>
        public void SetTargetLocation(Vector3 point)
        {
            if (!Controls.Valid(point.X,point.Y,point.Z)) return;
            target = point;
            targeted = true;
        }
        // Call after animation with the two world-space attachment positions.
        // One pair drives all weapon-trail layers on this instance.
        public void SetWeaponEndpoints(Vector3 grip,Vector3 tip)
        {
            if(!Controls.Valid(grip.X,grip.Y,grip.Z)||!Controls.Valid(tip.X,tip.Y,tip.Z)) return;
            if(weapon==null) weapon=new WeaponTrail<Vector3>(LocalSocket);
            weapon.Set(grip,tip);
        }
        private V LocalSocket(Vector3 point)
        {
            return Axis(ToLocal(point))*100f;
        }
        public void ClearWeaponEndpoints() { weapon?.Clear(); }
        public void ClearTargetLocation() { targeted = false; }
        public void ResetParameters() { controls.Reset(); ClearTargetLocation(); ClearWeaponEndpoints(); }
        // Choose the same effect across exports, leaving the player untouched on failure.
        public bool SelectEffect(string id)
        {
            int index = Library.FindEffectIndex(id);
            if (index < 0) return false;
            EffectIndex = index;
            Play();
            return true;
        }
        public void Play() { Paused = false; Restart(); }
        public void Cancel() { skill = default(SkillState); cancelled = true; Visible = false; }
        private GameCue activeCue;
        private SkillState skill;
        public float GetSkillPower() { return skill.Power; }
        public float GetSkillVolume() { return skill.Volume; }
        public bool UpdateSkillCharge(float heldSeconds)
        {
            int index = Index;
            return clip==Library.Clips[index] && Library.Clips[index].UpdateCharge(ref skill,heldSeconds);
        }
        public bool TriggerSkill(string signal,float heldSeconds=0f)
        {
            if(mesh==null) return false;
            int index = Index;
            var next = clip==Library.Clips[index] ? skill : default(SkillState);
            var cue = Library.Clips[index].EnterSkill(ref next,signal,heldSeconds);
            if(cue==null) return false;
            Paused = false;
            SeekCue(cue.Start,cue,next);
            return true;
        }
        public bool TriggerEvent(string id)
        {
            var cue = Library.Clips[Index].FindEvent(id);
            if (mesh == null || cue == null) return false;
            Paused = false;
            SeekCue(cue.Start,cue,default(SkillState));
            return true;
        }
        public bool ChargeComplete() => PlayEvent(false);
        public bool Hit() => PlayEvent(true);
        private bool PlayEvent(bool hit)
        {
            if (mesh == null || Library.Clips[Index].EventTime(hit) < 0f) return false;
            ResolveClip(out float held);
            float at = clip.EventTime(hit);
            if (at < 0f) return false;
            Paused = false;
            Seek(held >= 0f ? held : at);
            return true;
        }

        private Placement PrepareFrame()
        {
            float gain = Mathf.Min(16f,controls.Intensity*skill.Intensity);
            var tint = controls.Tint * gain;
            material.SetShaderParameter(Response, new Vector4(tint.X, tint.Y, tint.Z, Mathf.Min(1f, gain)));
            var localPoint = targeted ? ToLocal(target) : Vector3.Zero;
            var point = Axis(localPoint) * 100f;
            return new Placement(Mathf.Clamp(controls.Radius*skill.Radius,.01f,100f), clip, targeted && Controls.Valid(point.X,point.Y,point.Z), point);
        }

        public override void _Ready()
        {
            if (ParticleShader == null) {
                GD.PushError("TsubuNova: instance TsubuNovaEffect.tscn or supply the exported shader.");
                SetProcess(false);
                return;
            }
            mesh = new ArrayMesh();
            Mesh = mesh;
            material = new ShaderMaterial { Shader = ParticleShader };
            MaterialOverride = material;
            CastShadow = ShadowCastingSetting.Off;
            Restart();
        }

        public void Restart() => Seek(0f);

        public void Seek(float time) => SeekCue(time,null,default(SkillState));

        private void SeekCue(float time,GameCue cue,SkillState state)
        {
            if (mesh == null) return;
            cancelled = false;
            bool linked = ResolveClip(out float held);
            activeCue = linked && state.Stage!=0 ? null : cue;
            skill = linked ? default(SkillState) : state;
            finished = false;
            weapon?.Reset();
            Seconds = held >= 0f ? held : Mathf.Clamp(time, 0f, clip.Duration);
            DrawFrame();
        }

        private bool ResolveClip(out float held)
        {
            int index = Index;
            var next = Library.Clips[index];
            bool linked = false, continuing = false;
            held = -1f;
#if TOOLS
            if (LiveLinkEnabled) {
                if (link == null) {
                    link = new LiveFrame();
                    liveRoot = ProjectSettings.GlobalizePath("res://");
                }
                continuing = link.Owns(index, clip);
                next = link.Resolve(index, liveRoot, Time.GetTicksMsec() * .001);
                linked = link.Current != null;
                if (linked) held = link.Time;
            } else link = null;
#endif
            if (clip != next || wantedCache != UseVolumeCache) {
                weapon?.Reset();
                SelectClip(next);
                if (!continuing || !linked) {Seconds = 0f;activeCue = null;skill = default(SkillState);}
                finished = false;
            }
            return linked;
        }

        private void SelectClip(Clip value)
        {
            clip = value;
            states = new Spatial[clip.Layers.Length];
            wantedCache = UseVolumeCache;
            cache = null;
            material.SetShaderParameter(VolumeMap, default);
            volume?.Dispose();
            atlas?.Dispose();
            volume = null;
            atlas = null;
            if (clip.Baked && wantedCache) {
                string path = $"res://addons/tsubunova/Volume{Index}.bytes";
                var reader = new Bake();
                if (FileAccess.FileExists(path) && reader.Open(FileAccess.GetFileAsBytes(path))) {
                    cache = reader;
                    atlas = Image.CreateFromData(cache.N, cache.N * cache.N, false, Image.Format.Rgba8, cache.Pixels);
                    volume = ImageTexture.CreateFromImage(atlas);
                    material.SetShaderParameter(VolumeMap, volume);
                } else GD.PushWarning("TsubuNova: no valid volume cache. Using live particles.");
            }

            int count = clip.VertexCount + (cache == null ? 0 : cache.N * 8);
            if (frame?.Length == count) return;
            frame = new Vertex[count];
            positions = new Vector3[count];
            order = new int[count / 4];
            depth = new float[count / 4];
            int[] indices = new int[count / 4 * 6];
            for (int i = 0, j = 0; i < count; i += 4) {
                indices[j++] = i; indices[j++] = i + 1; indices[j++] = i + 2;
                indices[j++] = i; indices[j++] = i + 2; indices[j++] = i + 3;
            }
            // UV = local coordinates. UV2 = intensity and surface ID.
            // CUSTOM0 preserves HDR colors and signed volume coordinates.
            using var arrays = new Godot.Collections.Array();
            arrays.Resize((int)Mesh.ArrayType.Max);
            arrays[(int)Mesh.ArrayType.Vertex] = positions;
            arrays[(int)Mesh.ArrayType.TexUV] = new Vector2[count];
            arrays[(int)Mesh.ArrayType.TexUV2] = new Vector2[count];
            arrays[(int)Mesh.ArrayType.Custom0] = new float[count * 3];
            arrays[(int)Mesh.ArrayType.Index] = indices;
            var rgb = (Mesh.ArrayFormat)((ulong)Mesh.ArrayCustomFormat.RgbFloat << (int)Mesh.ArrayFormat.FormatCustom0Shift);
            mesh.ClearSurfaces();
            mesh.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, arrays,
                                      flags: Mesh.ArrayFormat.FlagUseDynamicUpdate | rgb);
            // Query the active backend's uncompressed attribute layout once.
            var format = (RenderingServer.ArrayFormat)mesh.SurfaceGetFormat(0);
            int Offset(Mesh.ArrayType type) =>
                (int)RenderingServer.MeshSurfaceGetFormatOffset(format, count, (int)type) / sizeof(float);
            stride = (int)RenderingServer.MeshSurfaceGetFormatAttributeStride(format, count) / sizeof(float);
            uvOffset = Offset(Mesh.ArrayType.TexUV);
            infoOffset = Offset(Mesh.ArrayType.TexUV2);
            colorOffset = Offset(Mesh.ArrayType.Custom0);
            attributes = new float[count * stride];
        }

        // Godot uses metres, Y up, and local +Z towards the viewer.
        private static V Axis(Vector3 v) => new V(v.X, v.Z, v.Y);

        private void DrawFrame()
        {
            var camera = IsInstanceValid(TargetCamera) ? TargetCamera : GetViewport().GetCamera3D();
            if (camera == null || !camera.IsInsideTree()) {
                Visible = false;
                return;
            }
            Basis local = GlobalTransform.Basis.Orthonormalized().Inverse() *
                          camera.GlobalTransform.Basis.Orthonormalized();
            V right = Axis(local.X), up = Axis(local.Y);
            material.SetShaderParameter(ContactDistance, clip.ContactFadeCm * .01f);
            material.SetShaderParameter(Slope, Simulation.DiskSlope(right, up));
            bool baked = cache != null && cache.Sample(Seconds);
            float distance = GlobalPosition.DistanceTo(camera.GlobalPosition);
            var placement = PrepareFrame();
            Simulation.Sample(clip, Seconds, right, up, frame, states, baked,
                              UseParticleLod ? clip.DistanceLod(distance) : 0f, placement,
                              weapon==null ? default(BladePath) : weapon.Sample(Seconds,placement));
            if (baked && cache.Span > 0f) {
                atlas.SetData(cache.N, cache.N * cache.N, false, Image.Format.Rgba8, cache.Pixels);
                volume.Update(atlas);
                int step = VolumeLodDistance > 0f && distance > VolumeLodDistance ? 2 : 1;
                cache.Slices(right, up, Seconds, clip.Turbulence, step, frame, clip.VertexCount);
            } else if (cache != null) Array.Clear(frame, clip.VertexCount, cache.N * 8);

            Simulation.OrderSurfaces(clip, frame, right, up, order, depth, cache != null);
            Vector3 lo = Vector3.Zero, hi = Vector3.Zero;
            for (int i = 0; i < frame.Length; i++) {
                Vertex v = frame[order[i / 4] + (i % 4)];
                V p = placement.Point(v.Position);
                Vector3 position = new Vector3(p.X, p.Z, p.Y) * .01f;
                positions[i] = position;
                lo = i == 0 ? position : lo.Min(position);
                hi = i == 0 ? position : hi.Max(position);
                int k = stride * i;
                attributes[k + uvOffset] = v.U;
                attributes[k + uvOffset + 1] = v.TexV;
                attributes[k + infoOffset] = v.Energy;
                attributes[k + infoOffset + 1] = v.Style;
                attributes[k + colorOffset] = v.RGB.X;
                attributes[k + colorOffset + 1] = v.RGB.Y;
                attributes[k + colorOffset + 2] = v.RGB.Z;
            }
            mesh.CustomAabb = new Aabb(lo, hi - lo).Grow(.01f);
            mesh.SurfaceUpdateVertexRegion(0, 0, MemoryMarshal.AsBytes(positions.AsSpan()));
            mesh.SurfaceUpdateAttributeRegion(0, 0, MemoryMarshal.AsBytes(attributes.AsSpan()));
            Visible = true;
        }

        public override void _Process(double delta)
        {
            if (cancelled) return;
            var previous = clip;
            bool cacheChanged = wantedCache != UseVolumeCache;
            bool linked = ResolveClip(out float held);
            if (finished) return;
            if (held >= 0f) Seconds = held;
            else if (!Paused && !cacheChanged && previous == clip) Seconds += (float)delta * Mathf.Max(0f, PlayRate);
            if (Seconds >= (activeCue != null ? activeCue.End : clip.Duration) && !Paused && held < 0f) {
                if (activeCue != null ? activeCue.Loop : (linked || clip.Loop)) {
                    Seconds = activeCue != null ? activeCue.Wrap(Seconds) : Seconds % clip.Duration;
                    weapon?.Reset();
                }
                else {
                    finished = true;
                    Visible = false;
                    // Keep the instance alive for a late contact or cancel.
                    if (skill.Waiting) return;
                    EmitSignal(SignalName.Finished);
                    if (FreeOnFinish && finished) QueueFree();
                    return;
                }
            }
            // A paused effect still follows a moving camera.
            DrawFrame();
        }
    }
}
