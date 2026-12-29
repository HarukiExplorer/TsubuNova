// Converts TsubuNova's GLSL optical subset (web/optics.mjs + web/shader.mjs
// injectShaders output) into WGSL for @pixi/3d's WebGPU backend, alongside the
// untouched GLSL for its WebGL2 backend. The source subset is bounded:
// scalar/vec constructors, no nested ternaries, `for(int i=0;...;i++)` loops.
import { optics } from '../web/optics.mjs';
import { injectShaders } from '../web/shader.mjs';

const WGSL_TYPES = { float: 'f32', vec2: 'vec2<f32>', vec3: 'vec3<f32>', vec4: 'vec4<f32>' };

function splitTopLevel(text, separator = ',') {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(p => p.length > 0);
}

function convertTernaries(src) {
  let guard = 0;
  for (;;) {
    const q = src.indexOf('?');
    if (q < 0) break;
    if (++guard > 10000) throw new Error('WGSL ternary conversion exceeded guard');
    // Condition starts after the nearest top-level `(` or `,` before `?`.
    let depth = 0, condStart = 0;
    for (let i = q - 1; i >= 0; i--) {
      const c = src[i];
      if (c === ')' || c === ']') depth++;
      else if (c === '(' || c === '[') {
        if (depth === 0) { condStart = i + 1; break; }
        depth--;
      } else if (c === ',' && depth === 0) { condStart = i + 1; break; }
    }
    // Find `:` at the same paren depth and the end of the false expression.
    let colon = -1, end = src.length;
    depth = 0;
    for (let i = q + 1; i < src.length; i++) {
      const c = src[i];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') {
        if (depth === 0) { end = i; break; }
        depth--;
      } else if (c === ':' && depth === 0 && colon < 0) colon = i;
      else if (c === ',' && depth === 0 && colon >= 0) { end = i; break; }
    }
    if (colon < 0 || end <= colon) throw new Error('Unbalanced ternary expression in optics shader');
    const cond = src.slice(condStart, q).trim();
    const tExpr = src.slice(q + 1, colon).trim();
    const fExpr = src.slice(colon + 1, end).trim();
    if (!cond || !tExpr || !fExpr) throw new Error('Empty ternary branch in optics shader');
    src = src.slice(0, condStart) + `select(${fExpr}, ${tExpr}, ${cond})` + src.slice(end);
  }
  return src;
}

// Wraps brace-less `if (cond) stmt;` and `else stmt;` bodies in `{ ... }` as WGSL requires.
function encloseBraceslessBranches(src) {
  const edits = [];
  const wordRe = /\b(if|else)\b/g;
  const findStmtEnd = (from) => {
    let depth = 0;
    for (let j = from; j < src.length; j++) {
      const c = src[j];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === ';' && depth === 0) return j + 1;
    }
    throw new Error('Unterminated branch statement in WGSL conversion');
  };
  let m;
  while ((m = wordRe.exec(src))) {
    let i = m.index + m[1].length;
    while (i < src.length && /\s/.test(src[i])) i++;
    if (m[1] === 'if') {
      if (src[i] !== '(') continue;
      let depth = 0, endCond = -1;
      for (let j = i; j < src.length; j++) {
        if (src[j] === '(') depth++;
        else if (src[j] === ')') { depth--; if (depth === 0) { endCond = j; break; } }
      }
      if (endCond < 0) continue;
      let bodyStart = endCond + 1;
      while (bodyStart < src.length && /\s/.test(src[bodyStart])) bodyStart++;
      if (src[bodyStart] === '{') { wordRe.lastIndex = bodyStart + 1; continue; }
      const endStmt = findStmtEnd(bodyStart);
      edits.push({ openAt: bodyStart, closeAt: endStmt });
      wordRe.lastIndex = endStmt;
    } else {
      if (src.slice(i, i + 2) === 'if') continue; // `else if` handled at its own `if` token
      if (src[i] === '{') continue;
      const endStmt = findStmtEnd(i);
      edits.push({ openAt: i, closeAt: endStmt });
      wordRe.lastIndex = endStmt;
    }
  }
  edits.sort((a, b) => b.openAt - a.openAt);
  for (const e of edits) {
    src = src.slice(0, e.openAt) + '{' + src.slice(e.openAt, e.closeAt) + '}' + src.slice(e.closeAt);
  }
  return src;
}

export function glslToWgsl(glsl) {
  let s = glsl.replace(/\/\/[^\r\n]*/g, '');

  // Function signatures: `vec4 name(float u, float v) {` -> `fn name(u: f32, v: f32) -> vec4<f32> {`
  s = s.replace(/^[\t ]*(float|vec2|vec3|vec4)\s+(\w+)\s*\(([^)]*)\)\s*\{/gm, (_m, ret, name, params) => {
    const list = splitTopLevel(params).map(p => {
      const match = p.match(/^(float|vec2|vec3|vec4)\s+(\w+)$/);
      if (!match) throw new Error(`Unsupported shader parameter: ${p}`);
      return `${match[2]}: ${WGSL_TYPES[match[1]]}`;
    });
    const renamed = [];
    const localVars = [];
    list.forEach((p, idx) => {
      const sp = p.indexOf(':');
      const pName = p.slice(0, sp).trim();
      renamed.push(`_p${idx}${p.slice(sp)}`);
      localVars.push(`var ${pName}${p.slice(sp)} = _p${idx};`);
    });
    return `fn ${name}(${renamed.join(', ')}) -> ${WGSL_TYPES[ret]} {\n  ${localVars.join(' ')}`;
  });

  // Simple counter loops: `for(int i=0;i<5;i++)` -> WGSL `for(var i: i32 = 0; i<5; i = i + 1)`.
  s = s.replace(/for\s*\(\s*int\s+(\w+)\s*=\s*([^;]+);\s*([^;]+);\s*(\w+)\+\+\s*\)/g,
    (_m, name, init, test) => `for (var ${name}: i32 = ${init}; ${test}; ${name} = ${name} + 1)`);

  // Remaining `float` tokens must all be local variable declarations at statement scope.
  s = s.replace(/\bfloat\s+([^;]+);/g, (_m, decls) => {
    const out = splitTopLevel(decls).map(d => {
      const eq = d.indexOf('=');
      const name = (eq < 0 ? d : d.slice(0, eq)).trim();
      if (!/^\w+$/.test(name)) throw new Error(`Unsupported float declaration: ${d}`);
      return eq < 0 ? `var ${name}: f32 = 0.0;` : `var ${name}: f32 = ${d.slice(eq + 1).trim()};`;
    });
    return out.join(' ');
  });
  if (/\bfloat\b/.test(s)) throw new Error('Unconverted float declaration remained for WGSL');

  s = convertTernaries(s);
  s = encloseBraceslessBranches(s);

  s = s
    .replace(/\bvec4\s*\(/g, 'vec4<f32>(')
    .replace(/\bvec3\s*\(/g, 'vec3<f32>(')
    .replace(/\bvec2\s*\(/g, 'vec2<f32>(')
    .replace(/\batan\s*\(/g, 'atan2(')
    // Leading-dot float literals (`.5`, `-.08`) get an explicit leading zero.
    .replace(/(^|[^\w.])\.(\d)/g, '$10.$2');

  if (/[?]|#version|\bgl_/.test(s)) throw new Error('GLSL-only token remained in WGSL optics shader');
  return s;
}

// Per-fragment evaluation of one expanded simulation quad (the same branch
// layout and formulas as web/webgl-renderer.mjs's fragment shader).
const particleEntryGlsl = `
vec4 tnParticleColor(float u, float v, float energy, float kind, vec3 color, float slope) {
  if (kind >= 8.0) return fxSurface(u, v, kind, energy, color.r, color.g, color.b, slope);
  vec2 q = abs(vec2(u, v));
  float style = mod(kind, 4.0);
  bool streak = kind > 3.5;
  float r = streak ? q.x : length(q);
  float e = exp2(-9.0*r*r);
  if (style > 2.5) e = 1.0 - smoothstep(0.55, 0.95, 1.6*q.x + q.y);
  else if (style > 1.5) e = exp2(-5.0*r*r)*(1.0 - smoothstep(0.65, 1.0, r));
  else if (style > 0.5) e = exp2(-42.0*r*r) + 0.6*exp2(-62.0*min(q.x, q.y))*(1.0 - smoothstep(0.0, 1.0, length(q)));
  else e = e + 0.7*exp2(-55.0*r*r);
  if (streak) e *= (1.0 - q.y)*smoothstep(0.0, 0.055, q.y);
  return vec4(color*e*energy, 0.0);
}
`;

const particleEntryWgsl = `
fn tnParticleColor(u: f32, v: f32, energy: f32, kind: f32, color: vec3<f32>, slope: f32) -> vec4<f32> {
  if (kind >= 8.0) { return fxSurface(u, v, kind, energy, color.x, color.y, color.z, slope); }
  let q = abs(vec2<f32>(u, v));
  let style = kind - floor(kind * 0.25) * 4.0;
  let streak = kind > 3.5;
  let r = select(length(q), q.x, streak);
  var e = exp2(-9.0*r*r);
  if (style > 2.5) { e = 1.0 - smoothstep(0.55, 0.95, 1.6*q.x + q.y); }
  else if (style > 1.5) { e = exp2(-5.0*r*r)*(1.0 - smoothstep(0.65, 1.0, r)); }
  else if (style > 0.5) { e = exp2(-42.0*r*r) + 0.6*exp2(-62.0*min(q.x, q.y))*(1.0 - smoothstep(0.0, 1.0, length(q))); }
  else { e = e + 0.7*exp2(-55.0*r*r); }
  if (streak) { e *= (1.0 - q.y)*smoothstep(0.0, 0.055, q.y); }
  return vec4<f32>(color*e*energy, 0.0);
}
`;

export function buildNativeSurfaceShaders(programs = []) {
  const glslOptics = injectShaders(optics, programs, true);
  return {
    glsl: glslOptics + particleEntryGlsl,
    wgsl: glslToWgsl(glslOptics) + '\n' + particleEntryWgsl
  };
}
