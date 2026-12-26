using System;
using System.Runtime.InteropServices;
using System.Text;

namespace WangaVfx
{
    /// <summary>P/Invoke mirror of crates/wanga-ffi/include/wanga_runtime.h (ABI revision 3).</summary>
    internal static class WangaRuntimeNative
    {
        // Library name: wanga_ffi.dll (Windows), libwanga_ffi.so (Linux), libwanga_ffi.dylib (macOS).
        private const string Lib = "wanga_ffi";

        public const uint RuntimeAbiVersion = 3;

        public const uint StateStopped = 0;
        public const uint StatePlaying = 1;
        public const uint StatePaused = 2;
        public const uint StateFinished = 3;

        /// <summary>64 bytes, sequential layout matching WangaParticle in wanga_runtime.h.
        /// Sprite is the procedural shape code 0..12; Seed is in [0, 1].</summary>
        [StructLayout(LayoutKind.Sequential)]
        public struct NativeParticle
        {
            public float PosX, PosY, PosZ, Size;
            public float R, G, B, A;
            public float VelX, VelY, VelZ, AgeNorm, Age;
            public uint EmitterIndex, Sprite;
            public float Seed;
        }

        /// <summary>272 bytes, matching WangaEmitterInfo in wanga_runtime.h (ABI 3).
        /// Bound with explicit marshalling because the C struct contains fixed arrays.</summary>
        [StructLayout(LayoutKind.Sequential)]
        public struct NativeEmitterInfo
        {
            public uint Index, RendererKind, Sprite, MeshKind, Blend, Alignment, TrailSegments, BranchDepth;
            public int ParentIndex;
            public uint SimSpace, Capacity;
            public float Softness, Dispersion, Stretch, SizeScale, Emissive;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 4)] public float[] Color;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)] public float[] WorldMatrix;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)] public float[] RenderMatrix;
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 64)] public byte[] Id;
        }

        /// <summary>64 bytes, matching WangaTrailPoint in wanga_runtime.h (ABI 3).</summary>
        [StructLayout(LayoutKind.Sequential)]
        public struct NativeTrailPoint
        {
            public float PosX, PosY, PosZ;
            public float R, G, B, A;
            public float Seed, AgeNorm, S, Width, Mode;
            public uint EmitterIndex, StrandId, Strand, BranchDepth;
        }

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_abi_version();

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr wanga_runtime_last_error();

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern IntPtr wanga_runtime_create(byte[] json, UIntPtr jsonLen);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_destroy(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_play(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_pause(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_toggle(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_stop(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_restart(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_advance(IntPtr rt, float dt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_seek(IntPtr rt, float timeSec);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_prewarm(IntPtr rt, uint steps);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern void wanga_runtime_set_loop(IntPtr rt, byte looping);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_state(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern float wanga_runtime_time(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern float wanga_runtime_duration(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_fps(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_particle_count(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_copy_particles(IntPtr rt, [Out] NativeParticle[] outParticles, uint maxParticles);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_emitter_count(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        private static extern uint wanga_runtime_copy_emitters(IntPtr rt, IntPtr outEmitters, uint maxEmitters);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_trail_point_count(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        public static extern uint wanga_runtime_copy_trail_points(IntPtr rt, [Out] NativeTrailPoint[] outPoints, uint maxPoints);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi, BestFitMapping = false)]
        private static extern byte wanga_runtime_set_f32(IntPtr rt, string name, float value);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi, BestFitMapping = false)]
        private static extern byte wanga_runtime_set_color(IntPtr rt, string name, float r, float g, float b, float a);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi, BestFitMapping = false)]
        private static extern byte wanga_runtime_get_f32(IntPtr rt, string name, out float value);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        private static extern byte wanga_runtime_set_tier(IntPtr rt, uint tier);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        private static extern uint wanga_runtime_tier(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        private static extern uint wanga_runtime_event_count(IntPtr rt);

        [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)]
        private static extern byte wanga_runtime_pop_event(IntPtr rt, out float time, [Out] byte[] nameBuf, UIntPtr nameCap, [Out] byte[] payloadBuf, UIntPtr payloadCap);

        public static string LastError()
        {
            IntPtr ptr = wanga_runtime_last_error();
            return ptr == IntPtr.Zero ? string.Empty : (Marshal.PtrToStringAnsi(ptr) ?? string.Empty);
        }

        public static bool SetFloat(IntPtr rt, string name, float value) => wanga_runtime_set_f32(rt, name, value) != 0;
        public static bool SetColor(IntPtr rt, string name, float r, float g, float b, float a) => wanga_runtime_set_color(rt, name, r, g, b, a) != 0;
        public static bool GetFloat(IntPtr rt, string name, out float value) => wanga_runtime_get_f32(rt, name, out value) != 0;
        public static bool SetTier(IntPtr rt, uint tier) => wanga_runtime_set_tier(rt, tier) != 0;
        public static uint Tier(IntPtr rt) => wanga_runtime_tier(rt);
        public static uint EventCount(IntPtr rt) => wanga_runtime_event_count(rt);

        public static int EmitterCount(IntPtr rt) => (int)wanga_runtime_emitter_count(rt);
        public static int TrailPointCount(IntPtr rt) => (int)wanga_runtime_trail_point_count(rt);

        /// <summary>Copy native emitter descriptors into a caller-owned unmanaged buffer.
        /// Use Marshal.SizeOf(typeof(NativeEmitterInfo)) bytes per element.</summary>
        public static int CopyEmitters(IntPtr rt, IntPtr outBuffer, int capacity)
        {
            if (outBuffer == IntPtr.Zero || capacity <= 0) return 0;
            return (int)wanga_runtime_copy_emitters(rt, outBuffer, (uint)capacity);
        }

        public static bool TryPopEvent(IntPtr rt, out WangaEvent ev)
        {
            ev = default;
            var name = new byte[64];
            var payload = new byte[128];
            if (wanga_runtime_pop_event(rt, out float time, name, (UIntPtr)name.Length, payload, (UIntPtr)payload.Length) == 0)
            {
                return false;
            }
            int nameLen = Array.IndexOf(name, (byte)0);
            int payloadLen = Array.IndexOf(payload, (byte)0);
            ev = new WangaEvent
            {
                Name = Encoding.UTF8.GetString(name, 0, nameLen < 0 ? name.Length : nameLen),
                Payload = Encoding.UTF8.GetString(payload, 0, payloadLen < 0 ? payload.Length : payloadLen),
                Time = time,
            };
            return true;
        }
    }
}
