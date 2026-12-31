(() => {
const C=CalendarLogic,S=Store.state,H=56;
const load=(k,d)=>{try{return {...d,...JSON.parse(localStorage.getItem(k))}}catch(e){return d}};
const cfg=load('planify_view',{open:'center',sort:'default',order:[],done:'bottom',days:3,color:'item',fill:'soft',density:'comfortable',time:true,label:true,desc:false,project:false,priority:false,hidden:{},width:{}});
const save=()=>{try{localStorage.setItem('planify_view',JSON.stringify(cfg))}catch(e){}};
const render=()=>{AppShell.renderApp(S);decorate()};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const find=(k,id)=>(k==='event'?S.events:S.tasks).find(x=>x.id===id);
const hhmm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const PRI={high:'#D9383A',medium:'#D9730D',low:'#2383E2',none:'#9B9A97'};
const STREAM={work:'#2383E2',focus:'#0F7B6C',personal:'#6940A5'};

function colorOf(k,x){
  const proj=S.projects.find(p=>p.id===x.projectId);
  if(x.customColor)return x.color;
  if(cfg.color==='project')return proj?.color||'#9B9A97';
  if(cfg.color==='priority')return PRI[x.priority||'none'];
  if(cfg.color==='type')return k==='event'?TypesAndContracts.EVENT_STREAMS.find(c=>c.id===x.stream)?.color||STREAM[x.stream]||'#2383E2':'#D9730D';
  return x.color||(k==='event'?'#A96DE4':proj?.color||'#64A9DF');
}
const paint=c=>{const tone=TypesAndContracts.getSoftColorTokens(c);return cfg.fill==='solid'?`background:${c};border-color:${c};color:#fff`:cfg.fill==='outline'?`background:var(--bg-primary);border-color:${c};border-left-width:4px`:`background:${tone.soft};border-color:transparent;color:${tone.ink}`};
const deadlineMarker=x=>`<span class="dd-marker"><b>⚑ Deadline${x.deadlineTime?' · '+esc(x.deadlineTime):''}</b>${esc(x.title)}</span>`;
function body(k,x){
  if(x.deadlineOnly)return deadlineMarker(x);
  const f=t=>C.formatTime(t,S.preferences.timeFormat), proj=S.projects.find(p=>p.id===x.projectId);
  const bits=[cfg.time&&x.startTime&&!x.allDay&&f(x.startTime),cfg.label&&k==='event'&&(x.badgeLabel==='Focus'?'Time block':x.badgeLabel),cfg.project&&proj?.name,cfg.priority&&x.priority!=='none'&&x.priority].filter(Boolean);
  const check=k==='task'?`<input type="checkbox" class="notion-checkbox !w-3 !h-3 mr-1" ${x.completed?'checked':''} data-action="toggle-task" data-id="${x.id}">`:'';
  return `<div class="plan-heading font-semibold leading-tight ${x.completed?'line-through opacity-60':''}">${check}<span>${esc(x.title)} ${deadlineBadge(x)}</span></div>`+
    (bits.length?`<div class="opacity-75 text-[10px]">${esc(bits.join(' · '))}</div>`:'')+(cfg.desc&&x.description?`<div class="opacity-75 text-[10px]">${esc(x.description)}</div>`:'');
}
const attrs=(k,x)=>`${x.deadlineOnly?'data-deadline-only="true"':''} data-complete="${!!x.completed}" role="button" tabindex="0" draggable="false" ${x.deadlineOnly?'':'data-drag-type="'+k+'" data-drag-id="'+x.id+'"'} data-context-type="${k}" data-context-id="${x.id}" data-action="open-${k}" data-id="${x.id}"`;
const pad=()=>cfg.density==='compact'?'px-1 py-0':'px-2 py-1';

/* Time grid for week and day, with overlapping items side by side */
window.PLGrid=(state,days,today,events,tasks)=>{
  const cols=`grid-template-columns:52px repeat(${days.length},minmax(${days.length>1?82:160}px,1fr))`;
  const of=iso=>[...events.filter(e=>C.includesDay(e,iso)).map(x=>['event',x]),...tasks.filter(t=>C.includesDay(t,iso)).map(x=>['task',x])];
  const head=days.map(d=>{
    const dt=C.parseISODate(d.iso);
    const entries=of(d.iso).filter(([k,x])=>x.allDay||!x.startTime);
    return `<div class="day-head"><button data-action="cal-select-day" data-date="${d.iso}" data-drop-date="${d.iso}" class="w-full text-xs ${d.iso===today?'font-bold text-notion-accent':''}">${dt.toLocaleDateString('en',{weekday:'short'})+' '+String(dt.getDate()).padStart(2,'0')}</button>
      <div class="day-lane" data-drop-date="${d.iso}" data-allday>
        ${entries.map(([k,x])=>`<div ${attrs(k,x)} class="day-chip" style="${paint(colorOf(k,x))}">${body(k,x)}</div>`).join('')}
        <button class="day-add" data-action="open-modal" data-modal="createEvent" data-create-allday data-default-date="${d.iso}" aria-label="Add all-day event on ${d.iso}">+</button>
      </div></div>`
  }).join('');
  const columns=days.map(d=>{
    const list=of(d.iso).filter(([k,x])=>!x.allDay&&x.startTime).map(([k,x])=>{
      const spans=k==='event'&&x.endDate>x.date;const s=spans&&d.iso>x.date?0:C.timeToMinutes(x.startTime);let e=k==='event'&&x.endTime?C.timeToMinutes(x.endTime):s+(+x.durationMinutes||30);
      return {k,x,s,e:spans&&d.iso<x.endDate?1440:Math.max(e,s+15)}}).sort((a,b)=>a.s-b.s);
    let group=[],ends=[],max=0;const flush=()=>{group.forEach(i=>i.n=ends.length);group=[];ends=[]};
    list.forEach(i=>{if(i.s>=max)flush();let c=ends.findIndex(v=>v<=i.s);if(c<0)c=ends.length;ends[c]=i.e;i.c=c;group.push(i);max=Math.max(max,i.e)});flush();
    const slots=Array.from({length:48},(_,i)=>`<div data-drop-date="${d.iso}" data-drop-time="${hhmm(i*30)}" style="height:${H/2}px" class="${i%2?'border-b border-notion-border/60':''}"></div>`).join('');
    const now=new Date(),line=d.iso===today?`<div style="position:absolute;left:0;right:0;top:${(now.getHours()*60+now.getMinutes())/60*H}px;border-top:2px solid #D9383A;z-index:15;pointer-events:none"></div>`:'';
    return `<div class="relative border-l border-notion-border">${slots}${line}${list.map(i=>`<div ${attrs(i.k,i.x)} data-s="${i.s}" data-e="${i.e}" ${i.k==='task'?`title="${esc(i.x.title)}"`:''} class="x-block ${i.e-i.s<=35?'brief':''} absolute rounded-md border text-[11px] overflow-hidden cursor-pointer ${pad()}" style="top:${i.s/60*H}px;height:${Math.max(18,(i.e-i.s)/60*H-2)}px;left:${i.c/i.n*100}%;width:calc(${100/i.n}% - 3px);z-index:10;${paint(colorOf(i.k,i.x))}">${body(i.k,i.x)}${i.k!=='event'||d.iso===i.x.date?'<div class="x-rz" data-edge="s" style="top:0"></div>':''}${i.k!=='event'||d.iso===(i.x.endDate||i.x.date)?'<div class="x-rz" data-edge="e" style="bottom:0"></div>':''}</div>`).join('')}</div>`}).join('');
  const hours=Array.from({length:24},(_,i)=>`<div style="height:${H}px" class="text-[10px] text-right pr-1 text-notion-muted">${C.formatTime(hhmm(i*60),state.preferences.timeFormat)}</div>`).join('');
  return `<div id="x-scroll" class="h-full overflow-auto"><div style="min-width:${52+days.length*82}px;width:100%"><div class="grid sticky top-0 bg-notion-bg border-b border-notion-border" style="${cols};z-index:20"><div class="all-day">All day</div>${head}</div><div class="grid" style="${cols}"><div>${hours}</div>${columns}</div></div></div>`;
};

/* N days and two weeks */
window.PLDays=cfg.days;window.PLDone=()=>cfg.done;
window.PLShow=t=>!t.completed||cfg.done!=='hide';
const span=(mode,a,state)=>{const first=mode!=='ndays'?C.getWeekDays(a,state.preferences.weekStartsOn)[0].iso:a;return Array.from({length:mode==='ndays'?cfg.days:parseInt(mode)*7},(_,i)=>({iso:C.addDays(first,i)}))};
window.PLTitle=(mode,a,state)=>{const d=span(mode,a,state),f=i=>C.parseISODate(i).toLocaleDateString('en',{month:'short',day:'numeric'});return f(d[0].iso)+' – '+f(d[d.length-1].iso)};
window.PLMonth=(state,anchor,today,events,tasks)=>{
 const {headers,cells}=C.getMonthGrid(anchor,state.preferences.weekStartsOn);
 const dates=new Map(cells.map(d=>[d.iso,[]]));
 for(const [day,list] of dates){
   for(const e of events)if(C.includesDay(e,day))list.push(['event',e]);
   for(const t of tasks)if(PLShow(t)&&C.includesDay(t,day))list.push(['task',t]);
 }
 for(const list of dates.values())list.sort(([,a],[,b])=>Number(!!b.allDay)-Number(!!a.allDay)||(a.startTime||'99').localeCompare(b.startTime||'99'));
 const dateText=iso=>C.parseISODate(iso).toLocaleDateString('en',{weekday:'long',month:'long',day:'numeric'});
 const row=([k,x],full=false)=>{
  const time=t=>C.formatTime(t,state.preferences.timeFormat);
  if(x.deadlineOnly)return `<div class="month-entry" ${attrs(k,x)}>${deadlineMarker(x)}</div>`;
  const when=x.allDay?'All day':x.startTime?time(x.startTime)+(full&&x.endTime?' – '+time(x.endTime):''):'Anytime';
  return `<div class="month-entry" ${attrs(k,x)} style="${paint(colorOf(k,x))}">
    ${k==='task'?`<input class="notion-checkbox" type="checkbox" aria-label="Toggle ${esc(x.title)}" data-action="toggle-task" data-id="${x.id}" ${x.completed?'checked':''}>`:''}
    <span>${esc(x.title)} ${deadlineBadge(x)}</span><small>${when}</small>${full&&k==='event'?durationGrip(x):''}</div>`;
 };
 if(!cells[35].isCurrentMonth)cells.splice(35);
 return `<div class="month-shell"><div class="month-grid">
 ${headers.map(h=>`<b>${h}</b>`).join('')}
 ${cells.map(({iso,dayNumber,isCurrentMonth})=>{
  const list=dates.get(iso);
  return `<div class="month-cell ${isCurrentMonth?'':'outside'}" data-drop-date="${iso}">
   <button class="month-date" data-action="cal-pick-anchor" data-date="${iso}" aria-label="${dateText(iso)}, ${list.length} items" aria-pressed="${iso===anchor}" ${iso===today?'aria-current="date"':''}><span>${dayNumber}</span>
   <i>${list.slice(0,3).map(([k,x])=>`<em style="background:${colorOf(k,x)};opacity:${x.completed?.42:1}"></em>`).join('')}${list.length>3?`+${list.length-3}`:''}</i></button>
   <div class="month-stack"><button data-action="cal-select-day" data-date="${iso}" ${iso===today?'aria-current="date"':''}>${dayNumber}</button>
   <button class="cell-add" aria-label="New event" data-action="open-modal" data-modal="createEvent" data-default-date="${iso}">+</button>
   ${list.slice(0,3).map(x=>row(x)).join('')}
   ${list.length>3?`<button class="cell-more" data-action="cal-select-day" data-date="${iso}">+${list.length-3} more</button>`:''}</div>
  </div>`
 }).join('')}</div>
 <section class="month-detail" data-drop-date="${anchor}"><div><button data-action="cal-select-day" data-date="${anchor}">${dateText(anchor)}</button><button data-action="open-modal" data-modal="createEvent" data-default-date="${anchor}" aria-label="Add event">+</button></div>
 ${dates.get(anchor).map(x=>row(x,true)).join('')||'<p>No events or tasks</p>'}</section></div>`
};
window.PLRange=(state,mode,a,today,events,tasks)=>{
  const days=span(mode,a,state);if(mode==='ndays')return PLGrid(state,days,today,events,tasks);
  return `<div class="range-days h-full overflow-auto"><div class="grid" style="grid-template-columns:repeat(7,minmax(100px,1fr));grid-auto-rows:max-content;min-height:100%">${days.map(d=>{
    const items=[...events.filter(e=>C.includesDay(e,d.iso)).map(x=>['event',x]),...tasks.filter(t=>C.includesDay(t,d.iso)).map(x=>['task',x])].sort((p,q)=>Number(!!q[1].allDay)-Number(!!p[1].allDay)||(p[1].startTime||'').localeCompare(q[1].startTime||''));
    return `<div data-drop-date="${d.iso}" class="border-r border-b border-notion-border p-1 space-y-1"><button data-action="cal-select-day" data-date="${d.iso}" class="text-xs ${d.iso===today?'font-bold text-notion-accent':'text-notion-muted'}">${C.parseISODate(d.iso).toLocaleDateString('en',{weekday:'short',day:'numeric'})}</button>${items.map(([k,x])=>`<div ${attrs(k,x)} class="rounded border text-[11px] cursor-pointer ${pad()}" style="${paint(colorOf(k,x))}">${body(k,x)}${k==='event'?durationGrip(x):''}</div>`).join('')}</div>`}).join('')}</div></div>`;
};

/* Resize events and tasks from either edge, 15-minute steps */
let rz=null,block=false,scroll=7*H;
document.addEventListener('pointerdown',e=>{
  const h=e.target.closest('.x-rz,.card-duration');if(!h||rz||e.button!==0)return;e.preventDefault();e.stopPropagation();
  h.setPointerCapture(e.pointerId);
  const el=h.parentElement,card=h.classList.contains('card-duration');
  const event=card?find('event',el.dataset.id):null;
  if(card&&!event)return;
  el.draggable=false;rz={card,el,pid:e.pointerId,original:el.style.cssText,edge:h.dataset.edge||'e',y:e.clientY,s:card?C.timeToMinutes(event.startTime):+el.dataset.s,e:card?C.timeToMinutes(event.endTime):+el.dataset.e};rz.ns=rz.s;rz.ne=rz.e;
},true);
document.addEventListener('pointermove',e=>{
  if(!rz||rz.pid!==e.pointerId)return;const d=Math.round((e.clientY-rz.y)/H*4)*15;
  if(rz.edge==='s')rz.ns=Math.max(0,Math.min(rz.s+d,rz.e-15));else rz.ne=Math.min(1439,Math.max(rz.e+d,rz.card?0:rz.s+15));
  if(rz.card){const evt=find('event',rz.el.dataset.id);if(!evt.endDate||evt.date===evt.endDate)rz.ne=Math.max(rz.ne,Math.min(1439,rz.s+15))}
  if(!rz.card){rz.el.style.top=rz.ns/60*H+'px';rz.el.style.height=(rz.ne-rz.ns)/60*H-2+'px'}rz.el.title=hhmm(rz.ns)+' – '+hhmm(rz.ne);
  let tip=document.getElementById('resize-tip');
  if(!tip){tip=document.createElement('output');tip.id='resize-tip';document.body.append(tip)}
  tip.textContent=rz.el.title;tip.style.top=Math.max(4,e.clientY-68)+'px';tip.style.left=Math.min(innerWidth-135,Math.max(6,e.clientX-130))+'px';
});
const stop=ev=>{
  if(!rz||ev.pointerId!==rz.pid)return;
  const {card,el,ns,ne,s,e,original}=rz;rz=null;el.style.cssText=original;el.removeAttribute('title');
  document.getElementById('resize-tip')?.remove();
  if(ev.type==='pointercancel')return;
  if(ns===s&&ne===e)return;
  block=true;setTimeout(()=>block=false,90);
  if(card||el.dataset.dragType==='event')Store.actions.updateEvent(el.dataset.dragId||el.dataset.id,ns!==s?{startTime:hhmm(ns)}:{endTime:hhmm(ne)},'Resize event');
  else Store.actions.updateTask(el.dataset.dragId,{startTime:hhmm(ns),durationMinutes:ne-ns},'Resize task');
};
document.addEventListener('pointerup',stop);document.addEventListener('pointercancel',stop);
document.addEventListener('click',e=>{if(block&&e.target.closest('.x-block,[data-action=open-event],[data-drop-time]')){e.stopPropagation();e.preventDefault()}},true);
document.addEventListener('scroll',e=>{if(e.target.id==='x-scroll')scroll=e.target.scrollTop},true);

/* Sorting */
const inner=e=>!!e.parentElement.closest('[data-context-id]');
const rowOf=el=>{let r=el.closest('[data-context-id]');while(r&&inner(r))r=r.parentElement.closest('[data-context-id]');return r};
const cmp={
  date:(a,b)=>((a.dueDate||a.date||'9')+(a.startTime||'99')).localeCompare((b.dueDate||b.date||'9')+(b.startTime||'99')),
  priority:(a,b)=>Object.keys(PRI).indexOf(a.priority||'none')-Object.keys(PRI).indexOf(b.priority||'none'),
  title:(a,b)=>a.title.localeCompare(b.title),
  manual:(a,b)=>{const p=x=>{const i=cfg.order.indexOf(x.id);return i<0?1e9:i};return p(a)-p(b)}
};
function orderKey(parent){
  const panel=parent.closest('[data-panel]');
  if(panel)return 'panel:'+panel.dataset.panel+':'+(parent.closest('[data-drop-kanban]')?.dataset.dropKanban||parent.closest('[data-folder]')?.dataset.folder||'list');
  if(parent.dataset.agendaDay)return 'agenda:'+parent.dataset.agendaDay;
  return '';
}
function sortDom(){
  const parents=new Set([...document.querySelectorAll('[data-context-id]:not(.x-block)')].filter(e=>!inner(e)).map(e=>e.parentElement));
  parents.forEach(p=>{
    const kids=[...p.children].filter(c=>c.dataset.contextId);if(!kids.length)return;
    const item=c=>find(c.dataset.contextType,c.dataset.contextId)||{id:'',title:''};
    kids.forEach(c=>{
      if(!c.dataset.dragType&&!c.dataset.deadlineOnly){c.dataset.dragType=c.dataset.contextType;c.dataset.dragId=c.dataset.contextId}
      const hide=cfg.done==='hide'&&!!item(c).completed&&S.ui.currentView!=='completed'&&!(S.ui.currentView==='tasks'&&S.ui.taskFilters.status==='completed');
      if(hide!==(c.style.display==='none'))c.style.display=hide?'none':'';
    });
    const key=orderKey(p),custom=key&&cfg.localOrders?.[key];
    const preferred=p.closest('[data-board-sort]')?.dataset.boardSort;
    const order=preferred&&preferred!=='default'&&Object.hasOwn(cmp,preferred)?preferred:cfg.sort;
    const sorted=[...kids].sort((a,b)=>{const x=item(a),y=item(b);
      return (cfg.done==='bottom'?!!x.completed-!!y.completed:0)||(custom?((custom.indexOf(x.id)+1||1e9)-(custom.indexOf(y.id)+1||1e9)):order==='default'?0:cmp[order](x,y))});
    if(sorted.some((c,i)=>c!==kids[i])){const marks=kids.map(c=>{const m=document.createComment('');c.before(m);return m});sorted.forEach((c,i)=>marks[i].replaceWith(c))}
  });
}
let dragged=null;
document.addEventListener('planify-dragend',()=>{dragged=null},true);
document.addEventListener('planify-dragstart',e=>{dragged=e.target.closest&&rowOf(e.target)},true);
const sibling=e=>{const t=dragged&&rowOf(e.target);return t&&t!==dragged&&!t.classList.contains('x-block')&&t.parentElement===dragged.parentElement?t:null};
document.addEventListener('planify-dragover',e=>{if(sibling(e)){e.preventDefault();e.stopPropagation()}},true);
document.addEventListener('planify-drop',e=>{
  const t=sibling(e);if(!t)return;e.preventDefault();e.stopPropagation();
  const ids=[...t.parentElement.children].map(c=>c.dataset.contextId).filter(Boolean),from=dragged.dataset.contextId,to=ids.indexOf(t.dataset.contextId);
  const key=orderKey(t.parentElement);
  if(key){
    const i=ids.indexOf(from);
    if(i<0||to<0)return;
    ids.splice(i,1);ids.splice(to,0,from);
    cfg.localOrders??={};cfg.localOrders[key]=ids;save();
    if(i<to)t.after(dragged);else t.before(dragged);
    dragged=null;return;
  }
  if(cfg.sort!=='manual'){cfg.order=[...document.querySelectorAll('[data-context-id]')].map(c=>c.dataset.contextId);cfg.sort='manual'}
  ids.splice(ids.indexOf(from),1);ids.splice(to,0,from);
  cfg.order=[...cfg.order.filter(i=>!ids.includes(i)),...ids];dragged=null;save();render();
},true);

/* View menu, panels, open mode */
const style=document.createElement('style');
style.textContent=`.x-rz{position:absolute;left:0;right:0;height:7px;cursor:ns-resize;touch-action:none}
.x-grip{position:absolute;top:0;bottom:0;width:7px;cursor:col-resize;touch-action:none;z-index:30}.x-grip:hover{background:#2383E255}
html.h-side .x-side,html.h-cal .x-cal,html.h-top header,html.h-bottom nav.fixed{display:none!important}
html[data-open=center] .x-drawer{align-items:center;justify-content:center;padding:16px}
html[data-open=center] .x-drawer aside{max-width:40rem;height:auto;max-height:88vh;border-radius:16px;border-width:1px}
html[data-open=full] .x-drawer aside{max-width:none;height:100%;border-radius:0}`;
document.head.appendChild(style);
const apply=()=>{const r=document.documentElement;r.dataset.open=cfg.open;['side','cal','top','bottom'].forEach(k=>r.classList.toggle('h-'+k,!!cfg.hidden[k]))};
const sel=(key,o)=>`<select data-v="${key}" class="border border-notion-border rounded bg-notion-bg p-1">${Object.entries(o).map(([v,l])=>`<option value="${v}" ${cfg[key]===v?'selected':''}>${l}</option>`).join('')}</select>`;
const row=(l,c)=>`<label class="flex justify-between items-center gap-3">${l}${c}</label>`;
const box=(attr,l,on)=>row(l,`<input type="checkbox" ${attr} ${on?'checked':''}>`);
const OPEN={center:'Center popup',side:'Side panel',full:'Full page'};
const wrap=document.createElement('div');wrap.style.cssText='position:fixed;right:12px;bottom:76px;z-index:35';
wrap.innerHTML=`<div id="x-menu" hidden class="bg-notion-bg border border-notion-border rounded-xl p-3 text-xs space-y-2 shadow-lg overflow-y-auto" style="width:240px;max-height:65vh;margin-bottom:8px"></div><button id="x-view" class="bg-notion-bg border border-notion-border rounded-full px-3 py-2 text-xs shadow float-right">View</button>`;
document.body.appendChild(wrap);
const menu=wrap.firstChild;
window.viewPrefs=()=>row('Outside calendar, open as',sel('open',OPEN))+row('Sort',sel('sort',{default:'Default',manual:'Manual (drag)',date:'Date and time',priority:'Priority',title:'A–Z'}))+
  row('Completed tasks',sel('done',{bottom:'Move to bottom',hide:'Hide',keep:'Keep in place'}))+'<b>Calendar cards</b>'+row('Color by',sel('color',{item:'Item color',project:'Project',priority:'Priority',type:'Type'}))+row('Style',sel('fill',{soft:'Soft',solid:'Solid',outline:'Outline'}))+row('Density',sel('density',{comfortable:'Comfortable',compact:'Compact'}))+
  Object.entries({time:'Time',label:'Event label',desc:'Description',project:'Project',priority:'Priority'}).map(([k,l])=>box(`data-p="${k}"`,l,cfg[k])).join('')+
  '<b>Show panels</b>'+Object.entries({side:'Sidebar',cal:'Calendar panel',top:'Top bar (mobile)',bottom:'Bottom bar (mobile)'}).map(([k,l])=>box(`data-h="${k}"`,l,!cfg.hidden[k])).join('');
wrap.querySelector('#x-view').onclick=()=>Store.actions.setView('settings',{section:'views'});
document.addEventListener('change',e=>{
  const t=e.target,d=t.dataset;
  if(d.v)cfg[d.v]=t.value;else if(d.p)cfg[d.p]=t.checked;else if(d.h)cfg.hidden[d.h]=!t.checked;
  else if(d.xColor){Store.actions.updateTask(d.xColor,{color:t.value},'Task color');return}else return;
  save();apply();render();
});
function grip(el,key,left){
  if(!el||el.querySelector(':scope>.x-grip'))return;
  if(cfg.width[key]&&!el.classList.contains('w-[60px]')&&!(key==='panel'&&(cfg.open!=='side'||innerWidth<768))){el.style.width=cfg.width[key]+'px';el.style.maxWidth='95vw'}
  if(key==='panel'&&cfg.open!=='side')return;
  el.style.position='relative';
  const g=document.createElement('div');g.className='x-grip';g.style[left?'left':'right']='0';el.appendChild(g);
  g.onpointerdown=e=>{
    e.preventDefault();g.setPointerCapture(e.pointerId);const x=e.clientX,w=el.offsetWidth;
    g.onpointermove=m=>{cfg.width[key]=Math.max(180,Math.min(innerWidth*.8,w+(left?x-m.clientX:m.clientX-x)));el.style.width=cfg.width[key]+'px';el.style.maxWidth='95vw'};
    g.onpointerup=()=>{g.onpointermove=null;save()};
  };
}
function decorate(){
  const q=s=>document.querySelector(s);
  const side=q('aside.hidden.md\\:flex'),cal=q('aside.hidden.lg\\:flex'),drawer=q('[data-action="close-drawer"].fixed');
  side?.classList.add('x-side');cal?.classList.add('x-cal');grip(side,'side');grip(cal,'cal');
  if(drawer){
    drawer.classList.add('x-drawer');if(!drawer.matches('.item-pop'))grip(drawer.querySelector('aside'),'panel',true);
    const close=drawer.querySelector('button[data-action="close-drawer"]');
    if(close&&!drawer.matches('.item-pop')&&!drawer.querySelector('[data-v=open]'))close.insertAdjacentHTML('beforebegin',sel('open',OPEN));
    const pr=drawer.querySelector('[data-task-edit=priority]');
    if(pr&&!drawer.querySelector('[data-x-color]'))pr.parentElement.insertAdjacentHTML('afterend',`<div class="task-palette"><span>Color</span><div class="ev-colors">${TypesAndContracts.EVENT_PALETTE.map(c=>`<button type="button" title="${c.name}" aria-label="${c.name}" data-x-color="${pr.dataset.id}" data-tone="${c.hex}" aria-pressed="${TypesAndContracts.getSoftColorTokens(find('task',pr.dataset.id)?.color).hex===c.hex}" style="background:${c.soft}"></button>`).join('')}</div></div>`);
  }
  const sc=q('#x-scroll');if(sc&&!sc.dataset.ready){sc.dataset.ready=1;sc.scrollTop=scroll;requestAnimationFrame(()=>{if(sc.isConnected&&!sc.scrollTop)sc.scrollTop=scroll});const anchor=sc.querySelector("button[data-date='"+S.ui.calendarAnchorDate+"']");if(anchor&&!sc.scrollLeft)sc.scrollLeft=anchor.parentElement.offsetLeft-sc.clientWidth/2+48}
  document.querySelectorAll('.truncate[data-context-type]:not([data-painted])').forEach(c=>{const x=find(c.dataset.contextType,c.dataset.contextId);if(x){c.dataset.painted=1;c.style.cssText+=';'+paint(colorOf(c.dataset.contextType,x))}});
  sortDom();
}
new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});
apply();render();decorate();
window.PLView={days(n){cfg.days=window.PLDays=n;save();Store.actions.setCalendarMode('ndays');render()}};
})();

{
  const view=document.querySelector('#x-view'), menu=document.querySelector('#x-menu');
  document.addEventListener('click',e=>{
    const trigger=e.target.closest('.view-options');
    if(trigger)view.click();
    else if(!view.parentElement.contains(e.target))menu.hidden=true;
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.hidden=true});
}
