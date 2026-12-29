// Native @pixi/3d materials for TsubuNova's simulation stream.
// - Particle material shades each world-space quad (4 real 3D vertices) directly
//   in the scene's mesh pass: per-pixel depth testing against scene meshes and
//   opaque rock facets, premultiplied-alpha blending (`normal` = ONE, ONE_MINUS_SRC_ALPHA)
//   so pure additive light (alpha = 0) and alpha smoke share one blend equation.
// - Volume material raymarches the simulation's 32^3/64^3/128^3 RGBA 3D light field
//   inside a world-space bounding-box Mesh3D (object-space raymarch in grid coordinates).
import { BaseMaterial3D } from '@pixi/3d';

// Default @pixi/3d v0.2.1 material template without {{textureGetters}} (which
// auto-emits 2D-only sample* helpers that fail on texture_3d slots) and without
// storeAccess (which called getMaterial from textureGetters). Bits read the
// material uniform block directly: `material.*` in WGSL and `uMaterial.*` in GLSL.
const nativeGpuTemplate = `
{{header}}
{{vertexHeader}}

@vertex
fn mainVertex(
  {{vertexAttributesParam}}
  @builtin(instance_index) instanceIndex: u32,
  @builtin(vertex_index) vertexIndex: u32
) -> VertexOutput {
  var output: VertexOutput;
  var vMaterialIndex: u32 = 0u;
  var position = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  var normal = vec3<f32>(0.0, 0.0, 1.0);
  var tangent = vec3<f32>(0.0);
  var uv = vec2<f32>(0.0);
  var modelMatrix = mat4x4<f32>(
    vec4<f32>(1.0, 0.0, 0.0, 0.0),
    vec4<f32>(0.0, 1.0, 0.0, 0.0),
    vec4<f32>(0.0, 0.0, 1.0, 0.0),
    vec4<f32>(0.0, 0.0, 0.0, 1.0)
  );

  {{vertexFetch}}
  {{vertexInput}}
  {{vertexDeform}}
  {{vertexBeforeTransform}}

  var worldPosition = modelMatrix * position;
  let modelMatrix3 = mat3x3<f32>(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz);
  let normalScale = 1.0 / vec3<f32>(
    dot(modelMatrix3[0], modelMatrix3[0]),
    dot(modelMatrix3[1], modelMatrix3[1]),
    dot(modelMatrix3[2], modelMatrix3[2])
  );
  var worldNormal = modelMatrix3 * (normal * normalScale);
  var clipPosition = camera.uViewProjectionMatrix * worldPosition;

  {{vertexAfterTransform}}
  {{vertexEnd}}

  output.position = clipPosition;
  output.vPosition = worldPosition.xyz;
  output.vNormal = worldNormal;
  output.vUV = uv;
  output.vMaterialIndex = vMaterialIndex;
  return output;
}

@fragment
fn mainFragment({{fragmentInputParam}}) -> FragmentOutput {
  {{fragmentFetch}}
  {{fragmentDeclareOutputs}}
  var normal = normalize(input.vNormal);
  var albedo: vec3<f32> = vec3<f32>(1.0);
  var finalColor: vec3<f32>;
  var alpha: f32 = 1.0;
  let vMaterialIndex = input.vMaterialIndex;

  var tnOutputColor = vec4<f32>(1.0);
  {{fragmentMaterial}}

  finalColor = albedo;
  {{fragmentLighting}}
  finalColor *= inputExposure(global.uExposure, global.uDisplayExposure);
  {{fragmentEnd}}

  outputs.color = tnOutputColor;
  {{fragmentWriteOutputs}}
}
`;

const nativeGlVertex = `#version 300 es
{{header}}
void main() {
  vMaterialIndex = 0u;
  vec4 position = vec4(0.0, 0.0, 0.0, 1.0);
  vec3 normal = vec3(0.0, 0.0, 1.0);
  vec3 tangent = vec3(0.0);
  vec2 uv = vec2(0.0);
  mat4 modelMatrix = mat4(1.0);

  {{fetch}}
  {{input}}
  {{deform}}
  {{beforeTransform}}

  vec4 worldPosition = modelMatrix * position;
  mat3 modelMatrix3 = mat3(modelMatrix);
  vec3 normalScale = 1.0 / vec3(
    dot(modelMatrix3[0], modelMatrix3[0]),
    dot(modelMatrix3[1], modelMatrix3[1]),
    dot(modelMatrix3[2], modelMatrix3[2])
  );
  vec3 worldNormal = modelMatrix3 * (normal * normalScale);
  gl_Position = uViewProjectionMatrix * worldPosition;

  {{afterTransform}}
  {{end}}

  vPosition = worldPosition.xyz;
  vNormal = worldNormal;
  vUV = uv;
}`;

const nativeGlFragment = `#version 300 es
{{header}}
void main() {
  {{declareOutputs}}
  vec3 normal = normalize(vNormal);
  vec3 albedo = vec3(1.0);
  vec3 finalColor;
  float alpha = 1.0;
  vec4 tnOutputColor = vec4(1.0);

  {{material}}

  finalColor = albedo;
  {{lighting}}
  finalColor *= inputExposure(uExposure, uDisplayExposure);
  {{end}}

  outputs.color = tnOutputColor;
  {{writeOutputs}}
}`;

export const nativeTemplate = {
  bindGroups: [{ name: 'global', ubo: true }, 'camera', 'pipe', 'batch'],
  gpu: nativeGpuTemplate,
  gl: { vertex: nativeGlVertex, fragment: nativeGlFragment }
};

function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

export function createNativeParticleBit(surface) {
  const id = hashText(surface.wgsl);
  return {
    name: 'tsubunovaNativeParticle_' + id,
    attributes: {
      aPosition: 'float32x3',
      aUV: 'float32x2',
      aTnColor: 'float32x3',
      aTnProps: 'float32x2'
    },
    interStage: {
      vTnUV: 'vec2<f32>',
      vTnColor: 'vec3<f32>',
      vTnProps: 'vec2<f32>'
    },
    bindings: {
      material: {
        uExposure: 'f32',
        uOpacity: 'f32',
        uSlope: 'f32'
      }
    },
    gpu: {
      header: surface.wgsl,
      vertex: {
        input: 'position = vec4<f32>(input.aPosition, 1.0); uv = vec2<f32>(input.aUV);',
        end: 'output.vTnUV = uv; output.vTnColor = input.aTnColor; output.vTnProps = input.aTnProps;'
      },
      fragment: {
        material: `
  var tnOut = tnParticleColor(input.vTnUV.x, input.vTnUV.y, input.vTnProps.x, input.vTnProps.y, input.vTnColor, material.uSlope);
  tnOut = vec4<f32>(tnOut.rgb * material.uExposure * material.uOpacity, tnOut.a * material.uOpacity);
  if (tnOut.a <= 0.0 && max(tnOut.r, max(tnOut.g, tnOut.b)) <= 0.0005) { discard; }
  tnOutputColor = tnOut;
`
      }
    },
    gl: {
      header: surface.glsl,
      vertex: {
        input: 'position = vec4(aPosition, 1.0); uv = vec2(aUV);',
        end: 'vTnUV = uv; vTnColor = aTnColor; vTnProps = aTnProps;'
      },
      fragment: {
        material: `
  vec4 tnOut = tnParticleColor(vTnUV.x, vTnUV.y, vTnProps.x, vTnProps.y, vTnColor, uMaterial.uSlope);
  tnOut = vec4(tnOut.rgb * uMaterial.uExposure * uMaterial.uOpacity, tnOut.a * uMaterial.uOpacity);
  if (tnOut.a <= 0.0 && max(tnOut.r, max(tnOut.g, tnOut.b)) <= 0.0005) discard;
  tnOutputColor = tnOut;
`
      }
    }
  };
}

// Mirrors web/march.mjs's 3D PIC light-field integrator step for step.
function buildVolumeCode(wg) {
  const samplePlume = wg
    ? (q) => `textureSampleLevel(uMaterialTexture0, uMaterialSampler0, (${q}), 0.0)`
    : (q) => `textureLod(uMaterialTexture0, (${q}), 0.0)`;
  const turb = wg
    ? (f) => `(textureSampleLevel(uMaterialTexture1, uMaterialSampler1, ((${f}) + vec3<f32>(0.5)) / 32.0, 0.0).r - 0.5)`
    : (f) => `(textureLod(uMaterialTexture1, ((${f}) + vec3(0.5)) / 32.0, 0.0).r - 0.5)`;
  const v3 = wg ? 'vec3<f32>' : 'vec3';
  const v4 = wg ? 'vec4<f32>' : 'vec4';
  const fragGrid = wg ? '(input.vTnGrid01 * material.uN)' : '(vTnGrid01 * material.uN)';
  const safe = (axis) => wg
    ? `select(max(abs(tnRay.${axis}), 0.0000001), -max(abs(tnRay.${axis}), 0.0000001), tnRay.${axis} < 0.0)`
    : `(tnRay.${axis} < 0.0 ? -max(abs(tnRay.${axis}), 0.0000001) : max(abs(tnRay.${axis}), 0.0000001))`;

  const T = t => (wg && t === 'float') ? 'f32' : t;
  const L = (type, name, expr) => wg ? `let ${name}: ${T(type)} = ${expr};` : `${T(type)} ${name} = ${expr};`;
  const V = (type, name, expr) => wg ? `var ${name}: ${T(type)} = ${expr};` : `${T(type)} ${name} = ${expr};`;
  const fcast = T('float');
  const body = buildVolumeBody(wg, { samplePlume, turb, v3, v4, fragGrid, safe, L, V, fcast });
  return body.replaceAll('material.', wg ? 'material.' : 'uMaterial.');
}

function buildVolumeBody(wg, { samplePlume, turb, v3, v4, fragGrid, safe, L, V, fcast }) {
  return `
  ${L(v3, 'tnCamO', 'material.uCamGrid')}
  ${L(v3, 'tnDelta', `${fragGrid} - tnCamO`)}
  ${L('float', 'tnDist', 'length(tnDelta)')}
  ${V(v4, 'tnLit', `${v4}(0.0)`)}
  if (tnDist > 0.0001) {
    ${L(v3, 'tnRay', 'tnDelta / tnDist')}
    ${L(v3, 'tnSafe', `${v3}(${safe('x')}, ${safe('y')}, ${safe('z')})`)}
    ${L(v3, 'tnLo', `(${v3}(0.5) - tnCamO) / tnSafe`)}
    ${L(v3, 'tnHi', `(${v3}(material.uN - 0.501) - tnCamO) / tnSafe`)}
    ${L(v3, 'tnA', 'min(tnLo, tnHi)')}
    ${L(v3, 'tnB', 'max(tnLo, tnHi)')}
    ${L(wg ? 'f32' : 'float', 'tnStart', 'max(max(max(tnA.x, tnA.y), tnA.z), 0.0)')}
    ${L(wg ? 'f32' : 'float', 'tnEnd', 'min(min(tnB.x, tnB.y), tnB.z)')}
    if (tnStart < tnEnd) {
      ${L(wg ? 'f32' : 'float', 'tnDs', '0.76')}
      ${V(v3, 'tnQ', 'tnCamO + tnRay * (tnStart + 0.5 * tnDs)')}
      ${V(v4, 'tnAcc', `${v4}(0.0)`)}
      for (${wg ? 'var tnI: i32 = 0' : 'int tnI = 0'}; tnI < 300; ${wg ? 'tnI = tnI + 1' : 'tnI++'}) {
        if (tnStart + (0.5 + ${fcast}(tnI)) * tnDs >= tnEnd || tnAcc.a > 0.996) { break; }
        ${V(v4, 's', samplePlume('(tnQ / material.uN)'))}
        if (s.a > 0.0078) {
          ${L(v3, 'tnPos', '(material.uLower + tnQ * material.uCell) * material.uPattern.x')}
          ${L(v3, 'tnF', `tnPos * 3.7 + ${v3}(material.uPattern.y, -0.73 * material.uPattern.z, -2.25 * material.uPattern.z)`)}
          ${L(wg ? 'f32' : 'float', 'tnM', turb('tnF'))}
          ${L(wg ? 'f32' : 'float', 'tnB2', turb('(tnF.yzx * 2.39 + tnM * 1.27)'))}
          ${L(wg ? 'f32' : 'float', 'tnC2', turb('(tnF.zxy * 5.73 + tnB2 * 0.83)'))}
          ${L(wg ? 'f32' : 'float', 'tnR', '(1.26 * tnM + 1.12 * tnB2 + 0.64 * tnC2) * material.uPattern.w')}
          ${L(v3, 'tnWarp', `${v3}(tnM + tnB2, tnB2 - tnC2, tnC2 + tnM) * material.uPattern.w * 0.19 / (material.uPattern.x * material.uCell)`)}
          s = ${samplePlume('((tnQ + tnWarp) / material.uN)')};
          ${L(wg ? 'f32' : 'float', 'd', 'clamp(0.85 + 1.38 * tnR, 0.0, 2.3)')}
          ${L(wg ? 'f32' : 'float', 'alpha', 'clamp(0.76 * s.a * s.a * d, 0.0, 1.0) * (1.0 - tnAcc.a)')}
          ${L(wg ? 'f32' : 'float', 'heat', 'smoothstep(0.24, 0.66, s.r)')}
          ${L(wg ? 'f32' : 'float', 'l', 'clamp(1.0 + tnR * (0.82 + heat * 0.45), 0.1, 2.35)')}
          ${V(v3, 'v', '4.0 * s.rgb * s.rgb * l')}
          ${L(wg ? 'f32' : 'float', 'gbScale', '1.0 + heat * 0.54 * tnR')}
          v = ${v3}(v.x, v.y * gbScale, v.z * gbScale);
          tnAcc = tnAcc + ${v4}(v, 1.0) * alpha;
        }
        tnQ = tnQ + tnRay * tnDs;
      }
      tnLit = ${v4}(tnAcc.rgb * material.uExposure * material.uOpacity, tnAcc.a * material.uOpacity);
    }
  }
  if (tnLit.a <= 0.0) { discard; }
`;
}

export class TsubuNovaNativeParticleMaterial extends BaseMaterial3D {
  colorSpace = 'linear';
  lit = false;

  constructor(options = {}) {
    const bit = createNativeParticleBit(options.surface);
    super({
      alphaMode: 'blend',
      doubleSided: true,
      fog: false,
      ...options,
      descriptor: { bitsGpu: [bit], bitsGl: [bit], template: nativeTemplate }
    });
    this.colorSpace = 'linear';
    this.lit = false;
    this.data.uExposure = options.exposure ?? 1;
    this.data.uOpacity = options.opacity ?? 1;
    this.data.uSlope = options.slope ?? 1;
    this.alphaMode = 'blend';
    this.state.blend = true;
    this.state.blendMode = 'normal'; // premultiplied: ONE, ONE_MINUS_SRC_ALPHA
    this.state.depthTest = true;
    this.state.depthMask = false;
    this.state.culling = false;
  }

  set opacity(value) {
    this.data.uOpacity = Math.max(0, Math.min(1, value));
  }
}

export class TsubuNovaVolumeMaterial extends BaseMaterial3D {
  colorSpace = 'linear';
  lit = false;

  constructor(options = {}) {
    const bit = {
      name: 'tsubunovaVolumeField3D',
      attributes: { aPosition: 'float32x3' },
      interStage: { vTnGrid01: 'vec3<f32>' },
      textures: [
        { name: 'plume', type: 'texture_3d<f32>' },
        { name: 'detail', type: 'texture_3d<f32>' }
      ],
      bindings: {
        material: {
          uCamGrid: 'vec3<f32>',
          uLower: 'vec3<f32>',
          uPattern: 'vec4<f32>',
          uN: 'f32',
          uCell: 'f32',
          uExposure: 'f32',
          uOpacity: 'f32'
        }
      },
      gpu: {
        vertex: {
          input: 'position = vec4<f32>(input.aPosition, 1.0);',
          end: 'output.vTnGrid01 = vec3<f32>(input.aPosition.x, input.aPosition.z, input.aPosition.y);'
        },
        fragment: {
          material: buildVolumeCode(true) + '\n  tnOutputColor = tnLit;'
        }
      },
      gl: {
        vertex: {
          input: 'position = vec4(aPosition, 1.0);',
          end: 'vTnGrid01 = vec3(aPosition.x, aPosition.z, aPosition.y);'
        },
        fragment: {
          material: buildVolumeCode(false) + '\n  tnOutputColor = tnLit;'
        }
      }
    };
    super({
      alphaMode: 'blend',
      doubleSided: false,
      fog: false,
      ...options,
      descriptor: { bitsGpu: [bit], bitsGl: [bit], template: nativeTemplate },
      textures: { plume: options.plume, detail: options.detail }
    });
    this.colorSpace = 'linear';
    this.lit = false;
    this.alphaMode = 'blend';
    this.state.blend = true;
    this.state.blendMode = 'normal';
    this.state.depthTest = options.depthTest ?? true;
    this.state.depthMask = false;
    this.state.culling = true;
  }

  set opacity(value) {
    this.data.uOpacity = Math.max(0, Math.min(1, value));
  }
}
