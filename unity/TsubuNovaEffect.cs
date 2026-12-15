using UnityEngine;
using UnityEngine.Rendering;

namespace TsubuNova
{
    [DisallowMultipleComponent, AddComponentMenu("TsubuNova/TsubuNova Effect")]
    public sealed class TsubuNovaEffect : MonoBehaviour
    {
        [Min(0)] public int effectIndex;
        [Min(0)] public float playRate = 1f;
        public Camera targetCamera;
        public bool destroyWhenFinished;
        public Shader shaderOverride;
        [Tooltip("Precomputed light and density, or the lighter particle fallback.")]
        public bool useVolumeCache = true;
        [Min(0)] public float volumeLodDistance = 18f;
        private Texture2D atlas;
        private Bake cache;
        private bool wantedVolume;
        private GameObject surface;
        private MeshRenderer display;
        private Mesh mesh;
        private Material material;
        private Clip clip;
        private float elapsed;
        private Vertex[] frame;
        private Spatial[] states;
        private float[] depth;
        private int[] order;
        private Vector3[] positions;
        private Vector2[] uv, info;
        private Color[] colors;

        private void OnEnable()
        {
            Shader shader = shaderOverride ? shaderOverride : Resources.Load<Shader>("TsubuNova/TsubuNovaParticle");
            if (!shader || !shader.isSupported) {
                Debug.LogError("TsubuNova: missing or unsupported TsubuNovaParticle shader.",this);
                enabled=false;
                return;
            }
            surface=new GameObject("TsubuNova particles",typeof(MeshFilter),typeof(MeshRenderer));
            surface.transform.SetParent(transform,false);
            surface.layer=gameObject.layer;
            mesh=new Mesh { name="TsubuNova particles" };
            mesh.MarkDynamic();
            surface.GetComponent<MeshFilter>().sharedMesh=mesh;
            display=surface.GetComponent<MeshRenderer>();
            display.shadowCastingMode=ShadowCastingMode.Off;
            display.receiveShadows=false;
            material=new Material(shader);
            display.sharedMaterial=material;
            RestartEffect();
        }
        public void RestartEffect()
        {
            elapsed=0;
            clip=null;
            if (display) display.enabled=false;
        }
        private void SelectClip(Clip value)
        {
            clip=value;elapsed=0;states=new Spatial[clip.Layers.Length];
            cache=null;
            if(atlas) {Destroy(atlas);atlas=null;}
            wantedVolume=useVolumeCache;
            if(clip.Baked&&wantedVolume) {
                TextAsset bytes=Resources.Load<TextAsset>("TsubuNova/Volume"+Mathf.Clamp(effectIndex,0,Library.Clips.Length-1));
                var reader=new Bake();
                if(bytes&&reader.Open(bytes.bytes)) {
                    cache=reader;
                    atlas=new Texture2D(cache.N,cache.N*cache.N,TextureFormat.RGBA32,false,true);
                    atlas.filterMode=FilterMode.Bilinear;atlas.wrapMode=TextureWrapMode.Clamp;
                    material.SetTexture("_TsubuNovaVolume",atlas);
                } else Debug.LogWarning("TsubuNova: no volume cache. Using live particles.",this);
            }
            int n=clip.VertexCount+(cache==null?0:cache.N*8);
            if (frame!=null && frame.Length==n && mesh.vertexCount==n) return;
            frame=new Vertex[n];
            depth=new float[n/4];order=new int[n/4];
            positions=new Vector3[n];uv=new Vector2[n];info=new Vector2[n];colors=new Color[n];
            int[] indices=new int[n/4*6];
            for(int i=0,j=0;i<n;i+=4) {
                indices[j++]=i;indices[j++]=i+1;indices[j++]=i+2;
                indices[j++]=i;indices[j++]=i+2;indices[j++]=i+3;
            }
            mesh.Clear();
            mesh.indexFormat=n>65535?IndexFormat.UInt32:IndexFormat.UInt16;
            mesh.vertices=positions;mesh.triangles=indices;
        }
        // TsubuNova (cm, Z up) to Unity (metres, Y up): (x, z, -y).
        private V Axis(Vector3 world)
        {
            var a=transform.InverseTransformDirection(world);
            return new V(a.x,-a.z,a.y);
        }
        // Interleave adjacent meshes and gas by signed camera depth. The
        // vertex order changes while the triangle index buffer stays stable.
        private void OrderSurfaces(V right,V up)
        {
            V eye=new V(up.Y*right.Z-up.Z*right.Y,up.Z*right.X-up.X*right.Z,up.X*right.Y-up.Y*right.X);
            if(cache!=null) {
                for(int j=0;j<order.Length;j++) {
                    int k=4*j;order[j]=k;
                    depth[j]=(frame[k].Position+frame[k+1].Position+frame[k+2].Position+frame[k+3].Position).Dot(eye);
                }
                System.Array.Sort(depth,order);
                return;
            }
            int start=0,q=0;
            for(int k=0;k<=clip.Layers.Length;k++){
                if(k<clip.Layers.Length&&(clip.Layers[k].Path==17||clip.Layers[k].Path==18||clip.Layers[k].Path==19)){
                    Layer l=clip.Layers[k];
                    int end=q+l.QuadCount;
                    for(;q<end;q++){
                        int j=4*q;
                        order[q]=j;
                        depth[q]=(frame[j].Position+frame[j+1].Position+frame[j+2].Position+frame[j+3].Position).Dot(eye);
                    }
                } else {
                    if(q>start) System.Array.Sort(depth,order,start,q-start);
                    if(k==clip.Layers.Length) break;
                    Layer l=clip.Layers[k];
                    int end=q+l.QuadCount;
                    for(;q<end;q++) order[q]=4*q;
                    start=end;
                }
            }
        }
        private void LateUpdate()
        {
            var next=Library.Clips[Mathf.Clamp(effectIndex,0,Library.Clips.Length-1)];
            if(clip!=next||wantedVolume!=useVolumeCache) SelectClip(next);
            if(elapsed>=clip.Duration) {
                if(clip.Loop) elapsed%=clip.Duration;
                else {
                    display.enabled=false;
                    if(destroyWhenFinished) Destroy(gameObject);
                    return;
                }
            }
            var cam=targetCamera ? targetCamera : Camera.main;
            if(!cam) {display.enabled=false;return;}
            V right=Axis(cam.transform.right),up=Axis(cam.transform.up);
            material.SetFloat("_TsubuNovaSlope",Simulation.DiskSlope(right,up));
            bool baked=cache!=null&&cache.Sample(elapsed);
            Simulation.Sample(clip,elapsed,right,up,frame,states,baked);
            if(baked&&cache.Span>0f) {
                atlas.LoadRawTextureData(cache.Pixels);atlas.Apply(false,false);
                float distance=Vector3.Distance(transform.position,cam.transform.position);
                int step=volumeLodDistance>0f&&distance>volumeLodDistance?2:1;
                cache.Slices(right,up,elapsed,clip.Turbulence,step,frame,clip.VertexCount);
            } else if(cache!=null) System.Array.Clear(frame,clip.VertexCount,cache.N*8);
            OrderSurfaces(right,up);
            for(int i=0;i<frame.Length;i++) {
                var v=frame[order[i/4]+(i%4)];var p=v.Position;
                positions[i]=new Vector3(p.X,p.Z,-p.Y)*.01f;
                uv[i]=new Vector2(v.U,v.TexV);
                info[i]=new Vector2(v.Energy,v.Style);
                colors[i]=new Color(v.RGB.X,v.RGB.Y,v.RGB.Z,1f);
            }
            mesh.vertices=positions;mesh.uv=uv;mesh.uv2=info;mesh.colors=colors;
            mesh.RecalculateBounds();
            display.enabled=true;
            elapsed+=Time.deltaTime*Mathf.Max(0f,playRate);
        }
        private void OnDisable()
        {
            if(surface) {surface.SetActive(false);Destroy(surface);}
            if(mesh) Destroy(mesh);
            if(material) Destroy(material);
            if(atlas) Destroy(atlas);atlas=null;cache=null;
            depth=null;order=null;states=null;frame=null;positions=null;uv=null;info=null;colors=null;
        }
    }
}
