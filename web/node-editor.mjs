import {tr} from './i18n.mjs';
import {shaderInputs} from './shader.mjs';
import {addNode,connect,examples,formula,graphLayout,graphOrder,graphSource,headHeight,
  nodeHeight,nodeWidth,output,patterns,portHeight,readGraph,removeNode} from './graph.mjs';

export function bindNodes({el,button,mode,source,onEdit}) {
  const editor=document.getElementById('shader-editor'),code=source.parentElement;
  const tabs=el('div','graph-tabs'),panel=el('div','graph-panel');
  const sourceTab=button(tr('nodes.code'),()=>show(false));
  const nodeTab=button(tr('nodes.title'),()=>show(true));
  nodeTab.id='graph-open';sourceTab.id='graph-code';
  tabs.append(sourceTab,nodeTab);
  code.prepend(tabs);source.after(panel);
  function labelled(node,key) {
    node.title=tr(key);node.setAttribute('aria-label',node.title);return node;
  }
  const tool=(key,fn,symbol,text='')=>labelled(button(text,fn,'graph-tool',symbol),key);
  const menu=(key,id)=>{
    const select=labelled(el('select'),key);select.id=id;
    return select;
  };
  const label=name=>name===output?tr('nodes.output'):name;
  const channel=['R','G','B','A'];
  const socket=(name,i)=>label(name)+' · '+(name===output?channel[i]:i+1);
  const status=el('div','graph-message');
  status.setAttribute('role','status');
  const tools=el('div','graph-tools');
  const list=menu('nodes.examples','graph-examples'),kind=menu('nodes.block','graph-kind');
  list.add(new Option(tr('nodes.examples'),''));
  for(const key of Object.keys(examples[mode])) list.add(new Option(tr('nodes.'+key),key));
  for(const key of Object.keys(patterns)) kind.add(new Option(tr('nodes.'+key),key));
  kind.value='product';
  const undo=tool('nodes.undo',()=>travel(back,forward),'undo');
  const redo=tool('nodes.redo',()=>travel(forward,back),'redo');
  const add=tool('nodes.add',insert,'plus'),tidy=tool('nodes.tidy',()=>{boxes=graphLayout(graph);render(true);},'',tr('nodes.tidy'));
  const fitAll=tool('nodes.fit',fit,'',tr('nodes.fit'));
  const zoomIn=tool('nodes.zoomIn',()=>zoomAt(1.22),'','+'),zoomOut=tool('nodes.zoomOut',()=>zoomAt(1/1.22),'','−');
  const scaleText=el('span','graph-scale');
  add.id='graph-add';undo.id='graph-undo';redo.id='graph-redo';
  tools.append(list,kind,add,undo,redo,tidy,zoomOut,scaleText,zoomIn,fitAll);
  const stage=labelled(el('div','graph-stage'),'nodes.canvas'),world=el('div','graph-world');
  stage.tabIndex=0;stage.setAttribute('role','region');
  const svgNS='http://www.w3.org/2000/svg';
  const wires=document.createElementNS(svgNS,'svg');
  wires.setAttribute('aria-hidden','true');
  world.append(wires);stage.append(world);
  const inspector=el('div','graph-inspector');
  panel.append(tools,stage,inspector,status);
  let graph,boxes,selected=output,port=0,link,drag,scale=1,x=0,y=0,lastSource,hover;
  const back=[],forward=[],blocks=new Map();
  const current=name=>graph.nodes.find(n=>n.name===name);
  function message(text=tr('nodes.help'),error=false) {
    status.textContent=text;status.classList.toggle('error',error);
  }
  function show(open) {
    const newSource=open&&lastSource!==source.value;
    if(newSource) {
      try {
        graph=readGraph(source.value,mode);boxes=graphLayout(graph);
        lastSource=source.value;back.length=forward.length=0;
        selected=output;port=0;
      } catch(e) {
        const status=document.getElementById('shader-check');
        status.textContent=e.message;status.className='error';
        source.focus();return;
      }
    }
    panel.hidden=!open;
    source.hidden=open;code.querySelector('label[for=source]').hidden=open;
    editor.classList.toggle('nodes-active',open);
    for(const [tab,state] of [[sourceTab,!open],[nodeTab,open]]) tab.setAttribute('aria-pressed',String(state));
    const clear=document.getElementById('clear-material');
    if(clear) clear.hidden=open;
    if(open) render(newSource);
    else {drag=link=null;}
  }
  function snapshot() {
    return structuredClone({graph,boxes,selected,port,text:source.value});
  }
  function write(text) {
    if(text!==source.value) {source.value=text;onEdit();}
    lastSource=text;
  }
  function restore(state) {
    ({graph,boxes,selected,port}=state);
    write(state.text);
  }
  function travel(stack,other) {
    if(!stack.length) return;
    other.push(snapshot());restore(stack.pop());render(true);
  }
  function change(action,refit=false) {
    const old=snapshot();
    try {
      action();
      const text=graphSource(graph);
      write(text);
    } catch(e) {
      restore(old);render();message(e.message,true);return;
    }
    back.push(old);if(back.length>32) back.shift();
    forward.length=0;
    render(refit);
  }
  list.onchange=()=>{
    if(!list.value) return;
    const src=examples[mode][list.value];list.value='';
    change(()=>{graph=readGraph(src,mode);boxes=graphLayout(graph);selected=output;port=0;},true);
  };
  function insert() {
    change(()=>{
      selected=addNode(graph,kind.value);port=0;
      const left=(stage.clientWidth*.45-x)/scale-nodeWidth/2;
      let top=(stage.clientHeight*.35-y)/scale;
      const h=nodeHeight(current(selected));
      // Place the new block in a free slot and keep it in reach.
      for(let i=0;i<graph.nodes.length;i++) {
        const hit=graph.nodes.find(n=>{
          const p=boxes.get(n.name);
          return p&&Math.abs(p.x-left)<nodeWidth+18&&top<p.y+nodeHeight(n)+14&&p.y<top+h+14;
        });
        if(!hit) break;
        top=boxes.get(hit.name).y+nodeHeight(hit)+18;
      }
      boxes.set(selected,{x:left,y:top});
    });
    focusBlock(selected);
  }
  function highlight() {
    for(const [id,block] of blocks) {
      block.classList.toggle('selected',id===selected);
      block.classList.toggle('linking',id===link);
      for(const input of block.querySelectorAll('[data-in]'))
        input.classList.toggle('selected',id===selected&&Number(input.dataset.in)===port);
    }
    drawWires();
  }
  function select(name,index=0) {
    selected=name;port=index;link=null;
    highlight();inspect();message();
  }
  function applyInput(name,index,value) {
    change(()=>{connect(graph,name,index,value);selected=name;port=index;});
  }
  function inspect() {
    const node=current(selected),value=node.inputs[port];
    const choose=menu('nodes.select','graph-selected');
    for(const n of graph.nodes) choose.add(new Option(label(n.name),n.name));
    choose.value=selected;
    choose.onchange=()=>{select(choose.value);focusBlock(selected);};
    const slot=menu('nodes.port','graph-port');
    node.inputs.forEach((_,i)=>slot.add(new Option(selected===output?channel[i]:'#'+(i+1),String(i))));
    slot.value=String(port);
    slot.onchange=()=>select(selected,Number(slot.value));
    const from=menu('nodes.from','graph-input');
    from.add(new Option(tr('nodes.number'),''));
    for(const name of shaderInputs(mode)) from.add(new Option(name,name));
    for(const n of graph.nodes) if(n.name!==output&&n.name!==selected)
      from.add(new Option('← '+n.name,n.name));
    from.value=typeof value==='number'?'':value;
    from.onchange=()=>applyInput(selected,port,from.value||0);
    const scalar=labelled(el('input'),'nodes.number');
    scalar.type='number';scalar.step='any';scalar.id='graph-value';scalar.min=-100000;scalar.max=100000;
    scalar.disabled=typeof value!=='number';
    if(!scalar.disabled) scalar.value=value;
    scalar.onchange=()=>{
      if(!Number.isFinite(scalar.valueAsNumber)) {scalar.value=value;return;}
      applyInput(selected,port,scalar.valueAsNumber);
    };
    scalar.onkeydown=e=>{if(e.key==='Enter') {e.preventDefault();scalar.blur();}};
    const del=tool('nodes.delete',()=>change(()=>{
      removeNode(graph,selected);boxes.delete(selected);selected=output;port=0;
    }),'trash');
    del.id='graph-remove';del.disabled=selected===output;
    const line=el('code','graph-formula',label(selected)+' = '+formula(node));
    const active=inspector.contains(document.activeElement)?document.activeElement.id:null;
    inspector.replaceChildren(choose,slot,from,scalar,del,line);
    if(active) document.getElementById(active)?.focus({preventScroll:true});
  }

  function place(name) {
    const pos=boxes.get(name);
    blocks.get(name).style.transform='translate('+pos.x+'px,'+pos.y+'px)';
  }
  function render(refit=false) {
    link=drag=hover=null;
    undo.disabled=!back.length;redo.disabled=!forward.length;
    const {used}=graphOrder(graph);
    blocks.clear();world.replaceChildren(wires);
    for(const node of graph.nodes) {
      const id=node.name,isOutput=id===output;
      const block=el('div','graph-block');
      block.classList.toggle('output',isOutput);
      block.classList.toggle('unused',!used.has(id));
      block.dataset.block=id;
      block.style.width=nodeWidth+'px';block.style.height=nodeHeight(node)+'px';
      const header=button(label(id),()=>{if(!moved) select(id);},'port-title');
      header.title=formula(node);
      const head=el('div','block-head');head.style.height=headHeight+'px';
      head.append(header,el('code','',formula(node)));
      block.append(head);
      if(!isOutput) {
        const socketOut=button('●',()=>{
          if(moved) return;
          link=id===link?null:id;
          highlight();message(link?tr('nodes.pick',{name:id}):undefined);
        },'out-port');
        socketOut.dataset.out=id;
        socketOut.title=tr('nodes.link',{name:id});
        socketOut.setAttribute('aria-label',socketOut.title);
        head.append(socketOut);
      }
      node.inputs.forEach((v,i)=>{
        const numeric=typeof v==='number';
        const row=button('',()=>{
          if(moved) return;
          if(link) applyInput(id,i,link);
          else select(id,i);
        },'in-port');
        row.classList.toggle('linked',usedName(v));row.classList.toggle('number',numeric);
        row.dataset.in=i;
        row.style.height=portHeight+'px';
        row.append(el('span','port-dot','●'),el('small','',isOutput?channel[i]:i+1),el('span','port-value',String(v)));
        row.title=socket(id,i)+' ← '+v;
        row.setAttribute('aria-label',row.title);
        block.append(row);
      });
      world.append(block);blocks.set(id,block);place(id);
    }
    function usedName(v) {return boxes.has(v);}
    inspect();highlight();message(used.size===graph.nodes.length?undefined:tr('nodes.unused',{n:graph.nodes.length-used.size}));
    if(refit) fit();else transform();
  }
  function transform() {
    world.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
    scaleText.textContent=Math.round(scale*100)+'%';
  }
  let fitted=false;
  const observer=new ResizeObserver(()=>{
    if(graph&&!panel.hidden&&fitted&&stage.clientWidth) fit();
  });
  observer.observe(stage);
  editor.closest('dialog').addEventListener('close',()=>observer.disconnect(),{once:true});
  function fit() {
    const rows=graph.nodes.map(n=>({...boxes.get(n.name),height:nodeHeight(n)}));
    const minX=Math.min(...rows.map(p=>p.x)),minY=Math.min(...rows.map(p=>p.y));
    const w=Math.max(...rows.map(p=>p.x+nodeWidth))-minX;
    const h=Math.max(...rows.map(p=>p.y+p.height))-minY;
    const W=stage.clientWidth,H=stage.clientHeight;
    if(W<=36||H<=36) return;
    fitted=true;
    scale=Math.min(1,(W-36)/w,(H-36)/h);
    x=(W-w*scale)/2-minX*scale;y=(H-h*scale)/2-minY*scale;
    transform();
  }
  function focusBlock(name) {
    const p=boxes.get(name),h=nodeHeight(current(name));
    fitted=false;scale=Math.max(.8,scale);
    x=stage.clientWidth/2-(p.x+nodeWidth/2)*scale;
    y=stage.clientHeight/2-(p.y+h/2)*scale;
    transform();
  }
  function zoomAt(k,cx=stage.clientWidth/2,cy=stage.clientHeight/2) {
    const s=Math.min(2,Math.max(.06,scale*k));
    fitted=false;
    x=cx-(cx-x)*s/scale;y=cy-(cy-y)*s/scale;scale=s;transform();
  }
  function drawWires() {
    wires.replaceChildren();
    const startOf=id=>{
      const pos=boxes.get(id);
      return [pos.x+nodeWidth,pos.y+18];
    };
    function path([a,b],[c,d],hot) {
      const m=Math.max(38,Math.abs(c-a)*.48);
      const curve=document.createElementNS(svgNS,'path');
      curve.setAttribute('d','M'+a+' '+b+' C'+(a+m)+' '+b+' '+(c-m)+' '+d+' '+c+' '+d);
      if(hot) curve.classList.add('live');
      wires.append(curve);
    }
    for(const node of graph.nodes) {
      const end=boxes.get(node.name);
      node.inputs.forEach((ref,i)=>{
        if(boxes.has(ref)) path(startOf(ref),[end.x,end.y+headHeight+portHeight*(i+.5)],
          selected===ref||selected===node.name&&port===i);
      });
    }
    if(hover&&link) path(startOf(link),hover,true);
  }

  let moved=false;
  function local(e) {
    const r=stage.getBoundingClientRect();
    return [e.clientX-r.left,e.clientY-r.top];
  }
  stage.onwheel=e=>{
    e.preventDefault();
    zoomAt(Math.exp(Math.max(-.36,Math.min(.36,-e.deltaY*.002))),...local(e));
  };
  stage.onpointerdown=e=>{
    if(e.button!==0||drag) return;
    moved=false;
    const item=e.target.closest('.graph-block');
    const id=item?.dataset.block;
    const wire=e.target.closest('[data-out]');
    if(item&&!wire&&!e.target.closest('.block-head')) return;
    drag={pointer:e.pointerId,kind:wire?'wire':item?'move':'pan',id,
      start:local(e),pos:item?{...boxes.get(id)}:{x,y}};
  };
  stage.onpointermove=e=>{
    if(!drag||drag.pointer!==e.pointerId||!(e.buttons&1)) return;
    const [cx,cy]=local(e),dx=cx-drag.start[0],dy=cy-drag.start[1];
    if(!moved&&dx*dx+dy*dy<16) return;
    if(!moved) {
      stage.setPointerCapture(e.pointerId);moved=true;
      if(drag.kind==='wire') {link=drag.id;highlight();}
    }
    const p=drag.pos;
    fitted=false;
    if(drag.kind==='pan') {x=p.x+dx;y=p.y+dy;transform();}
    else if(drag.kind==='move') {
      boxes.set(drag.id,{x:p.x+dx/scale,y:p.y+dy/scale});
      place(drag.id);drawWires();
    } else {hover=[(cx-x)/scale,(cy-y)/scale];drawWires();}
  };
  stage.onpointerup=e=>{
    if(!drag||drag.pointer!==e.pointerId) return;
    const kind=drag.kind;
    drag=hover=null;
    if(kind==='wire'&&moved) {
      const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-in]');
      if(target&&world.contains(target)) applyInput(target.closest('.graph-block').dataset.block,Number(target.dataset.in),link);
      else {link=null;highlight();message();}
    } else if(kind==='pan'&&!moved) {link=null;highlight();message();}
    if(moved) setTimeout(()=>{moved=false;},0);
  };
  const cancel=()=>{drag=hover=link=null;moved=false;highlight();message();};
  stage.onpointercancel=cancel;
  stage.onlostpointercapture=()=>{if(drag) cancel();};
  stage.onpointerleave=()=>{if(drag&&!moved) drag=null;};
  // Keep keyboard focus visible without letting the browser scroll the
  // transformed plane independently of our pointer coordinates.
  stage.addEventListener('focusin',e=>{
    if(e.target===stage||!e.target.matches(':focus-visible')) return;
    const node=e.target.closest('[data-block]');
    if(!node) return;
    if(scale<.65) focusBlock(node.dataset.block);
    const box=e.target.getBoundingClientRect(),bounds=stage.getBoundingClientRect();
    const shift=(a,b)=>a>0?a:b<0?b:0;
    const dx=shift(bounds.left+12-box.left,bounds.right-12-box.right);
    const dy=shift(bounds.top+12-box.top,bounds.bottom-12-box.bottom);
    if(dx||dy) {fitted=false;x+=dx;y+=dy;transform();}
  });
  panel.onkeydown=e=>{
    if(e.key==='Escape'&&link) {e.preventDefault();cancel();return;}
    if(e.target.matches('input,select')) return;
    const key=e.key.toLowerCase();
    if((e.ctrlKey||e.metaKey)&&(key==='z'||key==='y')) {
      e.preventDefault();
      if(key==='y'||e.shiftKey) travel(forward,back);else travel(back,forward);
    } else if(e.target===stage) {
      if(key==='f') fit();
      else if(key==='+'||key==='=') zoomAt(1.22);
      else if(key==='-') zoomAt(1/1.22);
      else if(key.startsWith('arrow')) {
        e.preventDefault();fitted=false;x+=({arrowleft:45,arrowright:-45}[key]??0);
        y+=({arrowup:45,arrowdown:-45}[key]??0);transform();
      }
    }
  };
  show(false);
}
