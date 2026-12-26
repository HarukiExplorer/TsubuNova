// No engine dependencies. One lease per shot and one selected audio range
// per lease. The game decides whether and when a projectile makes contact.
using System;

namespace TsubuNova
{
    internal sealed class SkillRow
    {
        internal readonly int Track, Frames;
        internal readonly float Seconds;
        internal readonly int[] Cues;

        internal SkillRow(int track, int frames, float seconds, params int[] cues)
        {
            Track = track;
            Frames = frames;
            Seconds = seconds;
            Cues = cues;
        }
    }

    internal abstract class ShotVoice<T>
    {
        internal abstract bool Available { get; }
        internal abstract bool HasAudio { get; }
        internal abstract void Reset(int index, T origin);
        internal abstract void Aim(T point);
        internal abstract bool Signal(string name, float held);
        internal abstract void Charge(float held);
        internal abstract void PlayAudio(SkillRow row, int start, int count, bool loop, T position);
        internal virtual void Mix() { }
        internal abstract void Silence();
        internal abstract void Hide();
    }

    internal sealed class ShotPool<T>
    {
        private static readonly string[] Names = { "charge", "release", "hit", "guard", "ground", "cancel" };

        private sealed class Slot
        {
            internal long Ticket;
            internal int Phase, Example;
            internal float Age, Span;
            internal T Origin, Aim;
            internal SkillRow Row;
            internal ShotVoice<T> Voice;
        }

        private readonly Slot[] slots = new Slot[8];
        private readonly Func<ShotVoice<T>> factory;
        private readonly Func<T, bool> valid;
        private long last;

        internal int Capacity = 4;
        internal bool Sound;

        internal ShotPool(Func<ShotVoice<T>> create, Func<T,bool> finite)
        {
            factory = create;
            valid = finite;
        }

        private Slot Find(long ticket)
        {
            if (ticket > 0) foreach (var slot in slots)
                if (slot != null && slot.Ticket == ticket && slot.Voice.Available) return slot;
            return null;
        }

        internal int Count
        {
            get {
                int count = 0;
                foreach (var slot in slots)
                    if (slot != null && slot.Ticket > 0 && slot.Voice.Available) ++count;
                return count;
            }
        }

        internal float FlightSeconds(long ticket)
        {
            var slot = Find(ticket);
            return slot == null ? 0f : (slot.Row.Cues[3]-slot.Row.Cues[2])/48000f;
        }

        internal bool HasAudio(long ticket)
        {
            var slot = Find(ticket);
            return slot != null && slot.Voice.HasAudio;
        }

        private static void Retire(Slot slot)
        {
            slot.Ticket = 0;
            if (slot.Voice.Available) {
                slot.Voice.Silence();
                slot.Voice.Hide();
            }
        }

        private bool Enter(Slot slot, int phase, T point)
        {
            if (!valid(point)) return false;
            slot.Voice.Aim(point);
            if (!slot.Voice.Signal(Names[phase], slot.Age)) return false;
            slot.Phase = phase;
            slot.Age = 0f;
            slot.Aim = point;
            var row = slot.Row;
            int start = row.Cues[phase*2], length = row.Cues[phase*2+1]-start;
            slot.Span = length/48000f;
            slot.Voice.Silence();
            if (Sound && row.Track >= 0)
                slot.Voice.PlayAudio(row, start, length, phase == 0, phase >= 2 && phase <= 4 ? point : slot.Origin);
            return true;
        }

        internal long Begin(string id, T origin, T target, int example = -1)
        {
            int index = string.IsNullOrEmpty(id) ? CueMap.First : Library.FindEffectIndex(id);
            if (index < 0 || CueMap.Rows[index].Seconds <= 0f || !valid(origin) || !valid(target) ||
                last == long.MaxValue || Count >= Math.Max(1, Math.Min(8,Capacity))) return 0;
            for (int i = 0; i < slots.Length; ++i) {
                var slot = slots[i];
                if (slot != null && slot.Ticket > 0 && slot.Voice.Available) continue;
                if (slot == null || !slot.Voice.Available) {
                    var voice = factory();
                    if (voice == null || !voice.Available) return 0;
                    slots[i] = slot = new Slot { Voice = voice };
                }
                slot.Voice.Reset(index, origin);
                slot.Origin = origin;
                slot.Example = example;
                slot.Age = 0f;
                slot.Row = CueMap.Rows[index];
                if (!Enter(slot,0,target)) { Retire(slot); return 0; }
                slot.Ticket = ++last;
                return slot.Ticket;
            }
            return 0;
        }

        internal bool Aim(long ticket, T target)
        {
            var slot = Find(ticket);
            if (slot == null || slot.Phase != 0 || !valid(target)) return false;
            slot.Aim = target;
            slot.Voice.Aim(target);
            return true;
        }

        internal bool Release(long ticket)
        {
            var slot = Find(ticket);
            return slot != null && slot.Phase == 0 && Enter(slot,1,slot.Aim);
        }

        private static int Result(string contact)
        {
            return contact == "hit" ? 2 : contact == "guard" ? 3 : contact == "ground" ? 4 : -1;
        }

        internal bool Resolve(long ticket, string contact, T point)
        {
            var slot = Find(ticket);
            int phase = Result(contact);
            return slot != null && slot.Phase == 1 && phase >= 0 && Enter(slot,phase,point);
        }

        internal long Example(T origin, T target, string contact)
        {
            int result = Result(contact);
            return result < 0 ? 0 : Begin("", origin, target, result);
        }

        internal bool Interrupt(long ticket)
        {
            var slot = Find(ticket);
            return slot != null && slot.Phase <= 1 && Enter(slot,5,slot.Aim);
        }

        internal bool Stop(long ticket)
        {
            var slot = Find(ticket);
            if (slot == null) return false;
            Retire(slot);
            return true;
        }

        internal void StopAll()
        {
            foreach (var slot in slots) if (slot != null && slot.Ticket > 0) Retire(slot);
        }

        internal void Step(float dt)
        {
            if (!(dt >= 0f) || float.IsInfinity(dt)) return;
            foreach (var slot in slots) {
                if (slot == null || slot.Ticket == 0) continue;
                if (!slot.Voice.Available) { Retire(slot); continue; }
                slot.Age += dt;
                if (!Sound && slot.Voice.HasAudio) slot.Voice.Silence();
                if (slot.Phase == 0) {
                    slot.Voice.Charge(slot.Age);
                    if (slot.Example >= 0 && slot.Age >= slot.Row.Seconds) {
                        if (!Enter(slot, 1, slot.Aim)) Retire(slot);
                    } else if (slot.Age >= 30f) Retire(slot);
                } else if (slot.Age >= slot.Span) {
                    if (slot.Phase == 1 && slot.Example >= 0) {
                        if (!Enter(slot, slot.Example, slot.Aim)) Retire(slot);
                    } else if (slot.Phase == 1 && slot.Age < slot.Span+5f) {
                        if (slot.Voice.HasAudio) slot.Voice.Silence();
                    } else Retire(slot);
                }
                if (slot.Ticket != 0 && slot.Voice.HasAudio) slot.Voice.Mix();
            }
        }
    }
}
