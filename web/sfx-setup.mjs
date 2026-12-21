import {tr} from './i18n.mjs';
import {stableModels} from './takes.mjs';

const revision='4007b6f2987bcb760626c2b4ae3e3541753984e9';
const text=key=>tr('sfx.'+key);

// Display only. Use fixed choices, never paths, prompts or credentials from the editor.
export function setupCommands(model,platform) {
  if(typeof model!=='string'||!Object.hasOwn(stableModels,model)) throw Error('Unknown audio model');
  const win=platform.startsWith('win');
  const python=win?'.\\.venv\\Scripts\\python.exe':'.venv/bin/python';
  const install='uv pip install --python '+python+' ';
  const gpu=platform.endsWith('-cuda');
  return {
    install:[
      'uv venv --python 3.13 .venv',
      ...(gpu?[install+'torch==2.7.1 torchaudio==2.7.1 --index-url https://download.pytorch.org/whl/cu126']:[]),
      install+'"stable-audio-3 @ git+https://github.com/Stability-AI/stable-audio-3.git@'+revision+'"'
    ].join('\n'),
    login:(win?'.\\.venv\\Scripts\\hf.exe':'.venv/bin/hf')+' auth login',
    cache:`${python} -I -c "import sys; from stable_audio_3 import StableAudioModel; `+
      `StableAudioModel.from_pretrained('${model}'); `+
      `print('TSUBUNOVA_SFX_PYTHON='+chr(34)+sys.executable+chr(34))"`
  };
}

function link(url,title) {
  return `<a href="${url}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`;
}

function command(key) {
  return `<div class="sfx-command"><pre id="sfx-${key}"></pre>
    <button type="button" aria-describedby="sfx-${key}" aria-live="polite">${text('copy')}</button></div>`;
}

async function copy(button,code) {
  const value=code.textContent;
  try {
    await navigator.clipboard.writeText(value);
    if(code.textContent===value) button.textContent=tr('main.copied');
  } catch {
    if(!code.isConnected||code.textContent!==value) return;
    const range=document.createRange();
    range.selectNodeContents(code);
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    button.textContent=text('manualCopy');
  }
}

export function setupGuide(root) {
  const toggle=root.querySelector('#sfx-guide');
  const guide=root.querySelector('#sfx-steps');
  guide.innerHTML=`
    <label for="sfx-platform">${text('platform')}</label>
    <select id="sfx-platform">
      <option value="win">Windows · PowerShell</option>
      <option value="win-cuda">Windows · PowerShell · CUDA 12.6</option>
      <option value="posix">macOS / Linux</option>
      <option value="linux-cuda">Linux · CUDA 12.6</option>
    </select>
    <ol>
      <li><a id="sfx-access" target="_blank" rel="noopener noreferrer"></a>
        <p>${text('modelAccess')}</p></li>
      <li><strong>${text('install')}</strong>
        <p>${text('prerequisites')}</p>
        ${link('https://git-scm.com/downloads','Git')} ·
        ${link('https://docs.astral.sh/uv/getting-started/installation/','uv')} ·
        ${link('https://github.com/Stability-AI/stable-audio-3#installation',text('hardware'))}
        ${command('install')}</li>
      <li><strong>${text('login')}</strong>
        <p>${text('terminal')}</p>${command('login')}</li>
      <li><strong id="sfx-cache-title"></strong>${command('cache')}</li>
      <li><strong>${text('connect')}</strong>
        <p>${text('envFile')}</p><p>${text('restart')}</p></li>
    </ol>
    ${link('https://github.com/HarukiExplorer/tsubunova/blob/main/docs/authoring.md#generate-a-sound',text('more'))}`;
  const platform=guide.querySelector('select'),access=guide.querySelector('#sfx-access');
  platform.value=/^Win/.test(navigator.platform)?'win':'posix';
  toggle.onclick=()=>{
    guide.hidden=!guide.hidden;
    toggle.setAttribute('aria-expanded',String(!guide.hidden));
  };
  for(const button of guide.querySelectorAll('button')) {
    button.onclick=()=>copy(button,button.previousElementSibling);
  }
  return model=>{
    const name=stableModels[model];
    const refresh=()=>{
      for(const [key,value] of Object.entries(setupCommands(model,platform.value))) {
        const code=guide.querySelector('#sfx-'+key);
        code.textContent=value;
        code.nextElementSibling.textContent=text('copy');
      }
    };
    platform.onchange=refresh;
    refresh();
    access.href=model==='medium'
      ?'https://huggingface.co/stabilityai/stable-audio-3-medium'
      :'https://huggingface.co/stabilityai/stable-audio-3-small-sfx';
    access.textContent='Stable Audio 3 '+name+' · Hugging Face ↗';
    guide.querySelector('#sfx-cache-title').textContent=tr('sfx.downloadModel',{model:name});
  };
}
