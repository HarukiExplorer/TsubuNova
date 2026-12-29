// Custom unlit material for TsubuNova's premultiplied-alpha offscreen frames.
// Template structure matches @pixi/3d v0.2.1's default material template, replacing
// only the final output with our sampled premultiplied RGBA so pure additive light
// (RGB > 0, alpha = 0) and volumetric smoke share Pixi's premultiplied 'normal' blend.
import { BaseMaterial3D } from '@pixi/3d';

const tnGpuTemplate = `


{{header}}
{{textureGetters}}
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

  {{vertexStoreAccess}}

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
  var tnColor: vec4<f32> = vec4<f32>(1.0);

  let vMaterialIndex = input.vMaterialIndex;
  {{fragmentStoreAccess}}

  {{fragmentMaterial}}

  finalColor = albedo;

  {{fragmentLighting}}

  finalColor *= inputExposure(global.uExposure, global.uDisplayExposure);

  {{fragmentEnd}}

  outputs.color = tnColor;

  {{fragmentWriteOutputs}}
}
`;

const tnGlFragment = `#version 300 es

{{header}}

{{textureGetters}}

void main() {
  {{declareOutputs}}
  vec3 normal = normalize(vNormal);
  vec3 albedo = vec3(1.0);
  vec3 finalColor;
  float alpha = 1.0;
  vec4 tnColor = vec4(1.0);

  {{storeAccess}}

  {{material}}

  finalColor = albedo;

  {{lighting}}

  finalColor *= inputExposure(uExposure, uDisplayExposure);

  {{end}}

  outputs.color = tnColor;

  {{writeOutputs}}
}`;

const tnGlVertex = `#version 300 es

{{header}}
{{textureGetters}}

void main() {
  vMaterialIndex = 0u;
  vec4 position = vec4(0.0, 0.0, 0.0, 1.0);
  vec3 normal = vec3(0.0, 0.0, 1.0);
  vec3 tangent = vec3(0.0);
  vec2 uv = vec2(0.0);
  mat4 modelMatrix = mat4(1.0);

  {{fetch}}

  {{input}}

  {{storeAccess}}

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

const tnFeedBit = {
  name: 'tsubunovaPremultFeed',
  textures: ['tnFeed'],
  bindings: { material: { uOpacity: 'f32' } },
  gpu: {
    fragment: {
      material: `{ let tnSample = sampleTnFeed(input.vUV) * material.uOpacity; tnColor = vec4<f32>(tnSample.rgb, tnSample.a); }`
    }
  },
  gl: {
    fragment: {
      material: `{ vec4 tnSample = sampleTnFeed(vUV) * material.uOpacity; tnColor = vec4(tnSample.rgb, tnSample.a); }`
    }
  }
};

const tnTemplate = {
  bindGroups: [{ name: 'global', ubo: true }, 'camera', 'pipe', 'batch'],
  gpu: tnGpuTemplate,
  gl: { vertex: tnGlVertex, fragment: tnGlFragment }
};

export class TsubuNovaPixi3DMaterial extends BaseMaterial3D {
  // The offscreen frame is already tone-mapped display output.
  colorSpace = 'display';
  lit = false;
  _skipsToneCurve = true;

  constructor(options = {}) {
    super({
      alphaMode: 'blend',
      doubleSided: true,
      fog: false,
      ...options,
      descriptor: { bitsGpu: [tnFeedBit], bitsGl: [tnFeedBit], template: tnTemplate },
      textures: { tnFeed: options.texture, ...options.textures }
    });
    this.colorSpace = 'display';
    this.lit = false;
    this._skipsToneCurve = true;
    this.data.uOpacity = options.opacity ?? 1;
    this.state.blend = true;
    // Pixi's 'normal' blend on premultiplied sources is ONE, ONE_MINUS_SRC_ALPHA.
    this.state.blendMode = 'normal';
    this.state.depthTest = options.depthTest ?? false;
    this.state.depthMask = false;
    this.state.culling = false;
    this.alphaMode = 'blend';
    this.state.blendMode = 'normal';
    this.state.depthTest = options.depthTest ?? false;
    this.state.depthMask = false;
    this.state.culling = false;
  }

  get opacity() { return this.data.uOpacity; }
  set opacity(value) {
    this.data.uOpacity = Math.max(0, Math.min(1, value));
    this.update();
  }

  _toOptions() {
    return { ...super._toOptions(), texture: this.textures.tnFeed };
  }
}
