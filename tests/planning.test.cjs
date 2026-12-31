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
 const render=()=>run("DeskPanels.render(Store.state,CalendarLogic.getWeekDays(CalendarLogic.getTodayISO(),1),'')");
 assert.match(render(),/Tasks/);
 const s=ctx.store.state;
 s.preferences.calendarPanels=[{kind:'tasks',id:'one',filter:'deadlines'},{kind:'projects',id:'two'},{kind:'kanban',id:'three',float:true}];
 const result=render();
 assert.match(result,/Deadlines/);assert.match(result,/data-drop-project/);assert.match(result,/data-drop-kanban="review"/);assert.match(result,/is-floating/);
 const evt=s.events[0];ctx.store.actions.openContextMenu(1199,739,'event',evt.id);
 const menu=run('Overlays.renderContextMenu(Store.state)');
 assert.equal((menu.match(/set-event-color/g)||[]).length,10);
 assert.match(menu,/Schedule/);assert.match(menu,/Meetings/);assert.doesNotMatch(menu,/Focus Blocks/);
 assert.ok(s.ui.contextMenu.x<1000);
});
