using System.IO;
using TsubuNova;

class CompareTsubuNova {
    static void Main() {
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
        }
    }
}
