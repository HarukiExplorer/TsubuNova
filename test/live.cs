using System;
using System.IO;
using TsubuNova;
internal static class TestLive
{
    static void Check(bool ok) {if(!ok) throw new Exception("Live Link check failed");}
    static void Compare(Clip live) {
        var reference=Library.Clips[1];
        var a=new Vertex[live.VertexCount];
        var b=new Vertex[reference.VertexCount];
        Check(a.Length==b.Length);
        var x=new V(1,0,0);var y=new V(0,1,0);var z=new V(0,0,1);
        int visible=0;
        foreach(var axes in new[]{new[]{x,z},new[]{y,z},new[]{x,y}})
        foreach(float t in new[]{.24f,1.125f,2.13f,2.61f,3.7f}) {
            Simulation.Sample(live,t,axes[0],axes[1],a);
            Simulation.Sample(reference,t,axes[0],axes[1],b);
            for(int i=0;i<a.Length;i++) {
                Check(a[i].Equals(b[i]));
                if(a[i].Energy>0) visible++;
            }
        }
        Check(visible>0);
        Console.WriteLine("Managed patch matches full export across {0} visible vertices",visible);
    }

    static void Main() {
        var live=new LiveFrame();
        var clip=live.Resolve(0,".",0);
        Check(clip!=Library.Clips[0]&&clip==live.Current);
        Check(clip.Layers[0].Glow==5.5f&&clip.Layers[0].Forces.WindX==226f);
        Check(clip.Layers[0].Start.Y==0f&&clip.Layers[0].Gravity==-348f);
        Check(Math.Abs(clip.Layers[1].Delay-2.05f)<.00001f);
        Check(live.Time==1.125f&&Library.Clips[0].Layers[0].Forces.WindX==21f);
        Check(live.Resolve(0,".",1)==clip);
        Compare(clip);
        var packet=File.ReadAllBytes("TsubuNova.tnlive");
        Check(!live.Read(1,packet)&&!live.Read(-1,packet)&&!live.Read(0,null));
        Array.Resize(ref packet,packet.Length-1);Check(!live.Read(0,packet));
        Array.Resize(ref packet,packet.Length+2);Check(!live.Read(0,packet));
        foreach(var file in new[]{"nan","other","tail","range","crc","excess"})
            Check(!live.Read(0,File.ReadAllBytes(file+".bin")));
        Check(clip==live.Current&&live.Time==1.125f);
        Check(live.Read(0,File.ReadAllBytes("running.bin"))&&live.Current!=null&&live.Time==-1f);
        Check(live.Read(0,File.ReadAllBytes("idle.bin"))&&live.Current==null);
        Check(live.Resolve(0,"missing",3)==Library.Clips[0]);
        var idle=File.ReadAllBytes("TsubuNova.tnack");
        var corrupt=(byte[])idle.Clone();corrupt[4]^=1;
        File.WriteAllBytes("TsubuNova.tnack",corrupt);
        File.WriteAllBytes("TsubuNova.tnlive",File.ReadAllBytes("tracked.bin"));
        Check(live.Resolve(0,".",4)==live.Current);
        Check(File.ReadAllBytes("TsubuNova.tnack")[4]==corrupt[4]);
        File.WriteAllBytes("TsubuNova.tnack",idle);
        Check(live.Resolve(0,".",5)==live.Current);
        Console.WriteLine("Managed Live Link updates and bounds verified");
    }
}
