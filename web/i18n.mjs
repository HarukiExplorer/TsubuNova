import en from './locales/en.mjs';
import ja from './locales/ja.mjs';
import zh from './locales/zh-CN.mjs';
import ko from './locales/ko.mjs';

export const catalogs=Object.freeze({en,ja,'zh-CN':zh,ko});
export const languageKey='tsubunova.language';
export const normalizeLanguage=code=>Object.hasOwn(catalogs,code)?code:'en';

let active='en';
let resolveLanguage=()=>active;
export const language=()=>normalizeLanguage(resolveLanguage()??active);
export function setLanguage(code) {
  active=normalizeLanguage(code);
}
// The HTTP server supplies its own request-scoped language. The CLI, tests and
// MCP server use English by default, independently of the host's locale.
export function useLanguageResolver(resolver) {
  resolveLanguage=resolver;
}
export function tr(key,values={}) {
  const messages=catalogs[language()];
  const template=messages[key]??en[key];
  if(typeof template!=='string') throw Error('Unknown translation key '+key);
  return template.replace(/\{(\w+)\}/g,(token,name)=>Object.hasOwn(values,name)?String(values[name]):token);
}

// Only touch marked interface text. Project names, layer names, shaders and
// typed prompts must never be translated or included in language preferences.
export function translatePage() {
  document.documentElement.lang=language();
  for(const node of document.querySelectorAll('[data-i18n]')) {
    const value=tr(node.dataset.i18n);
    if(node.tagName==='TEXTAREA') node.defaultValue=value;
    else node.textContent=value;
  }
  for(const attr of ['title','aria-label','placeholder','alt']) {
    for(const node of document.querySelectorAll('[data-i18n-'+attr+']')) {
      node.setAttribute(attr,tr(node.getAttribute('data-i18n-'+attr)));
    }
  }
  document.getElementById('language').value=language();
}
