const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=f=>fs.readFileSync(require('node:path').join(__dirname,'..',f),'utf8');
const html=read('index.html');
const storage=()=>({getItem(k){return this[k]||null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}});
const ctx={matchMedia:()=>({matches:false}),location:{hash:""},localStorage:storage(),document:{addEventListener(){},body:{classList:{add(){},remove(){},toggle(){}}}},addEventListener(){},setTimeout(){},clearTimeout(){},structuredClone,console,crypto,TextEncoder};
ctx.window=ctx;
const run=s=>vm.runInNewContext(s,ctx);
run(read('workspace.js')+'\n'+read('planning.js'));
ctx.DailyDeskNLP=require('../natural-language.js');
const script=Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),m=>m[1]).find(s=>s.includes('const Store ='));
new vm.Script(script);
run(script.slice(0,script.indexOf('    Store.subscribe((nextState)'))+'\nthis.store=Store;this.C=CalendarLogic;');
test('create and move task, preserve independent deadline and render badge',()=>{
 const t=ctx.store.actions.createTask({title:'Retirar pedido en blue express',dueDate:'2027-01-01',deadlineDate:'2027-01-06'});
 ctx.store.actions.updateTask(t.id,{dueDate:'2027-01-02'});
 const next=ctx.store.state.tasks.find(x=>x.id===t.id);
 assert.equal(next.deadlineDate,'2027-01-06');
 assert.match(run('UIComponents.renderTaskRow(Store.state.tasks[0],Store.state)'),/dd-limit/);
 assert.match(ctx.planningFields(next),/Next free slot/);
 const block=ctx.store.actions.createEvent({title:t.title,date:'2027-01-02',startTime:'10:00',endTime:'11:00',linkedTaskId:t.id});
 assert.equal(block.linkedTaskId,t.id);
 const state={events:[block],tasks:[]};
 assert.equal(ctx.blockFree(state,block.date,600,15,ctx.C),false);
 assert.equal(ctx.blockFree(state,block.date,660,15,ctx.C),true);
});
test('merge different fields, simultaneous additions, deletions and preferences',()=>{
 const base={tasks:[{id:'a',title:'one',completed:false},{id:'b'}],preferences:{week:1}};
 const left=structuredClone(base),right=structuredClone(base);
 left.tasks[0].completed=true;left.tasks.pop();left.tasks.push({id:'c'});
 right.tasks[0].title='renamed';right.tasks.push({id:'d'});right.preferences.week=0;
 const result=ctx.combineWorkspace(base,left,right);
 assert.deepEqual(Array.from(result.tasks,t=>t.id),['a','c','d']);
 assert.equal(result.tasks[0].title,'renamed');assert.equal(result.tasks[0].completed,true);
 assert.equal(result.preferences.week,0);
});
test('Google reminders use both channels, skip duplicates, reschedule and cancel',async()=>{
 const source=read('calendar-sync.js'),calls=[];
 const t={title:'Entrega',id:'T',deadlineDate:'2099-01-01',reminder:'both'};
 ctx.state={tasks:[t]};
 ctx.api=async(url,method='GET',body)=>{calls.push({url,method,body});return {extendedProperties:{private:{dailyDeskReminder:'1'}}}};
 run(source.slice(source.indexOf('  async function googleId'),source.indexOf('  async function reconcileAll')));
 await ctx.reminders('owner');await ctx.reminders('owner');
 assert.equal(calls.length,1);assert.equal(calls[0].body.reminders.overrides.length,4);
 t.deadlineDate='2099-01-02';await ctx.reminders('owner');
 assert.equal(calls[1].method,'PATCH');
 t.completed=true;await ctx.reminders('owner');
 assert.equal(calls.at(-1).method,'DELETE');
});
test('two signed-in clients exchange edits, offline changes and deletes',async()=>{
 let row=null;
 const db={from(){let update,rev;return {
   eq(k,v){if(k==='revision')rev=v;return this},select(){return this},insert(v){update=v;return this},update(v){update=v;return this},
   async maybeSingle(){if(update){if(row&&rev!==row.revision)return {data:null};row={revision:1,...structuredClone(update)}}return {data:structuredClone(row)}}
 }}};
 const create=()=>{
   const localStorage=storage();localStorage.setItem('dd.workspace.owner','abc');
   const state={version:3,tasks:[],events:[],projects:[],categories:[],tags:[],preferences:{}};
   const env={...ctx,localStorage,db,Store:{state,receive(data){Object.assign(state,data)}},navigator:{onLine:true},
     Services:{repository:{saveSnapshot(){}}},document:{addEventListener(){},querySelector(){}},setInterval(cb){env.poll=cb}};
   vm.runInNewContext(read('workspace.js')+";DDCloud.login(db,{id:'abc'})",env);
   return env;
 };
 const a=create();await a.poll();a.Store.state.tasks.push({id:'x',title:'Entrega'});await a.poll();
 const b=create();await b.poll();assert.equal(b.Store.state.tasks[0].title,'Entrega');
 b.navigator.onLine=false;b.Store.state.tasks[0].title='Taller';await b.poll();
 a.Store.state.tasks[0].deadlineDate='2027-01-01';await a.poll();
 b.navigator.onLine=true;await b.poll();await a.poll();
 assert.equal(a.Store.state.tasks[0].title,'Taller');assert.equal(b.Store.state.tasks[0].deadlineDate,'2027-01-01');
 b.Store.state.tasks=[];await b.poll();await a.poll();assert.equal(a.Store.state.tasks.length,0);
});
test('calendar home, filtered panels, projects, kanban and event menu',()=>{
 ctx.innerWidth=1200;ctx.innerHeight=740;
 run(read('panels.js'));
 assert.equal(ctx.store.state.ui.currentView,'calendar');
 const render=()=>run("DeskPanels.render(Store.state,CalendarLogic.getWeekDays(CalendarLogic.getTodayISO(),1),'left')");
 assert.match(render(),/Tasks/);
 const s=ctx.store.state;
 s.preferences.calendarPanels=[{kind:'tasks',id:'one',filter:'deadlines'},{kind:'projects',id:'two'},{kind:'kanban',id:'three',float:true}];
 const result=render();
 assert.match(result,/Deadlines/);assert.match(result,/data-drop-project/);assert.match(result,/data-drop-kanban="review"/);assert.match(result,/is-floating/);
 const evt=s.events[0];ctx.store.actions.openContextMenu(1199,739,'event',evt.id);
 const menu=run('Overlays.renderContextMenu(Store.state)');
 assert.equal((menu.match(/ctx-color/g)||[]).length,10);
 assert.match(menu,/Schedule/);assert.match(menu,/Meetings/);assert.doesNotMatch(menu,/Focus Blocks/);
 assert.ok(s.ui.contextMenu.x<1000);
});
test('panels share columns, split left and right and retain kanban stage styling',()=>{
 const s=ctx.store.state;
 s.preferences.calendarPanels=[{id:'1',kind:'tasks'},{id:'2',kind:'projects',col:'second'},{id:'3',kind:'kanban',side:'right'},{id:'4',kind:'tasks',side:'right'}];
 const left=run("DeskPanels.render(Store.state,CalendarLogic.getWeekDays(CalendarLogic.getTodayISO(),1),'left')");
 const right=run("DeskPanels.render(Store.state,CalendarLogic.getWeekDays(CalendarLogic.getTodayISO(),1),'right')");
 assert.equal(left.match(/data-column-id/g).length,2);
 assert.equal(right.match(/data-column-id/g).length,1);
 assert.match(right,/--lane:#eaddfa/);assert.doesNotMatch(left,/panel-board/);
});
test('automatic Google sync covers every calendar, opts out of email, handles opt-in and repeat sync',async()=>{
 const source=read('calendar-sync.js'),calls=[],calendars=[{id:'me',primary:true}],events=new Map();
 const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 const state={events:[
   {id:'a',title:'Meeting',stream:'work',date:'2099-01-01',startTime:'10:00',endTime:'10:30'},
   {id:'b',title:'Workshop',stream:'other',date:'2099-01-02',allDay:true,reminder:'email'}
 ],tasks:[{id:'q',title:'Project',dueDate:'2099-01-01',deadlineDate:'2099-01-02'},{id:'z',title:'No date'}]};
 const env={Store:{state},CalendarLogic:ctx.C,DDKey:'space',DDOwner:'abc',DDGooglePrefix:'',localStorage:storage(),TypesAndContracts:{EVENT_STREAMS:[{id:'work',label:'Meetings'},{id:'other',label:'Other'}]},
   crypto,TextEncoder,async pages(path){if(path.startsWith('/users'))return calendars;return Array.from(events.entries()).filter(([k])=>k.startsWith(path.split('?')[0]+'/')).map(([,v])=>v)},
   async api(url,method,data){calls.push({url,method,data});
     if(url==='/calendars'){const cal={...data,id:'cal'+calendars.length};calendars.push(cal);return cal}
     if(method==='DELETE'){events.delete(url);return {}}
     if(!method)return events.get(url);
     let key=method==='POST'?url+'/'+data.id:url;
     if(method==='POST')assert.ok(!events.has(key));
     const event={...events.get(key),...data,etag:'rev'+calls.length};events.set(key,event);return event;
   }
 };
 vm.runInNewContext(part('  const googleStorage','  async function sessionRequest')+part('  function persist()', '  function retry(fn)')+part('  async function identify()', '  async function restore()')+';this.enabled=()=>active;',env);
 await env.identify();assert.equal(env.enabled(),true);await env.reconcileAll();
 assert.deepEqual(calendars.slice(1).map(c=>c.summary),['Meetings','Other','Tasks']);
 assert.equal(events.size,4);
 for(const event of events.values()){
   assert.equal(event.reminders.useDefault,false);
   assert.equal(event.reminders.overrides.length,event.summary==='Workshop'?1:0);
 }
 const n=calls.length;await env.reconcileAll();assert.equal(calls.length,n);
 state.events[0].reminder='email';state.events[1].reminder=null;
 await env.reconcileAll();
 assert.equal(calls.at(-2).data.reminders.overrides[0].method,'email');
 assert.equal(calls.at(-1).data.reminders.overrides.length,0);
 state.tasks[0].stream='work';
 await env.reconcileAll();await env.reconcileAll();
 assert.equal(events.size,4);
 assert.equal(state.events.length,2);
 assert.equal([...events.keys()].filter(key=>key.startsWith('/calendars/cal1/')).length,3);
});
test('task and event popup have the same actions and start with manual options hidden',()=>{
 const s=ctx.store.state;s.ui.currentView='calendar';
 for(const type of ['event','task']){
  const x=(type==='task'?s.tasks:s.events)[0];
  ctx.store.actions.openDrawer(type,x.id,{getBoundingClientRect:()=>({left:45,top:40})});
  const dialog=run('Overlays.renderDetailDrawer(Store.state)');
  assert.match(dialog,/item-pop/);
  assert.match(dialog,/<details class="item-details"><summary>Más detalles/);
  assert.ok(dialog.indexOf('data-event-command')<dialog.indexOf('<details'));
  assert.ok(dialog.indexOf('<details')<dialog.indexOf('edit="priority"'));
  ctx.store.actions.openContextMenu(15,40,type,x.id);
  const menu=run('Overlays.renderContextMenu(Store.state)');
  assert.equal((menu.match(/ctx-color/g)||[]).length,10);
  assert.equal((menu.match(/ctx-priority/g)||[]).length,4);
  assert.match(menu,/data-menu-field="stream"/);assert.match(menu,/data-menu-field="projectId"/);
 }
});
test('natural language property changes share the inbox parser',()=>{
 const src=read('event-edit.js').split("if(typeof document")[0];
 const {edit,place}=run(src+';({edit:itemCommand,place:placeItem})');
 const s={projects:[{id:'p',name:'Design'}],categories:[{id:'cat',name:'Casa'}],tags:[{id:'1',name:'web'}]};
 const change=(a,k='task')=>edit(a,k,{date:'2026-12-30',startTime:'10:00',endTime:'11:00'},s,new Date(2026,11,30,11));
 for(const k of ['task','event']){
  const p=change('mañana a las 15 por 1 hora, color azul, prioridad alta',k);
  assert.equal(p.priority,'high');assert.equal(p.startTime,'15:00');assert.equal(p.color,'#64A9DF');
  assert.equal(change('calendario Meetings',k).stream,'work');
  assert.equal(change('proyecto Design',k).projectId,'p');
  assert.equal(change('nota: confirmar hora',k).description,'confirmar hora');
  assert.equal(change('cambia el nombre a Compra',k).title,'Compra');
  assert.equal(change('cualquier texto',k),null);
 }
 const p=change('mañana a las 10, hasta el viernes a las 18');
 assert.equal(p.dueDate,'2026-12-31');assert.equal(p.startTime,'10:00');assert.equal(p.deadlineDate,'2027-01-01');assert.equal(p.deadlineTime,'18:00');
 assert.equal(change('media hora','event').endTime,'10:30');
 assert.equal(change('una hora y media','event').endTime,'11:30');
 assert.equal(change('cada 2 semanas los lunes y miércoles hasta el 31 de enero','event').repeat,'custom:2:13:2026-12-30:2027-01-31');
 assert.equal(change('fin del evento mañana','event').endDate,'2026-12-31');
 assert.equal(change('bloque mañana de 9 a 10').block.duration,60);
 assert.equal(change('categoría Casa').categoryId,'cat');
 assert.equal(change('en progreso').status,'in_progress');
 assert.equal(change('#web').tagIds[0],'1');
 assert.equal(change('subtarea: comprar papel').addStep,'comprar papel');
 for(const [width,height] of [[320,568],[390,844],[390,330],[768,390],[1366,768]]){
  const view={width,height,left:0,top:64},w=Math.min(362,width-16),h=Math.min(height-16,340);
  for(const top of [64,height/2,height-50]){
   const {x,y}=place({left:52,right:width>768?280:width-2,top,bottom:top+60},w,h,view);
   assert.ok(x>=8&&x+w<=width-8&&y>=72&&y+h<=height+56);
   if(width>768)assert.equal(x,288);
  }
 }
});
