#if TOOLS
using System;
using System.IO;

namespace TsubuNova
{
    // Shared by Unity and Godot. Each player owns its copy of the live state.
    internal sealed class LiveFrame
    {
        public const int Limit=3308;
        private static readonly byte[][] Keys={
            new byte[] {7,228,55,130,178,189,55,80,218,205,105,44,29,6,33,103}
        };
        private int lastIndex=-1;
        private byte[] accepted;
        private bool awaiting;
        private double next;
        public Clip Current {get;private set;}
        public float Time {get;private set;}
        public uint Stamp {get;private set;}
        public bool Owns(int index,Clip clip) {return index==lastIndex&&Current!=null&&clip==Current;}

        private static uint Checksum(byte[] data,int count)
        {
            uint sum=0xffffffffu;
            for(int i=0;i<count;i++) {
                sum^=data[i];
                for(int k=0;k<8;k++) sum=(sum>>1)^((sum&1u)!=0?0xedb88320u:0u);
            }
            return ~sum;
        }
        private static bool Apply(ref Layer l,float[] x)
        {
            if(!(x[0]>=0.0f && x[0]<=1.0f)) return false;
            l.Start.X=x[0];
            if(!(x[1]>=0.0f && x[1]<=1.0f)) return false;
            l.Start.Y=x[1];
            if(!(x[2]>=0.0f && x[2]<=1.0f)) return false;
            l.Start.Z=x[2];
            if(!(x[3]>=0.0f && x[3]<=1.0f)) return false;
            l.End.X=x[3];
            if(!(x[4]>=0.0f && x[4]<=1.0f)) return false;
            l.End.Y=x[4];
            if(!(x[5]>=0.0f && x[5]<=1.0f)) return false;
            l.End.Z=x[5];
            if(!(x[6]>=0.1f && x[6]<=100.0f)) return false;
            l.Size=x[6];
            if(!(x[7]>=0.01f && x[7]<=8.0f)) return false;
            l.Glow=x[7];
            if(!(x[8]>=0.1f && x[8]<=20.0f)) return false;
            l.Life=x[8];
            if(!(x[9]>=0.0f && x[9]<=500.0f)) return false;
            l.Radius=x[9];
            if(!(x[10]>=-500.0f && x[10]<=500.0f)) return false;
            l.Height=x[10];
            if(!(x[11]>=-6.0f && x[11]<=6.0f)) return false;
            l.Turns=x[11];
            if(!(x[12]>=0.0f && x[12]<=1.0f)) return false;
            l.Spread=x[12];
            if(!(x[13]>=0.0f && x[13]<=1.5f && (x[13]>0)==(l.Trail>0))) return false;
            l.Trail=x[13];
            if(!(x[14]>=-980.0f && x[14]<=980.0f)) return false;
            l.Gravity=x[14];
            if(!(x[15]>=-500.0f && x[15]<=500.0f)) return false;
            l.Offset=x[15];
            if(!(x[16]>=0.0f && x[16]<=1200.0f)) return false;
            l.Delay=x[16];
            if(!(x[17]>=0.0f && x[17]<=100.0f)) return false;
            l.Obstacle=x[17];
            if(!(x[18]>=-980.0f && x[18]<=980.0f)) return false;
            l.Forces.WindX=x[18];
            if(!(x[19]>=-980.0f && x[19]<=980.0f)) return false;
            l.Forces.WindY=x[19];
            if(!(x[20]>=-980.0f && x[20]<=980.0f)) return false;
            l.Forces.WindZ=x[20];
            if(!(x[21]>=0.0f && x[21]<=6.0f)) return false;
            l.Forces.Drag=x[21];
            if(!(x[22]>=-2000.0f && x[22]<=2000.0f)) return false;
            l.Forces.Pull=x[22];
            if(!(x[23]>=-2000.0f && x[23]<=2000.0f)) return false;
            l.Forces.Spin=x[23];
            if(!(x[24]>=0.0f && x[24]<=800.0f)) return false;
            l.Forces.Gust=x[24];
            if(!(x[25]>=0.0f && x[25]<=1000.0f && (l.Forces.Range>0?x[25]>=5.0f:x[25]==0))) return false;
            l.Forces.Range=x[25];
            if(!(x[26]>=-500.0f && x[26]<=500.0f)) return false;
            l.Forces.X=x[26];
            if(!(x[27]>=-500.0f && x[27]<=500.0f)) return false;
            l.Forces.Y=x[27];
            if(!(x[28]>=-500.0f && x[28]<=500.0f)) return false;
            l.Forces.Z=x[28];
            if(!(x[29]>=-500.0f && x[29]<=500.0f)) return false;
            l.Forces.FloorZ=x[29];
            if(!(x[30]>=0.0f && x[30]<=500.0f)) return false;
            l.Forces.Sphere=x[30];
            if(!(x[31]>=0.0f && x[31]<=1.0f)) return false;
            l.Forces.Bounce=x[31];
            if(!(x[32]>=0.0f && x[32]<=1.0f)) return false;
            l.Forces.Friction=x[32];
            if(!(x[33]>=0.0f && x[33]<=1.0f && (x[33]==0||x[33]==1))) return false;
            l.Forces.Ground=x[33];
            return true;
        }

        internal bool Read(int index,byte[] bytes)
        {
            if(bytes==null||!BitConverter.IsLittleEndian||index<0||index>=Library.Clips.Length||
                bytes.Length<36||bytes.Length>Limit) return false;
            bool tracked=BitConverter.ToUInt32(bytes,0)==0x324c4e54u;
            if(!tracked&&BitConverter.ToUInt32(bytes,0)!=0x314c4e54u) return false;
            int end=bytes.Length-(tracked?12:4);
            var src=Library.Clips[index];
            int count=src.Layers.Length;
            if(count<1||count>24||BitConverter.ToInt32(bytes,24)!=count||
                end!=32+count*4*34||BitConverter.ToUInt32(bytes,20)>1) return false;
            for(int i=0;i<16;i++) if(bytes[4+i]!=Keys[index][i]) return false;
            uint sum=BitConverter.ToUInt32(bytes,bytes.Length-4);
            if(Checksum(bytes,bytes.Length-4)!=sum) return false;
            for(int i=28;i<end;i+=4)
                if((BitConverter.ToUInt32(bytes,i)&0x7f800000u)==0x7f800000u) return false;
            float time=BitConverter.ToSingle(bytes,28);
            if(!(time==-1f||(time>=0f&&time<=src.Duration))) return false;
            if(lastIndex==index&&accepted!=null&&accepted.Length==bytes.Length&&Stamp==sum&&
                Same(bytes,0,accepted,0,bytes.Length)) return true;
            var layers=(Layer[])src.Layers.Clone();
            var values=new float[34];
            for(int i=0;i<count;i++) {
                Buffer.BlockCopy(bytes,32+i*4*34,values,0,4*34);
                if(!Apply(ref layers[i],values)) return false;
            }
            Current=BitConverter.ToUInt32(bytes,20)==0?null:
                new Clip(src.Seed,src.Duration,src.Loop,layers,false,src.Turbulence,
                    src.LodStart,src.LodEnd,src.Focus,src.Cast,src.Impact,src.ContactFadeCm);
            Time=time;Stamp=sum;lastIndex=index;
            accepted=(byte[])bytes.Clone();
            awaiting=tracked&&Current!=null;
            return true;
        }

        private static bool Same(byte[] a,int offset,byte[] b,int start,int count)
        {
            for(int i=0;i<count;i++) if(a[offset+i]!=b[start+i]) return false;
            return true;
        }

        // No new destination, no game data paths in the packet. Replace only
        // an existing TNA1 template matching this export, in the editor.
        private bool Acknowledge(string root)
        {
            string file=Path.Combine(root,"TsubuNova.tnack");
            var data=Load(file);
            if(data==null||data.Length!=36||BitConverter.ToUInt32(data,0)!=0x31414e54u||
                !Same(data,4,accepted,4,16)||Checksum(data,32)!=BitConverter.ToUInt32(data,32)) return false;
            if(Same(data,20,accepted,accepted.Length-12,12)) return true;
            string temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
            bool owned=false;
            try {
                if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0) return false;
                var next=(byte[])data.Clone();
                Buffer.BlockCopy(accepted,accepted.Length-12,next,20,12);
                Buffer.BlockCopy(BitConverter.GetBytes(Checksum(next,32)),0,next,32,4);
                using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                    owned=true;output.Write(next,0,next.Length);
                }
                var check=Load(file);
                if(check==null||check.Length!=36||!Same(data,0,check,0,36)) return false;
                File.Replace(temp,file,null);
                owned=false;
                return true;
            } catch(IOException) {return false;}
              catch(UnauthorizedAccessException) {return false;}
              catch(NotSupportedException) {return false;}
              finally {
                if(owned) try {File.Delete(temp);} catch(IOException) {} catch(UnauthorizedAccessException) {}
              }
        }
        private static byte[] Load(string file)
        {
            try {
                if(!File.Exists(file)) return null;
                using(var input=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) {
                    long size=input.Length;
                    if(size<36||size>Limit) return null;
                    var data=new byte[(int)size];
                    int used=0;
                    while(used<data.Length) {
                        int n=input.Read(data,used,data.Length-used);
                        if(n<=0) return null;
                        used+=n;
                    }
                    return input.ReadByte()<0?data:null;
                }
            } catch(IOException) {return null;}
              catch(UnauthorizedAccessException) {return null;}
        }

        internal Clip Resolve(int index,string root,double now)
        {
            if(lastIndex!=index||now>=next||now<next-1.0) {
                next=now+.125;
                if(!Read(index,Load(Path.Combine(root,"TsubuNova.tnlive")))) {
                    Current=null;Time=-1f;Stamp=0;lastIndex=index;
                    accepted=null;awaiting=false;
                } else if(awaiting&&Acknowledge(root)) awaiting=false;
            }
            return Current??Library.Clips[index];
        }
    }
}
#endif
