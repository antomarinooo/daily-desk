(() => {
const K='notion_workspace_v3_en', S=Store.state, C=CalendarLogic;
const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v);return true}catch(e){return false}};
const uid=p=>p+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const REP={'':'Does not repeat',daily:'Every day',weekly:'Every week',monthly:'Every month'};
const snapshot=()=>({version:S.version,projects:S.projects,categories:S.categories,tags:S.tags,tasks:S.tasks,events:S.events,preferences:S.preferences});
const commit=()=>{Services.repository.saveSnapshot(snapshot());AppShell.renderApp(S)};

/* ---------- Recurrence ---------- */
function step(iso,rep,anchor){
  if(rep?.startsWith('custom:')){
    const [,weeks,days,anchorDate,until]=rep.split(':');
    const anchorDay=(C.parseISODate(anchorDate).getDay()+6)%7;
    const monday=C.addDays(anchorDate,-anchorDay);
    for(let offset=1;offset<=7*Number(weeks)+7;offset++){
      const next=C.addDays(iso,offset);
      if(until && next>until)break;
      const week=Math.floor((Date.parse(next)-Date.parse(monday))/604800000);
      if(week%Number(weeks)===0 && days.includes(String(C.parseISODate(next).getDay())))return next;
    }
    return '9999-12-31';
  }
  if(rep!=='monthly')return C.addDays(iso,rep==='daily'?1:7);
  const d=C.parseISODate(iso),y=d.getFullYear(),m=d.getMonth()+1;
  return C.toISODate(new Date(y,m,Math.min(anchor||d.getDate(),new Date(y,m+1,0).getDate())));
}
function shiftedEnd(start,end,next){
  return end>=start ? C.addDays(next,(Date.parse(end)-Date.parse(start))/86400000) : null;
}
function recur(){
  let changed=false;
  S.tasks.filter(t=>t.repeat&&t.completed&&!t.spawned).forEach(t=>{
    const today=C.getTodayISO(), base=t.dueDate||today;
    t.repeatDay=t.repeatDay||C.parseISODate(base).getDate();
    let next=step(base,t.repeat,t.repeatDay);
    while(next<today)next=step(next,t.repeat,t.repeatDay);
    t.spawned=true; changed=true;
    S.tasks.push({...t,id:uid('task'),dueDate:next,endDate:shiftedEnd(base,t.endDate,next),completed:false,completedAt:null,status:'todo',spawned:false,
      subtasks:(t.subtasks||[]).map(s=>({...s,completed:false}))});
  });
  // Events are materialised up to 6 months ahead
  const horizon=C.addDays(C.getTodayISO(),183), series={};
  S.events.filter(e=>e.repeat).forEach(e=>{
    if(!e.seriesId){e.seriesId=uid('series');e.repeatUntil=e.date;e.repeatDay=C.parseISODate(e.date).getDate();changed=true}
    (series[e.seriesId]=series[e.seriesId]||[]).push(e);
  });
  Object.values(series).forEach(list=>{
    const last=list.reduce((a,b)=>(a.repeatUntil>b.repeatUntil?a:b));
    let d=last.repeatUntil, added=false;
    while((d=step(d,last.repeat,last.repeatDay))<=horizon){
      const e={...last,id:uid('evt'),date:d,endDate:shiftedEnd(last.date,last.endDate,d)};S.events.push(e);list.push(e);added=changed=true;
    }
    if(added){const max=list.reduce((m,e)=>e.date>m?e.date:m,'');list.forEach(e=>e.repeatUntil=max)}
  });
  return changed;
}
function setRepeat(kind,id,value){
  const item=(kind==='task'?S.tasks:S.events).find(x=>x.id===id); if(!item)return;
  if(kind==='task'){item.repeat=value;item.spawned=false;if(value){item.dueDate=item.dueDate||C.getTodayISO();delete item.repeatDay}}
  else{
    if(item.seriesId){S.events=S.events.filter(e=>e===item||e.seriesId!==item.seriesId||e.date<=item.date);
      S.events.forEach(e=>{if(e.seriesId===item.seriesId)e.repeat=''});delete item.seriesId}
    item.repeat=value;
  }
  recur();commit();
}
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
window.repeatLabel=rule=>{
  const [,weeks,days,,until]=rule.split(':');
  return 'Every '+(weeks==='1'?'week':weeks+' weeks')+' on '+[...days].map(d=>weekdays[d]).join(', ')+(until?' until '+until:'');
};
const schedule=document.createElement('dialog');
schedule.className='desk-dialog';schedule.setAttribute('aria-label','Custom repeat');
schedule.innerHTML=`<h2>Repeat event</h2><form><label>Every (weeks)<input name="weeks" type="number" min="1" max="52" required></label>
  <fieldset><legend>Repeat on</legend>${[1,2,3,4,5,6,0].map(d=>`<label><input type="checkbox" name="day" value="${d}">${weekdays[d]}</label>`).join('')}</fieldset>
  <label>Until (optional)<input type="date" name="until"></label><p role="status"></p><footer><button type="button">Cancel</button><button>Apply</button></footer></form>`;
document.body.append(schedule);
function chooseRepeat(select){
  const event=S.events.find(x=>x.id===select.dataset.id);
  const prior=event?.repeat||select.dataset.saved||'';
  const start=event?.date||select.form?.elements.date?.value||C.getTodayISO();
  const [,weeks,days,,until]=prior.split(':');
  select.value=prior;
  const form=schedule.querySelector('form'),{weeks:interval,until:end}=form.elements;
  interval.value=weeks||1;end.value=until||'';end.min=start;
  form.querySelector('p').textContent='';
  form.querySelectorAll('[name=day]').forEach(el=>el.checked=(days||String(C.parseISODate(start).getDay())).includes(el.value));
  form.querySelector('[type=button]').onclick=()=>schedule.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const selected=new FormData(form).getAll('day').join('');
    if(!selected){form.querySelector('p').textContent='Choose at least one weekday.';return}
    const rule=['custom',interval.value,selected,start,end.value].join(':');
    schedule.close();
    if(event)setRepeat('event',event.id,rule);
    else{
      for(const option of Array.from(select.options))if(option.value.startsWith('custom:'))option.remove();
      select.add(new Option(repeatLabel(rule),rule));select.value=select.dataset.saved=rule;
    }
  };
  schedule.showModal();
}
let pending='';
['createTask','createEvent'].forEach(name=>{
  const original=Store.actions[name].bind(Store.actions);
  Store.actions[name]=data=>{
    const rep=data.repeat||pending;pending='';
    const before=new Set([...S.tasks,...S.events].map(x=>x.id));
    const out=original(data);
    const made=[...S.tasks,...S.events].find(x=>!before.has(x.id));
    if(rep&&made)setRepeat(name==='createTask'?'task':'event',made.id,rep);
    return out;
  };
});
const dup=Store.actions.duplicateEvent.bind(Store.actions);
Store.actions.duplicateEvent=id=>{dup(id);const c=S.events[S.events.length-1];delete c.seriesId;c.repeat='';commit()};
document.addEventListener('submit',e=>{pending=e.target.querySelector('[name=repeat]')?.value||''},true);

/* ---------- Spanish quick capture ---------- */
const DAYS={domingo:0,lunes:1,martes:2,'miércoles':3,miercoles:3,jueves:4,viernes:5,'sábado':6,sabado:6};
const D=Object.keys(DAYS).join('|');
const nextDay=n=>{const t=C.getTodayISO(),diff=(n-C.parseISODate(t).getDay()+7)%7;return C.addDays(t,diff||7)};
const parse=NaturalLanguageParser.parseQuickInput;
NaturalLanguageParser.parseQuickInput=(raw,projects,tags,ignored=[])=>{
  const skip=new Set(ignored);let text=' '+raw+' ',rep='',day=null;
  const rx=p=>new RegExp('(?<=\\s)(?:'+p+')(?=\\s)','i');
  const swap=(p,fn)=>{text=text.replace(rx(p),(...a)=>fn(...a))};
  if(!skip.has('repeat')){
    swap('cada\\s+('+D+')',(m,d)=>{rep='weekly';day=nextDay(DAYS[d.toLowerCase()]);return ''});
    swap('cada\\s+d[ií]a|todos los d[ií]as|diariamente',()=>{rep='daily';return ''});
    swap('cada semana|semanalmente',()=>{rep='weekly';return ''});
    swap('cada mes|mensualmente',()=>{rep='monthly';return ''});
  }
  if(!skip.has('date')){
    const t=C.getTodayISO();
    if(day)text+=day+' ';
    else{
      swap('pasado mañana',()=>C.addDays(t,2));
      swap('(?<!(?:la|por)\\s)mañana',()=>C.addDays(t,1));
      swap('hoy',()=>t);
      swap('(?:la )?(?:pr[oó]xima semana|semana que viene)',()=>C.addDays(t,7));
      swap('en\\s+(\\d+)\\s+(d[ií]as?|semanas?)',(m,n,u)=>C.addDays(t,n*(/sem/i.test(u)?7:1)));
      swap('(?:(?:el|este|pr[oó]ximo|el pr[oó]ximo)\\s+)?('+D+')',(m,d)=>nextDay(DAYS[d.toLowerCase()]));
    }
  }
  swap('a las?\\s+(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm|de la tarde|de la noche|de la mañana)?',(m,h,min,s)=>{
    h=+h;if(/pm|tarde|noche/i.test(s||'')&&h<12)h+=12;return String(h).padStart(2,'0')+':'+(min||'00')});
  const r=parse(text.trim(),projects,tags,ignored);
  if(/\b(reuni[oó]n|llamada|cita|junta|almuerzo|cena|entrevista)\b/i.test(r.cleanTitle)&&r.startTime&&!skip.has('type'))r.suggestEvent=true;
  if(rep){r.repeat=rep;r.tokens.push({key:'repeat',label:REP[rep]})}
  return r;
};

/* ---------- Backup, blank workspace, theme ---------- */
function download(text,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function replaceData(data){
  const old=get(K);
  if(old&&!put(K+'_previous',old))return alert('Not enough space to keep a safety copy. Export a backup first.');
  if(put(K,JSON.stringify(data)))location.reload();else alert('Could not save the data.');
}
function importFile(file){
  file.text().then(t=>{
    const d=JSON.parse(t);
    if(!['tasks','projects','events','categories','tags'].every(k=>Array.isArray(d[k]))||!d.preferences)throw 0;
    if(confirm('Replace everything here with this backup?'))replaceData(d);
  }).catch(()=>alert('That file is not a valid Daily Desk backup.'));
}
window.savedTheme=()=>get('planify_theme')||'system';
const dark=matchMedia('(prefers-color-scheme: dark)');
const theme=()=>{const m=get('planify_theme')||'system';const night=m==='dark'||(m==='system'&&dark.matches);document.documentElement.classList.toggle('dark',night);document.querySelector('meta[name=theme-color]').content=night?'#0a0a0a':'#ffffff'};
dark.addEventListener('change',theme);theme();
document.addEventListener('click',e=>{
  if(!e.target.closest('[data-theme-toggle]'))return;
  const mode=document.documentElement.classList.contains('dark')?'light':'dark';
  put('planify_theme',mode);theme();
  const control=document.querySelector('[data-x-theme]');if(control)control.value=mode;
});

/* ---------- Injected controls ---------- */
const CTL='px-2.5 py-1.5 text-xs rounded-lg border border-notion-border bg-notion-bg text-notion-text';
const opts=(o,v)=>Object.entries(o).map(([k,l])=>`<option value="${k}" ${k===String(v||'')?'selected':''}>${l}</option>`).join('');
const select=(attr,o,v)=>`<select ${attr} class="${CTL}">${opts(o,v)}</select>`;
function decorate(){
  document.querySelectorAll('form').forEach(f=>{
    if(f.querySelector('[name=repeat]')||!f.querySelector('[name=dueDate],[name=date]'))return;
    f.querySelector('[type=submit]')?.parentElement.insertAdjacentHTML('beforebegin',`<label class="block text-xs my-2">Repeat ${select('name="repeat"',REP,'')}</label>`);
  });
  [['task','[data-task-edit=priority]',S.tasks],['event','[data-event-edit=stream]',S.events]].forEach(([kind,q,list])=>{
    const el=document.querySelector(q);if(!el||document.querySelector(`[data-x-repeat=${kind}]`))return;
    const item=list.find(x=>x.id===el.dataset.id);
    el.parentElement.insertAdjacentHTML('afterend',`<label class="flex items-center gap-2 text-xs my-2">Repeat ${select(`data-x-repeat="${kind}" data-id="${el.dataset.id}"`,REP,item?.repeat)}</label>`);
  });
  const reset=document.querySelector('[data-action=confirm-reset-demo]');
  if(reset&&!document.getElementById('x-settings')){
    const btn=(a,l)=>`<button type="button" data-x="${a}" class="${CTL}">${l}</button>`;
    reset.parentElement.insertAdjacentHTML('afterend',`<div id="x-settings" class="p-4 rounded-xl border border-notion-border space-y-3 text-xs">
      <div class="flex flex-wrap gap-2">${btn('export','Export backup')}${btn('import','Import backup')}${btn('blank','Start blank')}</div>
      <label class="flex items-center gap-2">Remind me ${select('data-x-remind',{'':'Off',0:'At the time',10:'10 min before',30:'30 min before',60:'1 hour before'},get('planify_remind'))}</label>
      <p class="text-notion-muted">Reminders only arrive while Daily Desk is open. Items without a time remind at 9:00.</p></div>`);
  }
}
new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});
document.addEventListener('change',e=>{
  const t=e.target;
  if((t.dataset.xRepeat==='event'||t.name==='repeat') && t.value==='custom'){chooseRepeat(t);return}
  if(t.name==='repeat')t.dataset.saved=t.value;
  if(t.dataset.xRepeat)setRepeat(t.dataset.xRepeat,t.dataset.id,t.value);
  if(t.hasAttribute('data-x-theme')){put('planify_theme',t.value);theme()}
  if(t.hasAttribute('data-x-remind')){
    put('planify_remind',t.value);
    if(t.value!==''){'Notification' in window?Notification.requestPermission().then(p=>{if(p!=='granted')alert('Notifications are blocked. You will only see reminders inside the app.')}):alert('This browser has no notifications; reminders will show inside the app.')}
  }
});
document.addEventListener('click',e=>{
  const a=e.target.closest('[data-x]')?.dataset.x;if(!a)return;
  if(a==='export')download(JSON.stringify(snapshot(),null,2),`planify-backup-${C.getTodayISO()}.json`);
  if(a==='import'){const i=document.createElement('input');i.type='file';i.accept='.json';i.onchange=()=>i.files[0]&&importFile(i.files[0]);i.click()}
  if(a==='blank'&&confirm('Remove all tasks, events, projects and tags? Export a backup first if you want to keep them.'))
    replaceData({...snapshot(),projects:[],categories:[],tags:[],tasks:[],events:[]});
  if(a==='damaged')download(window.__damaged.raw,'planify-damaged-data.json');
  if(a==='close')e.target.closest('.x-note').remove();
});
function note(html){
  const n=document.createElement('div');n.className='x-note';
  n.style.cssText='position:fixed;left:12px;right:12px;bottom:80px;max-width:420px;margin:auto;z-index:999;background:#1F1F1D;color:#fff;padding:12px;border-radius:10px;font-size:13px';
  n.innerHTML=html+' <button data-x="close" style="float:right">✕</button>';document.body.appendChild(n);return n;
}
if(window.__damaged)note('Your saved data could not be read. Demo data is showing and a copy of the original was kept. <button data-x="damaged"><u>Download it</u></button>');

/* ---------- Reminders ---------- */
function remind(){
  const lead=get('planify_remind');if(!lead)return;
  let sent;try{sent=JSON.parse(get('planify_sent'))||[]}catch(e){sent=[]}
  const items=[...S.tasks.filter(t=>!t.completed&&t.dueDate).map(t=>[t,t.dueDate,t.startTime]),...S.events.map(e=>[e,e.date,e.allDay?null:e.startTime])];
  items.forEach(([x,date,time])=>{
    const at=new Date(`${date}T${time||'09:00'}`)-(time?lead*60000:0), key=x.id+'@'+at, late=Date.now()-at;
    if(late<0||late>600000||sent.includes(key))return;
    sent.push(key);
    const body=time?`At ${time}`:'Due today';
    const safe=document.createElement('b');safe.textContent=x.title;
    note(safe.outerHTML+' · '+body);
    if('Notification' in window&&Notification.permission==='granted'){
      navigator.serviceWorker?.getRegistration().then(r=>r?r.showNotification(x.title,{body,tag:key,icon:'icon-192.png'}):new Notification(x.title,{body})).catch(()=>{});
    }
  });
  put('planify_sent',JSON.stringify(sent.slice(-200)));
}
setInterval(remind,30000);

/* ---------- Touch drag and drop (long press) ---------- */
/* Shared mouse and long-press drag feedback. Keep the existing drop handlers. */
{
  let pending,active,timer,frame,point,preview,hover,blockClick=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function emit(node,type){
    const event=new MouseEvent('planify-'+type,{bubbles:true,cancelable:true,clientX:point.x,clientY:point.y});
    Object.defineProperty(event,'dataTransfer',{value:{setData(){}}});
    return !node.dispatchEvent(event);
  }
  function move(p){point={x:p.clientX,y:p.clientY}}
  function arm(e,p,touch){
    const el=e.target.closest('[data-drag-type]');
    if(!el||e.target.closest('input,textarea,select,.card-duration,.x-rz,.x-grip,button:not([data-drag-type],.card-open)'))return;
    move(p);
    pending={el,...point,touch};
    if(touch)timer=setTimeout(begin,460);
  }
  function begin(){
    if(!pending?.el.isConnected)return;
    active=pending.el;
    const {dragType,dragId}=active.dataset;
    const item=(dragType==='task'?Store.state.tasks:Store.state.events).find(x=>x.id===dragId);
    preview=document.createElement('div');
    preview.className='carry';
    preview.setAttribute('aria-hidden','true');
    const label=document.createElement('span');
    label.textContent=item?.title||active.innerText;
    preview.append(label);
    const length=dragType==='event'&&item?.allDay&&item?.endTime==='23:59'&&item?.startTime==='00:00'?60:dragType==='event'&&item?.endTime?CalendarLogic.timeToMinutes(item.endTime)-CalendarLogic.timeToMinutes(item.startTime):item?.durationMinutes;
    document.body.style.setProperty('--slot-height',Math.max(18,(length||30)*56/60-2)+'px');
    document.body.append(preview);
    active.classList.add('x-drag');
    document.body.classList.add('moving');
    emit(active,'dragstart');
    if(pending.touch)navigator.vibrate?.(12);
    draw.x=null;draw();
  }
  const hit=()=>document.elementFromPoint(point.x,point.y);
  function mark(){
    hover?.classList.remove('move-before','move-after','drop-target-active');
    const t=hit();
    hover=null;
    if(!t||active.contains(t)||!emit(t,'dragover'))return;
    hover=t.closest('.drop-target-active')||t.closest('[data-context-id]');
    if(hover&&!hover.classList.contains('drop-target-active'))
      hover.classList.add(active.compareDocumentPosition(hover)&4?'move-after':'move-before');
  }
  function draw(){
    const {x,y}=point;
    const left=Math.max(6,Math.min(x+12,innerWidth-preview.offsetWidth-6));
    preview.style.transform='translate3d('+left+'px,'+(pending?.touch ? Math.max(6,y-58) : Math.min(y+12,innerHeight-50))+'px,0)';
    if(x!==draw.x||y!==draw.y)mark();
    draw.x=x;draw.y=y;
    for(let n=hit();n&&n!==document.body;n=n.parentElement){
      if(n.scrollHeight<=n.clientHeight&&n.scrollWidth<=n.clientWidth)continue;
      const rect=n.getBoundingClientRect(),css=getComputedStyle(n);
      const speed=(v,min,max)=>v<min+30?-7:v>max-30?7:0;
      const dx=/auto|scroll/.test(css.overflowX)?speed(x,rect.left,rect.right):0;
      const dy=/auto|scroll/.test(css.overflowY)?speed(y,rect.top,rect.bottom):0;
      if(dx||dy){n.scrollBy(dx,dy);draw.x=null;break}
    }
    frame=requestAnimationFrame(draw);
  }
  function finish(drop=false){
    clearTimeout(timer);cancelAnimationFrame(frame);
    pending=null;
    if(!active)return;
    blockClick=true;
    setTimeout(()=>blockClick=false,250);
    const source=active,card=preview;
    if(drop)mark();
    const target=drop&&hover&&hit();
    document.body.style.removeProperty('--slot-height');
    hover?.classList.remove('move-before','move-after','drop-target-active');
    hover=null;
    source.classList.remove('x-drag');
    document.body.classList.remove('moving');
    const identity=el=>(el.closest('.todo-pane')?'list:':'grid:')+el.dataset.dragId;
    const old=new Map([...document.querySelectorAll('[data-drag-id]')].map(el=>[identity(el),el.getBoundingClientRect()]));
    active=null;
    if(target)emit(target,'drop');
    emit(document.getElementById('app'),'dragend');
    if(reduced.matches){card.remove();return}
    card.animate([{opacity:1,scale:1},{opacity:0,scale:.98}],{duration:140}).onfinish=()=>card.remove();
    requestAnimationFrame(()=>{
      for(const el of document.querySelectorAll('[data-drag-id]')){
        const prev=old.get(identity(el)),now=el.getBoundingClientRect();
        if(!prev||!now.width)continue;
        const dx=prev.left-now.left,dy=prev.top-now.top;
        if(dx||dy||el.dataset.dragId===source.dataset.dragId)
          el.animate([{transform:'translate('+dx+'px,'+dy+'px)',opacity:el.dataset.dragId===source.dataset.dragId ? 0.75 : 1},{transform:'translate(0,0)',opacity:1}],{duration:185,easing:'cubic-bezier(.2,.8,.25,1)'});
      }
    });
  }
  document.addEventListener('mousedown',e=>{if(e.button===0&&!active)arm(e,e,false)});
  document.addEventListener('dragstart',e=>{if(e.isTrusted&&e.target.closest('[data-drag-type]'))e.preventDefault()},true);
  document.addEventListener('mousemove',e=>{
    if(!pending||pending.touch)return;
    if(!e.buttons)return finish();
    move(e);
    if(!active&&Math.hypot(point.x-pending.x,point.y-pending.y)>5)begin();
  });
  document.addEventListener('mouseup',e=>{if(pending&&!pending.touch){move(e);finish(true)}});
  document.addEventListener('touchstart',e=>e.touches.length===1?arm(e,e.touches[0],true):finish(),{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!pending?.touch)return;
    move(e.touches[0]);
    if(active)e.preventDefault();
    else if(Math.hypot(point.x-pending.x,point.y-pending.y)>9)finish();
  },{passive:false});
  document.addEventListener('touchend',e=>{
    if(!active&&pending?.touch&&pending.el.matches('[data-action="open-event"]')){
      const item=pending.el,p=e.changedTouches[0];
      if(item.isConnected&&Math.hypot(p.clientX-pending.x,p.clientY-pending.y)<=9){
        e.preventDefault();finish();Store.actions.openDrawer('event',item.dataset.id);return;
      }
    }
    if(active){e.preventDefault();move(e.changedTouches[0])}
    finish(true);
  },{passive:false});
  document.addEventListener('touchcancel',()=>finish());
  window.addEventListener('blur',()=>finish());
  window.addEventListener('keydown',e=>{if(e.key==='Escape')finish()});
  window.addEventListener('click',e=>{if(blockClick){e.preventDefault();e.stopImmediatePropagation();blockClick=false}},true);
  window.addEventListener('contextmenu',e=>{if(active){e.preventDefault();e.stopPropagation()}},true);
}

Store.subscribe(()=>{if(recur())commit()});
if(recur())commit();
decorate();remind();
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js');
})();
