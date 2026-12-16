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
        [Signal] public delegate void FinishedEventHandler();

        public float Seconds { get; private set; }
        public int EffectCount => Library.Clips.Length;
        public float Duration => Library.Clips[Index].Duration;
        private int Index => Mathf.Clamp(EffectIndex, 0, EffectCount - 1);

        private Clip clip;
        private Bake cache;
        private bool wantedCache, finished;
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

        public void Seek(float time)
        {
            if (mesh == null) return;
            if (clip != Library.Clips[Index] || wantedCache != UseVolumeCache) SelectClip();
            finished = false;
            Seconds = Mathf.Clamp(time, 0f, clip.Duration);
            DrawFrame();
        }

        private void SelectClip()
        {
            clip = Library.Clips[Index];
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
            material.SetShaderParameter(Slope, Simulation.DiskSlope(right, up));
            bool baked = cache != null && cache.Sample(Seconds);
            float distance = GlobalPosition.DistanceTo(camera.GlobalPosition);
            Simulation.Sample(clip, Seconds, right, up, frame, states, baked, UseParticleLod ? clip.DistanceLod(distance) : 0f);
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
                V p = v.Position;
                Vector3 position = new Vector3(p.X, p.Z, p.Y) * .01f;
                positions[i] = position;
                lo = lo.Min(position);
                hi = hi.Max(position);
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
            if (clip != Library.Clips[Index] || wantedCache != UseVolumeCache) {
                Restart();
                return;
            }
            if (finished) return;
            if (!Paused) Seconds += (float)delta * Mathf.Max(0f, PlayRate);
            if (Seconds >= clip.Duration && !Paused) {
                if (clip.Loop) Seconds %= clip.Duration;
                else {
                    finished = true;
                    Visible = false;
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
