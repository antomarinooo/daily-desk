(() => {
  const authorizedOrigin = 'https://dailydeskcalendar.vercel.app';
  const clientId = '1036422747620-gkirtv4sdof9a87um2kmm5ffq1lai8s2.apps.googleusercontent.com';
  const apiRoot = 'https://www.googleapis.com/calendar/v3';
  const state = Store.state;
  const today = CalendarLogic.toISODate;
  const clock = d => [d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
  let token='', calendars=[], calendar='', stream='work', active=false, busy=false, message='', auth;
  const profileKey=(calendar,stream)=>'dailyDesk.google.'+JSON.stringify([calendar,stream]);
  const localData=e=>({title:e.title,description:e.description||'',date:e.date,allDay:!!e.allDay,startTime:e.allDay?'':e.startTime,endTime:e.allDay?'':e.endTime,...(e.endDate>e.date?{endDate:e.endDate}:{})});
  function remoteData(e){
    if(e.status==='cancelled'||e.recurrence||e.recurringEventId||!e.start||!e.end||e.eventType&&e.eventType!=='default')return null;
    const day=e.start.date, start=new Date(e.start.dateTime),end=new Date(e.end.dateTime);
    const last=day?CalendarLogic.addDays(e.end.date,-1):today(end);
    return {title:e.summary||'Untitled event',description:e.description||'',date:day||today(start),allDay:!!day,startTime:day?'':clock(start),endTime:day?'':clock(end),...(last>(day||today(start))?{endDate:last}:{})};
  }
  function payload(e){
    const time=(t,date=e.date)=>({dateTime:new Date(date+'T'+t+':00').toISOString()});
    return {summary:e.title,description:e.description||'',start:e.allDay?{date:e.date}:time(e.startTime),end:e.allDay?{date:CalendarLogic.addDays(e.endDate||e.date,1)}:time(e.endTime,e.endDate||e.date)};
  }
  async function api(path,method='GET',body,etag){
    const r=await fetch(apiRoot+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined});
    if(!r.ok){if(r.status===401){token='';active=false}throw Error(r.status===401?'Session expired. Reconnect Google Calendar.':'Google Calendar: '+r.status+' '+((await r.json()).error?.message||''))}
    return r.status===204?null:r.json();
  }
  async function pages(path){
    const items=[];let page='';
    do{const r=await api(path+(page?'&pageToken='+encodeURIComponent(page):''));items.push(...(r.items||[]));page=r.nextPageToken}while(page);
    return items;
  }
  let queued=false, timer, lastSuccess=false, failed=false;
  function indicator(el){
    const loading=busy||queued;
    const label=loading?'Syncing Google Calendar':failed?message:!active?'Google Calendar sync off':lastSuccess?message:'Automatic sync active';
    el.dataset.status=loading?'loading':failed?'error':active?'active':'off';
    el.textContent=loading?'◌':failed?'!':active?'✓':'○';
    el.setAttribute('aria-label',label);el.title=label;
  }
  customElements.define('desk-sync',class extends HTMLElement {
    connectedCallback(){
      this.setAttribute('role','button');this.tabIndex=0;
      this.setAttribute('aria-haspopup','dialog');this.onclick=()=>openStatus();
      this.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.click()}};
      indicator(this);
    }
  });
  const popup=document.createElement('dialog');
  popup.className='desk-dialog';popup.setAttribute('aria-label','Calendar sync');
  popup.innerHTML='<h2>Calendar sync</h2><p role="status"></p><footer><button data-now>Sync now</button><button data-manage-calendars>Calendars</button><button data-settings>Settings</button><button data-close>Close</button></footer>';
  document.body.append(popup);
  function openStatus(){draw();popup.showModal()}
  popup.onclick=e=>{
    if(e.target.hasAttribute('data-now'))sync();
    if(e.target.hasAttribute('data-close'))popup.close();
    if(e.target.hasAttribute('data-settings')){popup.close();Store.actions.setView('settings',{section:'integrations'})}
  };
  function draw(){
    popup.querySelector('p').textContent=busy||queued?'Syncing calendars…':message||(active?'Automatic sync active':'Google Calendar is disconnected.');
    popup.querySelector('[data-now]').disabled=!active||busy;
    document.querySelectorAll('desk-sync').forEach(indicator);
    const q=id=>document.getElementById('gc-'+id);
    if(!q('state'))return;
    q('state').textContent=active?'Sync enabled':token?'Connected':'Disconnected';
    q('calendar').replaceChildren(...calendars.map(c=>new Option(c.summary,c.id)));q('calendar').value=calendar;
    q('calendar').disabled=active||busy||!token;q('stream').value=stream;q('stream').disabled=active||busy;
    q('connect').hidden=!!token;q('run').hidden=!token;q('run').disabled=busy;q('run').textContent=active?'Sync now':'Start sync';
    q('stop').hidden=!token;q('stop').disabled=busy;q('message').textContent=message;
  }
  function persist(){const {version,tasks,events,projects,tags,categories,preferences}=state;Services.repository.saveSnapshot({version,tasks,events,projects,tags,categories,preferences});AppShell.renderApp(state)}
  async function reconcile(calendar,stream){
    const key=profileKey(calendar,stream),links=JSON.parse(localStorage.getItem(key)||'{}'),save=()=>localStorage.setItem(key,JSON.stringify(links));
    const path='/calendars/'+encodeURIComponent(calendar)+'/events';
    const remote=new Map((await pages(path+'?maxResults=2500&showDeleted=false')).map(e=>[e.id,e]));
    const pending=new Set(remote.keys());
    for(const [id,link] of Object.entries(links)){
      const e=state.events.find(x=>x.id===id&&x.stream===stream),g=remote.get(link.id),url=path+'/'+encodeURIComponent(link.id);
      pending.delete(link.id);
      if(g&&!remoteData(g))continue;
      const data=e&&JSON.stringify(localData(e)),localChanged=data!==link.data;
      if(g&&link.pending&&e){link.data=JSON.stringify(remoteData(g));link.etag=g.etag;delete link.pending;save();continue}
      if(!g&&link.pending)continue;
      if(g&&e&&data===JSON.stringify(remoteData(g))){link.etag=g.etag;link.data=data;save();continue}
      if((!g||g.etag!==link.etag)&&localChanged&&(g||e)){
        active=false;throw Error('Conflict: '+(e?.title||g?.summary||id)+'. Align the two copies, then start sync again.');
      }
      if(!g){if(e){state.events=state.events.filter(x=>x!==e);persist()}delete links[id]}
      else if(!e){await api(url,'DELETE',null,g.etag);delete links[id]}
      else if(g.etag!==link.etag){Object.assign(e,{endDate:null},remoteData(g));persist();link.etag=g.etag;link.data=JSON.stringify(localData(e))}
      else if(localChanged){const updated=await api(url,'PATCH',payload(e),g.etag);link.etag=updated.etag;link.data=data}
      save();
    }
    for(const rid of pending){
      const g=remote.get(rid),data=remoteData(g);if(!data)continue;
      const id='gc-'+crypto.randomUUID();state.events.push({...data,id,stream,color:'#64A9DF',source:'google',projectId:null});links[id]={id:rid,etag:g.etag,data:JSON.stringify(data)};persist();save();
    }
    for(const e of state.events.filter(e=>e.stream===stream)){
      if(links[e.id]&&!links[e.id].pending)continue;
      const link=links[e.id]||{id:crypto.randomUUID().replaceAll('-',''),pending:true};links[e.id]=link;save();
      const data=JSON.stringify(localData(e)),g=await api(path,'POST',{id:link.id,...payload(e)});
      links[e.id]={id:g.id,etag:g.etag,data};save();
    }
    message='Last synced '+new Date().toLocaleTimeString();
  }
  async function reconcileAll(){
    const owner=calendars.find(c=>c.primary)?.id;
    if(!owner)throw Error('Reconnect to identify the Google account.');
    const key='dd.google.maps.'+owner;
    const mappings=JSON.parse(localStorage.getItem(key)||'{}');
    if(!mappings[stream] && Object.values(mappings).some(pair=>pair.id===calendar))
      throw Error('This Google calendar is already linked to another Daily Desk calendar.');
    mappings[stream] ||= {id:calendar,managed:false};
    for(const local of TypesAndContracts.EVENT_STREAMS){
      let map=mappings[local.id];
      if(!map){
        const marker='Daily Desk calendar: '+local.id;
        const existing=(await pages('/users/me/calendarList?minAccessRole=owner')).find(c=>c.description===marker);
        const remote=existing || await api('/calendars','POST',{summary:local.label,description:marker});
        map=mappings[local.id]={id:remote.id,managed:true,label:local.label};
        localStorage.setItem(key,JSON.stringify(mappings));
      }
      if(map.managed && map.label!==local.label){
        await api('/calendars/'+encodeURIComponent(map.id),'PATCH',{summary:local.label});
        map.label=local.label;
      }
      localStorage.setItem(key,JSON.stringify(mappings));
      await reconcile(map.id,local.id);
    }
  }
  async function sync(){
    if(!active||!token)return;if(busy){queued=true;return} queued=false;busy=true;failed=false;draw();
    try{if(navigator.locks)await navigator.locks.request('dailyDesk.google.sync',reconcileAll);else await reconcileAll();lastSuccess=true}
    catch(err){failed=true;message=err.message}finally{busy=false;if(queued&&active)schedule();else queued=false;draw()}
  }
  document.addEventListener('change',e=>{if(e.target.id==='gc-calendar')calendar=e.target.value;if(e.target.id==='gc-stream')stream=e.target.value});
  document.addEventListener('click',async e=>{
    if(e.target.id==='gc-stop'){active=false;queued=false;failed=false;localStorage.removeItem('dd.google.auto');google.accounts.oauth2.revoke(token,()=>{});token='';calendars=[];message='Disconnected';draw()}
    if(e.target.id==='gc-run'){
      if(!calendar)return;
      if((!active||!localStorage.getItem('dd.google.all.'+calendar))&&!confirm('Sync all Daily Desk calendars? The selected pair stays linked. Other calendars will be created in Google. Existing events and subsequent edits and deletions sync both ways.'))return;
      localStorage.setItem('dd.google.all.'+calendar,'yes');active=true;localStorage.setItem('dd.google.auto',JSON.stringify({calendar,stream}));await sync();
    }
    if(e.target.id!=='gc-connect')return;
    if(location.origin!==authorizedOrigin){message='Open Daily Desk at '+authorizedOrigin+' to connect Google.';draw();return}
    try{
      if(!window.google?.accounts?.oauth2){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=resolve;s.onerror=()=>reject(Error('Google sign-in could not load.'));document.head.append(s)});message='Google sign-in ready. Click Connect to authorize.';draw();return}
      auth=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/calendar.app.created',callback:async r=>{
        try{if(r.error)throw Error(r.error);token=r.access_token;calendars=await pages('/users/me/calendarList?minAccessRole=owner');calendar=(calendars.find(c=>c.primary)||calendars[0])?.id||'';const saved=JSON.parse(localStorage.getItem('dd.google.auto')||'null');if(saved&&calendars.some(c=>c.id===saved.calendar)){
          calendar=saved.calendar;stream=saved.stream;
          if(localStorage.getItem('dd.google.all.'+calendar)){active=true;await sync()}
          else message='Your existing pair is selected. Start sync to include all calendars.';
        }else message='Choose the first calendar pair and start sync.'}catch(err){token='';message=err.message}draw()
      }});auth.requestAccessToken();
    }catch(err){message=err.message;draw()}
  });
  function schedule(){
    if(!active)return;
    queued=true;draw();clearTimeout(timer);timer=setTimeout(sync,500);
  }
  const signature=()=>JSON.stringify([TypesAndContracts.EVENT_STREAMS,state.events.map(e=>[e.id,e.stream,localData(e)])]);
  let previous=signature();
  function observe(){const current=signature();if(current!==previous){previous=current;schedule()}draw()}
  const originalSave=Services.repository.saveSnapshot.bind(Services.repository);
  Services.repository.saveSnapshot=(snapshot)=>{
    const result=originalSave(snapshot);
    if(active)queueMicrotask(observe);
    return result;
  };
  Store.subscribe(observe);
  document.addEventListener('input',e=>{if(e.target.matches('[data-event-edit]'))observe()});
  window.addEventListener('online',schedule);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
  draw();setInterval(()=>{if(!document.hidden)sync()},60000);
})();
