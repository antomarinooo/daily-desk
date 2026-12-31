const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm'),test=require('node:test');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const cal=html.slice(html.indexOf('    const CalendarLogic ='),html.indexOf('    /**',html.indexOf('    const CalendarLogic =')));
const C=vm.runInNewContext(cal+';CalendarLogic');
const parse=require('../natural-language.js')(C,{PRIORITY_META:{high:{code:'P1',label:'High'}}}).parseQuickInput;
const now=new Date(2026,11,30,11,0);
const cases=[
['Viaje desde hoy hasta mañana','Viaje','2026-12-30','2026-12-31',true,true],
['Vacaciones desde el 4 de enero hasta el 9 de enero','Vacaciones','2027-01-04','2027-01-09',true,true],
['Vacaciones del 4 al 9 de enero','Vacaciones','2027-01-04','2027-01-09',true,true],
['Viaje desde 04/01 hasta 09/01','Viaje','2027-01-04','2027-01-09',true,true],
['Viaje desde el viernes hasta el lunes','Viaje','2027-01-01','2027-01-04',true,true],
['Conference from Monday until Friday','Conference','2027-01-04','2027-01-08',true,true],
['Entrega hasta mañana','Entrega','2026-12-31',null,false,false],
['Entrega hasta el viernes,','Entrega','2027-01-01',null,false,false],
['Entrega hasta el 15 de enero de 2027','Entrega','2027-01-15',null,false,false],
['Entrega hasta 15/01/27','Entrega','2027-01-15',null,false,false],
['Entrega until Jan 15, 2027','Entrega','2027-01-15',null,false,false],
['Enviar archivo para mañana','Enviar archivo','2026-12-31',null,false,false],
['Entregar informe hoy','Entregar informe','2026-12-30',null,false,false],
['Entrega hasta el 5','Entrega','2027-01-05',null,false,false],
['Revisar contrato en 3 días hábiles','Revisar contrato','2027-01-04',null,false,false],
['Reunión el viernes a las 10','Reunión','2027-01-01',null,true,false,'10:00'],
['Reunión mañana a las 12 am','Reunión','2026-12-31',null,true,false,'00:00'],
['Reunión mañana a las 12 pm','Reunión','2026-12-31',null,true,false,'12:00'],
['Llamada el 24 de enero de 10 a 11','Llamada','2027-01-24',null,true,false,'10:00'],
['Evento: Demo en 45 minutos','Demo','2026-12-30',null,true,false,'11:45'],
['Enviar informe mañana por la tarde prioridad alta','Enviar informe','2026-12-31',null,false,false,'15:00'],
['Hacer ejercicio cada lunes a las 8 durante media hora','Hacer ejercicio','2027-01-04',null,false,false,'08:00'],
['Planificar fin de mes 1h30m','Planificar','2026-12-31',null,false,false],
['Review in 2 business days at noon','Review','2027-01-01',null,false,false,'12:00'],
['Reunión desde 10 hasta 12','Reunión',null,null,true,false,'10:00'],
['Meeting from 9am to 11am tomorrow','Meeting','2026-12-31',null,true,false,'09:00'],
['Reunión hasta mañana a las 6pm','Reunión','2026-12-31',null,false,false,'18:00'],
['Revisar hasta nuevo aviso','Revisar hasta nuevo aviso',null,null,false,false],
['Comprar pan','Comprar pan',null,null,false,false],
['Enviar hasta el 31/02/2027','Enviar hasta el 31/02/2027',null,null,false,false],
['Viaje desde 2027-01-08 hasta 2027-01-03','Viaje desde 2027-01-08 hasta 2027-01-03',null,null,false,false]
];
for(const [input,title,date,end,event,allDay,time] of cases)test(input,()=>{
 const r=parse(input,[],[],[],now);
 assert.deepEqual([r.cleanTitle,r.deadlineDate||r.dueDate,r.endDate,r.suggestEvent,r.allDay,r.deadlineTime||r.startTime],[title,date,end,event,allDay,time||null]);
});
test('metadata and ignored chips',()=>{
 const r=parse('Diseñar hasta mañana @Diseño #universidad !alta', [{id:'d',name:'Diseño'}],[{id:'u',name:'Universidad'}],[],now);
 assert.equal(r.cleanTitle,'Diseñar');assert.equal(r.projectId,'d');assert.equal(r.tagIds[0],'u');assert.equal(r.priority,'high');
 const ignored=parse('Entregar hasta mañana',[],[],['date'],now);assert.equal(ignored.cleanTitle,'Entregar hasta mañana');assert.equal(ignored.dueDate,null);
});
test('Date and clock at both ends',()=>{
 const r=parse('Viaje desde el viernes a las 10 hasta el lunes a las 18',[],[],[],now);
 assert.deepEqual([r.cleanTitle,r.dueDate,r.endDate,r.startTime,r.endTime,r.suggestEvent,r.allDay],['Viaje','2027-01-01','2027-01-04','10:00','18:00',true,false]);
});
test('Overnight hours',()=>{
 const r=parse('Turno de 22:00 a 06:00 mañana',[],[],[],now);
 assert.deepEqual([r.cleanTitle,r.dueDate,r.endDate,r.startTime,r.endTime,r.suggestEvent],['Turno','2026-12-31','2027-01-01','22:00','06:00',true]);
});
test('work and deadline are independent',()=>{
 const task=parse('Diseñar mañana hasta el viernes',[],[],[],now);
 assert.equal(task.dueDate,'2026-12-31');assert.equal(task.deadlineDate,'2027-01-01');
 const only=parse('Enviar hasta el viernes a las 18',[],[],[],now);
 assert.equal(only.dueDate,null);assert.equal(only.deadlineTime,'18:00');assert.equal(only.startTime,null);
});
test('independent work time and deadline time',()=>{
 const r=parse('Diseñar mañana a las 10 hasta el viernes a las 18',[],[],[],now);
 assert.equal(r.cleanTitle,'Diseñar');assert.equal(r.startTime,'10:00');assert.equal(r.deadlineTime,'18:00');
 assert.equal(r.dueDate,'2026-12-31');assert.equal(r.deadlineDate,'2027-01-01');
});
test('email noti is opt-in, removable and separate from the title',()=>{
 for(const title of ['Enviar informe hasta el viernes email noti','Reunión mañana a las 10 EMAIL NOTI','Viaje desde mañana hasta el viernes email noti']){
   const r=parse(title,[],[],[],now);
   assert.equal(r.reminder,'email');assert.doesNotMatch(r.cleanTitle,/email noti/i);
   assert.equal(r.suggestEvent,!title.startsWith('Enviar'));
   const off=parse(title,[],[],['email'],now);
   assert.equal(off.reminder,undefined);assert.equal(off.cleanTitle,r.cleanTitle);
 }
 assert.equal(parse('Enviar email mañana',[],[],[],now).reminder,undefined);
 assert.equal(parse('email noti',[],[],[],now).warning,'Add a title before saving.');
});
