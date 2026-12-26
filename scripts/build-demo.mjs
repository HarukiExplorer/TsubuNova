// Build a separate static site from the checked public inventory. No directory
// copy, runtime configuration, Worker script, or filesystem access at runtime.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {appendFileSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {join,posix,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkRelease} from './check-release.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const assets=['tsubunova.wasm','tsubunova-hd.wasm','gas.wgsl','parts.png','materials.png','skills.png','impacts.png','presets.png','mark.svg','foley.wav'];
const projects=['AuroraWeave','EmberCascade','PulseRelay','Stone','AstralBloom','AzureHelix','MoonGarden'];

export async function demoFiles(files) {
  const get=name=>{
    const data=files.get(name);
    if(!data) throw Error('Missing public input '+name);
    return data;
  };
  const outputs=new Map();
  for(const name of assets) outputs.set(name,get('web/'+name));
  for(const name of [...projects.map(id=>id+'.tsubunova.json'),'MoonGarden.views.json'])
    outputs.set('examples/'+name,get('examples/'+name));
  outputs.set('LICENSE.txt',get('LICENSE'));
  outputs.set('SOUND-CREDITS.txt',get('web/SOUND-CREDITS.md'));
  outputs.set('_headers',get('demo/_headers'));
  const html=get('web/index.html').toString()
    .replace(/<!--local-->[\s\S]*?<!--\/local-->/g,'')
    .replace('<title ', '<meta name="description" content="Build 3D effects with particles, smoke and shaders. Save an editable PNG or project file in your browser.">\n<title ')
    .replace('src="/main.mjs"','src="/main.js"');
  outputs.set('index.html',Buffer.from(html));
  // Keep the hosted demo to a single local stylesheet in desktop cascade order.
  const styles=get('web/studio.css').toString().replace(/^@import "\.\/([\w-]+\.css)";$/gm,
    (_,name)=>get('web/'+name).toString());
  if(styles.includes('@import')) throw Error('Unsupported demo stylesheet');
  outputs.set('studio.css',Buffer.concat([Buffer.from(styles),get('demo/demo.css')]));
  const result=await build({
    absWorkingDir:root,
    entryPoints:{main:'web/main.mjs',audio:'web/audio-worker.mjs',movie:'web/movie-worker.mjs',card:'demo/card-worker.mjs'},
    bundle:true,write:false,format:'esm',target:'es2022',outdir:'public',
    define:{'import.meta.webDemo':'true'},minify:true,
    plugins:[{name:'public-modules',setup(builder) {
      builder.onResolve({filter:/.*/},({path,importer})=>{
        const name=posix.join(posix.dirname(importer),path);
        if(!/^(web|demo)\/[\w/-]+\.mjs$/.test(name)) throw Error('Unexpected module '+name);
        return {path:name,namespace:'public'};
      });
      builder.onLoad({filter:/.*/,namespace:'public'},({path})=>({contents:get(path),loader:'js'}));
    }}]
  });
  for(const file of result.outputFiles) {
    const name=relative(join(root,'public'),file.path);
    if(!['main.js','card.js','audio.js','movie.js'].includes(name)) throw Error('Unexpected output '+name);
    if(/showOpenFilePicker|createWritable/.test(file.text)) throw Error('File writer in '+name);
    if(file.text.includes('/api/')) throw Error('Local API dependency in '+name);
    outputs.set(name,Buffer.from(file.contents));
  }
  // The public marker identifies this site and lets documentation-only
  // updates skip deployment. Include policy changes in the fingerprint.
  const hash=createHash('sha256').update(get('demo/wrangler.json'));
  for(const name of [...outputs.keys()].sort()) {
    const data=outputs.get(name);
    hash.update(name+' '+data.length+'\n').update(data);
  }
  const marker='  X-TsubuNova-Demo: v1-'+hash.digest('hex')+'\n';
  outputs.set('_headers',Buffer.concat([outputs.get('_headers'),Buffer.from(marker)]));
  return outputs;
}

export async function buildDemo() {
  const {files}=checkRelease();
  const assets=await demoFiles(files);
  // Never reuse a deploy directory. Old files and local experiments cannot
  // enter a later upload, even when rebuilding from a working checkout.
  const parent=join(root,'.build');
  mkdirSync(parent,{recursive:true});
  const out=mkdtempSync(join(parent,'demo-'));
  mkdirSync(join(out,'public','examples'),{recursive:true});
  writeFileSync(join(out,'wrangler.json'),files.get('demo/wrangler.json'));
  for(const [name,bytes] of assets) writeFileSync(join(out,'public',name),bytes,{flag:'wx'});
  console.log('Built',assets.size,'demo files in',join(out,'public'));
  if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,'directory='+relative(root,out)+'\n');
  return out;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) await buildDemo();
