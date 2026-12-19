import {createHistory} from './history.mjs';
import {createDrafts} from './drafts.mjs';
import {recordingChanges,recordingStatus} from './sound.mjs';
import {serializeProject} from './project.mjs';
import {checkEdit} from './editing.mjs';
import {tr} from './i18n.mjs';

export function openDraft(storage,fallback,notice) {
  let project=structuredClone(fallback);
  const drafts=createDrafts(storage);
  try {
    // If navigation timing is unavailable, favor the recoverable tab copy.
    const navigation=performance.getEntriesByType?.('navigation')?.[0];
    project=drafts.load(!navigation||navigation.type==='reload'||navigation.type==='back_forward')??project;
  } catch { notice(tr('main.restore')); }
  return {drafts,project};
}

// Changes are published only on commit. The inspector may mutate the current
// object during preview, so history owns a separate canonical snapshot.
export function bindHistory({$,cards,drafts,storage,current,notice,changed,restore}) {
  const snapshot=()=>serializeProject(current());
  const cardSnapshots=cards.map(serializeProject);
  const revisions=createHistory(snapshot(),drafts.save,()=>notice(tr('main.autosave')));
  function draftStatus() {
    const badge=$('draft-status'),wav=recordingStatus(current());
    badge.dataset.state=drafts.status;
    badge.toggleAttribute('data-missing',wav==='missing');
    badge.textContent=tr('draft.'+drafts.status)+(wav?' · '+tr('draft.'+wav):'');
    badge.title=wav==='missing'?tr('sound.missing'):wav?tr('draft.audio'):tr('draft.hint');
  }
  $('draft-status').onclick=()=>$('projects').click();
  document.addEventListener('tsubunova:language',draftStatus);
  recordingChanges.addEventListener('change',draftStatus);
  window.addEventListener('storage',e=>{
    if(e.key!==storage&&e.key!==null) return;
    drafts.check();draftStatus();
  });
  function historyControls() {
    draftStatus();
    $('undo').disabled=!revisions.canUndo;
    $('redo').disabled=!revisions.canRedo;
    for(const [i,card] of [...$('cards').children].entries())
      card.classList.toggle('active',cardSnapshots[i]===revisions.current);
  }
  function publish(next) {
    if(!revisions.push(next)) return;
    historyControls();changed();
  }
  function apply(previous) {
    if(!previous) return;
    restore(previous);historyControls();
  }
  function record() {
    const previous=JSON.parse(revisions.current);
    try {publish(checkEdit(previous,current()));}
    catch(error) {apply(previous);notice(error.message);}
  }
  $('undo').onclick=()=>apply(revisions.undo());
  $('redo').onclick=()=>apply(revisions.redo());
  historyControls();
  return {revisions,record,publish,snapshot,draftStatus};
}
