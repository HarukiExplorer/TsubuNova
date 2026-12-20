import {compileShader,shaderInputs,shaderTokens} from './shader.mjs';
import {tr} from './i18n.mjs';

// Each scalar declaration is a block and each number or variable is a port.
// Keep the editable source as the single representation in the project file.
export const output='$';
export const patterns=Object.freeze({
  value:'1',sum:'x+y',difference:'x-y',product:'x*y',ratio:'x/2',invert:'1-x',
  absolute:'abs(z)',power:'pow(r,2)',mix:'mix(x,y,t)',limit:'saturate(x)',ramp:'smoothstep(0,1,r)',
  wave:'sin(tau*t)',pulse:'0.5+0.5*cos(tau*t)',bands:'0.5+0.5*cos(a*8-tau*t)',
  halo:'exp(-24*abs(z-0.2*sin(5*a-tau*t)))',rings:'exp(-30*abs(r-0.72))',
  grain:'noise(8*x,8*y)',cloud:'fbm(3*x+t,3*y+z)',falloff:'exp(-5*r*r)'
});
export const examples={
  shader:{
    pulse:`float pulse=0.5+0.5*cos(tau*t);
float belt=exp(-26*abs(z-0.14*sin(6*a-tau*t)));
float intensity=0.05+belt*(0.75+2.5*pulse);
return vec4(red*intensity,green*intensity,blue*intensity,0);`,
    ribbons:`float wave=0.32*sin(3*a+tau*t+3*z);
float strand=abs(z-wave);
float filament=exp(-70*strand);
float veil=0.27*exp(-9*strand);
float spark=1.8*pow(0.5+0.5*cos(9*a-2*tau*t),5);
float energy=0.035+veil+filament*(1.8+spark);
return vec4(red*energy+spark*veil,green*energy,blue*energy+0.5*filament,0);`
  },
  volume:{
    billow:`float curl=fbm(2*x+t,3*y+z);
float smoke=0.35+0.8*curl;
float fire=heat*heat;
return vec4(red*smoke+fire,green*smoke,blue*smoke,smoke);`,
    strata:`float drift=fbm(x*2+t,y*3+z);
float band=0.5+0.5*sin(7*z+4*drift-tau*t);
float k=0.36+1.1*band;
return vec4(red*k,green*k,blue*k+0.14*drift,0.25+0.8*band);`
  },
  rock:{
    veins:`float ridge=abs(fbm(3*x+z,4*y-z)-0.53);
float vein=glow*exp(-90*ridge);
float base=light*0.13;
return vec4(base+red*vein,base+green*vein,base+blue*vein,1);`,
    mineral:`float grain=fbm(13*x+z,18*y-5*z);
float cut=0.5+0.5*sin(12*z+7*grain);
float metal=light*(0.08+0.25*cut);
return vec4(metal*red,metal*green,metal*blue,1);`
  }
};
const names=graph=>new Map(graph.nodes.map(node=>[node.name,node]));
function nextName(taken,id) {
  let n=id;
  for(let i=2;taken.has(n);i++) n=id+i;
  return n;
}
const lex=s=>[...s.matchAll(shaderTokens())].map(m=>m[0]).filter(t=>!/^\s|^\/\//.test(t));
function nodeFor(name,tokens) {
  const parts=[''],inputs=[];
  for(let i=0;i<tokens.length;i++) {
    let t=tokens[i];
    if(t==='-'&&(i===0||['(','+', '-', '*','/',','].includes(tokens[i-1]))&&/^[.\d]/.test(tokens[i+1]))
      t='-'+tokens[++i];
    const numeric=/^-?[.\d]/.test(t);
    if(numeric||/^[a-zA-Z_]/.test(t)&&tokens[i+1]!=='(') {
      inputs.push(numeric?Number(t):t);
      parts.push('');
    } else parts[parts.length-1]+=t;
  }
  return {name,parts,inputs};
}

export function readGraph(source,mode='shader') {
  compileShader(source,mode);
  const tokens=lex(source),nodes=[],taken=new Set([...shaderInputs(mode),...tokens]);
  // Give older locals their own graph name without changing earlier reads.
  const shadow=new Map();
  let cursor=0;
  const read=t=>shadow.get(t)??t;
  while(tokens[cursor]!=='return') {
    if(cursor>=tokens.length) throw Error(tr('nodes.invalid'));
    if(['float','let'].includes(tokens[cursor])) cursor++;
    let name=tokens[cursor++];
    cursor++;
    const end=tokens.indexOf(';',cursor);
    if(end<0) throw Error(tr('nodes.invalid'));
    const args=tokens.slice(cursor,end).map(read);
    if(name==='z'||(name==='facing'&&shaderInputs(mode).includes(name))) {
      const alias=nextName(taken,name==='z'?'localZ':'localFacing');
      shadow.set(name,alias);name=alias;taken.add(alias);
    }
    nodes.push(nodeFor(name,args));
    cursor=end+1;
  }
  // Split only top-level channel commas. Composite outputs get named blocks.
  cursor+=3;
  const inputs=[];
  for(const channel of ['outR','outG','outB','outA']) {
    const start=cursor;
    let depth=0;
    while(cursor<tokens.length) {
      const t=tokens[cursor];
      if(!depth&&[',',')'].includes(t)) break;
      if(t==='(') depth++;
      if(t===')') depth--;
      cursor++;
    }
    const node=nodeFor(nextName(taken,channel),tokens.slice(start,cursor).map(read));
    if(node.inputs.length===1&&node.parts.join('')==='') inputs.push(node.inputs[0]);
    else {nodes.push(node);inputs.push(node.name);taken.add(node.name);}
    cursor++;
  }
  nodes.push({name:output,inputs});
  return {mode,nodes};
}

export function graphOrder(graph) {
  const available=names(graph),seen=new Set(),path=new Set(),sorted=[];
  const globals=new Set(shaderInputs(graph.mode));
  if(available.size!==graph.nodes.length||!available.has(output)) throw Error(tr('nodes.invalid'));
  const visit=node=>{
    if(path.has(node)) throw Error(tr('nodes.cycle'));
    if(seen.has(node)) return;
    path.add(node);
    for(const x of node.inputs) {
      if(typeof x==='number') {
        if(!Number.isFinite(x)||Math.abs(x)>100000||x!==0&&Math.abs(x)<1e-8) throw Error(tr('shader.range'));
      } else if(!globals.has(x)) {
        if(!available.has(x)||x===output) throw Error(tr('nodes.invalid'));
        visit(available.get(x));
      }
    }
    path.delete(node);
    seen.add(node);sorted.push(node);
  };
  // Visit the output first so we can indicate unused blocks in the editor.
  visit(available.get(output));
  const used=new Set(sorted.map(node=>node.name));
  for(const node of graph.nodes) visit(node);
  return {sorted,used};
}

export function formula(node) {
  if(node.name===output) return 'vec4('+node.inputs.join(', ')+')';
  return node.inputs.reduce((s,x,i)=>s+x+node.parts[i+1],node.parts[0]);
}
export function graphSource(graph) {
  const {sorted}=graphOrder(graph);
  const lines=[];
  for(const node of sorted) {
    if(node.name===output) continue;
    lines.push('float '+node.name+' = '+formula(node)+';');
  }
  const end='return '+formula(names(graph).get(output))+';';
  // Compact verbose graphs near the project limit. The compiler remains
  // authoritative for both the graph tab and the source tab.
  let src=[...lines,end].join('\n');
  if(src.length>3072) src=lines.map(row=>row.slice(6).replaceAll(' ','')).join('')+end.replaceAll(', ',',');
  compileShader(src,graph.mode);
  return src;
}
export function connect(graph,target,index,value) {
  const node=names(graph).get(target);
  if(!node||!Number.isInteger(index)||index<0||index>=node.inputs.length) throw Error(tr('nodes.invalid'));
  const before=node.inputs[index];
  node.inputs[index]=value;
  try {graphOrder(graph);}
  catch(e) {node.inputs[index]=before;throw e;}
}
export function addNode(graph,kind) {
  if(!Object.hasOwn(patterns,kind)) throw Error(tr('nodes.invalid'));
  const name=nextName(names(graph),kind==='mix'?'blend':kind);
  graph.nodes.splice(graph.nodes.length-1,0,nodeFor(name,lex(patterns[kind])));
  return name;
}
export function removeNode(graph,name) {
  if(name===output||!names(graph).has(name)) throw Error(tr('nodes.invalid'));
  graph.nodes=graph.nodes.filter(n=>n.name!==name);
  for(const n of graph.nodes) n.inputs=n.inputs.map(x=>x===name?0:x);
}

// Place dependencies to the left of their consumers. Size the rows from
// actual port counts so a shader with many coefficients stays navigable.
export const nodeWidth=164,headHeight=52,portHeight=24;
export const nodeHeight=node=>headHeight+portHeight*node.inputs.length+8;
export function graphLayout(graph) {
  const {sorted}=graphOrder(graph),depth=new Map(),levels=[];
  const lookup=names(graph);
  for(const node of sorted.slice().reverse()) {
    const level=depth.get(node.name)??(node.name===output?0:1);
    (levels[level]??=[]).push(node);
    for(const ref of node.inputs) if(lookup.has(ref))
      depth.set(ref,Math.max(level+1,depth.get(ref)??0));
  }
  const boxes=new Map();
  for(const [i,rows] of levels.entries()) {
    let y=-rows.reduce((sum,n)=>sum+nodeHeight(n)+26,0)/2;
    for(const n of rows) {
      boxes.set(n.name,{x:(levels.length-i-1)*(nodeWidth+72),y});
      y+=nodeHeight(n)+26;
    }
  }
  return boxes;
}
