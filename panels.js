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
    return `<div class="todo-item" data-complete="${!!t.completed}" data-drag-type="task" data-drag-id="${id}" data-context-id="${id}" data-context-type="task">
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
    if(p.kind==='kanban')return `<div class="panel-board">${stages.map(([id,name])=>{
      const tasks=rest.filter(t=>(t.completed?'done':t.status||'todo')===id);
      return `<section data-drop-kanban="${id}" data-panel-project="${esc(p.project)}"><strong>${name} <small>${tasks.length}</small></strong>${tasks.map(row).join('')}</section>`;
    }).join('')}</div>`;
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
  function render(s,week,grip){
    const list=layout(s);
    return `<aside class="todo-pane panel-dock" aria-label="Calendar panels">${grip}
      <div class="dock-stack overflow-y-auto" data-panel-scroll="stack">${list.map(p=>{
        const title=p.title||((p.kind==='tasks'&&p.filter&&p.filter!=='all'?filters[p.filter]:kinds[p.kind])||'Tasks');
        const id=esc(p.id),project=s.projects.find(x=>x.id===p.project);
        return `<section class="desk-panel ${p.float?'is-floating':''}" data-panel="${id}" style="--grow:${p.h?0:1};--ph:${p.h?limit(p.h,155,1500)+'px':p.float?'380px':list.length===1?'100%':'320px'};--pw:${limit(p.w||340,210,1500)}px;--px:${limit(p.x,0,10000)}px;--py:${limit(p.y,0,10000)}px">
          <div class="panel-head"><button data-pmove title="Drag to move, or use arrow keys" aria-label="Move ${esc(title)}">${icon('grip-vertical')}</button>
          <strong>${esc(title)}${project?`<small>${esc(project.name)}</small>`:''}</strong>
          ${p.float?`<button data-panel-op="dock" title="Dock panel">${icon('panel-left-close')}</button>`:''}
          <button data-panel-op="edit" aria-label="Configure ${esc(title)}" title="Configure panel">${icon('sliders-horizontal')}</button>
          ${list.length>1?`<button data-panel-op="remove" title="Remove panel" aria-label="Remove ${esc(title)} panel">${icon('x')}</button>`:''}</div>
          <div class="todo-scroll overflow-auto" data-panel-scroll="${id}">${contents(p,s,week)}</div>
          <div data-psize role="separator" tabindex="0" aria-label="Resize ${esc(title)}" title="Drag to resize"></div></section>`;
      }).join('')}</div>
      <div class="dock-foot"><button data-panel-add>${icon('plus')} Add panel</button><button data-desk="filters" title="Calendar and filters">${icon('list-filter')}</button></div></aside>`;
  }
  function configure(id){
    const s=Store.state,p=layout(s).find(x=>x.id===id)||{kind:'tasks',filter:'open'};
    const d=document.createElement('dialog');d.className='desk-dialog panel-dialog';d.setAttribute('aria-label',id?'Configure panel':'Add panel');
    d.innerHTML=`<h2>${id?'Configure panel':'Add panel'}</h2><form>
      <label>Panel type<select name="kind">${options(kinds,p.kind)}</select></label>
      <label>Title (optional)<input name="title" maxlength="48" placeholder="Automatic" value="${esc(p.title)}"></label>
      <label>Show<select name="filter">${options(filters,p.filter)}</select></label>
      <label>Project<select name="project"><option value="">All projects</option>${options(Object.fromEntries(s.projects.map(x=>[x.id,x.name])),p.project)}</select></label>
      <label>Position<select name="position">${options({left:'Left sidebar',floating:'Floating'},p.float?'floating':'left')}</select></label>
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
      if(next.float&&!next.w)next.w=next.kind==='kanban'?610:320;
      if(id)list.splice(list.findIndex(x=>x.id===id),1,next);else list.push(next);
      d.close();document.documentElement.classList.remove('tasks-closed');
      if(innerWidth<768)document.documentElement.classList.add('mobile-panels');
      save(list);
      if(!id)document.querySelector('.dock-stack')?.lastElementChild?.scrollIntoView({block:'nearest'});
    };
    d.showModal();
  }
  document.addEventListener('toggle',e=>{const key=e.target.dataset?.folder;if(key)closed[e.target.open?'delete':'add'](key)},true);
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-panel-add]'))return configure();
    const btn=e.target.closest('[data-panel-op]');
    if(!btn){
      if(!e.target.closest('.panel-dock,[data-desk=tasks],.panel-dialog'))document.documentElement.classList.remove('mobile-panels');
      return;
    }
    const id=btn.closest('[data-panel]').dataset.panel,list=panels();
    if(btn.dataset.panelOp==='edit')return configure(id);
    if(btn.dataset.panelOp==='remove')return save(list.filter(p=>p.id!==id));
    Object.assign(list.find(p=>p.id===id),{float:false,h:null});save(list);
  });
  function target(e){
    const node=e.target.closest('[data-psize],[data-pmove]')?.closest('[data-panel]');
    if(!node)return;
    const list=panels(),i=list.findIndex(p=>p.id===node.dataset.panel);
    return {node,list,i,p:list[i],resize:!!e.target.closest('[data-psize]')};
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')document.documentElement.classList.remove('mobile-panels');
    const t=target(e);if(!t||!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();const {node,list,p,i,resize}=t,step=e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:1;
    if(resize)p.h=limit(node.offsetHeight+step*20,155,1500);
    else list.splice(limit(i+step,0,list.length-1),0,...list.splice(i,1));
    save(list);
    document.querySelectorAll(resize?'[data-psize]':'[data-pmove]')[list.indexOf(p)]?.focus();
  },true);
  document.addEventListener('pointerdown',e=>{
    const t=target(e);if(!t||e.button!==0)return;
    const {node,list,p,i,resize}=t,handle=e.target.closest('[data-pmove],[data-psize]'),dock=node.closest('.panel-dock');
    const r=node.getBoundingClientRect(),box=dock.getBoundingClientRect();
    e.preventDefault();handle.setPointerCapture(e.pointerId);
    let moved=false,over;
    function clear(){over?.classList.remove('drop-above','drop-below');over=null}
    handle.onpointermove=m=>{
      const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
      if(!moved&&Math.hypot(dx,dy)<4)return;
      moved=true;clear();
      if(resize){
        p.h=limit(r.height+dy,155,innerHeight-24);node.style.setProperty('--ph',p.h+'px');
        if(p.float&&innerWidth>=768){p.w=limit(r.width+dx,210,innerWidth-24);node.style.setProperty('--pw',p.w+'px')}
      }else{
        node.classList.add('moving-panel');
        node.style.transform=`translate(${dx}px,${dy}px)`;
        if(m.clientX<=box.right||innerWidth<768){
          over=document.elementFromPoint(m.clientX,m.clientY)?.closest('[data-panel]');
          if(over)over.classList.add(m.clientY<over.getBoundingClientRect().top+over.offsetHeight/2?'drop-above':'drop-below');
        }
      }
    };
    function finish(m){
      handle.onpointermove=handle.onpointerup=handle.onpointercancel=null;
      node.classList.remove('moving-panel');node.style.transform='';
      if(moved&&m.type==='pointerup'){
        if(!resize){
          p.float=innerWidth>=768&&m.clientX>box.right;
          if(p.float){
            p.x=Math.max(0,r.left+m.clientX-e.clientX);p.y=Math.max(0,r.top+m.clientY-e.clientY);
            p.w=p.w||Math.max(245,r.width);p.h=p.h||Math.min(440,r.height);
          }else if(over&&over!==node){
            list.splice(i,1);
            const j=list.findIndex(x=>x.id===over.dataset.panel);
            list.splice(j+Number(over.classList.contains('drop-below')),0,p);
          }
        }
        save(list);
      }
      clear();
    }
    handle.onpointerup=handle.onpointercancel=finish;
  });
  return {render};
})();
