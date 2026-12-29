// Optional development check with the current official TypeScript MCP client.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {version} from '../lib/version.mjs';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';

const client=new Client({name:'tsubunova-check',version});
const transport=new StdioClientTransport({
  command:process.execPath,args:[fileURLToPath(new URL('../mcp/server.mjs',import.meta.url))]
});
try {
  await client.connect(transport);
  assert.equal(client.getServerVersion().version,version);
  const {tools}=await client.listTools();
  assert.equal(tools.length,38);
  for(const name of ['tsubunova_replay','tsubunova_impact','tsubunova_showcase',
    'tsubunova_export_movie','tsubunova_generate_sfx','tsubunova_sound_kit','tsubunova_export_pixi3d'])
    assert.ok(tools.some(t=>t.name===name));
  assert.equal(tools.find(t=>t.name==='tsubunova_skill').inputSchema.properties.sample.enum.length,10);
  assert.ok(tools.find(t=>t.name==='tsubunova_capabilities')?.annotations.readOnlyHint);
  const info=await client.callTool({name:'tsubunova_capabilities',arguments:{}});
  assert.equal(info.structuredContent.version,version);
  assert.equal(typeof info.structuredContent.local.movie,'boolean');
  assert.equal(typeof info.structuredContent.local.stableAudio,'boolean');
  assert.ok(info.structuredContent.features.includes('beam'));
  assert.ok(info.structuredContent.features.includes('replay'));
  const exact=await client.callTool({name:'tsubunova_list_parts',arguments:{query:'ion-gate'}});
  assert.equal(exact.structuredContent.parts[0].id,'ion-gate');
  assert.ok(tools.find(t=>t.name==='tsubunova_plan_export')?.annotations.readOnlyHint);
  assert.ok(tools.some(t=>t.name==='tsubunova_clear_export_cache'));
  assert.ok(tools.some(t=>t.name==='tsubunova_export_pack'));
  assert.ok(tools.some(t=>t.name==='tsubunova_detail_levels'));
  assert.ok(tools.some(t=>t.name==='tsubunova_apply_detail'));
  assert.ok(tools.some(t=>t.name==='tsubunova_material'));
  assert.ok(tools.some(t=>t.name==='tsubunova_extract_part'));
  for(const engine of ['ue','unity','godot']) {
    const tool=tools.find(t=>t.name==='tsubunova_export_'+engine);
    assert.equal(tool.inputSchema.properties.allLevels.type,'boolean');
  }
  const frame=await client.callTool({name:'tsubunova_preview',arguments:{id:'solar-vortex',size:256}});
  assert.equal(frame.content[1].mimeType,'image/png');
  console.log('TsubuNova MCP connected:',tools.map(t=>t.name).join(', '));
  console.log('PNG preview:',frame.structuredContent.size,'px');
} finally {await client.close();}
