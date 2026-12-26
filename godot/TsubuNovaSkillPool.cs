using Godot;
using System;

namespace TsubuNova
{
    // Public methods are callable from GDScript. Use an unscaled Node3D
    // parent. The C# simulation remains the only visual runtime.
    public partial class TsubuNovaSkillPool : Node3D
    {
        [Export(PropertyHint.Range,"1,8,1")] public int Capacity { get; set; } = 4;
        [Export] public bool EnableSound { get; set; }
        [Export] public Camera3D TargetCamera { get; set; }

        private ShotPool<Vector3> pool;
        private PackedScene scene;

        private ShotPool<Vector3> Shots
        {
            get {
                pool ??= new ShotPool<Vector3>(CreateVoice,point=>point.IsFinite());
                pool.Capacity = Capacity;
                pool.Sound = EnableSound;
                return pool;
            }
        }

        private Voice CreateVoice()
        {
            scene ??= GD.Load<PackedScene>("res://addons/tsubunova/TsubuNovaEffect.tscn");
            if (scene == null) return null;
            var fx = scene.Instantiate<TsubuNovaEffect>();
            AddChild(fx);
            return new Voice(this,fx);
        }

        public int GetActiveShots() => Shots.Count;
        public float GetFlightSeconds(long ticket) => Shots.FlightSeconds(ticket);
        public bool HasShotAudio(long ticket) => Shots.HasAudio(ticket);

        public long BeginShot(string id, Vector3 origin, Vector3 target) =>
            IsInsideTree() ? Shots.Begin(id,origin,target) : 0;
        public long PlayExample(Vector3 origin, Vector3 target, string contact) =>
            IsInsideTree() ? Shots.Example(origin,target,contact) : 0;
        public bool AimShot(long ticket, Vector3 target) => Shots.Aim(ticket,target);
        public bool ReleaseShot(long ticket) => Shots.Release(ticket);
        public bool ResolveShot(long ticket, string contact, Vector3 point) => Shots.Resolve(ticket,contact,point);
        public bool InterruptShot(long ticket) => Shots.Interrupt(ticket);
        public bool StopShot(long ticket) => Shots.Stop(ticket);

        public override void _Process(double delta)
        {
            if (pool != null) Shots.Step((float)delta);
        }
        public override void _ExitTree() => pool?.StopAll();

        private sealed class Voice : ShotVoice<Vector3>
        {
            private readonly TsubuNovaSkillPool owner;
            private readonly TsubuNovaEffect fx;
            private readonly AudioStreamPlayer stereo;
            private readonly AudioStreamPlayer3D point;
            private AudioStreamWav slice;

            internal Voice(TsubuNovaSkillPool parent,TsubuNovaEffect effect)
            {
                owner = parent;
                fx = effect;
                if (CueMap.Channels == 1) {
                    point = new AudioStreamPlayer3D {
                        AttenuationModel = AudioStreamPlayer3D.AttenuationModelEnum.Disabled
                    };
                    fx.AddChild(point);
                } else if (CueMap.Channels == 2) {
                    stereo = new AudioStreamPlayer();
                    fx.AddChild(stereo);
                }
            }
            internal override bool Available => GodotObject.IsInstanceValid(fx) && !fx.IsQueuedForDeletion();
            internal override bool HasAudio => slice != null;
            internal override void Reset(int index, Vector3 origin)
            {
                fx.EffectIndex = index;
                fx.GlobalPosition = origin;
                fx.TargetCamera = owner.TargetCamera;
                fx.ResetParameters();
                fx.Cancel();
            }
            internal override void Aim(Vector3 target) => fx.SetTargetLocation(target);
            internal override bool Signal(string name,float held) => fx.TriggerSkill(name,held);
            internal override void Hide() => fx.Cancel();
            internal override void Charge(float held) => fx.UpdateSkillCharge(held);

            internal override void Silence()
            {
                if (slice == null) return;
                if (point != null) { point.Stop(); point.Stream = null; }
                if (stereo != null) { stereo.Stop(); stereo.Stream = null; }
                slice.Dispose();
                slice = null;
            }

            internal override void Mix()
            {
                if (slice == null) return;
                float volume = fx.GetSkillVolume();
                if (point != null) {
                    var camera = owner.TargetCamera ?? owner.GetViewport().GetCamera3D();
                    float distance = camera == null ? CueMap.FarMeters : camera.GlobalPosition.DistanceTo(point.GlobalPosition);
                    float gain = Mathf.Clamp((CueMap.FarMeters-distance)/(CueMap.FarMeters-CueMap.NearMeters),0f,1f);
                    point.VolumeDb = Mathf.LinearToDb(Mathf.Max(.00001f,volume*gain));
                } else stereo.VolumeDb = Mathf.LinearToDb(Mathf.Max(.00001f,volume));
            }

            internal override void PlayAudio(SkillRow row, int start, int count, bool loop, Vector3 position)
            {
                var master = GameWave.Load(row.Track,row.Frames,CueMap.Channels);
                if (master == null || master.Format != AudioStreamWav.FormatEnum.Format16Bits ||
                    count<1 || start<0 || start>row.Frames-count) return;
                int stride = CueMap.Channels*2;
                var bytes = master.Data;
                if (bytes.Length != row.Frames*stride) return;
                var data = new byte[count*stride];
                Buffer.BlockCopy(bytes,start*stride,data,0,data.Length);
                slice = new AudioStreamWav {
                    Format = AudioStreamWav.FormatEnum.Format16Bits, MixRate = 48000,
                    Stereo = CueMap.Channels==2, Data = data,
                    LoopMode = loop ? AudioStreamWav.LoopModeEnum.Forward : AudioStreamWav.LoopModeEnum.Disabled,
                    LoopBegin = 0, LoopEnd = count
                };
                if (point != null) { point.GlobalPosition = position; point.Stream = slice; }
                else stereo.Stream = slice;
                Mix();
                point?.Play();
                stereo?.Play();
            }
        }
    }
}
