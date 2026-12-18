import {tr} from '../web/i18n.mjs';
import {spawnSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {userInfo} from 'node:os';
import {generate,listModels,model,normalizeKey,provider,providers,supported} from './ai.mjs';

// Keep existing Windows credentials in place when upgrading an installation.
const currentDir=fileURLToPath(new URL('../.tsubunova/',import.meta.url));
const previousDir=fileURLToPath(new URL('../.flux/',import.meta.url));
const settingsDir=!existsSync(currentDir)&&existsSync(previousDir)?previousDir:currentDir;
const win=process.platform==='win32';
// DPAPI uses the server's Windows account. Keep different users' files separate
// when they open the same installation or start Studio from a different shell.
const account=win?(process.env.USERDOMAIN||'')+'\\'+userInfo().username:'';
export const profileId=createHash('sha256').update(account.toLowerCase()).digest('hex').slice(0,24);
// Only a fixed command is launched. Secrets travel through anonymous pipes,
// never through shell arguments, environment variables, logs, or temporary plaintext files.
function dpapi(input,decrypt) {
  const method=decrypt?'Unprotect':'Protect';
  const script=`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
$out=[System.Security.Cryptography.ProtectedData]::${method}($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Out.Write([Convert]::ToBase64String($out))`;
  const exe=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const r=spawnSync(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
    {input:input.toString('base64'),timeout:8000,windowsHide:true,encoding:'utf8'});
  if(r.status!==0||!r.stdout) throw Error(tr('provider.crypto'));
  return Buffer.from(r.stdout,'base64');
}
function slotsFor({dir,profile,entries,validate,normalize,supported,legacyFiles=false}) {
  const slots=new Map();
  if(profile&&!/^[0-9a-f]{24}$/.test(profile)) throw Error('Invalid profile');
  function checkDir() {
    if(existsSync(dir)&&(!lstatSync(dir).isDirectory()||lstatSync(dir).isSymbolicLink()))
      throw Error(tr('provider.directory'));
  }
  for(const [id,fallback] of entries) {
    const legacy=join(dir,id+'.dpapi');
    const file=profile?join(dir,profile+'-'+id+'.dpapi'):legacy;
    const slot={fallback,current:fallback,locked:false,file,legacyUnavailable:false};
    const path=legacyFiles&&win&&!existsSync(file)?legacy:file;
    if(win&&existsSync(path)) {
      try {
        checkDir();
        const stat=lstatSync(path);
        if(!stat.isFile()||stat.size>8192) throw Error();
        const saved=JSON.parse(dpapi(readFileSync(path),true).toString());
        slot.current={key:normalize(id,saved.key),model:supported(id,saved.model)?saved.model:fallback.model,source:'windows'};
        // A readable 1.2.0 file stays in place. Never overwrite or remove
        // a legacy file belonging to a different Windows user.
        slot.file=path;
      } catch {
        slot.legacyUnavailable=path!==file;
        slot.locked=path===file;
      }
    }
    slots.set(id,slot);
  }
  function resolve(id,key) {
    validate(id);
    const slot=slots.get(id);
    return normalize(id,key||slot.current.key);
  }
  function apply({provider:id,key,model:name,remember=false}) {
    const secret=resolve(id,key),slot=slots.get(id);
    if(!supported(id,name)) throw Error(tr('provider.select'));
    if(typeof remember!=='boolean'||(remember&&!win)) throw Error(tr('provider.windows'));
    const source=!key&&slot.current.source==='env'?'env':remember?'windows':'session';
    checkDir();
    if(source==='windows') {
      const encrypted=dpapi(Buffer.from(JSON.stringify({model:name,key:secret})),false);
      mkdirSync(dir,{recursive:true});
      const tmp=join(dir,randomUUID()+'.tmp');
      writeFileSync(tmp,encrypted,{flag:'wx',mode:0o600});
      try {renameSync(tmp,slot.file);} finally {if(existsSync(tmp)) unlinkSync(tmp);}
    }
    slot.current={key:secret,source,model:name};slot.locked=false;
  }
  function clear({provider:id}) {
    validate(id);
    const slot=slots.get(id);
    checkDir();
    if(win&&existsSync(slot.file)) unlinkSync(slot.file);
    slot.current=slot.fallback;slot.locked=false;
  }
  return {slots,resolve,apply,clear};
}

export function createSettings({env=process.env,dir=settingsDir,send=fetch,profile=dir===settingsDir?profileId:''}={}) {
  const entries=Object.entries(providers).map(([id,p])=>[id,{
    key:env[p.keyEnv]||'',model:model(id,env),source:env[p.keyEnv]?'env':'none'}]);
  const {slots,resolve,apply,clear}=slotsFor({dir,profile,entries,validate:provider,
    normalize:normalizeKey,supported,legacyFiles:true});
  function status() {
    const info={};
    for(const [id,p] of Object.entries(providers)) {
      const {current,locked,legacyUnavailable}=slots.get(id);
      info[id]={name:p.name,model:current.model,source:current.source,connected:!!current.key,locked,
        needsReentry:legacyUnavailable&&!current.key,
        models:[...new Set([...p.models,current.model])]};
    }
    return {connected:info.openai.connected,model:info.openai.model,providers:info,canRemember:win};
  }
  return {
    status,
    apply(input) {apply(input);return status();},
    clear(input) {clear(input);return status();},
    async models({provider:id,key}) {return {models:await listModels(id,resolve(id,key),send)};},
    async run(input,review=null,signal) {
      const id=input.provider??'openai';
      provider(id);
      const {key,model}=slots.get(id).current;
      if(input.model!==undefined&&model!==input.model) throw Error(tr('provider.conflict'));
      return generate(input,key,send,id,model,review,signal);
    }
  };
}

export const soundModel='eleven_text_to_sound_v3';

// The audio credential has its own fixed namespace. It cannot select a
// visual provider, fall back to a chat key or change any visual settings.
export function createSoundSettings({env=process.env,dir=settingsDir,profile=dir===settingsDir?profileId:''}={}) {
  const id='elevenlabs',key=env.ELEVENLABS_API_KEY;
  const entries=[[id,{key:key||'',model:soundModel,source:key?'env':'none'}]];
  function normalize(_,input) {
    const value=typeof input==='string'?input.trim():'';
    if(!value) throw Error(tr('sfx.noKey'));
    if(!/^[!-~]{8,1024}$/.test(value)) throw Error(tr('provider.format'));
    if(/^(sk-|AIza)/.test(value)) throw Error(tr('provider.mismatch'));
    return value;
  }
  const store=slotsFor({dir,profile,entries,normalize,supported:(_,name)=>name===soundModel,
    validate:name=>{if(name!==id) throw Error(tr('provider.service'));}});
  function status() {
    const {current,locked}=store.slots.get(id);
    return {source:current.source,locked,canRemember:win};
  }
  return {
    status,
    key:()=>store.resolve(id),
    apply({key,remember}) {
      store.apply({provider:id,key:normalize(id,key),remember,model:soundModel});
      return status();
    },
    clear() {store.clear({provider:id});return status();}
  };
}
