// Wire versions describe what we can read. They do not follow the app's
// release number. Keep key order stable in embedded JSON and stored ZIPs.
const envelope=name=>Object.freeze({format:'tsubunova.'+name,version:1});
export const formats=Object.freeze({
  project:1,
  card:envelope('card'),
  views:envelope('views'),
  replay:envelope('replay'),
  bundle:envelope('bundle'),
  parts:envelope('parts'),
  library:envelope('library'),
  game:'tsubunova.export/1',
  gameSound:envelope('audio'),
  volume:'FLX2',
  live:0x314c4e54,tracked:0x324c4e54,receipt:0x31414e54 // TNL1, TNL2, TNA1
});

export function hasFormat(data,expected) {
  return data?.format===expected.format&&data?.version===expected.version;
}

// Stable game IDs and export manifests first shipped in the 4.x series.
// Later producers may keep emitting this format. Validate every field in
// readBase as well, including the engine, pipeline and exact set of slots.
export function supportsManifest(data) {
  if(data?.format!==formats.game||typeof data.version!=='string') return false;
  const match=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.exec(data.version);
  return !!match&&Number(match[1])>=4;
}
