// Optional development check with the current official TypeScript MCP client.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';

const client=new Client({name:'tsubunova-check',version:'2.0.0'});
const transport=new StdioClientTransport({
  command:process.execPath,args:[fileURLToPath(new URL('../mcp/server.mjs',import.meta.url))]
});
try {
  await client.connect(transport);
  const {tools}=await client.listTools();
  assert.equal(tools.length,14);
  const frame=await client.callTool({name:'tsubunova_preview',arguments:{id:'solar-vortex',size:256}});
  assert.equal(frame.content[1].mimeType,'image/png');
  console.log('TsubuNova MCP connected:',tools.map(t=>t.name).join(', '));
  console.log('PNG preview:',frame.structuredContent.size,'px');
} finally {await client.close();}
