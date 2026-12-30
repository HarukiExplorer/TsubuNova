// Re-download the pinned npm release tarballs and verify that every file in
// pixi3d/vendor/ (modules and license texts) matches both the registry tarball
// bytes and the fixed SHA-384 digests recorded in pixi3d/vendor-manifest.json.
// Requires network access to https://registry.npmjs.org; CI runs it only on
// explicit invocation (`node scripts/check-pixi3d-vendor.mjs` or npm run check:pixi3d-vendor).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const root=new URL('../',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('pixi3d/vendor-manifest.json',root),'utf8'));

function untar(buffer) {
  const entries=new Map();
  let offset=0,overrideName=null;
  const text=(buf,start,len)=>buf.subarray(start,start+len).toString('utf8').replace(/\0[\s\S]*$/,'');
  while(offset+512<=buffer.length) {
    const header=buffer.subarray(offset,offset+512);
    offset+=512;
    if(header.every(b=>b===0)) break;
    const size=parseInt(text(header,124,136).trim()||'0',8);
    if(!Number.isFinite(size)||size<0) throw Error('Invalid tar header size');
    const body=buffer.subarray(offset,offset+size);
    offset+=Math.ceil(size/512)*512;
    const type=header[156];
    if(type===0x78) { // PAX extended header: "<len> key=value\n"
      const match=body.toString('utf8').match(/(?:^|\n)\d+ path=([^\n]+)\n/);
      if(match) overrideName=match[1];
      continue;
    }
    if(type===0x4c) { // GNU long name
      overrideName=body.toString('utf8').replace(/\0[\s\S]*$/,'');
      continue;
    }
    const override=overrideName;
    overrideName=null;
    const prefix=text(header,345,155);
    const name=override||(prefix?prefix+'/':'')+text(header,0,100);
    if(type===0||type===0x30) entries.set(name,body);
  }
  return entries;
}

const sri=bytes=>'sha384-'+createHash('sha384').update(bytes).digest('base64');
const packages=new Map(manifest.packages.map(entry=>[entry.name+'@'+entry.version,entry]));

const tarballs=new Map();
for(const pkg of packages.values()) {
  const url=new URL(pkg.tarball);
  assert.equal(url.protocol,'https:','Package tarball must use HTTPS');
  assert.equal(url.hostname,'registry.npmjs.org','Package tarball must come from registry.npmjs.org');
  const res=await fetch(url);
  assert.ok(res.ok,`Download failed for ${pkg.name}@${pkg.version}: HTTP ${res.status}`);
  tarballs.set(pkg.name+'@'+pkg.version,untar(gunzipSync(Buffer.from(await res.arrayBuffer()))));
}

for(const file of manifest.files) {
  const key=file.package+'@'+file.version;
  const tar=tarballs.get(key);
  assert.ok(tar,`Missing package entry in manifest for ${key}`);
  const expected=tar.get(file.tarballPath);
  assert.ok(expected,`${file.tarballPath} not found inside ${key} tarball`);
  assert.equal(sri(expected),file.sha384,`Manifest SHA-384 mismatch against ${key} tarball for ${file.tarballPath}`);
  const local=readFileSync(new URL(file.path,root));
  assert.ok(local.equals(expected),`Vendored file ${file.path} differs from ${key} ${file.tarballPath}`);
  assert.equal(sri(local),file.sha384,`Local SHA-384 mismatch for ${file.path}`);
}

console.log(`Verified ${manifest.files.length} vendored files (modules and licenses) against ${packages.size} npm release tarballs.`);
