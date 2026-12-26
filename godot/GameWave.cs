using Godot;
using System;

namespace TsubuNova
{
    // Only generated numeric tracks. In exported games Godot can remap
    // the original file to an imported resource.
    internal static class GameWave
    {
        internal static AudioStreamWav Load(int track, int frames, int channels)
        {
            if (track < 0 || track >= Library.Clips.Length || frames<1 || frames>48000*30 ||
                (channels!=1 && channels!=2)) return null;
            string path = $"res://Audio/Clip{track}.wav";
            AudioStreamWav wave;
            if (FileAccess.FileExists(path)) {
                using var file = FileAccess.Open(path, FileAccess.ModeFlags.Read);
                if (file == null || file.GetLength() != (ulong)(44 + frames*channels*2)) return null;
                wave = AudioStreamWav.LoadFromBuffer(file.GetBuffer((long)file.GetLength()));
            } else {
                if (!ResourceLoader.Exists(path)) return null;
                wave = GD.Load<AudioStreamWav>(path);
            }
            if (wave == null || wave.MixRate != 48000 || wave.Stereo != (channels == 2) ||
                Math.Abs(wave.GetLength()-frames/48000.0) > .001) return null;
            return wave;
        }
    }
}
