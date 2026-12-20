import {tr,language} from './i18n.mjs';
import {gameSettings,gameBytes} from './game-sound.mjs';
import {cueSheet} from './score.mjs';
import {soundJob} from './sound.mjs';

export function gameAudioForm() {
  return `<div id="game-sound">
    <label for="game-mix">${tr('gameAudio.title')}</label>
    <select id="game-mix">
      <option value="">${tr('gameAudio.none')}</option>
      <option value="spatial">${tr('gameAudio.spatial')}</option>
      <option value="stereo">${tr('gameAudio.stereo')}</option>
    </select>
    <div id="game-distance" hidden>
      <label>${tr('gameAudio.near')} <input id="game-near" type="number" step="any" min="0.1" max="1000" value="1"></label>
      <label>${tr('gameAudio.far')} <input id="game-far" type="number" step="any" min="0.1" max="1000" value="30"></label>
    </div>
    <div id="game-wav" role="status"></div>
    <label id="game-consent" hidden><input type="checkbox" id="game-rights"> ${tr('gameAudio.consent')}</label>
  </div>`;
}

export function bindGameAudio(p,root=document) {
  const $=id=>root.getElementById('game-'+id);
  const mix=$('mix'),rights=$('rights'),line=$('wav');
  const linked=cueSheet(p).some(c=>c.kind==='sample');
  let hadSound=false;
  function refresh() {
    const mode=mix.value;
    $('retire').hidden=!hadSound||!!mode;
    $('distance').hidden=mode!=='spatial';
    $('consent').hidden=!mode||!linked;
    if(!mode) rights.checked=false;
    const size=gameBytes(p.duration,mode==='spatial'?1:2);
    const mb=(size/1048576).toLocaleString(language(),{maximumFractionDigits:2});
    line.textContent=mode?tr('gameAudio.hookup',{mb}):'';
  }
  mix.onchange=refresh;
  refresh();
  return {
    previous(enabled) {hadSound=enabled;refresh();},
    controls:[...$('sound').querySelectorAll('input,select')],
    async attach(data,signal) {
      const mode=mix.value;
      if(!mode) return;
      data.gameAudio=mode==='spatial'?
        {mode,nearMeters:$('near').valueAsNumber,farMeters:$('far').valueAsNumber}:{mode};
      const {channels}=gameSettings(data.gameAudio);
      if(!linked) return;
      if(!rights.checked) throw Error(tr('gameAudio.permission'));
      // Only the finished, explicitly allowed mix goes to the local ZIP
      // builder. The linked WAV and all of its tags stay in the browser.
      const pcm=await soundJob('game-pcm',p,{count:channels});
      signal.throwIfAborted();
      data.recordingMix={consent:true,pcm};
    }
  };
}
