using TsubuNova;
using System;
using System.IO;
class CacheTest {
    static int Main(string[] args) {
        var b=new Bake();byte[] raw=File.ReadAllBytes(args[0]);
        if(b.Open(new byte[3])||!b.Open(raw)) return 1;
        var vertices=new Vertex[8*b.N];
        foreach(float t in new float[]{0f,.4f,1.78f,2.74f,3.24f,4.1f,6.8f}) {
            if(!b.Sample(t)) return 2;
            uint hash=0;
            unchecked {foreach(var k in b.Pixels)hash=hash*16777619u+k;}
            b.Slices(new V(1,0,0),new V(0,-.6f,.8f),t,1f,1,vertices,0);
            foreach(var v in vertices) if(v.Style<62f||float.IsNaN(v.Position.X)) return 3;
            Console.WriteLine("{0} {1} {2} {3}",hash,(int)(b.Span*100+.5f),(int)(b.Center.Z*100+.5f),vertices.Length/4);
        }
        raw[16]=raw[17]=raw[18]=raw[19]=255;
        return b.Open(raw)?4:0;
    }
}
