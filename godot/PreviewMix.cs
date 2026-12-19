using Godot;
using TsubuNova;
using System;

// This player belongs only to the orbit preview. Load one bounded WAV on
// explicit opt-in. Never read paths or playback commands from user JSON.
internal sealed class PreviewMix
{
    private AudioStreamPlayer stereo;
    private AudioStreamPlayer3D point;
    private int selected = -1;
    private float last;
    private bool active;
    public bool Enabled { get; private set; }
    public static bool Available => Framing.AudioChannels != 0;
    public bool Playing => (point?.Playing ?? stereo?.Playing ?? false);
    public bool Paused => (point?.StreamPaused ?? stereo?.StreamPaused ?? false);

    public void Toggle()
    {
        Enabled = Available && !Enabled;
        if (!Enabled) Stop();
    }

    public void Stop()
    {
        if (!active) return;
        point?.Stop();
        stereo?.Stop();
        active = false;
    }

    public static AudioStreamWav Load(int index)
    {
        if (!Available || index < 0 || index >= Library.Clips.Length) return null;
        string path = $"res://Audio/Clip{(Framing.SharedMix ? 0 : index)}.wav";
        AudioStreamWav stream;
        if (FileAccess.FileExists(path)) {
            using var file = FileAccess.Open(path, FileAccess.ModeFlags.Read);
            if (file == null || file.GetLength() > 44 + 48000 * 30 * 4) return null;
            stream = AudioStreamWav.LoadFromBuffer(file.GetBuffer((long)file.GetLength()));
        } else {
            if (!ResourceLoader.Exists(path)) return null;
            stream = GD.Load<AudioStreamWav>(path);
        }
        if (stream == null || stream.MixRate != 48000 || stream.Stereo != (Framing.AudioChannels == 2) ||
            Math.Abs(stream.GetLength() - Library.Clips[index].Duration) > .001) return null;
        return stream;
    }

    public static float Level(float distance)
    {
        if (Framing.AudioChannels != 1) return 1f;
        return Mathf.Clamp((Framing.FarMeters - distance) / (Framing.FarMeters - Framing.NearMeters), 0f, 1f);
    }

    public void Sync(TsubuNovaEffect effect, Camera3D camera)
    {
        if (!Enabled) return;
#if TOOLS
        if (effect.LiveLinkEnabled) { Stop(); return; }
#endif
        if (selected != effect.EffectIndex) {
            Stop();
            var stream = Load(effect.EffectIndex);
            if (stream == null) {
                Enabled = false;
                GD.PushWarning("TsubuNova game WAV is missing or mismatched.");
                return;
            }
            selected = effect.EffectIndex;
            if (Framing.AudioChannels == 1) {
                if (point == null) {
                    point = new AudioStreamPlayer3D {
                        AttenuationModel = AudioStreamPlayer3D.AttenuationModelEnum.Disabled
                    };
                    effect.AddChild(point);
                }
                point.Stream = stream;
            } else {
                if (stereo == null) {
                    stereo = new AudioStreamPlayer();
                    effect.AddChild(stereo);
                }
                stereo.Stream = stream;
            }
        }
        if (point != null) {
            float distance = camera.GlobalPosition.DistanceTo(effect.GlobalPosition);
            point.VolumeDb = Mathf.LinearToDb(Mathf.Max(0.00001f, Level(distance)));
        }
        if (active && effect.Seconds < last) Stop();
        if (!active) {
            // A 3D player starts on the next physics tick. Starting and
            // pausing on the same frame can leak a burst before that tick.
            if (effect.Paused) return;
            point?.Play(effect.Seconds);
            stereo?.Play(effect.Seconds);
            active = true;
        }
        if (point != null) point.StreamPaused = effect.Paused;
        if (stereo != null) stereo.StreamPaused = effect.Paused;
        last = effect.Seconds;
    }
}
