const DeskPanels=(()=>{
  const kinds={tasks:'Tasks',projects:'Projects',kanban:'Kanban'};
  const filters={all:'All tasks',open:'Incomplete',today:'Today',unscheduled:'Unscheduled',urgent:'High priority',deadlines:'Deadlines',late:'Overdue',done:'Completed'};
  const stages=[['todo','Not started'],['in_progress','In progress'],['review','In review'],['done','Completed']];
  const closed=new Set();
  const layout=s=>s.preferences.calendarPanels?.length?s.preferences.calendarPanels:[{id:'primary',kind:'tasks',filter:'all'}];
  const save=panels=>Store.actions.updatePreferences({calendarPanels:panels});
  const panels=()=>layout(Store.state).map(p=>({...p}));
  const limit=(n,a,b)=>Math.max(a,Math.min(b,Number(n)||a));
  const options=(items,selected)=>Object.entries(items).map(([id,text])=>`<option value="${esc(id)}" ${id===selected?'selected':''}>${esc(text)}</option>`).join('');
  function row(t){
    const id=esc(t.id);
    return `<div class="todo-item" style="${t.color?`box-shadow:inset 3px 0 ${TypesAndContracts.getSoftColorTokens(t.color).hex}`:''}" data-complete="${!!t.completed}" data-drag-type="task" data-drag-id="${id}" data-context-id="${id}" data-context-type="task">
      <input type="checkbox" class="notion-checkbox" ${t.completed?'checked':''} aria-label="${t.completed?'Reopen':'Complete'} ${esc(t.title)}" data-action="toggle-task" data-id="${id}">
      <div role="button" tabindex="0" data-action="open-task" data-id="${id}" title="${esc(t.title)}">${esc(t.title)} ${deadlineBadge(t)}</div>${icon('grip-vertical')}</div>`;
  }
  function contents(p,s,week){
    if(p.kind==='projects')return s.projects.filter(x=>x.status!=='archived').map(x=>{
      const tasks=s.tasks.filter(t=>t.projectId===x.id);
      return `<button class="panel-project" data-action="select-project" data-drop-project="${esc(x.id)}" data-id="${esc(x.id)}">${icon('folder')}<span>${esc(x.name)}</span><small>${tasks.filter(t=>t.completed).length}/${tasks.length}</small></button>`;
    }).join('')||'<p>No active projects</p>';
    const today=CalendarLogic.getTodayISO();
    const matches=t=>({today:CalendarLogic.includesDay(t,today)||t.deadlineDate===today,late:!t.completed&&!!t.deadlineDate&&t.deadlineDate<today,
      unscheduled:!t.dueDate||!t.startTime,deadlines:!!t.deadlineDate,urgent:t.priority==='high',open:!t.completed,done:t.completed})[p.filter]??true;
    let rest=s.tasks.filter(t=>(!p.project||t.projectId===p.project)&&matches(t)&&(p.filter==='done'||!t.completed||window.PLDone?.()!=='hide'));
    if(p.kind==='kanban'){
      const board=p.project&&window.boardPrefs?.(p.project);
      return `<div class="panel-board">${stages.map(([id,name],i)=>{
        const tasks=rest.filter(t=>(t.completed?'done':t.status||'todo')===id);
        const color=board?.colors?.[id];
        const tone=/^#[a-f0-9]{6}$/i.test(color)?color:['#e5e6ea','#ffdfdb','#eaddfa','#d9f6e4'][i];
        const glyph=['circle-dashed','circle-dot','zap','circle-check'][i];
        return `<section data-drop-kanban="${id}" data-panel-project="${esc(p.project)}" style="--lane:${tone}"><div class="lane-title"><h3>${icon(glyph)}${esc(board?.names?.[id]||name)}<b>${tasks.length}</b></h3></div>${tasks.map(row).join('')}</section>`;
      }).join('')}</div>`;
    }
    const groups=[['Unscheduled',t=>!t.dueDate||!t.startTime],['This week',t=>week.some(d=>d.iso===t.dueDate)],['Later',t=>t.dueDate>week[6].iso],['Earlier',()=>true],['Completed',()=>true]];
    if(p.filter==='deadlines'||p.filter==='late')rest=TaskLogic.sortTasks(rest,'deadline');
    const rows=p.filter&&p.filter!=='all'?rest.map(row).join(''):groups.map(([label,test],i)=>{
      const match=t=>i===4?t.completed:!t.completed&&test(t);
      const items=rest.filter(match);rest=rest.filter(t=>!match(t));
      const key=esc(p.id)+':'+i;
      return !items.length?'':`<details data-folder="${key}" ${closed.has(key)?'':'open'}><summary>${icon('chevron-right')}${label}<small>${items.length}</small></summary><div>${items.map(row).join('')}</div></details>`;
    }).join('');
    return (rows||'<p>No matching tasks</p>')+`<button class="todo-new" data-action="open-modal" data-modal="createTask" data-default-project="${esc(p.project)}">${icon('plus')} New task</button>`;
  }
  const sideOf=p=>p.side==='right'?'right':'left';
  const colOf=p=>p.col||'main';
  function render(s,week,side='left'){
    const all=layout(s),mobile=matchMedia('(max-width:767px)').matches;
    const list=all.filter(p=>mobile?side==='left':p.float?side==='left':sideOf(p)===side);
    const columns=new Map(),float=[];
    for(const p of list){
      if(p.float&&!mobile){float.push(p);continue}
      const id=mobile?'main':colOf(p);
      if(!columns.has(id))columns.set(id,[]);
      columns.get(id).push(p);
    }
    const count=new Set(all.filter(p=>!p.float).map(p=>sideOf(p)+':'+colOf(p))).size;
    function panel(p,size){
        const title=p.title||((p.kind==='tasks'&&p.filter&&p.filter!=='all'?filters[p.filter]:kinds[p.kind])||'Tasks');
        const id=esc(p.id),project=s.projects.find(x=>x.id===p.project);
        return `<section class="desk-panel ${p.float?'is-floating':''}" data-panel="${id}" style="--grow:${p.h?0:1};--ph:${p.h?limit(p.h,155,1500)+'px':p.float?'380px':size===1?'100%':'320px'};--pw:${limit(p.w||340,210,1500)}px;--px:${limit(p.x,0,10000)}px;--py:${limit(p.y,0,10000)}px">
          <div class="panel-head"><button data-pmove title="Drag to move, or use arrow keys" aria-label="Move ${esc(title)}">${icon('grip-vertical')}</button>
          <strong>${esc(title)}${project?`<small>${esc(project.name)}</small>`:''}</strong>
          ${p.float?`<button data-panel-op="dock" title="Dock panel">${icon('panel-left-close')}</button>`:''}
          <button data-panel-op="edit" aria-label="Configure ${esc(title)}" title="Configure panel">${icon('sliders-horizontal')}</button>
          ${all.length>1?`<button data-panel-op="remove" title="Remove panel" aria-label="Remove ${esc(title)} panel">${icon('x')}</button>`:''}</div>
          <div class="todo-scroll overflow-auto" data-panel-scroll="${id}">${contents(p,s,week)}</div>
          <div data-psize role="separator" tabindex="0" aria-label="Resize ${esc(title)}" title="Drag to resize"></div></section>`;
    }
    return `<aside class="todo-pane panel-dock dock-${side}" data-side="${side}" aria-label="${side==='right'?'Right':'Left'} calendar panels" style="--dock-count:${Math.max(1,count)}">
      ${[...columns].map(([id,items],index)=>`<div class="dock-column" data-column-id="${esc(id)}" style="--column-width:${limit(items[0].cw||parseInt(document.documentElement?.style?.getPropertyValue('--tasks-width'))||240,170,560)}px">
        <div class="dock-stack overflow-y-auto" data-panel-scroll="${side}-${esc(id)}">${items.map(p=>panel(p,items.length)).join('')}</div>
        <div class="dock-foot"><button data-panel-add>${icon('plus')} Add panel</button>${index===0?`<button data-desk="filters" title="Calendar and filters">${icon('list-filter')}</button>`:''}</div>
        <div data-column-width tabindex="0" role="separator" aria-label="Resize ${side} column ${index+1}" aria-orientation="vertical"></div>
      </div>`).join('')}${float.map(p=>panel(p,1)).join('')}</aside>`;
  }
  function popover(d,anchor){
    d.classList.add('desk-popover');
    d.showModal();
    const r=anchor.getBoundingClientRect();
    function position(){
      const w=d.offsetWidth,h=d.offsetHeight;
      const x=r.left+w+8<=innerWidth?r.left:r.right-w;
      const y=r.bottom+h+10<=innerHeight?r.bottom+5:r.top>=h+10?r.top-h-5:Math.max(8,innerHeight-h-8);
      d.style.left=limit(x,8,innerWidth-w-8)+'px';d.style.top=limit(y,8,innerHeight-h-8)+'px';
    }
    position();
    const observer=new ResizeObserver(position);observer.observe(d);
    window.addEventListener('resize',position);
    d.addEventListener('close',()=>{observer.disconnect();window.removeEventListener('resize',position)},{once:true});
  }
  function configure(id,anchor){
    const s=Store.state,p=layout(s).find(x=>x.id===id)||{kind:'tasks',filter:'open'};
    const side=anchor.closest('[data-side]')?.dataset.side||'left';
    const column=anchor.closest('[data-column-id]')?.dataset.columnId||'main';
    const d=document.createElement('dialog');d.className='desk-dialog panel-dialog';d.setAttribute('aria-label',id?'Configure panel':'Add panel');
    d.innerHTML=`<h2>${id?'Configure panel':'Add panel'}</h2><form>
      <label>Panel type<select name="kind">${options(kinds,p.kind)}</select></label>
      <label>Title (optional)<input name="title" maxlength="48" placeholder="Automatic" value="${esc(p.title)}"></label>
      <label>Show<select name="filter">${options(filters,p.filter)}</select></label>
      <label>Project<select name="project"><option value="">All projects</option>${options(Object.fromEntries(s.projects.map(x=>[x.id,x.name])),p.project)}</select></label>
      <label>Position<select name="position">${options({left:'Left stack','new-left':'New left column',right:'Right stack','new-right':'New right column',floating:'Floating'},p.float?'floating':id?sideOf(p):side)}</select></label>
      <footer><button type="button" data-dismiss>Cancel</button><button>${id?'Save':'Add panel'}</button></footer></form>`;
    document.body.append(d);
    const form=d.querySelector('form'),f=form.elements;
    const change=()=>{for(const name of ['filter','project'])f[name].parentElement.hidden=f.kind.value==='projects'};
    f.kind.onchange=change;change();
    d.querySelector('[data-dismiss]').onclick=()=>d.close();d.onclose=()=>d.remove();
    form.onsubmit=e=>{
      e.preventDefault();
      const data=new FormData(form),list=panels();
      const next={...p,id:id||crypto.randomUUID(),kind:data.get('kind'),title:data.get('title').trim(),filter:data.get('filter'),
        project:f.kind.value==='projects'?'':data.get('project'),float:data.get('position')==='floating',x:p.x??310,y:p.y??95};
      const pos=data.get('position');
      if(!next.float){
        next.side=pos.endsWith('right')?'right':'left';
        const first=list.find(x=>!x.float&&sideOf(x)===next.side);
        next.col=pos.startsWith('new-')?crypto.randomUUID():id&&sideOf(p)===next.side&&!p.float?colOf(p):!id&&next.side===side&&anchor.closest('[data-column-id]')?column:first?colOf(first):'main';
        if(next.col!==p.col||p.float||sideOf(p)!==next.side){delete next.h;next.cw=list.find(x=>colOf(x)===next.col&&sideOf(x)===next.side)?.cw||240}
      }
      if(next.float&&!next.w)next.w=next.kind==='kanban'?610:320;
      if(id)list.splice(list.findIndex(x=>x.id===id),1,next);else list.push(next);
      d.close();document.documentElement.classList.remove('tasks-closed');
      if(innerWidth<768)document.documentElement.classList.add('mobile-panels');
      save(list);
      if(!id)document.querySelector('[data-panel="'+CSS.escape(next.id)+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    popover(d,anchor);
  }
  document.addEventListener('toggle',e=>{const key=e.target.dataset?.folder;if(key)closed[e.target.open?'delete':'add'](key)},true);
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-panel-add]'))return configure(null,e.target.closest('[data-panel-add]'));
    const btn=e.target.closest('[data-panel-op]');
    if(!btn){
      if(!e.target.closest('.panel-dock,[data-desk=tasks],.panel-dialog'))document.documentElement.classList.remove('mobile-panels');
      return;
    }
    const id=btn.closest('[data-panel]').dataset.panel,list=panels();
    if(btn.dataset.panelOp==='edit')return configure(id,btn);
    if(btn.dataset.panelOp==='remove')return save(list.filter(p=>p.id!==id));
    const p=list.find(x=>x.id===id),other=list.find(x=>!x.float&&sideOf(x)===sideOf(p));
    Object.assign(p,{float:false,h:null,col:other?colOf(other):'main',cw:other?.cw||240});save(list);
  });
  function target(e){
    const node=e.target.closest('[data-psize],[data-pmove]')?.closest('[data-panel]');
    if(!node)return;
    const list=panels(),i=list.findIndex(p=>p.id===node.dataset.panel);
    return {node,list,i,p:list[i],resize:!!e.target.closest('[data-psize]')};
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')document.documentElement.classList.remove('mobile-panels');
    if(e.target.matches('[data-column-width]')&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();e.stopPropagation();const col=e.target.parentElement;
      const sign=col.closest('[data-side]').dataset.side==='right'?-1:1;
      sizeColumn(col,col.offsetWidth+(e.key==='ArrowLeft'?-16:16)*sign);return;
    }
    const t=target(e);if(!t||!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();const {node,list,p,i,resize}=t,step=e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:1;
    if(resize)p.h=limit(node.offsetHeight+step*20,155,1500);
    else list.splice(limit(i+step,0,list.length-1),0,...list.splice(i,1));
    save(list);
    document.querySelector('[data-panel="'+CSS.escape(p.id)+'"] '+(resize?'[data-psize]':'[data-pmove]'))?.focus();
  },true);
  function sizeColumn(col,width){
    const side=col.closest('[data-side]').dataset.side,list=panels();
    for(const p of list)if(!p.float&&sideOf(p)===side&&colOf(p)===col.dataset.columnId)p.cw=limit(width,170,560);
    save(list);
  }
  function destination(x,y,node){
    const area=node.closest('[data-calendar-mode]').getBoundingClientRect();
    x=Math.max(area.left,Math.min(x,area.right-1));
    const columns=[...document.querySelectorAll('.dock-column')];
    const mobile=innerWidth<768;
    const column=columns.find(c=>{const r=c.getBoundingClientRect();return x>=r.left&&x<=r.right&&r.width});
    const side=column?.closest('[data-side]').dataset.side||(x<area.left+area.width/2?'left':'right');
    const edge=side==='left'?area.left:area.right;
    if(!mobile&&!column&&Math.abs(x-edge)>54){
      const near=columns.find(c=>{const r=c.getBoundingClientRect();return Math.abs(x-r.right)<23||Math.abs(x-r.left)<23});
      if(!near)return null;
      return destination(x<near.getBoundingClientRect().left?near.getBoundingClientRect().left+2:near.getBoundingClientRect().right-2,y,node);
    }
    const r=column?.getBoundingClientRect()||area;
    const items=column?[...column.querySelectorAll('[data-panel]')].filter(a=>a!==node):[];
    const relative=x-r.left;
    const split=!mobile&&column&&items.length&&Math.min(relative,r.width-relative)<Math.min(32,r.width*.18);
    if(!column||split){
      const before=split?relative<r.width/2:side==='left';
      const width=split?Math.min(100,r.width/2):Math.min(240,area.width*.24);
      return {side,fresh:true,before,adjacent:items[before?0:items.length-1]?.dataset.panel,
        rect:[before?r.left:r.right-width,area.top,width,area.height],label:side==='left'?'Left column':'Right column'};
    }
    const next=items.find(a=>{const b=a.getBoundingClientRect();return y<b.top+b.height/2});
    const target=next||items.at(-1),b=target?.getBoundingClientRect()||r;
    const h=Math.min(b.height/2,140);
    return {side,col:column.dataset.columnId,cw:r.width,adjacent:target?.dataset.panel,before:!!next,
      rect:[r.left,next?b.top:b.bottom-h,r.width,h],label:next?'Dock above':'Dock below'};
  }
  function dock(list,p,zone){
    list.splice(list.indexOf(p),1);
    const at=list.findIndex(x=>x.id===zone.adjacent);
    p.side=zone.side;p.col=zone.fresh?crypto.randomUUID():zone.col;p.cw=zone.cw||240;p.float=false;
    delete p.h;
    list.splice(at<0?list.length:at+(zone.before?0:1),0,p);
  }
  document.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    const splitter=e.target.closest('[data-column-width]');
    if(splitter){
      const col=splitter.parentElement,side=col.closest('[data-side]').dataset.side;
      const width=col.offsetWidth,dir=side==='right'?-1:1;
      e.preventDefault();splitter.setPointerCapture(e.pointerId);
      splitter.onpointermove=m=>col.style.setProperty('--column-width',limit(width+dir*(m.clientX-e.clientX),170,560)+'px');
      splitter.onpointerup=()=>{splitter.onpointermove=null;sizeColumn(col,col.offsetWidth)};
      splitter.onpointercancel=()=>{splitter.onpointermove=null;col.style.setProperty('--column-width',width+'px')};
      return;
    }
    const t=target(e);if(!t)return;
    const {node,list,p,resize}=t,handle=e.target.closest('[data-pmove],[data-psize]');
    const r=node.getBoundingClientRect(),initial=node.style.cssText;
    e.preventDefault();handle.setPointerCapture(e.pointerId);
    let moved=false,preview,chip,zone;
    handle.onpointermove=m=>{
      const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
      if(!moved&&Math.hypot(dx,dy)<4)return;
      moved=true;
      if(resize){
        p.h=limit(r.height+dy,155,innerHeight-24);node.style.setProperty('--ph',p.h+'px');node.style.setProperty('--grow','0');
        if(p.float&&innerWidth>=768){p.w=limit(r.width+dx,210,innerWidth-24);node.style.setProperty('--pw',p.w+'px')}
        return;
      }
      if(!preview){
        preview=document.createElement('div');preview.className='dock-preview';
        chip=document.createElement('div');chip.className='dock-chip';chip.textContent=node.querySelector('strong').textContent;
        document.body.append(preview,chip);node.classList.add('panel-origin');
      }
      chip.style.transform=`translate(${Math.min(innerWidth-chip.offsetWidth-8,m.clientX+12)}px,${m.clientY+10}px)`;
      zone=destination(m.clientX,m.clientY,node);preview.hidden=!zone;
      if(zone){
        const [x,y,w,h]=zone.rect;preview.textContent=zone.label;
        Object.assign(preview.style,{left:x+3+'px',top:y+3+'px',width:w-6+'px',height:h-6+'px'});
      }
    };
    function finish(m){
      handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
      node.classList.remove('panel-origin');preview?.remove();chip?.remove();
      if(!moved||m.type!=='pointerup'){node.style.cssText=initial;return}
      if(!resize){
        if(zone)dock(list,p,zone);
        else{
          p.float=true;p.x=Math.max(0,r.left+m.clientX-e.clientX);p.y=Math.max(0,r.top+m.clientY-e.clientY);
          p.w=p.w||Math.max(p.kind==='kanban'?580:245,r.width);p.h=p.h||Math.min(440,r.height);
        }
      }
      save(list);
    }
    handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=finish;
  });
  matchMedia('(max-width:767px)').addEventListener?.('change',()=>AppShell.renderApp(Store.state));
  return {render,popover};
})();
