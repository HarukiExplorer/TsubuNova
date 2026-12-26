// The default CodeQL extractor sees only files available before any build
// steps run. Keep one real export's generated C# declarations next to the
// compile test. The other files are linked directly from the engine sources.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {exportPackage} from '../lib/export.mjs';
import {presets} from '../web/presets.mjs';

const {files}=exportPackage([presets[0]],'godot');
const target=new URL('../test/managed/',import.meta.url);
const preview=files.get('TsubuNovaPreview.csproj').toString();
const sdk=preview.match(/Godot\.NET\.Sdk\/(\d+\.\d+\.\d+)/)[1];
const project=readFileSync(new URL('TsubuNova.Managed.csproj',target),'utf8');
for(const name of ['GodotSharp','Godot.SourceGenerators'])
  assert.ok(project.includes('Include="'+name+'" Version="['+sdk+']"'),'Update '+name+' to match the Godot SDK');
assert.ok(project.includes(preview.match(/<TargetFramework>.*<\/TargetFramework>/)[0]),'Match the exported target framework');

mkdirSync(new URL('generated/',target),{recursive:true});
for(const path of ['Framing.cs','addons/tsubunova/TsubuNovaCueMap.cs','addons/tsubunova/TsubuNovaLibrary.cs','addons/tsubunova/TsubuNovaLive.cs']) {
  const name=path.split('/').pop();
  writeFileSync(new URL('generated/'+name,target),files.get(path));
  console.log('Wrote',name);
}
