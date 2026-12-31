(() => {
const C=CalendarLogic,S=Store.state;
/* Calendar shortcuts: D W M A F, and 1-9 days while in the calendar */
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)||S.ui.modal||S.ui.drawerItem||S.ui.confirmDialog)return;
  const k=e.key.toLowerCase(),inCal=S.ui.currentView==='calendar';
  const mode={d:'day',w:'week',m:'month',a:'agenda',f:'2week',r:'3week'}[k];
  if(!mode&&!(inCal&&(/^[1-9]$/.test(k)||k==='t')))return;
  e.preventDefault();e.stopPropagation();
  if(!inCal)Store.actions.setView('calendar');
  if(mode)Store.actions.setCalendarMode(mode);
  else if(k==='t')Store.actions.setCalendarDate(C.getTodayISO());
  else if(k==='1')Store.actions.setCalendarMode('day');
  else PLView.days(+k);
},true);

/* Natural language inside the title of an open task or event: Enter applies */
const FIELD='input[data-task-edit=title],textarea[data-task-edit=title],input[data-event-edit=title]';
function read(el){
  const r=NaturalLanguageParser.parseQuickInput(el.value,S.projects,S.tags);
  return !r.warning&&r.tokens.length&&r.cleanTitle?r:null;
}
function applyTitle(el){
  const r=read(el);if(!r)return;
  const id=el.dataset.id,patch={title:r.cleanTitle};if(r.reminder)patch.reminder=r.reminder;el.value=r.cleanTitle;
  if(el.dataset.eventEdit){
    const ev=S.events.find(x=>x.id===id);
    if(r.dueDate)patch.date=r.dueDate;
    if(r.endDate){patch.endDate=r.endDate;patch.allDay=!!r.allDay}
    if(r.repeat)ev.repeat=r.repeat;
    if(r.startTime||r.durationMinutes){
      const start=r.startTime||ev.startTime,len=r.durationMinutes||C.timeToMinutes(ev.endTime)-C.timeToMinutes(ev.startTime);
      Object.assign(patch,{startTime:start,endTime:r.endTime||C.minutesToTime(C.timeToMinutes(start)+len),allDay:false});
    }
    Store.actions.updateEvent(id,patch,'Edit event');
  }else{
    const task=S.tasks.find(x=>x.id===id);
    ['deadlineDate','deadlineTime','dueDate','startTime','durationMinutes','projectId'].forEach(k=>{if(r[k])patch[k]=r[k]});
    if(r.priority&&r.priority!=='none')patch.priority=r.priority;
    if(r.repeat){task.repeat=r.repeat;task.spawned=false;patch.dueDate=patch.dueDate||task.dueDate||C.getTodayISO()}
    Store.actions.updateTask(id,patch,'Edit task');
  }
}
document.addEventListener('input',e=>{
  if(!e.target.matches?.(FIELD))return;
  document.getElementById('x-nlp')?.remove();
  const r=read(e.target);if(!r)return;
  const b=document.createElement('button');b.id='x-nlp';b.type='button';
  b.className='mt-1 px-2 py-1 text-xs rounded-lg border border-notion-border bg-notion-subtle';
  b.textContent='↵ Apply: '+r.tokens.map(t=>t.label).join(' · ');
  const field=e.target;b.onmousedown=ev=>ev.preventDefault();b.onclick=()=>applyTitle(field);
  field.after(b);
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches?.(FIELD)&&read(e.target)){e.preventDefault();applyTitle(e.target)}},true);
})();
