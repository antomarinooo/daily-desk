const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm'),test=require('node:test');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const cal=html.slice(html.indexOf('    const CalendarLogic ='),html.indexOf('    /**',html.indexOf('    const CalendarLogic =')));
const C=vm.runInNewContext(cal+';CalendarLogic');
const parser=require('../natural-language.js')(C,{});
const edit=vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../event-edit.js'),'utf8')+';eventCommand',{CalendarLogic:C,NaturalLanguageParser:parser});
const ev={date:'2026-12-30',title:'Lunch',startTime:'12:00',endTime:'13:30'};
const change=(s,e=ev)=>edit(s,e,[],new Date(2026,11,30,11,0));
test('moving preserves title and duration',()=>{
 const x=change('muévelo al viernes a las 16');
 assert.equal(x.date,'2027-01-01');assert.equal(x.endTime,'17:30');assert.ok(!('title' in x));
 assert.equal(change('mañana',{...ev,endDate:'2027-01-01'}).endDate,'2027-01-02');
});
test('duration, time ranges and overnight',()=>{
 assert.equal(change('mañana a las 15 por 1 hora').endTime,'16:00');
 assert.equal(change('de 23 a 1').endDate,'2026-12-31');
 assert.equal(change('hasta las 18').endTime,'18:00');
 assert.equal(change('30 minutos').endTime,'12:30');
 assert.equal(change('tomorrow at 11 pm').endTime,'00:30');
 assert.equal(change('desde mañana hasta el viernes').endDate,'2027-01-01');
});
test('explicit changes and invalid commands',()=>{
 assert.equal(change('todo el día').allDay,true);
 assert.equal(change('email noti').reminder,'email');
 assert.equal(change('sin correo').reminder,null);
 assert.equal(change('cambia el nombre a Clase').title,'Clase');
 for(const s of ['','mañana a las 88:00','foo','31/02/2027','mañana de xyz'])assert.equal(change(s),null,s);
});
test('day swipe distinguishes paging, vertical scroll, cancellation, drag and controls',()=>{
 const handlers={},dates=[];
 const on=(name,fn)=>handlers[name]=fn;
 let moving=false;
 const grid={style:{removeProperty(){}},isConnected:true,clientWidth:390,scrollTop:320,after(){}};
 const panel={style:{},classList:{add(){}},removeAttribute(){},remove(){}};
 const document={addEventListener:on,body:{classList:{contains:()=>moving}},createElement:()=>({content:{firstElementChild:panel}})};
 const Store={state:{ui:{calendarAnchorDate:'2026-12-31'}},actions:{setCalendarDate:d=>dates.push(d)}};
 const src=fs.readFileSync(require('node:path').join(__dirname,'../calendar-tools.js'),'utf8');
 vm.runInNewContext(src.slice(src.indexOf('// Page the mobile timeline')),{Store,CalendarLogic:C,document,window:{addEventListener:on},innerWidth:390,matchMedia:()=>({matches:true}),dayPreviewHTML:()=>''});
 function swipe(x,y,cancel=false,control=false){
   handlers.touchstart({target:{closest:s=>s.includes('#x-scroll')?grid:control},touches:[{clientX:180,clientY:150}]});
   handlers.touchmove({touches:[{clientX:180+x,clientY:150+y}]});
   handlers[cancel?'touchcancel':'touchend']({});
 }
 swipe(-110,3);swipe(120,4);swipe(20,90);swipe(-40,3);swipe(150,0,true);swipe(-110,0,false,true);
 moving=true;swipe(-110,2);
 assert.deepEqual(dates,['2027-01-01','2026-12-30']);
 assert.equal(panel.scrollTop,320);
});
