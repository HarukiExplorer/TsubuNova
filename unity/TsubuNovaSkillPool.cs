using UnityEngine;

namespace TsubuNova.UnityTemplate
{
    // This controller is optional. The regular TsubuNovaEffect stays silent.
    [DisallowMultipleComponent]
    public sealed class TsubuNovaSkillPool : MonoBehaviour
    {
        [Range(1,8)] public int capacity = 4;
        public bool enableSound;
        public Camera targetCamera;
        public bool sampleSceneDepth;
#if TSUBUNOVA_SRP
        public bool sampleSceneColor;
#endif
        public bool playExampleOnStart;
        public Vector3 exampleOffset = new Vector3(2.4f,.3f,0);

        private ShotPool<Vector3> pool;

        private static bool Finite(Vector3 v)
        {
            return !float.IsNaN(v.x) && !float.IsNaN(v.y) && !float.IsNaN(v.z) &&
                !float.IsInfinity(v.x) && !float.IsInfinity(v.y) && !float.IsInfinity(v.z);
        }

        private ShotPool<Vector3> Shots
        {
            get {
                if (pool == null) pool = new ShotPool<Vector3>(() => new Voice(this), Finite);
                pool.Capacity = capacity;
                pool.Sound = enableSound;
                return pool;
            }
        }

        public int ActiveShots { get { return Shots.Count; } }
        public float GetFlightSeconds(long ticket) { return Shots.FlightSeconds(ticket); }
        public bool HasShotAudio(long ticket) { return Shots.HasAudio(ticket); }

        public long BeginShot(string id, Vector3 origin, Vector3 target)
        {
            return isActiveAndEnabled ? Shots.Begin(id,origin,target) : 0;
        }
        public long PlayExample(Vector3 origin, Vector3 target, string contact = "hit")
        {
            return isActiveAndEnabled ? Shots.Example(origin,target,contact) : 0;
        }
        public bool AimShot(long ticket, Vector3 target) { return Shots.Aim(ticket,target); }
        public bool ReleaseShot(long ticket) { return Shots.Release(ticket); }
        public bool ResolveShot(long ticket, string contact, Vector3 point) { return Shots.Resolve(ticket,contact,point); }
        public bool InterruptShot(long ticket) { return Shots.Interrupt(ticket); }
        public bool StopShot(long ticket) { return Shots.Stop(ticket); }

        private void Start()
        {
            if (playExampleOnStart) PlayExample(transform.position,transform.position+exampleOffset);
        }

        private void Update() { if (pool != null) Shots.Step(Time.deltaTime); }
        private void OnDisable() { if (pool != null) pool.StopAll(); }

        private sealed class Voice : ShotVoice<Vector3>
        {
            private readonly TsubuNovaSkillPool owner;
            private readonly TsubuNovaEffect fx;
            private readonly AudioSource source;
            private AudioClip slice;

            internal Voice(TsubuNovaSkillPool parent)
            {
                owner = parent;
                var child = new GameObject("TsubuNova shot");
                child.transform.SetParent(owner.transform,false);
                fx = child.AddComponent<TsubuNovaEffect>();
                if (!fx.enabled) { Object.Destroy(child); return; }
                var speaker = new GameObject("TsubuNova sound");
                speaker.transform.SetParent(child.transform,false);
                source = speaker.AddComponent<AudioSource>();
                source.playOnAwake = false;
                source.spatialBlend = CueMap.Channels == 1 ? 1f : 0f;
                source.rolloffMode = AudioRolloffMode.Linear;
                source.maxDistance = CueMap.FarMeters;
                source.minDistance = CueMap.NearMeters;
                source.dopplerLevel = 0f;
            }

            internal override bool Available { get { return fx && fx.enabled && source; } }
            internal override bool HasAudio { get { return slice; } }

            internal override void Reset(int index, Vector3 origin)
            {
                fx.effectIndex = index;
                fx.targetCamera = owner.targetCamera;
                fx.sampleSceneDepth = owner.sampleSceneDepth;
#if TSUBUNOVA_SRP
                fx.sampleSceneColor = owner.sampleSceneColor;
#endif
                fx.transform.position = origin;
                fx.ResetParameters();
                fx.Cancel();
            }

            internal override void Aim(Vector3 point) { fx.SetTargetLocation(point); }
            internal override bool Signal(string name,float held) { return fx.TriggerSkill(name,held); }
            internal override void Hide() { fx.Cancel(); }
            internal override void Charge(float held)
            {
                fx.UpdateSkillCharge(held);
                if (slice) source.volume = fx.GetSkillVolume();
            }
            internal override void Silence()
            {
                if (!slice) return;
                source.Stop();
                source.clip = null;
                Object.Destroy(slice);
                slice = null;
            }
            internal override void PlayAudio(SkillRow row, int start, int count, bool loop, Vector3 position)
            {
                var master = Resources.Load<AudioClip>("TsubuNova/Audio/Clip"+row.Track);
                if (!master || master.frequency != 48000 || master.channels != CueMap.Channels ||
                    master.samples != row.Frames || master.loadType != AudioClipLoadType.DecompressOnLoad ||
                    start < 0 || count < 1 || count > 1440000 || start > master.samples-count) return;
                // The mixer can never run past this cue into an adjacent branch,
                // even if an Update frame is skipped or a charge loops.
                var pcm = new float[count*master.channels];
                if (!master.GetData(pcm,start)) return;
                slice = AudioClip.Create("TsubuNova cue",count,master.channels,48000,false);
                if (!slice || !slice.SetData(pcm,0)) { Silence(); return; }
                source.transform.position = position;
                source.clip = slice;
                source.loop = loop;
                source.volume = fx.GetSkillVolume();
                source.Play();
            }
        }
    }
}
