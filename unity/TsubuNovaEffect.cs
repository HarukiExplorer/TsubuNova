using UnityEngine;
using UnityEngine.Rendering;

namespace TsubuNova.UnityTemplate
{
    [DisallowMultipleComponent, AddComponentMenu("TsubuNova/TsubuNova Effect")]
    public sealed class TsubuNovaEffect : MonoBehaviour
    {
        [Min(0)] public int effectIndex;
        [Min(0)] public float playRate = 1f;
        public Camera targetCamera;
        public bool destroyWhenFinished;
        public Shader shaderOverride;
        [Tooltip("Requires opaque camera depth. Enable Depth Texture for URP.")]
        public bool sampleSceneDepth;
        private static readonly int Contact = Shader.PropertyToID("_TsubuNovaContact");
#if TSUBUNOVA_SRP
        [Tooltip("Lens distortion needs the pipeline's opaque color texture or color pyramid.")]
        public bool sampleSceneColor;
        private static readonly int SceneColor = Shader.PropertyToID("_TsubuNovaSceneColor");
#endif
        [Tooltip("Precomputed light and density, or the lighter particle fallback.")]
        public bool useVolumeCache = true;
        [Min(0)] public float volumeLodDistance = 18f;
        public bool useParticleLod = true;
#if UNITY_EDITOR
        [Tooltip("Read TsubuNova.tnlive from the project root in Play Mode.")]
        public bool liveLink;
        private LiveFrame link;
        private string liveRoot;
#endif
        private Texture2D atlas;
        private Bake cache;
        private bool wantedVolume;
        private GameObject surface;
        private MeshRenderer display;
        private Mesh mesh;
        private Material material;
        private Clip clip;
        private float elapsed;
        private bool cancelled, pendingHit;
        private int pendingIndex = -1, cueIndex = -1;
        private GameCue activeCue;
        private SkillState skill;
        public float GetSkillPower() { return skill.Power; }
        public float GetSkillVolume() { return skill.Volume; }
        public bool UpdateSkillCharge(float heldSeconds)
        {
            int index = Mathf.Clamp(effectIndex, 0, Library.Clips.Length - 1);
            return cueIndex==index && Library.Clips[index].UpdateCharge(ref skill,heldSeconds);
        }
        public bool TriggerSkill(string signal,float heldSeconds=0f)
        {
            int index = Mathf.Clamp(effectIndex, 0, Library.Clips.Length - 1);
            var next = cueIndex==index ? skill : default(SkillState);
            var cue = Library.Clips[index].EnterSkill(ref next,signal,heldSeconds);
            if(cue==null) return false;
            RestartEffect();
            skill = next;
            pendingIndex = cueIndex = index;
            activeCue = cue;
            return true;
        }
        private Vertex[] frame;
        private Spatial[] states;
        private float[] depth;
        private int[] order;
        private Vector3[] positions;
        private Vector2[] uv, info;
        private Color[] colors;

        private readonly Controls controls = new Controls();
        private WeaponTrail<Vector3> weapon;
        private bool targeted;
        private Vector3 target;
        private static readonly int Response = Shader.PropertyToID("_TsubuNovaResponse");

        /// <summary>Linear RGB multipliers, 0–4. Alpha is ignored.</summary>
        public void SetColor(Color color) { controls.SetColor(color.r,color.g,color.b); }
        public void SetIntensity(float multiplier) { controls.SetIntensity(multiplier); }
        public void SetRadius(float multiplier) { controls.SetRadius(multiplier); }
        /// <summary>World space. Casts launch from this instance and land at point.</summary>
        public void SetTargetLocation(Vector3 point)
        {
            if (!Controls.Valid(point.x,point.y,point.z)) return;
            target = point;
            targeted = true;
        }
        // Call after animation with the two world-space attachment positions.
        // One pair drives all weapon-trail layers on this instance.
        public void SetWeaponEndpoints(Vector3 grip,Vector3 tip)
        {
            if(!Controls.Valid(grip.x,grip.y,grip.z)||!Controls.Valid(tip.x,tip.y,tip.z)) return;
            if(weapon==null) weapon=new WeaponTrail<Vector3>(LocalSocket);
            weapon.Set(grip,tip);
        }
        private V LocalSocket(Vector3 point)
        {
            var p=transform.InverseTransformPoint(point);
            return new V(p.x,-p.z,p.y)*100f;
        }
        public void ClearWeaponEndpoints() { weapon?.Clear(); }
        public void ClearTargetLocation() { targeted = false; }
        public void ResetParameters() { controls.Reset(); ClearTargetLocation(); ClearWeaponEndpoints(); }
        // Choose the same effect across exports, leaving the player untouched on failure.
        public bool SelectEffect(string id)
        {
            int index = Library.FindEffectIndex(id);
            if (index < 0) return false;
            effectIndex = index;
            Play();
            return true;
        }
        public void Play() { RestartEffect(); }
        public void Cancel()
        {
            skill = default(SkillState);
            cancelled = true;
            pendingIndex = -1;
            if (display) display.enabled = false;
        }
        public bool TriggerEvent(string id)
        {
            int index = Mathf.Clamp(effectIndex, 0, Library.Clips.Length - 1);
            var cue = Library.Clips[index].FindEvent(id);
            if (cue == null) return false;
            RestartEffect();
            pendingIndex = cueIndex = index;
            activeCue = cue;
            return true;
        }
        public bool ChargeComplete() { return PlayEvent(false); }
        public bool Hit() { return PlayEvent(true); }
        private bool PlayEvent(bool hit)
        {
            int index = Mathf.Clamp(effectIndex, 0, Library.Clips.Length - 1);
            if (Library.Clips[index].EventTime(hit) < 0f) return false;
            RestartEffect();
            pendingIndex = index;
            pendingHit = hit;
            return true;
        }

        private Placement PrepareFrame()
        {
            float gain = Mathf.Min(16f,controls.Intensity*skill.Intensity);
            var tint = controls.Tint * gain;
            material.SetVector(Response, new Vector4(tint.X, tint.Y, tint.Z, Mathf.Min(1f, gain)));
            var localPoint = targeted ? transform.InverseTransformPoint(target) : Vector3.zero;
            var point = new V(localPoint.x,-localPoint.z,localPoint.y) * 100f;
            return new Placement(Mathf.Clamp(controls.Radius*skill.Radius,.01f,100f), clip, targeted && Controls.Valid(point.X,point.Y,point.Z), point);
        }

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
            skill = default(SkillState);
            activeCue = null;
            cancelled = false;
            pendingIndex = -1;
            weapon?.Reset();
            elapsed=0;
            if (display) display.enabled=false;
        }
        private void SelectClip(Clip value)
        {
            weapon?.Reset();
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
        private void LateUpdate()
        {
            if (cancelled) return;
            int index=Mathf.Clamp(effectIndex,0,Library.Clips.Length-1);
            var next=Library.Clips[index];
            bool linked=false,continuing=false;
            float held=-1f;
#if UNITY_EDITOR
            if(liveLink) {
                if(link==null) {
                    link=new LiveFrame();
                    liveRoot=System.IO.Path.GetDirectoryName(Application.dataPath);
                }
                continuing=link.Owns(index,clip);
                next=link.Resolve(index,liveRoot,Time.realtimeSinceStartupAsDouble);
                linked=link.Current!=null;
                if(linked) held=link.Time;
            } else link=null;
#endif
            if(clip!=next||wantedVolume!=useVolumeCache) {
                float prior=elapsed;
                SelectClip(next);
                if(continuing&&linked) elapsed=prior;
            }
            if (index != cueIndex || (linked && skill.Stage!=0)) {activeCue = null;skill = default(SkillState);}
            if (pendingIndex == index) elapsed = activeCue != null ? activeCue.Start : Mathf.Max(0f, clip.EventTime(pendingHit));
            pendingIndex = -1;
            if(held>=0f) elapsed=held;
            else if(elapsed >= (activeCue != null ? activeCue.End : clip.Duration)) {
                if(activeCue!=null ? activeCue.Loop : (linked||clip.Loop)) {
                    elapsed = activeCue != null ? activeCue.Wrap(elapsed) : elapsed % clip.Duration;
                    weapon?.Reset();
                }
                else {
                    display.enabled=false;
                    if(destroyWhenFinished&&!skill.Waiting) Destroy(gameObject);
                    return;
                }
            }
            var cam=targetCamera ? targetCamera : Camera.main;
            if(!cam) {display.enabled=false;return;}
            V right=Axis(cam.transform.right),up=Axis(cam.transform.up);
            if(material.HasProperty(Contact)) {
                float fade=sampleSceneDepth?clip.ContactFadeCm*.01f:0f;
#if !TSUBUNOVA_SRP
                if(fade>0f) cam.depthTextureMode |= DepthTextureMode.Depth;
#endif
                material.SetFloat(Contact,fade);
            }
            material.SetFloat("_TsubuNovaSlope",Simulation.DiskSlope(right,up));
#if TSUBUNOVA_SRP
            if(material.HasProperty(SceneColor)) material.SetFloat(SceneColor,sampleSceneColor?1f:0f);
#endif
            bool baked=cache!=null&&cache.Sample(elapsed);
            float distance=Vector3.Distance(transform.position,cam.transform.position);
            var placement = PrepareFrame();
            Simulation.Sample(clip, elapsed, right, up, frame, states, baked,
                              useParticleLod ? clip.DistanceLod(distance) : 0f, placement,
                              weapon==null ? default(BladePath) : weapon.Sample(elapsed,placement));
            if(baked&&cache.Span>0f) {
                atlas.LoadRawTextureData(cache.Pixels);atlas.Apply(false,false);
                int step=volumeLodDistance>0f&&distance>volumeLodDistance?2:1;
                cache.Slices(right,up,elapsed,clip.Turbulence,step,frame,clip.VertexCount);
            } else if(cache!=null) System.Array.Clear(frame,clip.VertexCount,cache.N*8);
            Simulation.OrderSurfaces(clip,frame,right,up,order,depth,cache!=null);
            for(int i=0;i<frame.Length;i++) {
                var v=frame[order[i/4]+(i%4)];var p=placement.Point(v.Position);
                positions[i]=new Vector3(p.X,p.Z,-p.Y)*.01f;
                uv[i]=new Vector2(v.U,v.TexV);
                info[i]=new Vector2(v.Energy,v.Style);
                colors[i]=new Color(v.RGB.X,v.RGB.Y,v.RGB.Z,1f);
            }
            mesh.vertices=positions;mesh.uv=uv;mesh.uv2=info;mesh.colors=colors;
            mesh.RecalculateBounds();
            display.enabled=true;
            if(held<0f) elapsed+=Time.deltaTime*Mathf.Max(0f,playRate);
        }
        private void OnDisable()
        {
            if(surface) {surface.SetActive(false);Destroy(surface);}
            if(mesh) Destroy(mesh);
            if(material) Destroy(material);
            if(atlas) Destroy(atlas);atlas=null;cache=null;
            clip=null;
#if UNITY_EDITOR
            link=null;
#endif
            depth=null;order=null;states=null;frame=null;positions=null;uv=null;info=null;colors=null;
        }
    }
}
