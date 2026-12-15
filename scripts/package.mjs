import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {zip} from '../lib/export.mjs';
import {checkRelease} from './check-release.mjs';

const {files,version}=checkRelease();
const folder='TsubuNova-'+version;
const bytes=zip([...files].map(([path,body])=>[folder+'/'+path,body]));
const output=new URL('../output/',import.meta.url);
mkdirSync(output,{recursive:true});
const filename=fileURLToPath(new URL(folder+'.zip',output));
writeFileSync(filename,bytes);
console.log(filename,bytes.length,'bytes');
console.log('SHA-256',createHash('sha256').update(bytes).digest('hex'));
