function eventCommand(raw,ev,projects=[],now=new Date()){
  const C=CalendarLogic,patch={};
  const rename=raw.trim().match(/^(?:ren[oó]mbral[oa]|renombrar|cambia(?:r)? (?:el )?(?:nombre|t[ií]tulo)|rename)(?:\s+(?:a|to))?\s+(.+)$/i);
  if(rename)return {title:rename[1].trim()};
  let s=raw.trim().replace(/^(?:mu[eé]vel[oa]|mover|cambia(?:r|lo|la)?|p[aá]sal[oa]|pasar|reprograma(?:r|lo|la)?|move(?: it)?|reschedule)(?:\s+(?:el evento|the event))?\s+/i,'')
    .replace(/^(?:para |al |to )(?!(?:las?|the) \d)/i,'')
    .replace(/^(?:para las?|to|at)\s+(?=\d{1,2}(?::\d\d)?(?:\s*[ap]m)?$)/i,'a las ')
    .replace(/^(?:que dure|duración de|make it)\s+/i,'')
    .replace(/\b(a las? |at )(\d+(?::\d\d)?) (?:hasta las?|until) /i,'de $2 a ');
  const all=/\b(?:todo el d[ií]a|all[- ]day)\b/i;
  if(all.test(s)){patch.allDay=true;s=s.replace(all,'')}
  const off=/\b(?:sin|no|quita(?:r)?) (?:email(?: noti)?|correo)\b/i;
  if(off.test(s)){patch.reminder=null;s=s.replace(off,'')}
  const ends=/^(?:hasta (?:las? )?|until |termina (?:a las? )?|ends? at )(\d{1,2}(?::\d\d)?(?:\s*[ap]m)?)$/i.exec(s.trim());
  // A placeholder title lets the inbox parser accept date-only commands.
  const r=NaturalLanguageParser.parseQuickInput('editmarker '+(ends?'at '+ends[1]:s),projects,[],['priority','tags','type'],now);
  if(r.warning||r.cleanTitle!=='editmarker')return null;
  if(r.reminder)patch.reminder=r.reminder;
  if(r.projectId)patch.projectId=r.projectId;
  if(r.repeat)patch.repeat=r.repeat;
  if(r.dueDate)patch.date=r.dueDate;
  const date=patch.date||ev.date;
  const days=ev.endDate?Math.max(0,(Date.parse(ev.endDate)-Date.parse(ev.date))/86400000):0;
  if(r.deadlineDate||r.endDate)patch.endDate=r.deadlineDate||r.endDate;
  else if(patch.date&&days)patch.endDate=C.addDays(date,days);
  if(patch.endDate&&patch.endDate<date)return null;
  if(r.startTime||r.durationMinutes||r.deadlineTime){
    if(patch.allDay)return null;
    const start=(ends?null:r.startTime)||(!ev.allDay&&ev.startTime)||'09:00';
    const a=C.timeToMinutes(start);
    const prior=ev.allDay?60:days*1440+C.timeToMinutes(ev.endTime)-C.timeToMinutes(ev.startTime);
    const end=(ends?r.startTime:r.endTime)||r.deadlineTime;
    const finish=end?C.timeToMinutes(end):a+(r.durationMinutes||(prior>0?prior:60));
    if(!r.deadlineDate&&(!r.endDate||r.overnight)){
      const span=end?Number(finish<=a):Math.floor(finish/1440);
      patch.endDate=span?C.addDays(date,span):null;
    }
    if((patch.endDate||date)===date&&finish<=a)return null;
    Object.assign(patch,{allDay:false,startTime:start,endTime:C.minutesToTime(finish%1440)});
  }
  return Object.keys(patch).length?patch:null;
}

if(typeof document!=='undefined'){
  function preview(input,save){
    const box=input.closest('.event-command'),state=Store.state;
    const ev=state.events.find(x=>x.id===input.dataset.eventCommand);
    if(!ev)return;
    const patch=eventCommand(input.value,ev,state.projects);
    const next={...ev,...patch};
    const parts=[next.title,next.date+(next.endDate&&next.endDate!==next.date?' → '+next.endDate:''),next.allDay?'All day':next.startTime+' – '+next.endTime];
    if('reminder' in (patch||{}))parts.push(next.reminder?'Email on':'Email off');
    if(patch?.repeat)parts.push(patch.repeat);
    if(patch?.projectId)parts.push(state.projects.find(p=>p.id===patch.projectId)?.name);
    box.querySelector('output').textContent=patch?parts.join(' · '):input.value.trim()?'Try “mañana de 15 a 16” or “rename to Lunch”':'';
    box.querySelector('button').disabled=!patch;
    if(save&&patch){
      input.value='';
      preview(input,false);
      Store.actions.updateEvent(ev.id,patch,'Edit event');
      if(patch.date&&state.ui.currentView==='calendar')Store.actions.setCalendarDate(patch.date);
    }
  }
  document.addEventListener('input',e=>{if(e.target.matches('[data-event-command]'))preview(e.target,false)});
  document.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.target.matches('[data-event-command]')){
      e.stopImmediatePropagation();e.preventDefault();preview(e.target,true);
    }
  },true);
  document.addEventListener('click',e=>{
    const button=e.target.closest('.event-command button');
    if(button){e.stopPropagation();preview(button.parentElement.querySelector('input'),true)}
  },true);
}
