// Only the protected main job runs this file with credentials. Use the same
// service lookup as Wrangler and fail closed if another app owns the name.
import {appendFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

export async function destination({account,token,name,digest},request=fetch) {
  if(!/^[0-9a-f]{32}$/i.test(account??'')||!token?.trim()||token.trim()!==token)
    throw Error('Check CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in cloudflare-demo.');
  if(name!=='tsubunova-demo'||!/^v1-[a-f0-9]{64}$/.test(digest)) throw Error('Unexpected demo build');
  async function lookup(path,allowMissing=false) {
    const response=await request('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/'+path,{
      headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)
    });
    const data=await response.json();
    if(response.ok&&data.success&&data.result) return data.result;
    const code=data.errors?.[0]?.code;
    if(response.status===404&&[10007,10090].includes(code)) {
      if(allowMissing) return null;
      throw Error('Register a workers.dev subdomain in Cloudflare Workers & Pages, then rerun this job.');
    }
    throw Error('Check Cloudflare account and Workers permissions (HTTP '+response.status+
      (Number.isSafeInteger(code)?', code '+code:'')+').');
  }
  const {subdomain}=await lookup('subdomain');
  if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(subdomain??'')) throw Error('Invalid workers.dev subdomain');
  const url='https://'+name+'.'+subdomain+'.workers.dev';
  if(!await lookup('services/'+name,true)) return {url,changed:true};
  // Never forward the account token to a public hostname.
  const response=await request(url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(15000)});
  const marker=response.headers.get('x-tsubunova-demo');
  if(!response.ok||!/^v1-[a-f0-9]{64}$/.test(marker??''))
    throw Error('An existing Worker could not be identified as the TsubuNova demo. Stopping before upload.');
  return {url,changed:marker!==digest};
}

if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url)) {
  const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token,GITHUB_OUTPUT}=process.env;
  const {name}=JSON.parse(readFileSync('wrangler.json','utf8'));
  const digest=readFileSync('public/_headers','utf8').match(/X-TsubuNova-Demo: (\S+)/)?.[1];
  const {url,changed}=await destination({account,token,name,digest});
  if(changed) {
    const cli=fileURLToPath(new URL('node_modules/wrangler/bin/wrangler.js',import.meta.url));
    execFileSync(process.execPath,[cli,'deploy','--config','wrangler.json','--strict'],{stdio:'inherit'});
  } else console.log('The published assets are up to date.');
  appendFileSync(GITHUB_OUTPUT,'url='+url+'\n');
}
