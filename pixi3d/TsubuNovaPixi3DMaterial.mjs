// Unlit material for TsubuNova's premultiplied offscreen frames.
// Reuses the verified nativeTemplate so premultiplied output and tone-curve
// slots match the working native particle/volume materials on WebGL2 and WebGPU.
import { BaseMaterial3D } from '@pixi/3d';
import { nativeTemplate } from './TsubuNovaNativeMaterials.mjs';

export class TsubuNovaPixi3DMaterial extends BaseMaterial3D {
  constructor(options = {}) {
    const { texture, opacity, ...rest } = options;
    const bit = {
      name: 'tsubunovaPremultQuadFeed',
      textures: [{ name: 'tnFeed', type: 'texture_2d<f32>' }],
      bindings: { material: { uOpacity: 'f32' } },
      gpu: {
        fragment: {
          material: `
  let tnQuadSample = textureSampleLevel(uMaterialTexture0, uMaterialSampler0, input.vUV, 0.0) * material.uOpacity;
  tnOutputColor = vec4<f32>(tnQuadSample.rgb, tnQuadSample.a);
  if (tnQuadSample.a <= 0.0 && max(tnQuadSample.r, max(tnQuadSample.g, tnQuadSample.b)) <= 0.001) { discard; }
`
        }
      },
      gl: {
        fragment: {
          material: `
  vec4 tnQuadSample = textureLod(uMaterialTexture0, vUV, 0.0) * uMaterial.uOpacity;
  tnOutputColor = tnQuadSample;
  if (tnQuadSample.a <= 0.0 && max(tnQuadSample.r, max(tnQuadSample.g, tnQuadSample.b)) <= 0.001) discard;
`
        }
      }
    };
    super({
      alphaMode: 'blend',
      doubleSided: true,
      fog: false,
      ...rest,
      descriptor: { bitsGpu: [bit], bitsGl: [bit], template: nativeTemplate },
      textures: { tnFeed: texture }
    });
    // Offscreen frames are already tone-mapped display premultiplied RGBA.
    this.colorSpace = 'display';
    this.lit = false;
    this._skipsToneCurve = true;
    this.data.uOpacity = opacity ?? 1;
    this.alphaMode = 'blend';
    this.state.blend = true;
    this.state.blendMode = 'normal'; // premultiplied: ONE, ONE_MINUS_SRC_ALPHA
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
