using System.IO;
using TsubuNova;

class CompareTsubuNova {
    static void Main() {
        if (Library.FindEffectIndex("chain_arc-01") != 1 || Library.FindEffectIndex("chain_arc-0") != -1
            || Library.FindEffectIndex(null) != -1 || Library.FindEffectIndex("Chain_arc-01") != -1)
            throw new System.InvalidOperationException("Unexpected effect lookup");
        var cast=Library.Clips[1];
        if(!cast.FindEvent("charge").Loop || cast.FindEvent("release").End!=1.25f ||
           cast.FindEvent("char")!=null || cast.FindEvent("Charge")!=null ||
           Library.Clips[0].FindEvent("charge")!=null || cast.FindEvent(null)!=null)
            throw new System.Exception("Named cue lookup failed");
        var skill=new SkillState();
        var other=new SkillState();
        if(Library.Clips[0].EnterSkill(ref skill,"charge",0f)!=null ||
           cast.EnterSkill(ref skill,"hit",0f)!=null || cast.EnterSkill(ref skill,null,0f)!=null ||
           !cast.EnterSkill(ref skill,"charge",0f).Loop || cast.EnterSkill(ref skill,"charge",0f)!=null ||
           cast.EnterSkill(ref skill,"release",float.NaN)!=null || cast.EnterSkill(ref skill,"release",-1f)!=null ||
           !cast.UpdateCharge(ref skill,1f) || skill.Power!=.5f ||
           System.Math.Abs(skill.Intensity-1.52f)>.0001f || System.Math.Abs(skill.Radius-1.075f)>.0001f ||
           System.Math.Abs(skill.Volume-.592f)>.0001f || other.Power!=0f ||
           cast.EnterSkill(ref skill,"release",1f).Start!=.5f || !skill.Waiting ||
           cast.UpdateCharge(ref skill,2f) || cast.EnterSkill(ref skill,"Guard",0f)!=null ||
           cast.EnterSkill(ref skill,"guard",0f).Start!=.5f || skill.Power!=.5f ||
           cast.EnterSkill(ref skill,"hit",0f)!=null || cast.EnterSkill(ref skill,"charge",0f)==null ||
           cast.EnterSkill(ref skill,"cancel",3f).Start!=.4f || skill.Power!=1f ||
           cast.EnterSkill(ref other,"charge",0f)==null || cast.EnterSkill(ref other,"release",.2f)==null ||
           cast.EnterSkill(ref other,"ground",0f).Start!=.4f || skill.Power!=1f)
            throw new System.InvalidOperationException("Skill route, isolation or gain failed.");
        if(cast.EventTime(false)!=cast.Layers[2].Delay||cast.EventTime(true)!=cast.EventTime(false)+cast.Layers[2].Life||
            Library.Clips[0].EventTime(false)>=0f) throw new System.InvalidOperationException("Invalid Cast event");
        using(var output=new BinaryWriter(File.Create(".build/managed.bin"))) {
            foreach(var clip in Library.Clips) {
                var frame=new Vertex[clip.VertexCount];
                foreach(float t in new float[]{0f,.125f,.47f,.75f,.93f,1.5f,2.6f,3.44f,3.82f,4.52f,5.32f}) {
                    Simulation.Sample(clip,t,new V(1,0,0),new V(0,-.6f,.8f),frame,null,false,clip.DistanceLod(t*8f));
                    foreach(var v in frame) {
                        output.Write(v.Position.X);output.Write(v.Position.Y);output.Write(v.Position.Z);
                        output.Write(v.U);output.Write(v.TexV);
                        output.Write(v.RGB.X);output.Write(v.RGB.Y);output.Write(v.RGB.Z);
                        output.Write(v.Energy);output.Write(v.Style);
                    }
                }
            }
            bool testedBlade=false;
            foreach(var clip in Library.Clips) if(clip.Layers[0].Path==MotionId.Blade) {
                testedBlade=true;
                var p=new Placement(1.5f,clip,true,new V(0,-12,27));
                var tip=new V(150,-23,60);
                V shift=new V();
                var recorder=new WeaponTrail<V>(v=>v-shift);
                recorder.Set(new V(),new V(12,0,90));
                var path=recorder.Sample(.25f,p);
                var frame=new Vertex[clip.VertexCount];
                var right=new V(1,0,0);
                var up=new V(0,-.6f,.8f);
                Simulation.Sample(clip,.6f,right,up,frame,null,false,0f,p,path);
                if(frame[0].Energy!=0f) throw new System.Exception("First socket sample emitted a phantom trail");
                shift=new V(62,15,-4);
                recorder.Set(new V(26,-16,0)+shift,tip+shift);
                path=recorder.Sample(.6f,p);
                Simulation.Sample(clip,.6f,right,up,frame,null,false,0f,p,path);
                var delta=p.Point(frame[1].Position)-tip;
                var root=p.Point(path.Marks[0].Grip)+shift;
                if(frame[0].Energy<=0f||delta.Dot(delta)>.00001f||root.Dot(root)>.00001f)
                    throw new System.Exception("Animated tip or historic grip moved with the parent");
                if(recorder.Sample(.6f,p).Count!=2 || recorder.Sample(.2f,p).Count!=1)
                    throw new System.Exception("Duplicate samples or stale points after seeking");
                for(int i=1;i<200;i++) path=recorder.Sample(.2f+i*.01f,p);
                if(path.Count!=RuntimeLimits.BladeHistory||path.Marks[0].Time<=1f)
                    throw new System.Exception("Expected bounded socket history");
                recorder.Clear();
                if(recorder.Sample(.7f,p).Count!=0) throw new System.Exception("Socket history still attached");
                Simulation.Sample(clip,.6f,right,up,frame,null,false,0f,p);
                if(frame[0].Energy<=0f) throw new System.Exception("Authored preview did not resume");
            }
            if(!testedBlade) throw new System.Exception("Missing weapon trail fixture");
            bool testedBeam=false;
            foreach(var clip in Library.Clips) if(clip.Layers[0].Path==MotionId.Beam) {
                var original=clip.Layers[0].Route;
                testedBeam=true;
                var frame=new Vertex[clip.VertexCount];
                foreach(var target in new[]{new V(40,315,143),new V(0,0,-245),new V()}) {
                    var place=new Placement(1.5f,clip,true,target);
                    Simulation.Sample(clip,.75f,new V(1,0,0),new V(0,-.6f,.8f),frame,null,false,0f,place);
                    int k=(RuntimeLimits.BeamSections-1)*(RuntimeLimits.BeamSides+1)*4;
                    var a=place.Point((frame[0].Position+frame[1].Position)*.5f);
                    var b=place.Point((frame[k+2].Position+frame[k+3].Position)*.5f)-target;
                    var route=place.Bind(clip.Layers[0],clip.Binding(0)).Route;
                    if(!route.Active||route.Lift!=0f||route.Outgoing.Dot(route.Outgoing)!=0f||route.Incoming.Dot(route.Incoming)!=0f||
                       clip.Layers[0].Route.Active!=original.Active||clip.Layers[0].Route.Outgoing.Y!=original.Outgoing.Y||
                       (target.Dot(target)==0f ? frame[0].Energy!=0f :
                       frame[0].Energy<=0f || a.Dot(a)>.00001f || b.Dot(b)>.00001f))
                        throw new System.Exception("Incorrect beam target");
                }
            }
            if(!testedBeam) throw new System.Exception("Missing beam fixture");
            var controls=new Controls();
            controls.SetRadius(-1f);
            controls.SetIntensity(99f);
            controls.SetColor(-1f,.7f,10f);
            controls.SetRadius(float.NaN);
            controls.SetIntensity(float.PositiveInfinity);
            controls.SetColor(1f,1f,float.NaN);
            if(controls.Radius!=.01f||controls.Intensity!=16f||
                controls.Tint.X!=0f||controls.Tint.Y!=.7f||controls.Tint.Z!=4f) throw new System.Exception("Overrides");
            controls.Reset();
            if(controls.Radius!=1f||controls.Intensity!=1f||controls.Tint.Y!=1f) throw new System.Exception("Reset");
            foreach(var shot in new[]{cast,Library.Clips[Library.Clips.Length-1]}) {
                if(!shot.Cast||shot.EventTime(false)!=cast.EventTime(false)||shot.EventTime(true)!=cast.EventTime(true))
                    throw new System.Exception("Missing Cast");
                var vertices=new Vertex[shot.VertexCount];
                foreach(var target in new[]{new V(40,315,143),new V(-165,174,-75),new V(0,0,245),new V()}) {
                    var p=new Placement(1.5f,shot,true,target);
                    foreach(float time in new[]{.25f,.65f,.95f,1.2f,1.5f}) {
                        Simulation.Sample(shot,time,new V(1,0,0),new V(0,-.6f,.8f),vertices,null,false,0f,p);
                        foreach(var v in vertices) {
                            var point=p.Point(v.Position);
                            output.Write(point.X);output.Write(point.Y);output.Write(point.Z);
                            output.Write(v.U);output.Write(v.TexV);
                            output.Write(v.RGB.X);output.Write(v.RGB.Y);output.Write(v.RGB.Z);
                            output.Write(v.Energy);output.Write(v.Style);
                        }
                    }
                }
            }
        }
    }
}
