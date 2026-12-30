(() => {
const C=CalendarLogic,S=Store.state,K='notion_workspace_v3_en';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
const commit=()=>{Services.repository.saveSnapshot({version:S.version,projects:S.projects,categories:S.categories,tags:S.tags,tasks:S.tasks,events:S.events,preferences:S.preferences});AppShell.renderApp(S)};
const CTL='px-2 py-1 text-xs rounded-lg border border-notion-border bg-notion-bg text-notion-text';

/* ---------- More Spanish: priority, duration, time ranges ---------- */
const base=NaturalLanguageParser.parseQuickInput;
NaturalLanguageParser.parseQuickInput=(raw,p,t,ignored=[])=>{
  let s=raw.replace(/!alta\b|!urgente\b/i,'!high').replace(/!media\b/i,'!medium').replace(/!baja\b/i,'!low')
    .replace(/\b(?:por|durante)\s+(\d+(?:[.,]\d+)?)\s*(horas?|h|minutos?|min)\b/i,(m,n,u)=>`for ${n.replace(',','.')}${/^h/i.test(u)?'h':'m'}`);
  s=s.replace(/\bde\s+(\d{1,2})(?::(\d\d))?\s+a\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?(?=\s|$)/i,(m,a,am,b,bm,suf)=>{
    let x=+a,y=+b;if(/pm/i.test(suf||'')){if(y<12)y+=12;if(x+12<=y)x+=12}
    const mins=y*60+(+bm||0)-x*60-(+am||0);
    return mins>0&&y<24?`${String(x).padStart(2,'0')}:${am||'00'} for ${mins}m`:m});
  const result=base(s,p,t,ignored);
  if(/^\s*(?:hacer|do)\b/i.test(raw))result.suggestEvent=false;
  return result;
};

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
    if(def.type==='event'&&!/^\s*(?:hacer|do)\b/i.test(q.value))parsed.suggestEvent=true;
    return parsed;
  };
  const update=()=>{
    const r=parse(),ev=type?type==='event':r.suggestEvent;
    form.querySelector('#x-chips').innerHTML=r.tokens.map(k=>`<button type="button" data-k="${esc(k.key)}" class="${CTL}" title="Ignore">${esc(k.label)} ✕</button>`).join('');
    form.querySelectorAll('[data-t]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.t==='event')===!!ev)));
  };
  q.oninput=update;q.onkeydown=e=>{if(e.key==='Enter')again=e.shiftKey};
  form.onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.k){ignored.push(b.dataset.k);update()}
    if(b.dataset.t){type=b.dataset.t;update()}
    if('more' in b.dataset){const r=parse(),event=type?type==='event':r.suggestEvent;
      box.remove();
      Store.actions.openModal(event?'createEvent':'createTask',{allDay:!!r.allDay,defaultDate:r.dueDate||def.date||C.getTodayISO(),status:def.status,defaultProject:r.projectId||def.project});
      const editor=document.querySelector('form[data-form="create-'+(event?'event':'task')+'-modal"]');
      if(editor){
        const values={endDate:r.endDate,title:r.cleanTitle||q.value,startTime:r.startTime||def.time,durationMinutes:r.durationMinutes,priority:r.priority};
        for(const [name,value] of Object.entries(values)){
          const field=editor.elements.namedItem(name);
          if(field&&value&&(!field.options||Array.from(field.options).some(o=>o.value===String(value))))field.value=value;
        }
        if(event&&values.startTime)editor.elements.endTime.value=C.minutesToTime(Math.min(1439,C.timeToMinutes(values.startTime)+(Number(r.durationMinutes)||60)));
      }}};
  box.onmousedown=e=>{if(e.target===box)box.remove()};
  form.onsubmit=e=>{e.preventDefault();if(!q.value.trim())return;
    const r=parse(),ev=type?type==='event':r.suggestEvent;
    const data={allDay:!!r.allDay,endDate:r.endDate,repeat:r.repeat,title:r.cleanTitle,projectId:r.projectId||def.project||null,priority:r.priority||'none',tagIds:r.tagIds||[],durationMinutes:r.durationMinutes||(ev?60:30),startTime:r.startTime||def.time||null};
    if(ev)Store.actions.createEvent({...data,date:r.dueDate||def.date||C.getTodayISO(),startTime:data.startTime||'10:00',stream:'work',color:'#2383E2',badgeLabel:'Event'});
    else Store.actions.createTask({...data,status:def.status,dueDate:r.dueDate||def.date||(data.startTime?C.getTodayISO():null)});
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

/* ---------- Focus workspace ---------- */
const focusPanel=document.createElement('dialog');
focusPanel.id='focus-space';
focusPanel.setAttribute('aria-labelledby','focus-title');
focusPanel.innerHTML=`<header><h2 id="focus-title">Focus</h2><div><button data-room="expand">Full screen</button><button data-room="close" aria-label="Close focus workspace">Close</button></div></header>
<div class="focus-layout"><section class="focus-clock"><p data-caption>Focus session</p><strong data-clock>25:00</strong>
<div><label>Duration <select data-length><option value="15">15 min</option><option value="25" selected>25 min</option><option value="50">50 min</option></select></label></div>
<div><button class="focus-primary" data-room="run">Start</button> <button data-room="stop" hidden>End session</button></div><p role="status" data-feedback></p></section>
<div class="focus-widgets"><details open><summary>Today’s events</summary><ul data-agenda></ul></details>
<details open><summary>Notes</summary><textarea aria-label="Focus notes" placeholder="Write a note…" rows="4"></textarea></details>
<details open><summary>Music</summary><label class="focus-file">Choose audio file<input type="file" accept="audio/*"></label><audio controls hidden></audio></details></div></div>`;
document.body.append(focusPanel);
const room=selector=>focusPanel.querySelector(selector);
const pill=document.createElement('button');
pill.className='focus-pill';pill.hidden=true;document.body.append(pill);
const focus=()=>{try{return JSON.parse(get('planify_focus'))}catch{return null}};
let linkedTask=null,mediaUrl,ownsFullscreen=false;
const writeFocus=f=>put('planify_focus',JSON.stringify(f));
const length=room('[data-length]');
const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
function tick(){
  let f=focus();
  let seconds=f ? (f.remaining ?? Math.max(0,Math.ceil((f.end-Date.now())/1000))) : Number(length.value)*60;
  if(f && seconds===0){
    writeFocus(null);
    const task=S.tasks.find(t=>t.id===f.id);
    if(task){task.focusMinutes=(task.focusMinutes||0)+(f.minutes||25);commit()}
    room('[data-feedback]').textContent='Session complete. Time for a break.';
    room('audio').pause();
    f=null;seconds=Number(length.value)*60;
  }
  pill.hidden=!f || focusPanel.open;
  pill.textContent='Focus · '+clock(seconds);
  room('[data-clock]').textContent=clock(seconds);
  room('[data-caption]').textContent=S.tasks.find(t=>t.id===(f?.id||linkedTask))?.title || 'Focus session';
  if(f)length.value=f.minutes||25;
  length.disabled=Boolean(f);
  room('[data-room=run]').textContent=f ? (f.remaining!=null?'Resume':'Pause') : 'Start';
  room('[data-room=stop]').hidden=!f;
}
function openFocus(id){
  linkedTask=id||focus()?.id||null;
  if(S.ui.modal)Store.actions.closeModal();
  if(S.ui.drawerItem)Store.actions.closeDrawer();
  const list=room('[data-agenda]');
  list.replaceChildren();
  const events=S.events.filter(e=>C.includesDay(e,C.getTodayISO())).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||String(a.startTime).localeCompare(String(b.startTime)));
  for(const e of events){
    const li=document.createElement('li'),time=document.createElement('time');
    time.textContent=e.allDay?'All day':e.startTime;
    li.append(time,document.createTextNode(e.title));list.append(li);
  }
  if(!events.length)list.textContent='No events today.';
  room('textarea').value=get('dd-focus-notes')||'';
  focusPanel.showModal();tick();
}
room('textarea').oninput=e=>put('dd-focus-notes',e.target.value);
room('[type=file]').onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  const audio=room('audio');
  audio.pause();if(mediaUrl)URL.revokeObjectURL(mediaUrl);
  audio.src=mediaUrl=URL.createObjectURL(file);audio.hidden=false;
};
function updateExpand(){
  room('[data-room=expand]').textContent=focusPanel.classList.contains('expanded')?'Exit full screen':'Full screen';
}
document.addEventListener('fullscreenchange',()=>{
  if(!document.fullscreenElement && ownsFullscreen){ownsFullscreen=false;focusPanel.classList.remove('expanded');updateExpand()}
});
focusPanel.onclose=()=>{
  if(ownsFullscreen && document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  focusPanel.classList.remove('expanded');updateExpand();tick();
};
focusPanel.onclick=async e=>{
  const action=e.target.closest('[data-room]')?.dataset.room;if(!action)return;
  const f=focus();
  if(action==='close')return focusPanel.close();
  if(action==='expand'){
    const expand=focusPanel.classList.toggle('expanded');updateExpand();
    try{
      if(expand && !document.fullscreenElement && document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen();ownsFullscreen=true}
      else if(!expand && ownsFullscreen && document.fullscreenElement)await document.exitFullscreen();
    }catch{/* The expanded layout also works without native fullscreen. */}
    return;
  }
  if(action==='run'){
    room('[data-feedback]').textContent='';
    if(!f)writeFocus({id:linkedTask,minutes:Number(length.value),end:Date.now()+Number(length.value)*60000});
    else if(f.remaining!=null){f.end=Date.now()+f.remaining*1000;delete f.remaining;writeFocus(f)}
    else{f.remaining=Math.max(0,Math.ceil((f.end-Date.now())/1000));writeFocus(f)}
  }
  if(action==='stop'){writeFocus(null);room('audio').pause();room('[data-feedback]').textContent='Session ended.'}
  tick();
};
pill.onclick=()=>openFocus();
setInterval(()=>{if(focusPanel.open||!pill.hidden||focus())tick()},1000);
document.addEventListener('click',e=>{if(e.target.closest('[data-open-focus]'))openFocus()});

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
    const mins=S.tasks.reduce((a,t)=>a+(t.focusMinutes||0),0);
    main.insertAdjacentHTML('afterbegin',`<div id="x-summary" class="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-notion-border text-xs text-notion-muted"><span>Done today: <b>${done}</b></span><span>Last 7 days: <b>${week}</b></span><span>Focus: <b>${mins} min</b></span>${late?`<button data-f="late" class="${CTL}">Move ${late} overdue to today</button>`:''}</div>`);
  }
  const sub=document.querySelector('[data-task-edit=priority]');
  if(sub&&!document.querySelector('[data-f=focus]'))sub.parentElement.insertAdjacentHTML('afterend',`<button type="button" data-f="focus" data-id="${sub.dataset.id}" class="${CTL}">Open Focus</button>`);
  const es=document.querySelector('[data-event-edit=stream]'),ev=es&&S.events.find(x=>x.id===es.dataset.id);
  if(ev?.seriesId&&!document.querySelector('[data-f=series]'))es.closest('.event-fields').insertAdjacentHTML('afterend',`<button type="button" data-f="series" data-id="${ev.seriesId}" class="${CTL}">Delete whole series</button>`);
  const st=document.getElementById('x-settings');
  if(st&&!st.querySelector('[data-f=ics-out]'))st.insertAdjacentHTML('beforeend',`<div class="flex gap-2"><button data-f="ics-out" class="${CTL}">Export calendar (.ics)</button><button data-f="ics-in" class="${CTL}">Import .ics</button></div>`);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-f]');if(!b)return;const a=b.dataset.f;
  if(a==='focus')openFocus(b.dataset.id);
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
