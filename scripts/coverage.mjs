// V8 lists only loaded scripts. Report missing modules separately so an
// untested panel cannot disappear behind an otherwise high line percentage.
import {spawnSync} from 'node:child_process';
import {appendFileSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
mkdirSync('coverage',{recursive:true});
const report='coverage/lcov.info';
const targets=['lib/*.mjs','web/*.mjs','server.mjs','mcp/server.mjs','mcp/preview.mjs'];
const run=spawnSync(process.execPath,[
  '--test','--experimental-test-coverage',...targets.map(path=>'--test-coverage-include='+path),
  '--test-reporter=spec','--test-reporter-destination=stdout',
  '--test-reporter=lcov','--test-reporter-destination='+report,'test/*.test.mjs'
],{stdio:'inherit'});
if(run.error) throw run.error;
if(run.status!==0) process.exit(run.status??1);

const measured=new Set(Array.from(readFileSync(report,'utf8').matchAll(/^SF:(.+)$/gm),
  match=>relative(root,match[1]).replaceAll('\\','/')));
if(!measured.has('web/project.mjs')) throw Error('Missing project coverage in '+report);
const missing=targets.flatMap(path=>{
  if(!path.endsWith('/*.mjs')) return [path];
  const dir=path.split('/')[0];
  return readdirSync(dir).filter(name=>name.endsWith('.mjs')).map(name=>dir+'/'+name);
}).filter(path=>!measured.has(path));
const summary=[
  '### Node test coverage',
  '',
  measured.size+' modules measured. '+missing.length+' absent from the Node report.',
  'Browser tests run separately. An absent module has no Node measurement.',
  '',
  ...missing.map(path=>'- `'+path+'`'),''
].join('\n');
console.log(summary);
writeFileSync('coverage/summary.md',summary);
if(process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
