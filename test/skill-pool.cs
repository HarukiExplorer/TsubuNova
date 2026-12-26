using System;
using TsubuNova;

// Compile against the same ordered library and cue map as the exports.
public static class VerifyShots
{
    private sealed class Voice : ShotVoice<int>
    {
        internal bool Audio, Hidden;
        internal int From, Count, Track, Point, Index;
        internal string Last;
        internal bool Loop;
        internal SkillState Skill;
        internal override bool Available { get { return true; } }
        internal override bool HasAudio { get { return Audio; } }
        internal override void Reset(int i, int p) { Index = i; Skill = default(SkillState); Hidden = false; }
        internal override bool Signal(string signal, float held)
        {
            Last = signal;
            return Library.Clips[Index].EnterSkill(ref Skill,signal,held) != null;
        }
        internal override void Charge(float dt) { Check(Library.Clips[Index].UpdateCharge(ref Skill,dt)); }
        internal override void Aim(int point) { Point = point; }
        internal override void PlayAudio(SkillRow row, int from, int n, bool loop, int point)
        {
            From = from; Count = n; Loop = loop; Track = row.Track; Audio = true; Point = point;
        }
        internal override void Silence() { Audio = false; }
        internal override void Hide() { Hidden = true; }
    }

    private static void Check(bool value)
    {
        if (!value) throw new Exception("Invalid pooled shot state");
    }

    public static void Main()
    {
        int created = 0;
        Voice voice = null;
        var kit = new ShotPool<int>(()=>{ ++created; return voice = new Voice(); }, p=>p>=0);
        kit.Capacity = 1;
        kit.Sound = true;
        Check(kit.Begin("missing",1,2)==0 && kit.Begin("",1,-1)==0 && created==0);
        long shot = kit.Begin("thunder-lance",1,2);
        Check(shot>0 && voice.Loop && voice.Track==1 && voice.From==0 && voice.Count==52800);
        Check(Math.Abs(kit.FlightSeconds(shot)-.34f)<.0001f);
        Check(kit.Count==1 && kit.Begin("",3,4)==0 && !kit.Resolve(shot,"hit",3));
        kit.Step(.55f);
        Check(Math.Abs(voice.Skill.Power-.5f)<.001f && kit.Aim(shot,9));
        Check(kit.Release(shot) && !kit.Aim(shot,7) && !kit.Release(shot));
        Check(voice.From==52800 && voice.Count==16320 && !voice.Loop && voice.Point==1);
        kit.Step(.6f);
        Check(!voice.Audio && !kit.Resolve(shot,"oops",4) && !kit.Resolve(shot,"hit",-1));
        Check(kit.Resolve(shot,"guard",4) && voice.Point==4);
        // The fixture remaps guard to the ground cue.
        Check(voice.From==192960 && voice.Count==74400 && !kit.Interrupt(shot));
        kit.Step(2f);
        Check(kit.Count==0 && !voice.Audio && voice.Hidden);
        long next = kit.Begin("",1,2);
        Check(next>shot && created==1 && !kit.Stop(shot) && kit.Interrupt(next) && voice.Last=="cancel");
        kit.Step(1f);
        kit.Sound=false;
        Check(kit.Example(1,2,"ground")>0 && !voice.Audio);
        kit.Step(1.2f); Check(voice.Last=="release");
        kit.Step(.35f); Check(voice.Last=="ground");
        kit.Step(2f);
        Check(kit.Count==0 && !voice.Audio);
        shot=kit.Begin("",1,2);
        Check(kit.Release(shot));
        kit.Step(6f);
        Check(kit.Count==0 && !kit.Resolve(shot,"hit",4));
        kit.Capacity=100;
        for (int i=0; i<8; ++i) Check(kit.Begin("",1,i)>0);
        Check(kit.Count==8 && kit.Begin("",1,4)==0);
        kit.Step(30.1f);
        Check(kit.Count==0 && created==8);
        Console.WriteLine("Verified pooled skill tickets, clip selection, sample ranges and late contacts.");
    }
}
