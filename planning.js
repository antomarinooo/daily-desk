function deadlineBadge(task){
  if(!task.deadlineDate)return '';
  const d=task.deadlineDate, today=CalendarLogic.getTodayISO();
  const label=CalendarLogic.parseISODate(d).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  return `<b class="dd-limit ${!task.completed&&d<=today?'urgent':''}" title="Deadline ${esc(d)}" aria-label="Deadline ${esc(d)}">⚑ ${esc(label)}${task.deadlineTime?' '+esc(task.deadlineTime):''}</b>`;
}
function planningFields(t){
  const attr=k=>t?`data-task-edit="${k}" data-id="${esc(t.id)}"`:`name="${k}"`;
  const fields=`<section class="dd-fields">
    <label>Deadline<input type="date" ${attr('deadlineDate')} value="${esc(t?.deadlineDate)}"></label>
    <label>Deadline time<input type="time" ${attr('deadlineTime')} value="${esc(t?.deadlineTime)}"></label>
    <label>Google Calendar<select ${attr('reminder')}>${[['','Off'],['popup','Notification'],['email','Email'],['both','Both']].map(([v,l])=>`<option value="${v}" ${t?.reminder===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <small>Requires active Google sync. Adds a private reminder to your primary calendar. Deadline first (1 day and 30 min before), otherwise work date (15 min before). Default time 09:00.</small>
  </section>`;
  if(!t)return fields;
  const blocks=Store.state.events.filter(e=>e.linkedTaskId===t.id).sort((a,b)=>(a.date+a.startTime).localeCompare(b.date+b.startTime));
  const C=CalendarLogic;
  const total=blocks.reduce((sum,b)=>sum+Math.max(0,C.timeToMinutes(b.endTime)-C.timeToMinutes(b.startTime)),0);
  const today=C.getTodayISO();
  return fields+`<section class="dd-blocks" data-plan="${esc(t.id)}">
   <strong>Time blocks · ${total} / ${Number(t.durationMinutes)||30} min</strong>
   ${blocks.map(b=>`<div><button type="button" data-action="open-event" data-id="${esc(b.id)}">${esc(b.date)} · ${esc(b.startTime)} to ${esc(b.endTime)}</button><button type="button" data-remove-block="${esc(b.id)}" aria-label="Remove block">×</button></div>`).join('')}
   <div><input aria-label="Block date" type="date" value="${t.dueDate>=today?esc(t.dueDate):today}"><input type="time" aria-label="Block start" value="09:00"><input type="number" min="5" max="720" aria-label="Minutes" value="${Math.min(720,Math.max(5,Number(t.durationMinutes)-total||30))}"></div>
   <div><button type="button" data-slot="find">Next free slot</button><button type="button" data-slot="add">+ Add block</button></div><output aria-live="polite"></output>
  </section>`;
}
function blockFree(state,day,start,length,C){
  return start>=0&&start+length<1440&&![...state.events,...state.tasks].some(x=>{
    if(x.completed||!C.includesDay(x,day))return false;
    if(x.allDay)return true;
    if(!x.startTime)return false;
    const a=(x.date||x.dueDate)<day&&x.date?0:C.timeToMinutes(x.startTime);
    const b=x.date&&x.endDate>day?1440:x.endTime?C.timeToMinutes(x.endTime):a+Number(x.durationMinutes||30);
    return a<start+length&&b>start;
  });
}
document.addEventListener('click',ev=>{
  const btn=ev.target.closest('[data-slot],[data-remove-block]');
  if(!btn)return;
  ev.preventDefault();ev.stopPropagation();
  const area=btn.closest('[data-plan]'),S=Store.state,C=CalendarLogic,t=S.tasks.find(x=>x.id===area.dataset.plan);
  if(!t)return;
  if(btn.dataset.removeBlock)return Store.actions.deleteEvent(btn.dataset.removeBlock);
  const [date,time,duration]=area.querySelectorAll('input'),out=area.querySelector('output');
  const n=Number(duration.value);
  if(!date.value||!time.value||n<5||!duration.validity.valid){out.value='Check date, start and minutes.';return}
  let start=C.timeToMinutes(time.value);
  if(btn.dataset.slot==='find'){
    const today=C.getTodayISO(), now=C.timeToMinutes(C.getCurrentTime24());
    let d=date.value<today?today:date.value;
    for(let i=0;i<31;i++,d=C.addDays(d,1)){
      const from=Math.max(540,i?0:start,d===today?now:0);
      for(let m=Math.ceil(from/5)*5;m+n<=1080;m+=5){
        if(!blockFree(S,d,m,n,C))continue;
        date.value=d;time.value=C.minutesToTime(m);
        out.value=t.deadlineDate&&d+time.value>t.deadlineDate+(t.deadlineTime||'23:59')?'After deadline':'Available · '+time.value+' to '+C.minutesToTime(m+n);return;
      }
    }
    out.value='No daytime slot in 31 days.';return;
  }
  if(!blockFree(S,date.value,start,n,C)){out.value='Overlap or past midnight. Try Next free slot.';return}
  const end=C.minutesToTime(start+n);
  if(t.deadlineDate&&date.value+end>t.deadlineDate+(t.deadlineTime||'23:59')&&!confirm('This block ends after the deadline. Schedule anyway?'))return;
  Store.actions.createEvent({title:t.title,linkedTaskId:t.id,projectId:t.projectId,date:date.value,startTime:time.value,endTime:end,stream:'focus',badgeLabel:'Time block',color:'#0F7B6C'});
},true);
