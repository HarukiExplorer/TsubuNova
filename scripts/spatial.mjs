import {resolveNames,runtimeSource,buildBridge} from './runtime.mjs';
import {readFileSync,writeFileSync} from 'node:fs';

// Core math is the common arithmetic subset of C++ and C#. Only storage,
// vertex emission and scalar intrinsics vary between the two hosts.
export function buildSpatial() {
  buildBridge();
  const src=readFileSync('core/spatial.inc','utf8').replaceAll('\r','');
  const fields={
    V:{pos:2048,prev:2048,velocity:2048,world:2048,grid:5832},
    float:{born:2048,temp:2048,weight:5832,heat:5832,pressure:5832,divergence:5832},
    int:{head:256,next:3072}
  };
  for(const cs of [false,true]) {
    const target=cs?'unity/TsubuNovaSimulation.cs':'unreal/TsubuNova/Source/TsubuNova/Public/TsubuNovaCore.h';
    const animation=readFileSync('core/animation.inc','utf8').trimEnd()
      .replace('CURVE_SIGNATURE', (cs?'public ':'')+'float Curve(int channel,float t,float fallback)'+(cs?'':' const'))
      .replace('TRAVEL_SIGNATURE',cs?'public V Translation(float time)':'Vec Translation(float time) const')
      .replace('TRAVEL_VECTOR',cs?'V':'Vec')
      .replace('ANIMATE_SIGNATURE',cs?'public Layer Animated(ref float time)':'Layer Animated(float& time) const')
      .replace('SELF',cs?'this':'*this').replace('PATH_VALUE',cs?'Path':'static_cast<int>(Path)');
    const args='V center,V axisX,V axisY,V axisZ,V tint,float energy,float style,\n            int profile,float depth,float phase,float spin,bool shader,';
    const pixels=args.replace('bool shader','PIXEL_BUFFER pixels,TextureFlow flow');
    const spike='V basePoint,V rise,V axis,float width,float phase,V tint,float energy,V right,V up,';
    const beam='Layer l,int mode,float clock,float seed,V right,V up,';
    const blade='Layer l,int mode,float clock,V right,V up,BladePath path,float time,';
    let surface=['surface','beam','blade'].map(name=>readFileSync('core/'+name+'.inc','utf8')
      .replaceAll('\r','').trimEnd()).join('\n\n')
      .replaceAll('BladePosition(l,',cs?'BladePosition(ref l,':'BladePosition(l,')
      .replaceAll('BLADE_LAYER',cs?'ref Layer l':'const Layer& l')
      .replaceAll('BladePoint(l,',cs?'BladePoint(ref l,':'BladePoint(l,')
      .replace('BLADE_SIGNATURE',cs?
        'static void BladeMesh('+blade+'Vertex[] vertices,ref int n)':
        'template<class Sink> inline void BladeMesh(const '+blade.replace('Layer l','Layer& l')+'Sink& Emit)')
      .replace('BEAM_SIGNATURE',cs?
        'static void BeamMesh('+beam+'Vertex[] vertices,ref int n)':
        'template<class Sink> inline void BeamMesh(const '+beam.replace('Layer l','Layer& l')+'Sink& Emit)')
      .replaceAll('SURFACE_CONSTANT',cs?'internal const':'constexpr')
      .replaceAll('SURFACE_HELPER',cs?'internal static':'inline')
      .replaceAll('EMPTY_SURFACE',cs?'Array.Clear(vertices,n,padding*4);n+=padding*4;':
        'for(int i=0;i<padding;i++) Emit(Vertex{},Vertex{},Vertex{},Vertex{});')
      .replace('SURFACE_SIGNATURE',cs?
        'static void SurfaceMesh('+args+'float lod,V eye,bool facing,Vertex[] vertices,ref int n)':
        'template<class Sink> inline void SurfaceMesh('+args+'float lod,V eye,bool facing,Sink& Emit)')
      .replace('TEXTURE_SIGNATURE',cs?
        'static void TextureMesh('+pixels+'Vertex[] vertices,ref int n)':
        'template<class Sink> inline void TextureMesh('+pixels+'Sink& Emit)')
      .replaceAll('PIXEL_BUFFER',cs?'byte[]':'const unsigned char*')
      .replace('CRYSTAL_SIGNATURE',cs?
        'static void IceCrystal('+spike+'Vertex[] vertices,ref int n)':
        'template<class Sink> inline void IceCrystal('+spike+'Sink& Emit)')
      .replaceAll('EMIT_CRYSTAL',cs?
        'vertices[n++]=v0;vertices[n++]=v1;vertices[n++]=v2;vertices[n++]=v3;':'Emit(v0,v1,v2,v3);')
      .replaceAll('EMIT_SURFACE',cs?
        'vertices[n++]=a;vertices[n++]=b;vertices[n++]=c;vertices[n++]=d;':'Emit(a,b,c,d);');
    if(cs) surface=surface.replaceAll('MAKE_VERTEX','new Vertex').replaceAll('VECTOR(','new V(');
    else surface=surface.replace(/\bV\b/g,'Vec').replaceAll('static Vertex ','inline Vertex ')
      .replace(/VECTOR\((.*)\);/g,'Vec{$1};')
      .replace(/static (Vec|float) /g,'inline $1 ')
      .replace(/MAKE_VERTEX\((.*)\);/g,'Vertex{$1};');
    const forces=readFileSync('core/forces.inc','utf8').replaceAll('\r','').trimEnd()
      .replace('TRACE_SIGNATURE',cs?'public void Trace(Layer l,float age,float length,V right,V up,float mass,float clock,V[] points)':
        'void Trace(const Layer& l,float age,float length,View camera,float mass,float clock,Vec* points) const')
      .replace(/BASE\(([^)]+)\)/g,cs?'At(l,$1,right,up,mass,clock)':'At(l,$1,camera,mass,clock)')
      .replace('NORMAL_ARGUMENT',cs?'ref V normal':'V& normal')
      .replace('NORMAL_VALUE',cs?'ref normal':'normal')
      .replaceAll('PETAL',cs?'l.Sprite==ShapeId.Petal':'l.Sprite==Shape::Petal')
      .replace(/\bV\b/g,cs?'V':'Vec');
    const vector=cs?'static V XYZ(float x,float y,float z) {return new V(x,y,z);}':
      'static Vec XYZ(float x,float y,float z) {return {x,y,z};}';
    const existing=readFileSync(target,'utf8');
    const updated=runtimeSource(existing,cs).replace(/\/\/ BEGIN GENERATED SURFACES[\s\S]*?\/\/ END GENERATED SURFACES/,
      '// BEGIN GENERATED SURFACES\n'+resolveNames(surface,cs)+'\n    // END GENERATED SURFACES').replace(/\/\/ BEGIN GENERATED ANIMATION[\s\S]*?\/\/ END GENERATED ANIMATION/,
      '// BEGIN GENERATED ANIMATION\n'+resolveNames(animation,cs)+'\n    // END GENERATED ANIMATION')
      .replace(/\/\/ BEGIN GENERATED FORCES[\s\S]*?\/\/ END GENERATED FORCES/,
        '// BEGIN GENERATED FORCES\n        '+vector+'\n'+forces+'\n        // END GENERATED FORCES');
    if(existing!==updated) writeFileSync(target,updated);
    const arrays=Object.entries(fields).flatMap(([type,items])=>Object.entries(items).map(([key,n])=>
      cs?'readonly '+type+'[] '+key+'=new '+type+'['+n+'];':type+' '+key+'['+n+'];')).join('\n');
    const banner='// Generated by scripts/build.mjs from core/spatial.inc.\n';
    const cpp=`#pragma once
#include "TsubuNovaCore.h"
namespace TsubuNova {
struct Spatial {
using V=Vec;
using U32=unsigned;
static V P(float x,float y,float z) {return {x,y,z};}
static Vertex Point(V p,float u,float v,V rgb,float energy,float kind) {return {p,u,v,rgb,energy,kind};}
static float R(U32 id) {return Random(id);}
static float Abs(float v){return v<0.f?-v:v;}
static int Path(Layer l){return static_cast<int>(l.Path);}
static int Mode(Layer l){return static_cast<int>(l.Sprite);}
bool valid=false;
template<class Sink> void Render(Layer l,U32 seed,float time,V right,V up,Sink emit) {
  if(!l.Pose.Active) {Draw(l,seed,time,right,up,emit);return;}
  Draw(l,seed,time,l.Pose.Local(right),l.Pose.Local(up),[&](Vertex a,Vertex b,Vertex c,Vertex d){
    PlaceQuad(l,a,b,c,d);
    emit(a,b,c,d);
  });
}
`;
    const managed=`using System;
using U32=System.UInt32;
namespace TsubuNova {
internal sealed class Spatial {
static V P(float x,float y,float z){return new V(x,y,z);}
static Vertex Point(V p,float u,float v,V rgb,float energy,float kind){return new Vertex(p,u,v,rgb,energy,kind);}
static float R(U32 id){return Simulation.Random(id);}
static float Abs(float v){return Math.Abs(v);}
static float Root(float x){return (float)Math.Sqrt(x);}
static float Sin(float x){return (float)Math.Sin(x);}
static float Cos(float x){return (float)Math.Cos(x);}
static float Clamp01(float x){return Math.Max(0f,Math.Min(1f,x));}
static float Fade(float x){x=Clamp01(x);return x*x*(3f-2f*x);}
static int Path(Layer l){return l.Path;}
static int Mode(Layer l){return l.Sprite;}
bool valid;
Vertex[] output;
int cursor;
void Emit(Vertex a, Vertex b, Vertex c, Vertex d) {
  output[cursor++]=a;output[cursor++]=b;output[cursor++]=c;output[cursor++]=d;
}
public int Render(Layer l,U32 seed,float time,V right,V up,Vertex[] vertices,int offset) {
  output=vertices;cursor=offset;Draw(l,seed,time,right,up);
  output=null;return cursor;
}
`;
    const code=resolveNames(src,cs).replace('ANIMATE_LAYER',cs?'l=l.Animated(ref time);':'l=l.Animated(time);').replace('RENDER_SIGNATURE',cs?
      'void Draw(Layer l,U32 seed,float time,V right,V up)':
      'template<class Sink> void Draw(Layer l,U32 seed,float time,V right,V up,Sink Emit)');
    writeFileSync(cs?'unity/TsubuNovaSpatial.cs':'unreal/TsubuNova/Source/TsubuNova/Public/TsubuNovaSpatial.h',
      banner+(cs?managed:cpp)+arrays+'\n'+code+(cs?'\n}\n}\n':'\n};\n}\n'));
  }
}
