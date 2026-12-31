const Desk=(()=>{
 const closed=new Set();
 const modes={day:['1D','Day'],ndays:[null,'Multi-day'],week:['1W','Week'],'2week':['2W','2 weeks'],'3week':['3W','3 weeks'],month:['M','Month'],agenda:['A','Agenda']};
 const navWide=()=>document.documentElement.classList.contains('wide-nav');
 try{document.documentElement.classList.toggle('wide-nav',localStorage.getItem('planify_navigation')==='wide')}catch{}
 function toggleNav(){
   const wide=document.documentElement.classList.toggle('wide-nav');
   const trigger=document.querySelector('.rail [data-action=toggle-sidebar]');
   if(trigger){
     trigger.title=wide?'Collapse sidebar':'Expand sidebar';
     trigger.querySelector('.nav-name').textContent=trigger.title;
     trigger.setAttribute('aria-label',trigger.title);
     trigger.setAttribute('aria-expanded',String(wide));
   }
   try{localStorage.setItem('planify_navigation',wide?'wide':'compact')}catch{}
 }
 const themeIcons=()=>icon('moon','moon-mark')+icon('sun','sun-mark');
 const widths={nav:[176,340,212],tasks:[176,400,250]};
 const sizeKey=k=>'planify_width_'+k;
 const limit=(k,v)=>Math.min(widths[k][1],Math.max(widths[k][0],v));
 function applyWidth(k,v){
   const size=limit(k,Math.round(v));
   document.documentElement.style.setProperty('--'+k+'-width',size+'px');
   document.querySelector('[data-resize="'+k+'"]')?.setAttribute('aria-valuenow',size);
   return size;
 }
 for(const k of Object.keys(widths)){
   try{const value=Number(localStorage.getItem(sizeKey(k)));if(value)applyWidth(k,value)}catch{}
 }
 function grip(k){
   const [min,max,normal]=widths[k];
   return `<div role="separator" aria-orientation="vertical" aria-label="Resize ${k==='nav'?'navigation':'tasks'}" tabindex="0" data-resize="${k}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${parseInt(document.documentElement.style.getPropertyValue('--'+k+'-width'))||normal}"></div>`;
 }
 function sizePanel(k,w){
   const wide=w>=125;
   if(k==='nav'&&navWide()!==wide)toggleNav();
   if(k==='nav'&&!wide)return;
   const size=applyWidth(k,w);
   try{localStorage.setItem(sizeKey(k),size)}catch{}
 }
 document.addEventListener('pointerdown',e=>{
   const handle=e.target.closest('[data-resize]');
   if(!handle||e.button!==0)return;
   e.preventDefault();
   const k=handle.dataset.resize,base=handle.parentElement.getBoundingClientRect().left;
   handle.setPointerCapture(e.pointerId);
   document.documentElement.classList.add('panel-sizing');
   handle.onpointermove=p=>sizePanel(k,p.clientX-base);
   handle.onlostpointercapture=()=>{
     handle.onpointermove=null;
     document.documentElement.classList.remove('panel-sizing');
   };
 });
 document.addEventListener('keydown',e=>{
   const handle=e.target.closest('[data-resize]');if(!handle)return;
   const k=handle.dataset.resize;
   const width=handle.parentElement.offsetWidth;
   const value={ArrowLeft:width<=176?58:width-12,ArrowRight:Math.max(176,width+12),Home:58,End:widths[k][1],Enter:widths[k][2]}[e.key];
   if(value){e.preventDefault();e.stopPropagation();sizePanel(k,value)}
 },true);
 document.addEventListener('dblclick',e=>{
   const k=e.target.dataset.resize;if(k)sizePanel(k,widths[k][2]);
 });
 document.addEventListener('change',e=>{
   if(!e.target.matches('[name=allDay]'))return;
   e.target.form.querySelectorAll('.ev-time').forEach(label=>{
     label.hidden=e.target.checked;
     label.querySelector('input').disabled=e.target.checked;
   });
 });
 function rail(state){
   const item=(name,glyph,attributes,selected=false,extra='')=>
     `<button title="${esc(name)}" aria-label="${esc(name)}" ${attributes} class="nav-link ${extra} ${selected?'selected':''}" ${selected?'aria-current="page"':''}>
       <span class="nav-icon">${glyph}</span><span class="nav-name">${esc(name)}</span>
     </button>`;
   const view=([id,label,glyph])=>item(label,icon(glyph),`data-action="navigate" data-view="${id}"`,state.ui.currentView===id&&!(id==='projects'&&state.ui.selectedProjectId));
   const modal=(label,glyph,type)=>item(label,icon(glyph),`data-action="open-modal" data-modal="${type}"`);
   const projects=state.projects.filter(p=>p.status!=='archived');
   return `<aside class="rail" aria-label="Navigation">${grip("nav")}<div class="rail-scroll"><img class="desk-brand full-brand" src="daily-desk-logo.svg" width="140" height="40" alt="Daily Desk"><img class="desk-brand compact-brand" src="favicon.svg" width="28" height="28" alt="Daily Desk">
    ${item(navWide()?'Collapse sidebar':'Expand sidebar',icon('panel-left'),`data-action="toggle-sidebar" data-desk="expand" aria-expanded="${navWide()}"`,false,'nav-toggle')}
    ${item('Today',`<span class="day-icon">${new Date().getDate()}</span>`,'data-action="navigate" data-view="today"',state.ui.currentView==='today')}
    ${modal('Search','search','quickSearch')}
    ${item('Focus',icon('timer'),'data-open-focus')}
    ${modal('New task','plus','createTask')}
    <hr>
    ${[['calendar','Calendar','calendar-days'],['inbox','Inbox','inbox'],['upcoming','Upcoming','calendar-clock'],['tasks','All tasks','list-checks'],['projects','Projects','layers'],['completed','Completed','circle-check']].map(view).join('')}
    <hr>
    ${projects.map((p,i)=>item(p.name,icon(p.icon||'folder'),`data-pin="${esc(p.id)}" data-drop-project="${esc(p.id)}"`,state.ui.currentView==='projects'&&state.ui.selectedProjectId===p.id,'nav-project tint-'+i%4)).join('')}
    ${modal('New project','plus','createProject')}
    <div style="flex:1"></div><hr>
    ${item('Switch theme',themeIcons(),'data-theme-toggle')}

    ${[['settings','Settings','settings']].map(view).join('')}
   </div><desk-sync></desk-sync><daily-desk-account placement="${navWide()?'wide':'compact'}"></daily-desk-account></aside>`;
 }
 function tasks(state,week){
   const list=state.tasks.filter(t=>!t.completed||window.PLDone?.()!=='hide');
   const groups=[['Unscheduled',t=>!t.dueDate||!t.startTime],['This week',t=>week.some(d=>d.iso===t.dueDate)],['Later',t=>t.dueDate>week[6].iso],['Earlier',()=>true],['Completed',t=>t.completed]];
   let rest=list;
   return `<aside class="todo-pane">${grip("tasks")}
    <div class="todo-title"><strong>Tasks</strong><button data-action="open-modal" data-modal="createTask" title="New task">${icon('plus')}</button><button data-desk="filters" title="Calendar and filters">${icon('list-filter')}</button></div>
    <div class="todo-scroll overflow-y-auto">${groups.map(([name,test],i)=>{
      const match=t=>name==='Completed'?t.completed:!t.completed&&test(t);const rows=rest.filter(match);rest=rest.filter(t=>!match(t));
      if(!rows.length&&i)return '';
      return `<details data-folder="${i}" ${closed.has(i)?'':'open'}><summary>${icon('chevron-right')}${name}<small>${rows.length}</small></summary>
       <div>${rows.map(t=>`<div class="todo-item" data-complete="${!!t.completed}" data-drag-type="task" data-drag-id="${esc(t.id)}" data-context-id="${esc(t.id)}" data-context-type="task">
        <input type="checkbox" class="notion-checkbox" ${t.completed?'checked':''} aria-label="${t.completed?'Reopen':'Complete'} task" data-action="toggle-task" data-id="${esc(t.id)}">
        <div role="button" tabindex="0" data-action="open-task" data-id="${esc(t.id)}" title="${esc(t.title)}">${esc(t.title)} ${deadlineBadge(t)}</div>${icon('grip-vertical')}
       </div>`).join('')}</div>
       ${!i?`<button class="todo-new" data-action="open-modal" data-modal="createTask">${icon('plus')} New task</button>`:''}
      </details>`
    }).join('')}</div>
    <button class="all-tasks" data-action="navigate" data-view="tasks">${icon('list-checks')} All tasks ${icon('arrow-up-right')}</button>
   </aside>`;
 }
 function toolbar(date,mode,iso){
   const thu=new Date(date);thu.setDate(date.getDate()+4-(date.getDay()||7));
   const week=Math.ceil(((Date.UTC(thu.getFullYear(),thu.getMonth(),thu.getDate())-Date.UTC(thu.getFullYear(),0,1))/86400000+1)/7);
   return `<div class="planner-bar">
    <button data-desk="tasks" title="Toggle tasks">${icon('panel-left')}</button>
    <label class="mobile-month">${date.toLocaleDateString("en",{month:"short",year:"numeric"})}<input aria-label="Choose date" type="date" value="${iso}" data-pick-day></label><button class="month-title" data-desk="filters">${date.toLocaleDateString('en',{month:'long',year:'numeric'})} ${icon('chevron-down')}</button>
    ${mode==='week'?`<span>W${week}</span>`:''}
    <div style="flex:1"></div>
    <button data-action="cal-prev" title="Previous">${icon('chevron-left')}</button>
    <button data-action="cal-next" title="Next">${icon('chevron-right')}</button>
    <button data-action="cal-today" class="today-key">Today</button>
    <div class="mode-strip" role="group" aria-label="Calendar view">${Object.entries(modes).map(([v,[short,label]])=>`<button data-action="cal-mode" data-mode="${v}" aria-label="${label}" title="${label}" aria-pressed="${mode===v}">${short||window.PLDays+'D'}</button>`).join('')}</div>
    <button class="new-event" data-action="open-modal" data-modal="createEvent" data-default-date="${iso}" title="New event">${icon('plus')}<span>Event</span></button>
   </div>`;
 }
 document.addEventListener('toggle',e=>{
   if(e.target.matches('details[data-folder]'))closed[e.target.open?'delete':'add'](+e.target.dataset.folder);
 },true);
 document.addEventListener('change',e=>{if(e.target.matches("[data-pick-day]")&&e.target.value)Store.actions.setCalendarDate(e.target.value)});
 document.addEventListener('click',e=>{
   const b=e.target.closest('[data-desk],[data-pin]');
   if(b?.dataset.pin){Store.actions.setSelectedProject(b.dataset.pin)}
   const root=document.documentElement;

   if(b?.dataset.desk==='tasks')root.classList.toggle('tasks-closed');
   if(b?.dataset.desk==='filters')root.classList.toggle('filters-open');
   else if(!e.target.closest('.x-cal'))root.classList.remove('filters-open');
 });
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape')document.documentElement.classList.remove('filters-open');
   if(e.key==='Enter'&&e.target.matches('.todo-item [role=button],.list-task [role=button]'))e.target.click();
 });
 return {rail,tasks,toolbar,toggleNav,themeIcons};
})();
