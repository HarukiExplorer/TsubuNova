using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.Rendering;

namespace WangaVfx
{
    /// <summary>
    /// Drop on a GameObject and assign a `.wfx.json` TextAsset. Advances the native runtime
    /// (ABI 3) in Update() and renders every enabled emitter in world space:
    /// sprites as camera-facing billboards (procedural 13-shape shader), ribbons and beams as
    /// camera-facing strips built from runtime trail points, and mesh emitters as procedural
    /// 3D primitives (7 kinds) oriented by the emitter hierarchy world_matrix.
    /// Uses Wanga/Sprite, Wanga/Ribbon and Wanga/Mesh shaders, each compatible with URP, HDRP
    /// and the Built-in Render Pipeline.
    /// </summary>
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public sealed class WangaEffectRenderer : MonoBehaviour
    {
        [Serializable]
        public class WangaUnityEvent : UnityEvent<string, string> { }

        [Header("Effect")]
        public TextAsset effectJson;
        public bool autoPlay = true;
        public float timeScale = 1f;
        [Min(0)] public int prewarmSteps = 0;

        [Header("Rendering")]
        [Min(16)] public int maxParticles = 8192;
        [Min(0.0001f)] public float sizeScale = 1f;
        public bool useUnscaledTime = false;
        /// <summary>0 ultra, 1 standard, 2 mobile, 3 fallback. Rebuilds the simulation with clamped capacities at t = 0.</summary>
        [Range(0, 3)] public int scalabilityTier = 0;
        /// <summary>Optional mask/dot texture for sprite layers (white default).</summary>
        public Texture2D spriteTexture;

        [Header("Events")]
        public WangaUnityEvent onWangaEvent = new WangaUnityEvent();

        private WangaEffect _effect;
        private Camera _camera;
        private MeshRenderer _rootRenderer;
        private readonly List<WangaParticle> _particles = new List<WangaParticle>();
        private readonly List<WangaEvent> _events = new List<WangaEvent>();
        private readonly List<WangaEmitterInfo> _emitters = new List<WangaEmitterInfo>();
        private readonly List<WangaTrailPoint> _trails = new List<WangaTrailPoint>();
        private bool _emittersDirty = true;

        private Layer _spriteAdd;
        private Layer _spriteAlpha;
        private Layer _trailAdd;
        private Layer _trailAlpha;
        private readonly Layer[] _meshLayers = new Layer[14];
        private readonly List<Layer> _allLayers = new List<Layer>();
        private readonly Dictionary<int, PrimitiveMesh> _primitives = new Dictionary<int, PrimitiveMesh>();

        public WangaEffect Effect => _effect;
        public float Time => _effect != null ? _effect.Time : 0f;
        public float Duration => _effect != null ? _effect.Duration : 0f;
        public int Tier => _effect != null ? _effect.Tier : scalabilityTier;
        public int EmitterCount => _effect != null ? _effect.EmitterCount : 0;
        public int TrailPointCount => _effect != null ? _effect.TrailPointCount : 0;

        private void Awake()
        {
            _rootRenderer = GetComponent<MeshRenderer>();
            if (_rootRenderer != null) _rootRenderer.enabled = false;
            MeshFilter rootFilter = GetComponent<MeshFilter>();
            if (rootFilter != null) rootFilter.sharedMesh = null;

            Shader spriteShader = LoadWangaShader("Wanga/Sprite");
            Shader ribbonShader = LoadWangaShader("Wanga/Ribbon");
            Shader meshShader = LoadWangaShader("Wanga/Mesh");

            _spriteAdd = CreateLayer("Sprites_Additive", spriteShader, false, spriteTexture, 3000);
            _spriteAlpha = CreateLayer("Sprites_Alpha", spriteShader, true, spriteTexture, 3010);
            _trailAdd = CreateLayer("Trails_Additive", ribbonShader, false, null, 3005);
            _trailAlpha = CreateLayer("Trails_Alpha", ribbonShader, true, null, 3015);
            for (int kind = 0; kind < 7; kind++)
            {
                for (int blend = 0; blend < 2; blend++)
                {
                    _meshLayers[kind * 2 + blend] = CreateLayer(
                        "Mesh_" + kind + (blend == 0 ? "_Add" : "_Alpha"),
                        meshShader, blend == 1, null, 3020);
                }
            }
        }

        private static Shader LoadWangaShader(string name)
        {
            // Shaders live in Runtime/Resources/Wanga/*.shader so Resources.Load keeps them in builds.
            Shader shader = Resources.Load<Shader>(name);
            if (shader == null) shader = Shader.Find(name);
            if (shader == null)
            {
                Debug.LogWarning("[WangaVFX] Missing shader '" + name + "'. Import the full com.wangavfx.runtime package.");
                shader = Shader.Find("Sprites/Default");
            }
            return shader;
        }

        private Layer CreateLayer(string name, Shader shader, bool alphaBlend, Texture texture, int queue)
        {
            var layer = new Layer(name, transform, shader, alphaBlend, texture, queue);
            _allLayers.Add(layer);
            return layer;
        }

        private void Start()
        {
            if (effectJson != null)
            {
                LoadEffect(effectJson.text);
            }
        }

        /// <summary>
        /// Load (or reload) an effect from `.wfx.json` text. The new document is parsed and
        /// accepted before the live effect is replaced, so a bad reload leaves the old effect
        /// running. Returns false when the runtime rejects the document.
        /// </summary>
        public bool LoadEffect(string wfxJson)
        {
            WangaEffect next;
            try
            {
                next = new WangaEffect(wfxJson);
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[WangaVFX] Effect reload rejected; keeping the previous effect: " + ex.Message);
                return false;
            }
            if (scalabilityTier > 0)
            {
                next.SetTier(Mathf.Clamp(scalabilityTier, 0, 3));
            }
            WangaEffect previous = _effect;
            _effect = next;
            previous?.Dispose();
            _emittersDirty = true;
            if (prewarmSteps > 0)
            {
                // Prewarm fills the scene at t > 0. Calling Restart() here would reset the
                // simulation and wipe the prewarm; Play() starts from the warmed state.
                _effect.Prewarm((uint)prewarmSteps);
                if (autoPlay) _effect.Play();
            }
            else if (autoPlay)
            {
                _effect.Restart();
            }
            return true;
        }

        public void Play() { _effect?.Play(); }
        public void Pause() { _effect?.Pause(); }
        public void Toggle() { _effect?.Toggle(); }
        public void Stop() { _effect?.Stop(); }
        public void Restart() { _effect?.Restart(); }
        public void Seek(float seconds) { _effect?.Seek(seconds); }
        public void SetLoop(bool looping) { _effect?.SetLoop(looping); }
        public bool SetFloat(string name, float value) => _effect != null && _effect.SetFloat(name, value);
        public bool SetColor(string name, Color color) => _effect != null && _effect.SetColor(name, color);
        public bool SetIntensity(float intensity) => _effect != null && _effect.SetIntensity(intensity);
        public bool SetTint(Color tint) => _effect != null && _effect.SetTint(tint);
        public void Prewarm(int steps) { _effect?.Prewarm((uint)Mathf.Max(0, steps)); }

        /// <summary>Switch scalability tier (0..3). Native runtime rebuilds the simulation at t = 0.</summary>
        public bool SetTier(int tier)
        {
            tier = Mathf.Clamp(tier, 0, 3);
            if (_effect == null)
            {
                scalabilityTier = tier;
                return true;
            }
            if (!_effect.SetTier(tier)) return false;
            scalabilityTier = tier;
            _emittersDirty = true;
            return true;
        }

        public bool GetEmitterInfo(int index, out WangaEmitterInfo info)
        {
            if (index >= 0 && index < _emitters.Count)
            {
                info = _emitters[index];
                return true;
            }
            info = default(WangaEmitterInfo);
            return false;
        }

        private void RefreshEmitters()
        {
            if (_effect == null) return;
            int count = _effect.EmitterCount;
            if (!_emittersDirty && _emitters.Count == count) return;
            _effect.CopyEmitters(_emitters);
            _emittersDirty = false;
        }

        private WangaEmitterInfo EmitterAt(int index)
        {
            if (index >= 0 && index < _emitters.Count) return _emitters[index];
            return default(WangaEmitterInfo);
        }

        private void Update()
        {
            if (_effect == null || !_effect.IsValid)
            {
                return;
            }
            float dt = (useUnscaledTime ? UnityEngine.Time.unscaledDeltaTime : UnityEngine.Time.deltaTime) * timeScale;
            _effect.Advance(dt);

            _events.Clear();
            if (_effect.DrainEvents(_events) > 0 && onWangaEvent != null)
            {
                for (int i = 0; i < _events.Count; i++)
                {
                    onWangaEvent.Invoke(_events[i].Name, _events[i].Payload);
                }
            }

            RefreshEmitters();
            _effect.CopyParticles(_particles);
            int count = _particles.Count;
            if (count > maxParticles)
            {
                maxParticles = Mathf.NextPowerOfTwo(count);
            }
            _effect.CopyTrailPoints(_trails);

            if (_camera == null) _camera = Camera.main;
            if (_camera == null) _camera = Camera.current;
            Vector3 camRight = Vector3.right;
            Vector3 camUp = Vector3.up;
            Vector3 camPos = new Vector3(0f, 0f, -10f);
            if (_camera != null)
            {
                camRight = _camera.transform.right;
                camUp = _camera.transform.up;
                camPos = _camera.transform.position;
            }

            for (int i = 0; i < _allLayers.Count; i++) _allLayers[i].Begin();
            BuildSprites(count, camRight, camUp);
            BuildTrails(camPos);
            BuildMeshes();
            for (int i = 0; i < _allLayers.Count; i++) _allLayers[i].End();
        }

        private void BuildSprites(int count, Vector3 camRight, Vector3 camUp)
        {
            for (int i = 0; i < count; i++)
            {
                WangaParticle p = _particles[i];
                WangaEmitterInfo em = EmitterAt(p.EmitterIndex);
                if (em.RendererKind != WangaRendererKind.Sprite) continue;
                Layer layer = em.Blend == 1 ? _spriteAlpha : _spriteAdd;
                float half = Mathf.Max(p.Size * sizeScale * 0.5f, 0.0005f);
                Vector3 center = p.Position;
                Vector3 a, b, c, d;
                bool velocityAligned = em.Alignment == 1 && p.Velocity.sqrMagnitude > 1e-8f;
                if (velocityAligned)
                {
                    float vx = Vector3.Dot(p.Velocity, camRight);
                    float vy = Vector3.Dot(p.Velocity, camUp);
                    float sp = Mathf.Sqrt(vx * vx + vy * vy);
                    if (sp > 1e-4f)
                    {
                        Vector3 dir = camRight * (vx / sp) + camUp * (vy / sp);
                        // Screen-space perpendicular from camera right/up components.
                        Vector3 perp = camRight * (-(vy / sp)) + camUp * (vx / sp);
                        float halfLen = half * (1f + em.Stretch * sp);
                        a = center - dir * halfLen - perp * half;
                        b = center + dir * halfLen - perp * half;
                        c = center + dir * halfLen + perp * half;
                        d = center - dir * halfLen + perp * half;
                    }
                    else
                    {
                        a = center - camRight * half - camUp * half;
                        b = center + camRight * half - camUp * half;
                        c = center + camRight * half + camUp * half;
                        d = center - camRight * half + camUp * half;
                    }
                }
                else
                {
                    a = center - camRight * half - camUp * half;
                    b = center + camRight * half - camUp * half;
                    c = center + camRight * half + camUp * half;
                    d = center - camRight * half + camUp * half;
                }
                Vector4 extra = new Vector4(p.Sprite, p.Seed, p.AgeNorm, em.Softness);
                Vector4 extra2 = new Vector4(em.Dispersion, em.Alignment, em.Stretch, 0f);
                layer.AddQuad(
                    a, b, c, d,
                    new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(1f, 1f), new Vector2(0f, 1f),
                    extra, extra2, p.Color);
            }
        }

        private void BuildTrails(Vector3 camPos)
        {
            int n = _trails.Count;
            int i = 0;
            while (i < n)
            {
                WangaTrailPoint first = _trails[i];
                int j = i + 1;
                while (j < n && _trails[j].EmitterIndex == first.EmitterIndex && _trails[j].StrandId == first.StrandId)
                {
                    j++;
                }
                if (j - i >= 2)
                {
                    WangaEmitterInfo em = EmitterAt(first.EmitterIndex);
                    Layer layer = em.Blend == 1 ? _trailAlpha : _trailAdd;
                    int prevLeft = -1;
                    int prevRight = -1;
                    for (int k = i; k < j; k++)
                    {
                        WangaTrailPoint p = _trails[k];
                        WangaTrailPoint prev = _trails[k == i ? i : k - 1];
                        WangaTrailPoint next = _trails[k == j - 1 ? j - 1 : k + 1];
                        Vector3 tangent = next.Position - prev.Position;
                        if (tangent.sqrMagnitude < 1e-12f) tangent = Vector3.up;
                        else tangent.Normalize();
                        Vector3 toCam = camPos - p.Position;
                        Vector3 side = Vector3.Cross(tangent, toCam);
                        if (side.sqrMagnitude < 1e-10f)
                        {
                            side = Vector3.Cross(tangent, Vector3.up);
                            if (side.sqrMagnitude < 1e-10f) side = Vector3.Cross(tangent, Vector3.right);
                        }
                        if (side.sqrMagnitude < 1e-10f) side = Vector3.right;
                        else side.Normalize();
                        Vector3 offset = side * Mathf.Max(p.Width, 0f);
                        Vector4 extra = new Vector4(p.Mode, p.Seed, p.AgeNorm, em.Softness);
                        Vector4 extra2 = new Vector4(em.Dispersion, p.BranchDepth, p.Strand, 0f);
                        Vector3 normal = Vector3.Cross(side, tangent).normalized;
                        int left = layer.AddVertex(p.Position - offset, normal, new Vector2(p.S, -1f), extra, p.Color);
                        int right = layer.AddVertex(p.Position + offset, normal, new Vector2(p.S, 1f), extra, p.Color);
                        if (prevLeft >= 0)
                        {
                            layer.AddTri(prevLeft, left, prevRight);
                            layer.AddTri(left, right, prevRight);
                        }
                        prevLeft = left;
                        prevRight = right;
                    }
                }
                i = j;
            }
        }

        private void BuildMeshes()
        {
            int count = _particles.Count;
            for (int i = 0; i < count; i++)
            {
                WangaParticle p = _particles[i];
                WangaEmitterInfo em = EmitterAt(p.EmitterIndex);
                if (em.RendererKind != WangaRendererKind.Mesh) continue;
                int kind = Mathf.Clamp(em.MeshKind, 0, 6);
                int blend = em.Blend == 1 ? 1 : 0;
                Layer layer = _meshLayers[kind * 2 + blend];
                PrimitiveMesh prim = GetPrimitive(kind);
                Matrix4x4 m = em.WorldMatrix;
                Vector3 basisX = new Vector3(m.m00, m.m10, m.m20);
                Vector3 basisY = new Vector3(m.m01, m.m11, m.m21);
                Vector3 basisZ = new Vector3(m.m02, m.m12, m.m22);
                if (basisX.sqrMagnitude < 1e-12f) basisX = Vector3.right; else basisX.Normalize();
                if (basisY.sqrMagnitude < 1e-12f) basisY = Vector3.up; else basisY.Normalize();
                if (basisZ.sqrMagnitude < 1e-12f) basisZ = Vector3.forward; else basisZ.Normalize();
                float s = Mathf.Max(p.Size * sizeScale, 0.0001f);
                Vector4 extra = new Vector4(p.Seed, p.AgeNorm, em.Dispersion, em.Softness);
                int baseIndex = layer.VertexCount;
                for (int v = 0; v < prim.Positions.Length; v++)
                {
                    Vector3 lp = prim.Positions[v];
                    Vector3 wp = p.Position + basisX * (lp.x * s) + basisY * (lp.y * s) + basisZ * (lp.z * s);
                    Vector3 ln = prim.Normals[v];
                    Vector3 wn = basisX * ln.x + basisY * ln.y + basisZ * ln.z;
                    if (wn.sqrMagnitude < 1e-10f) wn = Vector3.up; else wn.Normalize();
                    layer.AddVertex(wp, wn, prim.Uvs[v], extra, p.Color);
                }
                for (int t = 0; t < prim.Indices.Length; t += 3)
                {
                    layer.AddTri(baseIndex + prim.Indices[t], baseIndex + prim.Indices[t + 1], baseIndex + prim.Indices[t + 2]);
                }
            }
        }

        private PrimitiveMesh GetPrimitive(int kind)
        {
            PrimitiveMesh mesh;
            if (_primitives.TryGetValue(kind, out mesh)) return mesh;
            mesh = PrimitiveMesh.Build(kind);
            _primitives[kind] = mesh;
            return mesh;
        }

        private void OnDestroy()
        {
            _effect?.Dispose();
            _effect = null;
            for (int i = 0; i < _allLayers.Count; i++) _allLayers[i].Dispose();
            _allLayers.Clear();
        }

        // ------------------------------------------------------------------
        // Dynamic mesh layer + procedural primitives
        // ------------------------------------------------------------------

        private sealed class Layer
        {
            public readonly GameObject go;
            public readonly Mesh mesh;
            public readonly MeshRenderer renderer;
            public readonly Material material;
            public readonly List<Vector3> verts = new List<Vector3>();
            public readonly List<Vector3> normals = new List<Vector3>();
            public readonly List<Vector2> uvs = new List<Vector2>();
            public readonly List<Vector4> uv1 = new List<Vector4>();
            public readonly List<Vector4> uv2 = new List<Vector4>();
            public readonly List<Color> colors = new List<Color>();
            public readonly List<int> tris = new List<int>();

            public int VertexCount => verts.Count;

            public Layer(string name, Transform parent, Shader shader, bool alphaBlend, Texture texture, int queue)
            {
                go = new GameObject(name);
                go.transform.SetParent(parent, false);
                go.transform.localPosition = Vector3.zero;
                go.transform.localRotation = Quaternion.identity;
                go.transform.localScale = Vector3.one;
                mesh = new Mesh { name = name };
                mesh.MarkDynamic();
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                renderer = go.AddComponent<MeshRenderer>();
                material = new Material(shader) { name = name + "_Mat" };
                material.SetFloat("_SrcBlend", (float)BlendMode.One);
                material.SetFloat("_DstBlend", alphaBlend ? (float)BlendMode.OneMinusSrcAlpha : (float)BlendMode.One);
                material.SetFloat("_Intensity", 1f);
                if (texture != null) material.SetTexture("_MainTex", texture);
                material.renderQueue = queue;
                renderer.sharedMaterial = material;
                renderer.shadowCastingMode = ShadowCastingMode.Off;
                renderer.receiveShadows = false;
                renderer.lightProbeUsage = LightProbeUsage.Off;
                renderer.reflectionProbeUsage = ReflectionProbeUsage.Off;
                renderer.allowOcclusionWhenDynamic = false;
                renderer.enabled = false;
            }

            public void Begin()
            {
                verts.Clear();
                normals.Clear();
                uvs.Clear();
                uv1.Clear();
                uv2.Clear();
                colors.Clear();
                tris.Clear();
            }

            public void AddQuad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector2 ua, Vector2 ub, Vector2 uc, Vector2 ud, Vector4 extra, Vector4 extra2, Color color)
            {
                int baseIndex = verts.Count;
                Vector3 normal = Vector3.Cross(b - a, c - a);
                if (normal.sqrMagnitude > 1e-12f) normal.Normalize(); else normal = Vector3.forward;
                AddRaw(a, normal, ua, extra, extra2, color);
                AddRaw(b, normal, ub, extra, extra2, color);
                AddRaw(c, normal, uc, extra, extra2, color);
                AddRaw(d, normal, ud, extra, extra2, color);
                tris.Add(baseIndex);
                tris.Add(baseIndex + 1);
                tris.Add(baseIndex + 2);
                tris.Add(baseIndex);
                tris.Add(baseIndex + 2);
                tris.Add(baseIndex + 3);
            }

            private void AddRaw(Vector3 p, Vector3 n, Vector2 uv, Vector4 extra, Vector4 extra2, Color color)
            {
                verts.Add(p);
                normals.Add(n);
                uvs.Add(uv);
                uv1.Add(extra);
                uv2.Add(extra2);
                colors.Add(color);
            }

            public int AddVertex(Vector3 p, Vector3 n, Vector2 uv, Vector4 extra, Color color)
            {
                int index = verts.Count;
                verts.Add(p);
                normals.Add(n);
                uvs.Add(uv);
                uv1.Add(extra);
                uv2.Add(Vector4.zero);
                colors.Add(color);
                return index;
            }

            public int AddVertex(Vector3 p, Vector3 n, Vector2 uv, Vector4 extra, Vector4 extra2, Color color)
            {
                int index = verts.Count;
                AddRaw(p, n, uv, extra, extra2, color);
                return index;
            }

            public void AddTri(int a, int b, int c)
            {
                tris.Add(a);
                tris.Add(b);
                tris.Add(c);
            }

            public void End()
            {
                if (tris.Count == 0)
                {
                    renderer.enabled = false;
                    return;
                }
                mesh.Clear();
                mesh.indexFormat = verts.Count > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
                mesh.SetVertices(verts);
                mesh.SetNormals(normals);
                mesh.SetUVs(0, uvs);
                mesh.SetUVs(1, uv1);
                mesh.SetUVs(2, uv2);
                mesh.SetColors(colors);
                mesh.SetTriangles(tris, 0, false);
                mesh.bounds = new Bounds(Vector3.zero, new Vector3(1e5f, 1e5f, 1e5f));
                renderer.enabled = true;
            }

            public void Dispose()
            {
                if (material != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(material); else UnityEngine.Object.DestroyImmediate(material);
                }
                if (mesh != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(mesh); else UnityEngine.Object.DestroyImmediate(mesh);
                }
                if (go != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(go); else UnityEngine.Object.DestroyImmediate(go);
                }
            }
        }

        private sealed class PrimitiveMesh
        {
            public Vector3[] Positions;
            public Vector3[] Normals;
            public Vector2[] Uvs;
            public int[] Indices;

            public static PrimitiveMesh Build(int kind)
            {
                switch (kind)
                {
                    case WangaMeshKind.Crystal: return Crystal();
                    case WangaMeshKind.Block: return Box(0.36f, 0.24f, 0.30f);
                    case WangaMeshKind.Ring: return Torus(0.38f, 0.12f, 24, 8, false);
                    case WangaMeshKind.Tentacle: return Tentacle();
                    case WangaMeshKind.Monolith: return Box(0.16f, 0.52f, 0.13f);
                    case WangaMeshKind.Torus: return TorusKnot();
                    default: return Sphere(0.5f, 8, 12);
                }
            }

            private sealed class Soup
            {
                public readonly List<Vector3> p = new List<Vector3>();
                public readonly List<Vector3> n = new List<Vector3>();
                public readonly List<Vector2> uv = new List<Vector2>();
                public readonly List<int> idx = new List<int>();

                public void Tri(Vector3 a, Vector3 b, Vector3 c, Vector2 ua, Vector2 ub, Vector2 uc)
                {
                    int i = p.Count;
                    Vector3 nrm = Vector3.Cross(b - a, c - a);
                    if (nrm.sqrMagnitude > 1e-12f) nrm.Normalize(); else nrm = Vector3.up;
                    p.Add(a); p.Add(b); p.Add(c);
                    n.Add(nrm); n.Add(nrm); n.Add(nrm);
                    uv.Add(ua); uv.Add(ub); uv.Add(uc);
                    idx.Add(i); idx.Add(i + 1); idx.Add(i + 2);
                }

                public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector2 ua, Vector2 ub, Vector2 uc, Vector2 ud)
                {
                    Tri(a, b, c, ua, ub, uc);
                    Tri(a, c, d, ua, uc, ud);
                }

                public PrimitiveMesh Build()
                {
                    return new PrimitiveMesh { Positions = p.ToArray(), Normals = n.ToArray(), Uvs = uv.ToArray(), Indices = idx.ToArray() };
                }
            }

            private static PrimitiveMesh Sphere(float radius, int rings, int segs)
            {
                var positions = new List<Vector3>();
                var normals = new List<Vector3>();
                var uvs = new List<Vector2>();
                var idx = new List<int>();
                for (int r = 0; r <= rings; r++)
                {
                    float v = (float)r / rings;
                    float theta = v * Mathf.PI;
                    float y = Mathf.Cos(theta);
                    float rad = Mathf.Sin(theta);
                    for (int s = 0; s <= segs; s++)
                    {
                        float u = (float)s / segs;
                        float phi = u * Mathf.PI * 2f;
                        Vector3 dir = new Vector3(rad * Mathf.Cos(phi), y, rad * Mathf.Sin(phi));
                        positions.Add(dir * radius);
                        normals.Add(dir);
                        uvs.Add(new Vector2(u, 1f - v));
                    }
                }
                int row = segs + 1;
                for (int r = 0; r < rings; r++)
                {
                    for (int s = 0; s < segs; s++)
                    {
                        int a = r * row + s;
                        int b = a + row;
                        idx.Add(a); idx.Add(b); idx.Add(a + 1);
                        idx.Add(a + 1); idx.Add(b); idx.Add(b + 1);
                    }
                }
                return new PrimitiveMesh { Positions = positions.ToArray(), Normals = normals.ToArray(), Uvs = uvs.ToArray(), Indices = idx.ToArray() };
            }

            private static PrimitiveMesh Crystal()
            {
                var soup = new Soup();
                int sides = 6;
                Vector3 top = new Vector3(0f, 0.64f, 0f);
                Vector3 bottom = new Vector3(0f, -0.4f, 0f);
                var ring = new Vector3[sides];
                for (int i = 0; i < sides; i++)
                {
                    float a = (float)i / sides * Mathf.PI * 2f;
                    ring[i] = new Vector3(Mathf.Cos(a) * 0.34f, 0.08f, Mathf.Sin(a) * 0.34f);
                }
                for (int i = 0; i < sides; i++)
                {
                    Vector3 a = ring[i];
                    Vector3 b = ring[(i + 1) % sides];
                    soup.Tri(top, a, b, new Vector2(0.5f, 1f), new Vector2(0f, 0.55f), new Vector2(1f, 0.55f));
                    soup.Tri(bottom, b, a, new Vector2(0.5f, 0f), new Vector2(1f, 0.45f), new Vector2(0f, 0.45f));
                }
                return soup.Build();
            }

            private static PrimitiveMesh Box(float hx, float hy, float hz)
            {
                var soup = new Soup();
                Vector3[] c = new Vector3[8];
                for (int i = 0; i < 8; i++)
                {
                    c[i] = new Vector3(
                        (i & 1) == 0 ? -hx : hx,
                        (i & 2) == 0 ? -hy : hy,
                        (i & 4) == 0 ? -hz : hz);
                }
                Vector2 u00 = new Vector2(0f, 0f), u10 = new Vector2(1f, 0f), u11 = new Vector2(1f, 1f), u01 = new Vector2(0f, 1f);
                // -X, +X, -Y, +Y, -Z, +Z
                soup.Quad(c[0], c[4], c[6], c[2], u00, u10, u11, u01);
                soup.Quad(c[1], c[3], c[7], c[5], u00, u10, u11, u01);
                soup.Quad(c[0], c[1], c[5], c[4], u00, u10, u11, u01);
                soup.Quad(c[2], c[6], c[7], c[3], u00, u10, u11, u01);
                soup.Quad(c[0], c[2], c[3], c[1], u00, u10, u11, u01);
                soup.Quad(c[4], c[5], c[7], c[6], u00, u10, u11, u01);
                return soup.Build();
            }

            private static PrimitiveMesh Torus(float major, float minor, int majorSegs, int minorSegs, bool unused)
            {
                var positions = new List<Vector3>();
                var normals = new List<Vector3>();
                var uvs = new List<Vector2>();
                var idx = new List<int>();
                for (int i = 0; i <= majorSegs; i++)
                {
                    float u = (float)i / majorSegs * Mathf.PI * 2f;
                    float cu = Mathf.Cos(u), su = Mathf.Sin(u);
                    for (int j = 0; j <= minorSegs; j++)
                    {
                        float v = (float)j / minorSegs * Mathf.PI * 2f;
                        float cv = Mathf.Cos(v), sv = Mathf.Sin(v);
                        float rr = major + minor * cv;
                        positions.Add(new Vector3(rr * cu, minor * sv, rr * su));
                        normals.Add(new Vector3(cv * cu, sv, cv * su));
                        uvs.Add(new Vector2((float)i / majorSegs, (float)j / minorSegs));
                    }
                }
                int row = minorSegs + 1;
                for (int i = 0; i < majorSegs; i++)
                {
                    for (int j = 0; j < minorSegs; j++)
                    {
                        int a = i * row + j;
                        int b = a + row;
                        idx.Add(a); idx.Add(b); idx.Add(a + 1);
                        idx.Add(a + 1); idx.Add(b); idx.Add(b + 1);
                    }
                }
                return new PrimitiveMesh { Positions = positions.ToArray(), Normals = normals.ToArray(), Uvs = uvs.ToArray(), Indices = idx.ToArray() };
            }

            private static PrimitiveMesh Tentacle()
            {
                var positions = new List<Vector3>();
                var normals = new List<Vector3>();
                var uvs = new List<Vector2>();
                var idx = new List<int>();
                int rings = 12, sides = 8;
                for (int r = 0; r <= rings; r++)
                {
                    float t = (float)r / rings;
                    float y = Mathf.Lerp(-0.5f, 0.5f, t);
                    float cx = Mathf.Sin(t * 3.4f) * 0.2f * t;
                    float cz = Mathf.Cos(t * 2.6f) * 0.08f * t;
                    float radius = 0.16f * (1f - 0.72f * t);
                    for (int s = 0; s <= sides; s++)
                    {
                        float a = (float)s / sides * Mathf.PI * 2f;
                        Vector3 radial = new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a));
                        positions.Add(new Vector3(cx, y, cz) + radial * radius);
                        normals.Add(radial);
                        uvs.Add(new Vector2((float)s / sides, t));
                    }
                }
                int row = sides + 1;
                for (int r = 0; r < rings; r++)
                {
                    for (int s = 0; s < sides; s++)
                    {
                        int a = r * row + s;
                        int b = a + row;
                        idx.Add(a); idx.Add(b); idx.Add(a + 1);
                        idx.Add(a + 1); idx.Add(b); idx.Add(b + 1);
                    }
                }
                return new PrimitiveMesh { Positions = positions.ToArray(), Normals = normals.ToArray(), Uvs = uvs.ToArray(), Indices = idx.ToArray() };
            }

            private static PrimitiveMesh TorusKnot()
            {
                var positions = new List<Vector3>();
                var normals = new List<Vector3>();
                var uvs = new List<Vector2>();
                var idx = new List<int>();
                int segs = 56, sides = 6;
                float tube = 0.075f;
                for (int i = 0; i <= segs; i++)
                {
                    float u = (float)i / segs * Mathf.PI * 2f;
                    Vector3 center = KnotPoint(u);
                    Vector3 tangent = (KnotPoint(u + 0.01f) - KnotPoint(u - 0.01f)).normalized;
                    Vector3 refUp = Mathf.Abs(Vector3.Dot(tangent, Vector3.up)) > 0.92f ? Vector3.right : Vector3.up;
                    Vector3 nrm = Vector3.Cross(tangent, refUp).normalized;
                    Vector3 bin = Vector3.Cross(tangent, nrm).normalized;
                    for (int s = 0; s <= sides; s++)
                    {
                        float v = (float)s / sides * Mathf.PI * 2f;
                        Vector3 rad = nrm * Mathf.Cos(v) + bin * Mathf.Sin(v);
                        positions.Add(center + rad * tube);
                        normals.Add(rad);
                        uvs.Add(new Vector2((float)i / segs, (float)s / sides));
                    }
                }
                int row = sides + 1;
                for (int i = 0; i < segs; i++)
                {
                    for (int s = 0; s < sides; s++)
                    {
                        int a = i * row + s;
                        int b = a + row;
                        idx.Add(a); idx.Add(b); idx.Add(a + 1);
                        idx.Add(a + 1); idx.Add(b); idx.Add(b + 1);
                    }
                }
                return new PrimitiveMesh { Positions = positions.ToArray(), Normals = normals.ToArray(), Uvs = uvs.ToArray(), Indices = idx.ToArray() };
            }

            private static Vector3 KnotPoint(float u)
            {
                float p = 2f, q = 3f;
                float r = 0.32f + 0.11f * Mathf.Cos(q * u);
                return new Vector3(r * Mathf.Cos(p * u) * 2.1f, Mathf.Sin(q * u) * 0.34f, r * Mathf.Sin(p * u) * 2.1f);
            }
        }
    }
}
