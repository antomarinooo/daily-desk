(() => {
  const googleStorage={
    getItem:k=>localStorage.getItem(DDGooglePrefix+k),
    setItem:(k,v)=>localStorage.setItem(DDGooglePrefix+k,v),
    removeItem:k=>localStorage.removeItem(DDGooglePrefix+k)
  };
  const authorizedOrigin = 'https://dailydeskcalendar.vercel.app';
  const clientId = '1036422747620-gkirtv4sdof9a87um2kmm5ffq1lai8s2.apps.googleusercontent.com';
  const apiRoot = 'https://www.googleapis.com/calendar/v3';
  const state = Store.state;
  const today = CalendarLogic.toISODate;
  const clock = d => [d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
  let token='', calendars=[], calendar='', stream='work', active=false, busy=false, message='';
  const profileKey=(calendar,stream)=>'dailyDesk.google.'+JSON.stringify([calendar,stream]);
  const localData=e=>({title:e.title,description:e.description||'',date:e.date,allDay:!!e.allDay,startTime:e.allDay?'':e.startTime,endTime:e.allDay?'':e.endTime,...(e.endDate>e.date?{endDate:e.endDate}:{})});
  function remoteData(e){
    if(e.extendedProperties?.private?.dailyDeskReminder==='1'||e.status==='cancelled'||e.recurrence||e.recurringEventId||!e.start||!e.end||e.eventType&&e.eventType!=='default')return null;
    const day=e.start.date, start=new Date(e.start.dateTime),end=new Date(e.end.dateTime);
    const last=day?CalendarLogic.addDays(e.end.date,-1):today(end);
    return {title:e.summary||'Untitled event',description:e.description||'',date:day||today(start),allDay:!!day,startTime:day?'':clock(start),endTime:day?'':clock(end),...(last>(day||today(start))?{endDate:last}:{})};
  }
  function payload(e){
    const time=(t,date=e.date)=>({dateTime:new Date(date+'T'+t+':00').toISOString()});
    return {summary:e.title,description:e.description||'',start:e.allDay?{date:e.date}:time(e.startTime),end:e.allDay?{date:CalendarLogic.addDays(e.endDate||e.date,1)}:time(e.endTime,e.endDate||e.date)};
  }
  const savedPair=()=>JSON.parse(googleStorage.getItem('dd.google.auto')||'null');
  const scope='https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/calendar.app.created';
  let available=false, renewable=false, expires=0, connecting=false, retryTimer, retries=0, renewal, authTimer;
  let paused=false, attempt=0, owner='', saved=savedPair();
  async function sessionRequest(action,code){
    const response=await fetch('/api/calendar-session',{method:'POST',cache:'no-store',credentials:'same-origin',
      headers:{'Content-Type':'application/json','X-Requested-With':'DailyDesk'},body:JSON.stringify({action,code}),signal:AbortSignal.timeout(18000)});
    if(response.status===401)throw reconnect();
    if(!response.ok)throw Error('Calendar connection unavailable. Try again shortly.');
    return response.json();
  }
  function reconnect(){
    token='';active=false;renewable=false;queued=false;
    return Error('Reconnect Google Calendar on this device to resume sync.');
  }
  function accept(response){
    if(!response.access_token)throw reconnect();
    token=response.access_token;
    expires=Date.now()+1000*Number(response.expires_in||3600);
    renewable=!!response.renewable;
  }
  async function renew(){
    if(!renewable)throw reconnect();
    if(!renewal)renewal=sessionRequest('refresh').then(accept).finally(()=>{renewal=null});
    await renewal;
  }
  async function api(path,method='GET',body,etag){
    if(renewable&&expires-Date.now()<60000)await renew();
    if(!token||Date.now()>=expires)throw reconnect();
    const send=()=>fetch(apiRoot+path,{method,signal:AbortSignal.timeout(25000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined});
    let r=await send();
    if(r.status===401&&renewable){await renew();r=await send()}
    if(r.status===401)throw reconnect();
    if(!r.ok){
      const error=Error('Google Calendar: '+r.status+' '+((await r.json().catch(()=>({}))).error?.message||'Try again later.'));
      error.status=r.status;
      throw error;
    }
    return r.status===204?null:r.json();
  }
  async function pages(path){
    const items=[];let page='';
    do{const r=await api(path+(page?'&pageToken='+encodeURIComponent(page):''));items.push(...(r.items||[]));page=r.nextPageToken}while(page);
    return items;
  }
  let queued=false, timer, lastSuccess=false, failed=false;
  function indicator(el){
    const loading=busy||queued||connecting;
    const label=loading?'Syncing Google Calendar':failed?message:!active?(saved?'Reconnect Google Calendar':'Google Calendar sync off'):lastSuccess?message:'Automatic sync active';
    el.dataset.status=loading?'loading':failed?'error':active?'active':'off';
    const content=loading?'Syncing':failed?'Check connection':active?'Synced':'Calendar off';
    if(el.dataset.caption!==content){
      el.dataset.caption=content;
      el.innerHTML=`<i aria-hidden="true"></i><span>${content}</span>`;
    }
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
  popup.className='desk-dialog sync-popup';popup.setAttribute('aria-labelledby','sync-title');
  popup.innerHTML=`<button type="button" class="account-close" aria-label="Close" data-close>×</button>
    <h2 id="sync-title">Google Calendar</h2><p class="sync-owner"></p><p role="status"></p>
    <small></small><footer><button data-settings>Settings</button><button data-manage-calendars>Calendars</button>
    <button class="primary" data-now>Sync now</button></footer>`;
  document.body.append(popup);
  function openStatus(){draw();popup.showModal()}
  popup.onclick=e=>{
    if(e.target.hasAttribute('data-now')){
      if(active)sync();
      else if(!token)authorize();
      else settings();
    }
    if(e.target.hasAttribute('data-close'))popup.close();
    if(e.target.hasAttribute('data-settings'))settings();
  };
  function settings(){popup.close();Store.actions.setView('settings',{section:'integrations'});draw()}
  function draw(){
    const wait=busy||connecting;
    const label=connecting?'Connecting…':busy||queued?'Syncing…':paused?'Sync paused':active?'Sync enabled':token?'Connected':saved?'Reconnect':'Disconnected';
    const info=!navigator.onLine?'You’re offline. Sync resumes when you’re back online.':connecting?'Connecting to Google…':busy||queued?'Syncing calendars…':message||(active?'Automatic sync active.':saved?'Reconnect to resume your saved calendar pair.':'Connect to sync events on this device.');
    const connectLabel=saved?'Reconnect Google':'Connect Google';
    popup.querySelector('[role=status]').textContent=info;
    popup.querySelector('.sync-owner').textContent=owner;
    popup.querySelector('small').textContent=token?(renewable?'Automatic renewal enabled on this device.':'Temporary session. Reconnect when Google access expires.'):'';
    const action=popup.querySelector('[data-now]');
    action.disabled=wait||!navigator.onLine;
    action.textContent=active?'Sync now':token?'Set up sync':connectLabel;
    document.querySelectorAll('desk-sync').forEach(indicator);
    const q=id=>document.getElementById('gc-'+id);
    if(!q('state'))return;
    q('state').textContent=label;
    if(q('calendar').options.length!==calendars.length||calendars.some((c,i)=>q('calendar').options[i]?.value!==c.id))
      q('calendar').replaceChildren(...calendars.map(c=>new Option(c.summary,c.id)));
    q('calendar').value=calendar;
    for(const key of ['calendar','stream']){
      q(key).closest('label').hidden=!token||!calendars.length;
      q(key).disabled=active||wait||!token;
    }
    q('stream').value=stream;
    q('connect').hidden=!!token&&!!calendars.length;
    q('connect').disabled=wait||!navigator.onLine;
    q('connect').textContent=connecting?'Connecting…':connectLabel+' Calendar';
    q('run').hidden=!token||!calendars.length;
    q('run').disabled=wait||!navigator.onLine;
    q('run').textContent=active?'Sync now':'Start sync';
    q('stop').hidden=!token&&!saved&&!renewable;
    q('stop').disabled=wait;q('stop').textContent='Disconnect this device';
    q('message').textContent=[owner,info,token&&!renewable?'Temporary session. Reconnect when Google access expires.':''].filter(Boolean).join(' · ');
  }
  function persist(){const {version,tasks,events,projects,tags,categories,preferences}=state;Services.repository.saveSnapshot({version,tasks,events,projects,tags,categories,preferences});AppShell.renderApp(state)}
  async function reconcile(calendar,stream){
    const key=profileKey(calendar,stream);
    const all=JSON.parse(localStorage.getItem(DDKey+'.links')||'{}');
    const links=all[key]||JSON.parse(googleStorage.getItem(key)||'{}');
    const save=()=>{all[key]=links;localStorage.setItem(DDKey+'.links',JSON.stringify(all));googleStorage.removeItem(key)};
    save();
    const path='/calendars/'+encodeURIComponent(calendar)+'/events';
    const remote=new Map((await pages(path+'?maxResults=2500&showDeleted=false')).map(e=>[e.id,e]));
    const pending=new Set(remote.keys());
    // A tab opened before another tab's import must not delete that import.
    const disk=JSON.parse(localStorage.getItem(DDKey)||'null');
    if(disk&&JSON.stringify(disk.events.map(e=>[e.id,localData(e)]))!==JSON.stringify(state.events.map(e=>[e.id,localData(e)]))){
      active=false;throw Error('Events changed in another tab. Reload Daily Desk to continue.');
    }
    for(const [id,link] of Object.entries(links)){
      const e=state.events.find(x=>x.id===id&&x.stream===stream),g=remote.get(link.id),url=path+'/'+encodeURIComponent(link.id);
      pending.delete(link.id);
      if(g&&!remoteData(g))continue;
      const data=e&&JSON.stringify(localData(e)),localChanged=data!==link.data;
      if(g&&link.pending&&e){link.data=JSON.stringify(remoteData(g));link.etag=g.etag;delete link.pending;save();continue}
      if(!g&&link.pending)continue;
      if(g&&e&&data===JSON.stringify(remoteData(g))){link.etag=g.etag;link.data=data;save();continue}
      if((!g||g.etag!==link.etag)&&localChanged&&(g||e)){
        active=false;paused=true;googleStorage.setItem('dd.google.paused','1');throw Error('Conflict: '+(e?.title||g?.summary||id)+'. Align the two copies, then start sync again.');
      }
      if(!g){if(e){state.events=state.events.filter(x=>x!==e);persist()}delete links[id]}
      else if(!e){await api(url,'DELETE',null,g.etag);delete links[id]}
      else if(g.etag!==link.etag){Object.assign(e,{endDate:null},remoteData(g));persist();link.etag=g.etag;link.data=JSON.stringify(localData(e))}
      else if(localChanged){const updated=await api(url,'PATCH',payload(e),g.etag);link.etag=updated.etag;link.data=data}
      save();
    }
    for(const rid of pending){
      const g=remote.get(rid),data=remoteData(g);if(!data)continue;
      const id='gc-'+await googleId(calendar+':'+rid);state.events.push({...data,id,stream,color:'#64A9DF',source:'google',projectId:null});links[id]={id:rid,etag:g.etag,data:JSON.stringify(data)};persist();save();
    }
    for(const e of state.events.filter(e=>e.stream===stream)){
      if(!links[e.id]&&/^evt-\d+$/.test(e.id)&&e.source==='local_demo')continue;
      if(links[e.id]&&!links[e.id].pending)continue;
      const link=links[e.id]||{id:await googleId(calendar+':'+e.id),pending:true};links[e.id]=link;save();
      const data=JSON.stringify(localData(e)),g=await api(path,'POST',{id:link.id,...payload(e)});
      links[e.id]={id:g.id,etag:g.etag,data};save();
    }
    message='Last synced '+new Date().toLocaleTimeString();
  }
  async function googleId(value){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return 'dd'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  }
  async function reminders(owner){
    const root='/calendars/'+encodeURIComponent(owner)+'/events';
    const all=JSON.parse(localStorage.getItem(DDKey+'.links')||'{}');
    const prefix='alarm:'+owner+':';
    const pending=new Set(Object.keys(all).filter(k=>k.startsWith(prefix)));
    const commit=()=>localStorage.setItem(DDKey+'.links',JSON.stringify(all));
    for(const t of state.tasks){
      const date=t.deadlineDate||t.dueDate;
      if(!date||t.completed||!['popup','email','both'].includes(t.reminder))continue;
      const start=new Date(date+'T'+((t.deadlineDate?t.deadlineTime:t.startTime)||'09:00'));
      const key=prefix+t.id, prev=all[key];
      if(!Number.isFinite(+start)||+start<=Date.now()){pending.delete(key);continue}
      const signature=JSON.stringify([t.title,date,t.deadlineDate,t.deadlineTime,t.startTime,t.reminder]);
      pending.delete(key);
      if(prev?.signature===signature)continue;
      const offsets=(t.deadlineDate?[1440,30]:[15]).filter(m=>+start-Date.now()>m*60000);
      if(!offsets.length)offsets.push(0);
      const methods=t.reminder==='both'?['popup','email']:[t.reminder];
      const body={summary:(t.deadlineDate?'Deadline · ':'Task · ')+t.title,visibility:'private',transparency:'transparent',
        start:{dateTime:start.toISOString()},end:{dateTime:new Date(+start+300000).toISOString()},
        extendedProperties:{private:{dailyDeskReminder:'1'}},
        reminders:{useDefault:false,overrides:methods.flatMap(method=>offsets.map(minutes=>({method,minutes})))}};
      let id=prev?.id;
      if(id){
        try{await api(root+'/'+encodeURIComponent(id),'PATCH',body)}
        catch(err){if(![404,410].includes(err.status))throw err;id=null}
      }
      if(!id){
        const seed=[DDOwner,t.id,t.updatedAt,t.createdAt,signature].join('|');
        id=await googleId(seed);
        try{await api(root,'POST',{...body,id})}
        catch(err){if(err.status!==409)throw err;await api(root+'/'+id,'PATCH',body)}
      }
      all[key]={id,signature};commit();
    }
    for(const key of pending){
      const url=root+'/'+encodeURIComponent(all[key].id);
      try{
        const item=await api(url);
        if(item.extendedProperties?.private?.dailyDeskReminder==='1')await api(url,'DELETE',null,item.etag);
      }catch(err){if(![404,410].includes(err.status))throw err}
      delete all[key];commit();
    }
  }
  async function reconcileAll(){
    const owner=calendars.find(c=>c.primary)?.id;
    if(!owner)throw Error('Reconnect to identify the Google account.');
    const identity=JSON.parse(localStorage.getItem(DDKey+'.links')||'{}');
    if(identity.googleOwner&&identity.googleOwner!==owner){
      active=false;throw Error('Connect the same Google account used by this workspace.');
    }
    identity.googleOwner=owner;
    localStorage.setItem(DDKey+'.links',JSON.stringify(identity));
    await reminders(owner);
    const key='dd.google.maps.'+owner;
    const mappings=JSON.parse(googleStorage.getItem(key)||'{}');
    if(!mappings[stream] && Object.values(mappings).some(pair=>pair.id===calendar))
      throw Object.assign(Error('This Google calendar is already linked to another Daily Desk calendar.'),{status:409,pair:true});
    if(mappings[stream]&&mappings[stream].id!==calendar){
      throw Object.assign(Error('Choose the previously linked Google calendar for this pair.'),{status:409,pair:true});
    }
    mappings[stream] ||= {id:calendar,managed:false};
    for(const local of TypesAndContracts.EVENT_STREAMS){
      let map=mappings[local.id];
      if(!map){
        const marker='Daily Desk calendar: '+local.id;
        const existing=(await pages('/users/me/calendarList?minAccessRole=owner')).find(c=>c.description===marker);
        const remote=existing || await api('/calendars','POST',{summary:local.label,description:marker});
        map=mappings[local.id]={id:remote.id,managed:true,label:local.label};
        googleStorage.setItem(key,JSON.stringify(mappings));
      }
      if(map.managed && map.label!==local.label){
        await api('/calendars/'+encodeURIComponent(map.id),'PATCH',{summary:local.label});
        map.label=local.label;
      }
      googleStorage.setItem(key,JSON.stringify(mappings));
      await reconcile(map.id,local.id);
    }
  }
  function retry(fn){
    clearTimeout(retryTimer);
    if(navigator.onLine)retryTimer=setTimeout(fn,Math.min(120000,3000*2**Math.min(6,retries++)));
  }
  async function sync(){
    if(!active||!token||connecting)return;
    if(busy){queued=true;return}
    clearTimeout(timer);clearTimeout(retryTimer);queued=false;
    if(!navigator.onLine){draw();return}
    busy=true;failed=false;draw();
    let locked=false;
    try{
      locked=await DDCloud.beforeGoogle();
      if(!locked){message='Waiting for workspace sync';retry(sync);return}
      if(navigator.locks)await navigator.locks.request('dailyDesk.google.sync',reconcileAll);
      else await reconcileAll();
      lastSuccess=true;retries=0;paused=false;
    }catch(err){
      failed=true;message=err.message;
      if(err.status===409&&err.pair){
        active=false;paused=true;googleStorage.setItem('dd.google.paused','1');
      }else if(active&&(!err.status||err.status===429||err.status>=500)){
        message='Sync interrupted. Retrying automatically.';retry(sync);
      }
    }finally{if(locked)DDCloud.afterGoogle();busy=false;if(queued&&active&&!failed)schedule();else queued=false;draw()}
  }
  async function identify(){
    calendars=await pages('/users/me/calendarList?minAccessRole=owner');
    owner=calendars.find(c=>c.primary)?.id||'';
    if(!owner){token='';calendars=[];throw Error('No primary calendar found. Check your Google permissions.')}
    calendar=owner;
    stream=TypesAndContracts.EVENT_STREAMS[0]?.id||'work';
    const mappings=JSON.parse(googleStorage.getItem('dd.google.maps.'+owner)||'{}');
    if(mappings[stream]&&calendars.some(c=>c.id===mappings[stream].id))calendar=mappings[stream].id;
    saved=savedPair();
    if(saved&&(!saved.owner||saved.owner===owner)&&calendars.some(c=>c.id===saved.calendar)&&TypesAndContracts.EVENT_STREAMS.some(s=>s.id===saved.stream)){
      calendar=saved.calendar;stream=saved.stream;
      if(googleStorage.getItem('dd.google.all.'+calendar)&&!googleStorage.getItem('dd.google.paused')){
        active=true;message='Connected.';return;
      }
    }
    message='Choose a calendar pair in Settings to start sync.';
  }
  async function restore(){
    if(connecting||busy||active||!navigator.onLine||location.origin!==authorizedOrigin)return;
    connecting=true;draw();
    try{
      const status=await sessionRequest('status');
      available=!!status.available;
      if(!status.connected&&saved)message='Reconnect to resume your saved calendar pair.';
      if(status.connected&&saved&&!googleStorage.getItem('dd.google.paused')){
        renewable=true;await renew();await identify();failed=false;
      }
    }catch(err){
      failed=true;message=err.message;
      if(saved&&(renewable||err.name==='TypeError'||err.name==='TimeoutError'))retry(restore);
    }finally{connecting=false;draw()}
    if(active)sync();
  }
  let library;
  function prepare(){
    if(window.google?.accounts?.oauth2)return Promise.resolve();
    return library??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://accounts.google.com/gsi/client';
      script.onload=resolve;script.onerror=()=>{library=null;reject(Error('Google sign-in could not load. Check your connection.'))};
      document.head.append(script);
    });
  }
  async function authorize(){
    if(connecting||busy)return;
    if(location.origin!==authorizedOrigin){message='Open Daily Desk at '+authorizedOrigin+' to connect Google.';draw();return}
    connecting=true;failed=false;message='';clearTimeout(retryTimer);draw();
    const id=++attempt;
    function error(err){
      if(id!==attempt)return;
      clearTimeout(authTimer);attempt++;connecting=false;failed=true;message=err.message||'Google sign-in was cancelled.';draw();
    }
    try{
      await prepare();
      const options={client_id:clientId,scope,hint:saved?.owner||undefined,
        error_callback:r=>error(Error(r.type==='popup_failed_to_open'?'Allow popups for Daily Desk, then try again.':'Google sign-in cancelled.')),
        callback:async result=>{
          if(id!==attempt)return;
          clearTimeout(authTimer);
          try{
            if(result.error)throw Error('Google access was not granted. Try again when ready.');
            accept(result.code?await sessionRequest('exchange',result.code):result);
            await identify();
            connecting=false;failed=false;draw();
            if(active)sync();
            else if(popup.open)settings();
          }catch(err){error(err)}
        }};
      authTimer=setTimeout(()=>error(Error('Google sign-in timed out. Try again.')),120000);
      if(available)google.accounts.oauth2.initCodeClient({...options,ux_mode:'popup'}).requestCode();
      else google.accounts.oauth2.initTokenClient(options).requestAccessToken({prompt:saved?.owner?'':'select_account'});
    }catch(err){error(err)}
  }
  document.addEventListener('change',e=>{if(e.target.id==='gc-calendar')calendar=e.target.value;if(e.target.id==='gc-stream')stream=e.target.value});
  const confirmBox=document.createElement('dialog');
  confirmBox.className='desk-dialog';
  confirmBox.setAttribute('aria-labelledby','confirm-sync-title');
  confirmBox.innerHTML='<form method="dialog"><h2 id="confirm-sync-title"></h2><p></p><footer><button value="cancel" autofocus>Cancel</button><button value="yes" class="primary"></button></footer></form>';
  document.body.append(confirmBox);
  function confirmAction(title,detail,label,yes){
    confirmBox.querySelector('h2').textContent=title;
    confirmBox.querySelector('p').textContent=detail;
    confirmBox.querySelector('.primary').textContent=label;
    confirmBox.returnValue='';
    confirmBox.onclose=()=>{if(confirmBox.returnValue==='yes')yes()};
    confirmBox.showModal();
  }
  async function disconnect(){
    if(busy||connecting)return;
    clearTimeout(retryTimer);clearTimeout(timer);attempt++;
    active=false;queued=false;renewable=false;failed=false;paused=false;lastSuccess=false;
    token='';calendars=[];owner='';calendar='';saved=null;
    googleStorage.removeItem('dd.google.auto');googleStorage.removeItem('dd.google.paused');
    connecting=true;draw();
    try{await sessionRequest('disconnect');message='Disconnected on this device.'}
    catch{message='Sync stopped locally. Reconnect to the internet to clear the server session.';failed=true}
    finally{connecting=false;draw()}
  }
  document.addEventListener('click',e=>{
    if(e.target.id==='gc-connect')authorize();
    if(e.target.id==='gc-stop')confirmAction('Disconnect this device?','Your events stay here. Other devices keep their Google Calendar access.','Disconnect',disconnect);
    if(e.target.id==='gc-run'&&calendar){
      if(active)return sync();
      confirmAction('Sync all calendars?','Events, edits and deletions sync both ways. Daily Desk creates any missing calendars in Google.','Start sync',()=>{
        googleStorage.setItem('dd.google.all.'+calendar,'yes');
        saved={calendar,stream,owner};googleStorage.setItem('dd.google.auto',JSON.stringify(saved));
        googleStorage.removeItem('dd.google.paused');paused=false;active=true;sync();
      });
    }
  });
  function schedule(){
    if(!active||!navigator.onLine)return;
    queued=true;draw();clearTimeout(timer);timer=setTimeout(sync,500);
  }
  const signature=()=>JSON.stringify([TypesAndContracts.EVENT_STREAMS,state.tasks.filter(t=>t.reminder).map(t=>[t.id,t.title,t.reminder,t.dueDate,t.deadlineDate,t.deadlineTime,t.startTime,t.completed]),state.events.map(e=>[e.id,e.stream,localData(e)])]);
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
  function resume(){
    if(document.hidden||busy||connecting)return;
    if(active)schedule();
    else if(saved&&renewable&&!paused)restore();
    draw();
  }
  window.addEventListener('online',()=>{if(!active)restore();else resume()});
  window.addEventListener('offline',()=>{queued=false;clearTimeout(timer);draw()});
  window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
  window.addEventListener('storage',e=>{
    if(e.key===DDGooglePrefix+'dd.google.auto'&&!e.newValue){
      active=false;renewable=false;token='';owner='';calendars=[];saved=null;
      clearTimeout(timer);clearTimeout(retryTimer);message='Disconnected on this device.';draw();
    }
  });
  document.addEventListener('visibilitychange',resume);
  document.addEventListener('click',e=>{
    if(e.target.closest('desk-sync,[data-section="integrations"]'))prepare().catch(()=>{});
  },true);
  draw();restore();
  setInterval(()=>{if(!document.hidden&&active&&!queued&&!busy)sync()},60000);
})();
