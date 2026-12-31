// Cloud workspace. Google credentials and device settings never enter snapshots.
const DDGuest='notion_workspace_v3_en';
const DDOwner=localStorage.getItem('dd.workspace.owner')||'';
const DDKey=DDGuest+(DDOwner?':'+DDOwner:'');
const DDGooglePrefix=DDOwner?'dd.'+DDOwner+'.':'';
const DDGroups=['tasks','events','projects','tags','categories'];
const stable=v=>JSON.stringify(v,(_,o)=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.keys(o).sort().map(k=>[k,o[k]])):o);
function combineWorkspace(base,local,remote){
  if(!remote)return local;
  const same=(a,b)=>stable(a)===stable(b);
  function merge(b,l,r){
    if(same(b,l))return r;
    if(same(b,r)||same(r,l))return l;
    if(!l||!r)return l||r;
    const result={...r};
    for(const k of new Set([...Object.keys(b||{}),...Object.keys(l)])){
      if(!same(b?.[k],l[k])){if(k in l)result[k]=l[k];else delete result[k]}
    }
    return result;
  }
  const out={version:3,preferences:merge(base?.preferences,local.preferences,remote.preferences),
    links:merge(base?.links||{},local.links||{},remote.links||{})};
  const byId=xs=>new Map((xs||[]).map(x=>[x.id,x]));
  for(const group of DDGroups){
    const b=byId(base?.[group]),l=byId(local[group]),r=byId(remote[group]);
    const order=same([...b.keys()],[...l.keys()])?[...r.keys(),...l.keys()]:[...l.keys(),...r.keys()];
    out[group]=[...new Set(order)].map(id=>merge(b.get(id),l.get(id),r.get(id))).filter(Boolean);
  }
  return out;
}
const DDCloud=(()=>{
  let ready=false,started=false,db,baseline,timer,working,status='Local only',googleBusy=false;
  const set=s=>{status=s;const node=document.querySelector('[data-cloud-status]');if(node&&node.textContent!==s)node.textContent=s};
  const key=DDKey+'.base';
  const read=k=>JSON.parse(localStorage.getItem(k)||'null');
  function snapshot(){
    const {version,tasks,events,projects,categories,tags,preferences}=Store.state;
    return structuredClone({version,tasks,events,projects,categories,tags,preferences,links:read(DDKey+'.links')||{}});
  }
  const same=(a,b)=>stable(a)===stable(b);
  function restore(data){
    const {links,...state}=data;
    localStorage.setItem(DDKey+'.links',JSON.stringify(links||{}));
    if(!same(state,{...snapshot(),links:undefined})){
      Store.receive(structuredClone(state));
    }
  }
  function schedule(){
    if(!db)return;
    clearTimeout(timer);set('Changes pending');timer=setTimeout(sync,750);
  }
  async function exchange(){
    if(!db||googleBusy||!navigator.onLine){if(db&&!navigator.onLine)set('Offline · saved locally');return false}
    const table=()=>db.from('daily_desk_workspaces');
    const res=await table().select('revision,payload').eq('user_id',DDOwner).maybeSingle();
    if(res.error)throw res.error;
    const row=res.data;
    if(!db||googleBusy)return false;
    const local=snapshot(), remote=row?.payload;
    const first=!baseline&&localStorage.getItem(DDKey+'.fresh');
    const merged=first&&remote?combineWorkspace(read(DDKey+'.fresh'),local,remote):combineWorkspace(baseline,local,remote);
    if(!same(merged,remote)){
      const result=await (row?table().update({payload:merged,revision:row.revision+1}).eq('user_id',DDOwner).eq('revision',row.revision):
        table().insert({user_id:DDOwner,payload:merged})).select('revision').maybeSingle();
      if(result.error?.code==='23505'||(!result.error&&!result.data)){schedule();return false}
      if(result.error)throw result.error;
    }
    if(!db)return false;
    const latest=snapshot();
    const next=same(local,latest)?merged:combineWorkspace(local,latest,merged);
    if(!same(latest,next))restore(next);
    if(!same(baseline,merged))localStorage.setItem(key,JSON.stringify(merged));
    baseline=merged;ready=true;localStorage.removeItem(DDKey+'.fresh');
    if(!same(next,merged))schedule();else set('Synced · '+new Date().toLocaleTimeString());
    return true;
  }
  function sync(){
    if(!working)working=exchange().catch(e=>{console.warn(e.name);set('Sync failed · retrying');return false}).finally(()=>{working=null});
    return working;
  }
  function login(client,user){
    const id=user?.id||'';
    if(id!==DDOwner){
      db=null;
      if(id&&!localStorage.getItem(DDGuest+':'+id)){
        const k=DDGuest+':'+id, original=read(DDGuest);
        const importHere=original&&confirm('Include the tasks, projects and calendar data on this device in '+user.email+'? Cancel to use only your cloud workspace.');
        const seed=importHere?original:DemoData.createInitialState();
        if(!importHere){for(const field of DDGroups)seed[field]=[];localStorage.setItem(k+'.fresh',JSON.stringify({...seed,links:{}}))}
        localStorage.setItem(k,JSON.stringify(seed));
        if(importHere){
          for(const name of Object.keys(localStorage).filter(n=>/^(dailyDesk\.google\.|dd\.google\.)/.test(n))){
            localStorage.setItem('dd.'+id+'.'+name,localStorage.getItem(name));localStorage.removeItem(name);
          }
          if(localStorage.getItem(DDGuest+'.links')){
            localStorage.setItem(k+'.links',localStorage.getItem(DDGuest+'.links'));
            localStorage.removeItem(DDGuest+'.links');
          }
          localStorage.removeItem(DDGuest);
        }
      }
      localStorage.setItem('dd.workspace.owner',id);location.reload();return;
    }
    if(started)return;
    started=true;
    if(!id){ready=true;return}
    db=client;baseline=read(key);set('Connecting…');
    const save=Services.repository.saveSnapshot.bind(Services.repository);
    Services.repository.saveSnapshot=s=>{save(s);schedule()};
    addEventListener('online',sync);
    document.addEventListener('visibilitychange',sync);
    setInterval(()=>{if(!document.hidden)return sync()},15000);
    sync();
  }
  addEventListener('storage',e=>{if(e.key==='dd.workspace.owner'&&e.newValue!==DDOwner)location.reload()});
  return {login,schedule,get status(){return status},async beforeGoogle(){
    if(!started||googleBusy||(!db&&DDOwner))return false;
    if(db&&!(await sync()))return false;
    googleBusy=true;return ready;
  },afterGoogle(){googleBusy=false;if(db)sync()}};
})();
