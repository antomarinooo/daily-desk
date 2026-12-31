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


function itemCommand(raw,kind,item,state,now=new Date()){
  const task=kind==='task', C=CalendarLogic;
  const patch={},palette=TypesAndContracts.EVENT_PALETTE;
  const norm=x=>x.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  let s=raw.trim();
  if(!s)return null;
  const title=s.match(/^(?:t[ií]tulo|nombre|title)\s*:\s*(.+)$/i);
  if(title)return {title:title[1]};
  if(!task){
    const custom=norm(s).match(/^(?:repetir )?cada (?:(\d+) semanas?(?: los)? |los )?([a-z, ]+?)(?: hasta (.+))?$/);
    if(custom&&(custom[1]||/ y |,|hasta /.test(norm(s)))){
      const days=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'];
      const selected=custom[2].split(/\s*(?:,| y )\s*/).map(day=>days.indexOf(day));
      const interval=Number(custom[1]||1);
      if(interval<1||interval>52||selected.includes(-1))return null;
      let until='';
      if(custom[3]){
        const end=NaturalLanguageParser.parseQuickInput('editmarker '+custom[3],[],[],[],now);
        if(!end.dueDate||end.dueDate<item.date||end.cleanTitle!=='editmarker'||end.warning||end.startTime)return null;
        until=end.dueDate;
      }
      return {repeat:['custom',interval,[...new Set(selected)].join(''),item.date,until].join(':')};
    }
  }
  const finish=s.match(/^(?:fin de trabajo|fin del evento|fecha de fin|termina el|work ends|ends on)\s+(.+)$/i);
  if(finish){
    const start=task?item.dueDate:item.date;
    const r=NaturalLanguageParser.parseQuickInput('editmarker '+finish[1],[],[],[],now);
    if(!start||!r.dueDate||r.dueDate<start||r.warning||r.cleanTitle!=='editmarker'||r.tokens.length!==1)return null;
    return {endDate:r.dueDate};
  }
  if(/^(?:sin fecha de fin|un solo d[ií]a|single day)$/i.test(s)){
    if(!task&&!item.allDay&&item.endTime<=item.startTime)return null;
    return {endDate:null};
  }
  if(task){
    if(/^(?:sin hora l[ií]mite|sin hora de deadline)$/i.test(s))return {deadlineTime:null};
    const remove=s.match(/^(?:quitar?|remove) #(.+)$/i);
    if(remove){
      const tag=state.tags.find(t=>norm(t.name)===norm(remove[1])&&item.tagIds?.includes(t.id));
      return tag?{tagIds:item.tagIds.filter(id=>id!==tag.id)}:null;
    }
    const step=s.match(/^(completar?|reabrir|complete|reopen) (?:subtarea|subtask)\s*:?\s+(.+)$/i);
    if(step){
      const match=item.subtasks?.filter(t=>norm(t.title)===norm(step[2]));
      if(match?.length!==1)return null;
      return {subtasks:item.subtasks.map(t=>t===match[0]?{...t,completed:/^comp/i.test(step[1])}:t)};
    }
  }
  const note=s.match(/^(?:nota[s]?|descripci[oó]n|notes?|description)\s*:?\s+(.+)$/i);
  if(note)return {description:note[1]};
  const sub=task&&s.match(/^(?:agrega(?:r)? |add )?(?:subtarea|subtask)\s*:?\s+(.+)$/i);
  if(sub)return {addStep:sub[1]};
  if(/^(?:ren[oó]mbr|renombr|cambia(?:r)? (?:el )?(?:nombre|t[ií]tulo)|rename)/i.test(s))return eventCommand(s,item,state.projects,now);
  const take=re=>{const m=s.match(re);if(m)s=s.replace(re,' ').trim();return m};
  const block=task&&take(/^(?:agrega(?:r)? |add )?(?:bloque(?: de tiempo)?|bloquea|time block|block)\s+/i);
  if(take(/\b(?:sin repetir|no repetir|no repeat|sin repetici[oó]n)\b/i))patch.repeat='';
  if(take(/\b(?:sin proyecto|no project)\b/i))patch.projectId=null;
  if(take(/\b(?:sin prioridad|no priority)\b/i))patch.priority='none';
  if(take(/\b(?:sin notas|clear notes)\b/i))patch.description='';
  if(take(/\b(?:sin notificaciones|sin aviso|no reminders?|sin recordatorios?)\b/i))patch.reminder=null;
  if(task){
    if(take(/\b(?:sin deadline|sin fecha l[ií]mite|no deadline)\b/i))patch.deadlineDate=null;
    if(take(/\b(?:sin fecha(?: de trabajo)?|clear date)\b/i))Object.assign(patch,{dueDate:null,endDate:null});
    if(take(/\b(?:sin hora|todo el d[ií]a|all day)\b/i))patch.startTime=null;
    if(take(/\b(?:sin etiquetas|clear tags)\b/i))patch.tagIds=[];
    if(take(/\b(?:sin categor[ií]a|no category)\b/i))patch.categoryId=null;
    if(take(/\b(?:sin correo|sin email(?: noti)?|no email)\b/i))patch.reminder=item.reminder==='both'?'popup':null;
    if(take(/\b(?:notificaci[oó]n|aviso|popup|notification)\b/i))patch.reminder='popup';
    const status=take(/\b(?:estado )?(pendiente|en progreso|en curso|en revisi[oó]n|completada?|terminada?|hech[ao]|reabrir|in progress|in review|done|todo|reopen)\b/i);
    if(status)patch.status=/pendiente|reabrir|todo|reopen/i.test(status[1])?'todo':/progre|curso/i.test(status[1])?'in_progress':/revi/i.test(status[1])?'review':'done';
    const limit=take(/\b(?:hora (?:del? )?deadline|deadline|hasta|until) (?:a las? |las? |at )(\d{1,2}(?::\d\d)?(?:\s*[ap]m)?)$/i);
    if(limit){
      const time=NaturalLanguageParser.parseQuickInput('editmarker at '+limit[1],[],[],[],now);
      if(!item.deadlineDate||!time.startTime||time.cleanTitle!=='editmarker')return null;
      patch.deadlineTime=time.startTime;
    }
  }
  const streams=[...TypesAndContracts.EVENT_STREAMS,...(task?[{id:'tasks',label:'Tasks'}]:[])];
  for(const [prefix,list,key] of [['calendario|calendar',streams,'stream'],['proyecto|project',state.projects,'projectId'],...(task?[['categor[ií]a|category',state.categories,'categoryId']]:[])]){
    const m=take(new RegExp('(?:^|\\s)(?:'+prefix+')\\s*:?\\s+(?:"([^"]+)"|([^,;]+))','i'));
    if(!m)continue;
    const matches=list.filter(x=>norm(x.label||x.name)===norm(m[1]||m[2]));
    if(matches.length!==1)return null;
    patch[key]=matches[0].id;
  }
  const aliases={verde:'Mint',menta:'Mint',green:'Mint',salvia:'Sage',rojo:'Rose',rosa:'Rose',red:'Rose',azul:'Sky',celeste:'Sky',blue:'Sky',morado:'Lilac',lila:'Lilac',violeta:'Lilac',purple:'Lilac',amarillo:'Butter',yellow:'Butter',naranja:'Peach',orange:'Peach',rosado:'Berry',pink:'Berry',gris:'Stone',gray:'Stone',turquesa:'Lagoon'};
  const color=take(/\b(?:(?:cambia(?:r)? (?:el )?)?color (?:a )?|en )?(verde|menta|green|salvia|rojo|rosa|red|azul|celeste|blue|morado|lila|violeta|purple|amarillo|yellow|naranja|orange|rosado|pink|gris|gray|turquesa|sage|berry|lagoon|butter|sky|lilac|mint|stone|peach|rose)\b/i);
  if(color){
    const key=norm(color[1]),tone=palette.find(c=>norm(c.name)===norm(aliases[key]||key));
    if(!tone)return null;
    Object.assign(patch,{color:tone.hex,customColor:true});
  }
  s=s.replace(/^(?:mu[eé]vel[oa]|mover|cambia(?:r|lo|la)?|p[aá]sal[oa]|pasar|reprograma(?:r|lo|la)?|move(?: it)?|reschedule)(?:\s+(?:el evento|la tarea|the event))?\s+/i,'')
    .replace(/^(?:al|para el|para|to)\s+(?!las? )/i,'').replace(/^para las? /i,'a las ')
    .replace(/^(?:que dure|duraci[oó]n(?: de)?)\s+/i,'').replace(/\b(?:trabajar|trabajo|work date|fecha de trabajo)\s+/i,'')
    .replace(/\s+y\s*$/i,'').replace(/(?:[,;]\s*|\s+y\s+(?!media\b))(?=\D|$)/g,' ').replace(/^[,; ]+|[,; ]+$/g,'').trim();
  if(!task){
    const pri=take(/\b(?:(?:prioridad |priority )(?:alta|media|baja|high|medium|low)|urgente|urgent|p[1234])\b/i);
    if(pri)patch.priority=/^p4$/i.test(pri[0])?'none':/alta|high|urgent|p1/i.test(pri[0])?'high':/media|medium|p2/i.test(pri[0])?'medium':'low';
    s=s.replace(/^[,; ]+|[,; ]+$/g,'');
    if(s){
      const event=eventCommand(s,item,state.projects,now);
      if(!event)return null;
      Object.assign(patch,event);
    }
  }else if(s){
    const r=NaturalLanguageParser.parseQuickInput('editmarker '+s,state.projects,state.tags,['type'],now);
    if(r.warning||r.cleanTitle!=='editmarker')return null;
    if(block){
      const date=r.dueDate||item.dueDate||C.toISODate(now),startTime=r.startTime||item.startTime;
      const duration=r.durationMinutes||item.durationMinutes||30;
      if(!startTime||duration<5||r.endDate||r.deadlineDate||Object.keys(patch).length||r.tokens.some(x=>!['date','time','duration'].includes(x.key)))return null;
      return {block:{date,startTime,duration}};
    }
    for(const k of ['dueDate','endDate','startTime','durationMinutes','deadlineDate','deadlineTime','priority','repeat','projectId'])if(r[k]!=null&&r[k]!=='')patch[k]=r[k];
    if(r.overnight&&!r.dueDate)patch.endDate=C.addDays(item.dueDate||C.toISODate(now),1);
    if(r.startTime&&!r.dueDate&&!item.dueDate)patch.dueDate=C.toISODate(now);
    if(r.reminder)patch.reminder=patch.reminder==='popup'?'both':r.reminder;
    if(r.tagIds.length)patch.tagIds=[...new Set([...(item.tagIds||[]),...r.tagIds])];
  }
  return Object.keys(patch).length&&!block?patch:null;
}

function placeItem(rect,w,h,view){
  const gap=8,left=view.left+gap,top=view.top+gap,right=view.left+view.width-gap,bottom=view.top+view.height-gap;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  if(!rect)return {x:left,y:top};
  const after=rect.right+gap,before=rect.left-w-gap;
  let x=after,y=rect.top;
  if(after+w>right){
    if(before>=left)x=before;
    else{
      x=rect.left;
      y=rect.bottom+gap+h<=bottom||rect.top-top<bottom-rect.bottom?rect.bottom+gap:rect.top-gap-h;
    }
  }
  return {x:clamp(x,left,right-w),y:clamp(y,top,bottom-h)};
}

if(typeof document!=='undefined'){
  const A=Store.actions;
  function preview(input,save){
    const box=input.closest('.event-command'),state=Store.state;
    const kind=input.dataset.kind,task=kind==='task';
    const item=(task?state.tasks:state.events).find(x=>x.id===input.dataset.eventCommand);
    if(!item)return;
    const patch=itemCommand(input.value,kind,item,state);
    const output=box.querySelector('output'),parts=[];
    const labels={dueDate:'Trabajo',date:'Fecha',endDate:'Fin',startTime:'Inicio',endTime:'Hasta',deadlineDate:'Deadline',deadlineTime:'Hora límite',durationMinutes:'Minutos',description:'Notas',repeat:'Repetir',reminder:'Aviso',addStep:'Subtarea',priority:'Prioridad',title:'Título',status:'Estado',color:'Color',stream:'Calendario',projectId:'Proyecto',categoryId:'Categoría',tagIds:'Etiquetas'};
    for(const [k,v] of Object.entries(patch||{})){
      if(k==='repeat'&&v?.startsWith('custom:')){parts.push(window.repeatLabel(v));continue}
      if(k==='subtasks'){
        const changed=v.find((sub,i)=>item.subtasks[i]?.completed!==sub.completed);
        parts.push(changed?(changed.completed?'Completar ':'Reabrir ')+changed.title:'Sin cambios');continue;
      }
      if(k==='customColor'||k==='endDate'&&!v&&!item.endDate)continue;
      if(k==='allDay'){if(v)parts.push('Todo el día');continue}
      if(k==='block'){parts.push(`Bloque ${v.date} · ${v.startTime} · ${v.duration} min`);continue}
      const list={stream:TypesAndContracts.EVENT_STREAMS,projectId:state.projects,categoryId:state.categories}[k];
      const option=list?.find(x=>x.id===v);
      const value=k==='color'?TypesAndContracts.getSoftColorTokens(v).name:k==='priority'?TypesAndContracts.PRIORITY_META[v].code:k==='tagIds'?state.tags.filter(t=>v.includes(t.id)).map(t=>'#'+t.name).join(' '):option?.name||option?.label||v;
      parts.push((labels[k]||k)+' '+(value||'off'));
    }
    output.textContent=patch?parts.join(' · '):input.value.trim()?'Prueba “mañana a las 15”, “color azul” o “prioridad alta”':'';
    box.querySelector('button').disabled=!patch;
    if(!save||!patch)return;
    const {block,addStep,repeat,...changes}=patch;
    if(block){
      const mins=CalendarLogic.timeToMinutes(block.startTime);
      if(!blockFree(state,block.date,mins,block.duration,CalendarLogic)){
        output.textContent='Horario ocupado o fuera del día. Prueba otra hora.';return;
      }
      const end=CalendarLogic.minutesToTime(mins+block.duration);
      if(item.deadlineDate&&block.date+end>item.deadlineDate+(item.deadlineTime||'23:59')&&!confirm('Este bloque termina después del deadline. ¿Agregar igual?'))return;
      A.createEvent({title:item.title,linkedTaskId:item.id,projectId:item.projectId,date:block.date,startTime:block.startTime,endTime:end,stream:'focus',badgeLabel:'Time block',color:item.color||'#0F7B6C'});
    }
    if(addStep)A.addSubtask(item.id,addStep);
    if(Object.keys(changes).length)A[task?'updateTask':'updateEvent'](item.id,changes,'Edit '+kind);
    if(repeat!==undefined&&repeat!==item.repeat)window.setItemRepeat(kind,item.id,repeat);
    if(input.isConnected){input.value='';preview(input,false)}
    const date=changes.date||changes.dueDate||block?.date;
    if(date&&state.ui.currentView==='calendar')A.setCalendarDate(date);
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

  let current,menu;
  const viewport=window.visualViewport;
  function position(){
    const view={left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,width:viewport?.width||innerWidth,height:viewport?.height||innerHeight};
    for(const el of [current,menu]){
      if(!el?.isConnected)continue;
      const ctx=Store.state.ui.contextMenu;
      if(el===menu&&!ctx)continue;
      el.style.setProperty('--available',Math.max(80,view.height-16)+'px');
      const w=el.offsetWidth,h=el.offsetHeight;
      const anchor=el===menu?{left:ctx.x,right:ctx.x-8,top:ctx.y,bottom:ctx.y}:Store.state.ui.drawerItem?.anchor;
      const {x,y}=placeItem(anchor,w,h,view);
      el.style.left=x+'px';el.style.top=y+'px';
    }
  }
  const observer=new ResizeObserver(position);
  function bind(){
    const next=document.querySelector('.item-pop>aside'),m=document.querySelector('.item-menu');
    if(next===current&&m===menu)return;
    observer.disconnect();
    current=next;menu=m;
    if(next)observer.observe(next);
    if(m)observer.observe(m);
    position();
  }
  new MutationObserver(bind).observe(document.getElementById('app'),{childList:true});
  window.addEventListener('resize',position);
  viewport?.addEventListener('resize',position);
  viewport?.addEventListener('scroll',position);
  bind();
}
