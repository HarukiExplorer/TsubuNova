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
  let tag=2166136261;
  for(const ch of name) tag=Math.imul(tag^ch.codePointAt(0),16777619);
  return 'fx-'+(tag>>>0).toString(16).padStart(8,'0');
}
