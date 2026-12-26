using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;

namespace WangaVfx
{
    /// <summary>Renderer kinds reported by <see cref="WangaEmitterInfo.RendererKind"/>.</summary>
    public static class WangaRendererKind
    {
        public const int Sprite = 0;
        public const int Ribbon = 1;
        public const int Beam = 2;
        public const int Mesh = 3;
    }

    /// <summary>Mesh primitives reported by <see cref="WangaEmitterInfo.MeshKind"/>.</summary>
    public static class WangaMeshKind
    {
        public const int Orb = 0;
        public const int Crystal = 1;
        public const int Block = 2;
        public const int Ring = 3;
        public const int Tentacle = 4;
        public const int Monolith = 5;
        public const int Torus = 6;
    }

    /// <summary>One live particle in world space (metres, Y up; emitter transforms applied).</summary>
    public struct WangaParticle
    {
        public Vector3 Position;
        public Vector3 Velocity;
        /// <summary>Billboard/mesh diameter in metres (size curve, size_scale and emitter scale applied).</summary>
        public float Size;
        /// <summary>HDR colour: gradient x tint x emissive x intensity, alpha in A.</summary>
        public Color Color;
        public float AgeNorm;
        public float Age;
        public int EmitterIndex;
        /// <summary>Procedural sprite shape code: 0=glow 1=spark 2=star 3=shard 4=petal 5=smoke 6=ring 7=rune 8=bolt 9=orb 10=prism 11=caustic 12=contour.</summary>
        public int Sprite;
        /// <summary>Per-particle random seed in [0, 1] (shape rotation and variation).</summary>
        public float Seed;
    }

    /// <summary>Engine-facing metadata for one enabled emitter (ABI 3).</summary>
    public struct WangaEmitterInfo
    {
        public int Index;
        /// <summary>0 sprite, 1 ribbon, 2 beam, 3 mesh.</summary>
        public int RendererKind;
        public int Sprite;
        /// <summary>0 orb, 1 crystal, 2 block, 3 ring, 4 tentacle, 5 monolith, 6 torus.</summary>
        public int MeshKind;
        /// <summary>0 additive, 1 alpha.</summary>
        public int Blend;
        /// <summary>0 billboard, 1 velocity.</summary>
        public int Alignment;
        public int TrailSegments;
        public int BranchDepth;
        public int ParentIndex;
        public int SimSpace;
        public int Capacity;
        public float Softness;
        public float Dispersion;
        public float Stretch;
        public float SizeScale;
        public float Emissive;
        public Color Color;
        /// <summary>Column-major world matrix parent_world * T(origin) * R * S.</summary>
        public Matrix4x4 WorldMatrix;
        /// <summary>Column-major effect-space to world-space matrix.</summary>
        public Matrix4x4 RenderMatrix;
        public string Id;
    }

    /// <summary>One world-space ribbon/beam centerline sample.</summary>
    public struct WangaTrailPoint
    {
        public Vector3 Position;
        public Color Color;
        public float Seed;
        public float AgeNorm;
        public float S;
        /// <summary>Half-width in metres (taper already applied).</summary>
        public float Width;
        /// <summary>0 ribbon, 1 beam.</summary>
        public int Mode;
        public int EmitterIndex;
        public int StrandId;
        public int Strand;
        public int BranchDepth;
    }

    /// <summary>Runtime event: "started", "looped", "finished" or "audio_cue" (payload = cue id).</summary>
    public struct WangaEvent
    {
        public string Name;
        public string Payload;
        public float Time;
    }

    /// <summary>
    /// Managed wrapper over one Wanga effect instance (native ABI 3). Pure C# (no MonoBehaviour):
    /// call <see cref="Advance"/> each frame and copy particles/emitters/trail points to draw.
    /// Always <see cref="Dispose"/> (or use <c>using</c>) to free the native runtime.
    /// Active runtime parameters are only <c>intensity</c> (float) and <c>tint</c> (colour).
    /// </summary>
    public sealed class WangaEffect : IDisposable
    {
        private IntPtr _handle;
        private WangaRuntimeNative.NativeParticle[] _scratch = Array.Empty<WangaRuntimeNative.NativeParticle>();
        private WangaRuntimeNative.NativeTrailPoint[] _trailScratch = Array.Empty<WangaRuntimeNative.NativeTrailPoint>();
        private IntPtr _emitterBuffer = IntPtr.Zero;
        private int _emitterBufferCount;
        private static readonly int NativeEmitterSize = Marshal.SizeOf(typeof(WangaRuntimeNative.NativeEmitterInfo));

        public WangaEffect(string wfxJson)
        {
            if (string.IsNullOrEmpty(wfxJson))
            {
                throw new ArgumentException("wfxJson is empty", nameof(wfxJson));
            }
            uint abi = WangaRuntimeNative.wanga_runtime_abi_version();
            if (abi != WangaRuntimeNative.RuntimeAbiVersion)
            {
                throw new InvalidOperationException(
                    "Wanga native runtime ABI " + abi + " does not match plugin ABI " + WangaRuntimeNative.RuntimeAbiVersion
                    + ". Rebuild or replace wanga_ffi with the ABI 3 library from crates/wanga-ffi.");
            }
            byte[] bytes = Encoding.UTF8.GetBytes(wfxJson);
            _handle = WangaRuntimeNative.wanga_runtime_create(bytes, (UIntPtr)bytes.Length);
            if (_handle == IntPtr.Zero)
            {
                throw new InvalidOperationException("Wanga rejected the effect document: " + WangaRuntimeNative.LastError());
            }
        }

        public static uint NativeAbiVersion => WangaRuntimeNative.wanga_runtime_abi_version();

        public bool IsValid => _handle != IntPtr.Zero;
        public float Time => _handle == IntPtr.Zero ? 0f : WangaRuntimeNative.wanga_runtime_time(_handle);
        public float Duration => _handle == IntPtr.Zero ? 0f : WangaRuntimeNative.wanga_runtime_duration(_handle);
        public uint Fps => _handle == IntPtr.Zero ? 0u : WangaRuntimeNative.wanga_runtime_fps(_handle);
        public uint State => _handle == IntPtr.Zero ? 0u : WangaRuntimeNative.wanga_runtime_state(_handle);
        public bool IsPlaying => State == WangaRuntimeNative.StatePlaying;
        public int ParticleCount => _handle == IntPtr.Zero ? 0 : (int)WangaRuntimeNative.wanga_runtime_particle_count(_handle);
        public int EmitterCount => _handle == IntPtr.Zero ? 0 : WangaRuntimeNative.EmitterCount(_handle);
        public int TrailPointCount => _handle == IntPtr.Zero ? 0 : WangaRuntimeNative.TrailPointCount(_handle);
        /// <summary>Current scalability tier: 0 ultra, 1 standard, 2 mobile, 3 fallback.</summary>
        public int Tier => _handle == IntPtr.Zero ? 0 : (int)WangaRuntimeNative.Tier(_handle);

        public void Play() { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_play(_handle); }
        public void Pause() { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_pause(_handle); }
        public void Toggle() { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_toggle(_handle); }
        public void Stop() { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_stop(_handle); }
        public void Restart() { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_restart(_handle); }
        public void Advance(float dt) { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_advance(_handle, dt); }
        public void Seek(float timeSeconds) { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_seek(_handle, timeSeconds); }
        public void Prewarm(uint steps) { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_prewarm(_handle, steps); }
        public void SetLoop(bool looping) { if (_handle != IntPtr.Zero) WangaRuntimeNative.wanga_runtime_set_loop(_handle, (byte)(looping ? 1 : 0)); }

        public bool SetFloat(string name, float value) => _handle != IntPtr.Zero && WangaRuntimeNative.SetFloat(_handle, name, value);
        public bool SetColor(string name, Color c) => _handle != IntPtr.Zero && WangaRuntimeNative.SetColor(_handle, name, c.r, c.g, c.b, c.a);
        public bool SetIntensity(float intensity) => SetFloat("intensity", intensity);
        public bool SetTint(Color tint) => SetColor("tint", tint);
        public bool GetFloat(string name, out float value)
        {
            value = 0f;
            return _handle != IntPtr.Zero && WangaRuntimeNative.GetFloat(_handle, name, out value);
        }

        /// <summary>Select scalability tier (0 ultra, 1 standard, 2 mobile, 3 fallback). The native
        /// runtime rebuilds the simulation at t = 0 with capacities clamped to the tier budget.</summary>
        public bool SetTier(int tier)
        {
            if (_handle == IntPtr.Zero || tier < 0 || tier > 3) return false;
            return WangaRuntimeNative.SetTier(_handle, (uint)tier);
        }

        /// <summary>Copy live particles into <paramref name="destination"/> (reused list). Returns the count copied.</summary>
        public int CopyParticles(List<WangaParticle> destination)
        {
            if (destination == null) throw new ArgumentNullException(nameof(destination));
            destination.Clear();
            if (_handle == IntPtr.Zero) return 0;
            int count = ParticleCount;
            if (count <= 0) return 0;
            if (_scratch.Length < count) _scratch = new WangaRuntimeNative.NativeParticle[count];
            uint written = WangaRuntimeNative.wanga_runtime_copy_particles(_handle, _scratch, (uint)count);
            for (int i = 0; i < (int)written; i++)
            {
                WangaRuntimeNative.NativeParticle p = _scratch[i];
                destination.Add(new WangaParticle
                {
                    Position = new Vector3(p.PosX, p.PosY, p.PosZ),
                    Velocity = new Vector3(p.VelX, p.VelY, p.VelZ),
                    Size = p.Size,
                    Color = new Color(p.R, p.G, p.B, p.A),
                    AgeNorm = p.AgeNorm,
                    Age = p.Age,
                    EmitterIndex = (int)p.EmitterIndex,
                    Sprite = (int)p.Sprite,
                    Seed = p.Seed,
                });
            }
            return (int)written;
        }

        /// <summary>Copy enabled emitter descriptors (indexed like <see cref="WangaParticle.EmitterIndex"/>).</summary>
        public int CopyEmitters(List<WangaEmitterInfo> destination)
        {
            if (destination == null) throw new ArgumentNullException(nameof(destination));
            destination.Clear();
            if (_handle == IntPtr.Zero) return 0;
            int count = EmitterCount;
            if (count <= 0) return 0;
            if (_emitterBufferCount < count)
            {
                if (_emitterBuffer != IntPtr.Zero) Marshal.FreeHGlobal(_emitterBuffer);
                _emitterBuffer = Marshal.AllocHGlobal(NativeEmitterSize * count);
                _emitterBufferCount = count;
            }
            int written = WangaRuntimeNative.CopyEmitters(_handle, _emitterBuffer, count);
            for (int i = 0; i < written; i++)
            {
                var n = (WangaRuntimeNative.NativeEmitterInfo)Marshal.PtrToStructure(
                    new IntPtr(_emitterBuffer.ToInt64() + (long)i * NativeEmitterSize),
                    typeof(WangaRuntimeNative.NativeEmitterInfo));
                float[] c = n.Color ?? new float[4];
                float[] wm = n.WorldMatrix ?? new float[16];
                float[] rm = n.RenderMatrix ?? new float[16];
                byte[] rawId = n.Id ?? new byte[1];
                int idLen = Array.IndexOf(rawId, (byte)0);
                if (idLen < 0) idLen = rawId.Length;
                destination.Add(new WangaEmitterInfo
                {
                    Index = (int)n.Index,
                    RendererKind = (int)n.RendererKind,
                    Sprite = (int)n.Sprite,
                    MeshKind = (int)n.MeshKind,
                    Blend = (int)n.Blend,
                    Alignment = (int)n.Alignment,
                    TrailSegments = (int)n.TrailSegments,
                    BranchDepth = (int)n.BranchDepth,
                    ParentIndex = n.ParentIndex,
                    SimSpace = (int)n.SimSpace,
                    Capacity = (int)n.Capacity,
                    Softness = n.Softness,
                    Dispersion = n.Dispersion,
                    Stretch = n.Stretch,
                    SizeScale = n.SizeScale,
                    Emissive = n.Emissive,
                    Color = new Color(c[0], c[1], c[2], c[3]),
                    WorldMatrix = MatrixFromColumnMajor(wm),
                    RenderMatrix = MatrixFromColumnMajor(rm),
                    Id = Encoding.UTF8.GetString(rawId, 0, idLen),
                });
            }
            return written;
        }

        /// <summary>Copy ribbon/beam centerline samples in world space.</summary>
        public int CopyTrailPoints(List<WangaTrailPoint> destination)
        {
            if (destination == null) throw new ArgumentNullException(nameof(destination));
            destination.Clear();
            if (_handle == IntPtr.Zero) return 0;
            int count = TrailPointCount;
            if (count <= 0) return 0;
            if (_trailScratch.Length < count) _trailScratch = new WangaRuntimeNative.NativeTrailPoint[count];
            uint written = WangaRuntimeNative.wanga_runtime_copy_trail_points(_handle, _trailScratch, (uint)count);
            for (int i = 0; i < (int)written; i++)
            {
                WangaRuntimeNative.NativeTrailPoint p = _trailScratch[i];
                destination.Add(new WangaTrailPoint
                {
                    Position = new Vector3(p.PosX, p.PosY, p.PosZ),
                    Color = new Color(p.R, p.G, p.B, p.A),
                    Seed = p.Seed,
                    AgeNorm = p.AgeNorm,
                    S = p.S,
                    Width = p.Width,
                    Mode = (int)p.Mode,
                    EmitterIndex = (int)p.EmitterIndex,
                    StrandId = (int)p.StrandId,
                    Strand = (int)p.Strand,
                    BranchDepth = (int)p.BranchDepth,
                });
            }
            return (int)written;
        }

        private static Matrix4x4 MatrixFromColumnMajor(float[] m)
        {
            var mat = new Matrix4x4();
            if (m == null || m.Length < 16) return mat;
            mat.m00 = m[0]; mat.m10 = m[1]; mat.m20 = m[2]; mat.m30 = m[3];
            mat.m01 = m[4]; mat.m11 = m[5]; mat.m21 = m[6]; mat.m31 = m[7];
            mat.m02 = m[8]; mat.m12 = m[9]; mat.m22 = m[10]; mat.m32 = m[11];
            mat.m03 = m[12]; mat.m13 = m[13]; mat.m23 = m[14]; mat.m33 = m[15];
            return mat;
        }

        /// <summary>Drain queued runtime events.</summary>
        public int DrainEvents(List<WangaEvent> destination)
        {
            if (destination == null) throw new ArgumentNullException(nameof(destination));
            destination.Clear();
            if (_handle == IntPtr.Zero) return 0;
            while (WangaRuntimeNative.TryPopEvent(_handle, out WangaEvent ev))
            {
                destination.Add(ev);
            }
            return destination.Count;
        }

        public void Dispose()
        {
            if (_emitterBuffer != IntPtr.Zero)
            {
                Marshal.FreeHGlobal(_emitterBuffer);
                _emitterBuffer = IntPtr.Zero;
                _emitterBufferCount = 0;
            }
            if (_handle != IntPtr.Zero)
            {
                WangaRuntimeNative.wanga_runtime_destroy(_handle);
                _handle = IntPtr.Zero;
            }
        }
    }
}
