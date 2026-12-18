// Only committed canonical snapshots belong here. Previews and selection
// changes never touch storage. Keep navigation working when storage is full.
export function createHistory(initial,save,failed) {
  const past=[],future=[];
  let current=initial;
  function publish(text) {
    current=text;
    try {save(text);}
    catch {failed();}
  }
  function move(from,to) {
    if(!from.length) return;
    to.push(current);
    publish(from.pop());
    return JSON.parse(current);
  }
  return {
    get current() {return current;},
    get canUndo() {return past.length>0;},
    get canRedo() {return future.length>0;},
    referencesSample(id) {
      const key=JSON.stringify(id);
      return past.some(text=>text.includes(key))||future.some(text=>text.includes(key));
    },
    previous:()=>past.length?JSON.parse(past.at(-1)):undefined,
    undo:()=>move(past,future),
    redo:()=>move(future,past),
    push(text) {
      if(current===text) return false;
      past.push(current);
      if(past.length>70) past.shift();
      future.length=0;
      publish(text);
      return true;
    }
  };
}
