// IDs enter generated C++ and C# as quoted ASCII. Keep the grammar shared
// by the editor, the project schema and the manifest reader.
export const effectPattern='^[a-z][a-z0-9_-]{0,47}$';
const pattern=new RegExp(effectPattern);
export const validEffectId=id=>typeof id==='string'&&pattern.test(id);

export function effectId({effectId,name}) {
  if(effectId!==undefined) return effectId;
  const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  if(slug) return (/^[a-z]/.test(slug)?slug:'fx-'+slug).slice(0,48);
  // Keep non-Latin names usable without storing a new field in legacy files.
  return 'fx-'+shortTag(name);
}

function shortTag(name) {
  let tag=2166136261;
  for(const ch of name) tag=Math.imul(tag^ch.codePointAt(0),16777619);
  return (tag>>>0).toString(16).padStart(8,'0');
}

// Reserve room for "-cinematic" on every tier. Include the entire base key
// in the tag so two long, almost identical IDs retain distinct suffixes.
export function levelId(p,level) {
  const id=effectId(p);
  const base=id.length>38?id.slice(0,29)+'-'+shortTag(id):id;
  return base+'-'+level;
}
