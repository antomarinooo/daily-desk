(() => {
 const S=Store.state,A=Store.actions,C=CalendarLogic;
 const fit=()=>document.documentElement.style.setProperty('--keyboard-height',(window.visualViewport?.height||innerHeight)+'px');
 window.visualViewport?.addEventListener('resize',fit);fit();
 document.addEventListener('submit',e=>{
   if(e.target.id!=='local-profile')return;
   e.preventDefault();const f=new FormData(e.target);
   A.updatePreferences({displayName:f.get('displayName').trim(),profileEmail:f.get('profileEmail').trim()});
 });
 document.addEventListener('click',e=>{
   const el=e.target.closest('[data-section],[data-tone],[data-sample]');
   if(!el)return;
   if(el.dataset.section)A.setView('settings',{section:el.dataset.section});
   if(el.dataset.tone){
     el.parentElement.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===el)));
     A.updateTask(el.dataset.xColor,{color:el.dataset.tone,customColor:true},'Task color');
   }
   if(el.dataset.sample){
     const input=document.querySelector('#quick-capture-input');
     if(input.value.trim())input.value+=' '+el.dataset.sample;else input.value=el.dataset.sample;
     input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));
   }
 });
 const shortcutGroups=[
  ['Go to',[['Shift + T','Today'],['Shift + I','Inbox'],['Shift + U','Upcoming'],['Shift + C','Calendar'],['Shift + L','All tasks'],['Shift + P','Projects'],['Shift + X','Completed'],[',','Settings'],['Shift + V','View settings'],['Shift + G','Integrations'],['Shift + B','Profile']]],
  ['Calendar',[['D','Day'],['W','Week'],['F','Two weeks'],['R','Three weeks'],['M','Month'],['A','Agenda'],['1–9','Show N days in calendar'],['T','Today in calendar'],['← / →','Previous / next period'],['Shift + N','Create event on selected date']]],
  ['Workspace',[['/','Search'],['Shift + H','Switch theme'],['Shift + S','Toggle desktop sidebar'],['Shift + K','Toggle calendar tasks'],['Shift + J','New project'],['Shift + D','Duplicate open item'],['Shift + Enter','Complete or reopen task'],['?','Keyboard shortcuts']]]
 ];
 window.extraKeys=shortcutGroups.map(([title,pairs])=>({title,items:pairs.map(([k,desc])=>({keys:[k],desc}))}));
 window.addEventListener('keydown',e=>{
   if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.closest('input,textarea,select,[contenteditable=true]')||S.ui.modal||S.ui.confirmDialog||S.ui.contextMenu||document.querySelector('.quick-dialog'))return;
   const k=e.key.toLowerCase(),item=S.ui.drawerItem,cal=S.ui.currentView==='calendar';
   let run;
   if(item){
     if(e.shiftKey&&k==='d')run=()=>A[item.type==='task'?'duplicateTask':'duplicateEvent'](item.id);
     if(e.shiftKey&&k==='enter'&&item.type==='task')run=()=>A.toggleTaskComplete(item.id);
   }else if(e.shiftKey){
     const v={t:'today',i:'inbox',u:'upcoming',c:'calendar',l:'tasks',p:'projects',x:'completed'}[k];
     const section={v:'views',g:'integrations',b:'profile'}[k];
     if(v)run=()=>A.setView(v);
     else if(section)run=()=>A.setView('settings',{section});
     else run={h:()=>document.querySelector('[data-theme-toggle]')?.click(),s:()=>document.querySelector('[data-desk=expand]')?.click(),k:()=>document.querySelector('.planner-bar [data-desk=tasks]')?.click(),j:()=>A.openModal('createProject'),n:()=>A.openModal('createEvent',{defaultDate:S.ui.calendarAnchorDate})}[k];
   }else if(k===',')run=()=>A.setView('settings');
   else if(k==='/')run=()=>A.openModal('quickSearch',{query:''});
   else if(cal&&['arrowleft','arrowright'].includes(k))run=()=>A.stepCalendarDate(k==='arrowleft'?-1:1);
   if(run){e.preventDefault();e.stopImmediatePropagation();run()}
 },true);
 const key=id=>'planify.board.'+id;
 window.boardPrefs=id=>{
   let p={};try{p=JSON.parse(localStorage.getItem(key(id)))||{}}catch{}
   return {notes:true,dates:true,flags:true,done:true,compact:false,neutral:false,sort:'default',...p}
 };
 window.boardControls=(id,p,stages)=>`<details class="board-config" data-project-board="${id}"><summary>${icon('sliders-horizontal')} Customize board</summary>
  <div class="board-controls"><label>Order<select data-board="sort">${Object.entries({default:'Workspace',date:'Due date',priority:'Priority',title:'Title'}).map(([k,l])=>`<option value="${k}" ${p.sort===k?'selected':''}>${l}</option>`).join('')}</select></label>
  ${Object.entries({compact:'Compact cards',neutral:'Neutral labels',notes:'Descriptions',dates:'Dates',flags:'Priorities',done:'Completed column'}).map(([k,l])=>`<label><input type="checkbox" data-board="${k}" ${p[k]?'checked':''}>${l}</label>`).join('')}</div>
  <form class="column-names">${stages.map(([k,l])=>`<label>${l}<input name="${k}" maxlength="24" placeholder="${l}" value="${esc(p.names?.[k]||'')}"><input aria-label="${l} color" type="color" name="color-${k}" value="${esc(p.colors?.[k]||'#e9e9ed')}"></label>`).join('')}
   <div><button type="submit">Save column names</button><button type="button" data-reset-board>Reset board style</button></div>
  </form></details>`;
 function saveBoard(id,p){
   try{localStorage.setItem(key(id),JSON.stringify(p))}catch{return Store.showToast('Storage unavailable')}
   AppShell.renderApp(S);document.querySelector('.board-config').open=true;
 }
 document.addEventListener('submit',e=>{
   if(!e.target.matches('.column-names'))return;
   e.preventDefault();
   const id=e.target.closest('[data-project-board]').dataset.projectBoard;
   const names={}, colors={};
   for(const [k,v] of new FormData(e.target)){if(k.startsWith('color-'))colors[k.slice(6)]=v;else names[k]=v.trim()}
   saveBoard(id,{...boardPrefs(id),names,colors});Store.showToast('Column names saved');
 });
 document.addEventListener('click',e=>{
   const lane=e.target.closest('[data-edit-lane]');
   if(lane){const details=document.querySelector('.board-config');details.open=true;const field=details.querySelector('.column-names').elements[lane.dataset.editLane];field.focus();field.select()}
   if(e.target.matches('[data-reset-board]'))saveBoard(e.target.closest('[data-project-board]').dataset.projectBoard,{});
 });
 document.addEventListener('change',e=>{
   const t=e.target;if(!t.dataset.board)return;
   const id=t.closest('[data-project-board]').dataset.projectBoard,p=boardPrefs(id);
   p[t.dataset.board]=t.type==='checkbox'?t.checked:t.value;
   saveBoard(id,p);
 });
})();
