(() => {
const C=CalendarLogic,S=Store.state,K=DDKey;
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
const commit=()=>{Services.repository.saveSnapshot({version:S.version,projects:S.projects,categories:S.categories,tags:S.tags,tasks:S.tasks,events:S.events,preferences:S.preferences});AppShell.renderApp(S)};
const CTL='px-2 py-1 text-xs rounded-lg border border-notion-border bg-notion-bg text-notion-text';

/* ---------- Quick add ---------- */
let box=null;
function quickAdd(def={}){
  box?.remove();let type=null;const ignored=[];
  box=document.createElement('div');box.className='quick-dialog';box.style.cssText='position:fixed;inset:0;z-index:60;background:#0004;display:flex;align-items:flex-start;justify-content:center;padding:12vh 12px';
  box.innerHTML=`<form class="bg-notion-bg border border-notion-border rounded-2xl shadow-xl p-4 space-y-3" style="width:100%;max-width:36rem">
  <input name="q" autocomplete="off" class="w-full bg-transparent text-base outline-none text-notion-text" aria-label="Title" placeholder="Task or event…" enterkeyhint="done">
  <div id="x-chips" class="flex flex-wrap gap-1 text-xs"></div>
  <div class="quick-actions flex flex-wrap items-center gap-2 text-xs"><button type="button" data-t="task" class="${CTL}">Task</button><button type="button" data-t="event" class="${CTL}">Event</button>
  <button type="button" data-more class="text-notion-muted underline">More options</button><span class="quick-help text-notion-muted" style="margin-left:auto">Enter saves · Shift+Enter saves and adds another</span><button type="submit" class="${CTL}">Add</button></div></form>`;
  document.body.appendChild(box);
  const form=box.firstChild,q=form.q;let again=false;
  const parse=()=>{
    const parsed=NaturalLanguageParser.parseQuickInput(q.value,S.projects,S.tags,ignored);
    if(def.type==='event'&&!parsed.deadline&&!/^\s*(?:hacer|do|task:|tarea:)\b/i.test(q.value)){parsed.suggestEvent=true;if(parsed.endDate&&!parsed.startTime)parsed.allDay=true}
    return parsed;
  };
  const update=()=>{
    const r=parse(),ev=type?type==='event':r.suggestEvent;
    form.querySelector('#x-chips').innerHTML=(r.warning?'<div class="nlp-warning">'+esc(r.warning)+'</div>':'')+r.tokens.map(k=>`<button type="button" data-k="${esc(k.key)}" class="${CTL}" title="Ignore">${esc(k.label)} ✕</button>`).join('');
    form.querySelectorAll('[data-t]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.t==='event')===!!ev)));
  };
  q.oninput=update;q.onkeydown=e=>{if(e.key==='Enter')again=e.shiftKey};
  form.onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.k){ignored.push(b.dataset.k);update()}
    if(b.dataset.t){type=b.dataset.t;update()}
    if('more' in b.dataset){const r=parse(),event=type?type==='event':r.suggestEvent;
      if(r.warning==='Add a title before saving.')return;
      box.remove();
      Store.actions.openModal(event?'createEvent':'createTask',{allDay:!!r.allDay,defaultDate:r.dueDate||(r.deadlineDate?'':def.date||C.getTodayISO()),status:def.status,defaultProject:r.projectId||def.project});
      const editor=document.querySelector('form[data-form="create-'+(event?'event':'task')+'-modal"]');
      if(editor){
        const values={reminder:r.reminder,deadlineDate:r.deadlineDate,deadlineTime:r.deadlineTime,endDate:r.endDate,title:r.cleanTitle||q.value,startTime:r.startTime||def.time,durationMinutes:r.durationMinutes,priority:r.priority};
        for(const [name,value] of Object.entries(values)){
          const field=editor.elements.namedItem(name);
          if(field&&value&&(!field.options||Array.from(field.options).some(o=>o.value===String(value))))field.value=value;
        }
        if(event&&r.overnight&&!r.endDate)editor.elements.endDate.value=C.addDays(r.dueDate||def.date||C.getTodayISO(),1);
        if(event&&values.startTime)editor.elements.endTime.value=r.endTime||C.minutesToTime(Math.min(1439,C.timeToMinutes(values.startTime)+(Number(r.durationMinutes)||60)));
      }}};
  box.onmousedown=e=>{if(e.target===box)box.remove()};
  form.onsubmit=e=>{e.preventDefault();if(!q.value.trim())return;
    const r=parse(),ev=type?type==='event':r.suggestEvent;
    if(r.warning==='Add a title before saving.')return;
    const data={reminder:r.reminder,allDay:!!r.allDay,endDate:r.endDate,endTime:r.endTime||undefined,repeat:r.repeat,title:r.cleanTitle,projectId:r.projectId||def.project||null,priority:r.priority||'none',tagIds:r.tagIds||[],durationMinutes:r.durationMinutes||(ev?60:30),startTime:r.startTime||def.time||null};
    if(ev)Store.actions.createEvent({...data,endDate:r.endDate||(r.overnight?C.addDays(r.dueDate||def.date||C.getTodayISO(),1):null),date:r.dueDate||def.date||C.getTodayISO(),startTime:data.startTime||'10:00',stream:'work',color:'#2383E2',badgeLabel:'Event'});
    else Store.actions.createTask({...data,status:def.status,deadlineDate:r.deadlineDate,deadlineTime:r.deadlineTime,dueDate:r.dueDate||(r.deadlineDate?null:def.date||(data.startTime?C.getTodayISO():null))});
    if(again){q.value='';type=null;ignored.length=0;update();q.focus()}else box.remove();
  };
  update();q.focus();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action="open-modal"][data-modal="createTask"]');
  if(b){e.preventDefault();e.stopPropagation();quickAdd({date:b.dataset.defaultDate,project:b.dataset.defaultProject,status:b.dataset.column});return}
  if(e.target.matches('#x-scroll [data-drop-time]'))quickAdd({type:'event',date:e.target.dataset.dropDate,time:e.target.dataset.dropTime});
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){box?.remove();const m=document.getElementById('x-menu');if(m)m.hidden=true;return}
  const typing=/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if(!typing&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&['n','c','q'].includes(e.key.toLowerCase())&&!S.ui.modal&&!S.ui.drawerItem){e.preventDefault();e.stopPropagation();quickAdd()}
},true);

/* ---------- Calendar files (.ics) ---------- */
const stamp=(d,t)=>d.replace(/-/g,'')+(t?'T'+t.replace(':','')+'00':'');
const txt=s=>String(s||'').replace(/[\\;,]/g,'\\$&').replace(/\n/g,'\\n');
function exportIcs(){
  const out=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Daily Desk//EN',...S.events.flatMap(e=>['BEGIN:VEVENT','UID:'+e.id+'@dailydesk','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d+/g,''),
    e.allDay?'DTSTART;VALUE=DATE:'+stamp(e.date):'DTSTART:'+stamp(e.date,e.startTime),e.allDay?'DTEND;VALUE=DATE:'+stamp(C.addDays(e.endDate||e.date,1)):'DTEND:'+stamp(e.endDate||e.date,e.endTime),'SUMMARY:'+txt(e.title),'DESCRIPTION:'+txt(e.description),'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([out],{type:'text/calendar'}));a.download='planify.ics';a.click();
}
const when=v=>{const m=v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d*(Z)?)?/);if(!m)return null;
  if(m[6]){const d=new Date(Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5]));return{date:C.toISODate(d),time:d.toTimeString().slice(0,5)}}
  return{date:`${m[1]}-${m[2]}-${m[3]}`,time:m[4]?m[4]+':'+m[5]:null}};
function importIcs(file){
  file.text().then(t=>{let n=0;
    t.replace(/\r?\n[ \t]/g,'').split('BEGIN:VEVENT').slice(1).forEach(block=>{
      const val=k=>(block.match(new RegExp('^'+k+'(?:;[^:\\r\\n]*)?:(.*)$','m'))||[])[1]?.trim();
      const s=when(val('DTSTART')||''),end=when(val('DTEND')||'');if(!s)return;
      const clean=x=>(x||'').replace(/\\n/gi,'\n').replace(/\\(.)/g,'$1'),title=clean(val('SUMMARY'))||'Untitled';
      if(S.events.some(e=>e.title===title&&e.date===s.date&&(e.allDay||e.startTime===s.time)))return;
      Store.actions.createEvent({title,description:clean(val('DESCRIPTION')),date:s.date,endDate:end?(s.time?end.date:C.addDays(end.date,-1)):null,startTime:s.time,endTime:end?.time,allDay:!s.time,stream:'work',color:'#2383E2'});n++;
    });
    alert(n+' events imported. Repeating rules are not imported.');
  });
}

/* ---------- Today summary, series, extra buttons ---------- */
const day=d=>d?C.toISODate(new Date(d)):'';
function decorate(){
  const main=document.querySelector('main');
  if(main&&S.ui.currentView==='today'&&!document.getElementById('x-summary')){
    const today=C.getTodayISO(),late=S.tasks.filter(t=>!t.completed&&t.dueDate&&t.dueDate<today).length;
    const done=S.tasks.filter(t=>t.completed&&day(t.completedAt)===today).length,week=S.tasks.filter(t=>t.completed&&day(t.completedAt)>C.addDays(today,-7)).length;
    main.insertAdjacentHTML('afterbegin',`<div id="x-summary" class="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-notion-border text-xs text-notion-muted"><span>Done today: <b>${done}</b></span><span>Last 7 days: <b>${week}</b></span>${late?`<button data-f="late" class="${CTL}">Move ${late} overdue to today</button>`:''}</div>`);
  }
  const es=document.querySelector('.event-fields [data-event-edit=stream]'),ev=es&&S.events.find(x=>x.id===es.dataset.id);
  if(ev?.seriesId&&!document.querySelector('[data-f=series]'))es.closest('.manual-fields').insertAdjacentHTML('beforeend',`<button type="button" data-f="series" data-id="${ev.seriesId}" class="${CTL}">Delete whole series</button>`);
  const st=document.getElementById('x-settings');
  if(st&&!st.querySelector('[data-f=ics-out]'))st.insertAdjacentHTML('beforeend',`<div class="flex gap-2"><button data-f="ics-out" class="${CTL}">Export calendar (.ics)</button><button data-f="ics-in" class="${CTL}">Import .ics</button></div>`);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-f]');if(!b)return;const a=b.dataset.f;

  if(a==='series'&&confirm('Delete every date of this event?')){S.events=S.events.filter(x=>x.seriesId!==b.dataset.id);Store.actions.closeDrawer();commit()}
  if(a==='late'){const t=C.getTodayISO();S.tasks.forEach(x=>{if(!x.completed&&x.dueDate&&x.dueDate<t)x.dueDate=t});commit()}
  if(a==='ics-out')exportIcs();
  if(a==='ics-in'){const i=document.createElement('input');i.type='file';i.accept='.ics';i.onchange=()=>i.files[0]&&importIcs(i.files[0]);i.click()}
},true);

/* ---------- Two open tabs must not overwrite each other ---------- */
addEventListener('storage',e=>{if(e.key!==K)return;document.hidden?location.reload():addEventListener('focus',()=>location.reload(),{once:true})});
new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});
decorate();tick();
})();
