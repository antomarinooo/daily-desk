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
     A.updateTask(el.dataset.xColor,{color:el.dataset.tone},'Task color');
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
 const base=NaturalLanguageParser.parseQuickInput;
 NaturalLanguageParser.parseQuickInput=(raw,projects,tags,ignored=[])=>{
   const today=C.getTodayISO(),d=C.parseISODate(today),pad=n=>String(n).padStart(2,'0');
   const date=(y,m,n)=>C.toISODate(new Date(y,m,n));
   const relative=(n,u)=>C.addDays(today,+n*(/sem|week/i.test(u)?7:1));
   let s=raw.trim().replace(/\s+/g,' ').replace(/^evento:\s*/i,'event: '),task=/^(tarea|task):/i.test(s);
   if(task)s=s.replace(/^(tarea|task):\s*/i,'');
   if(!ignored.includes('date')){
     const months='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
     const exact=(full,n,m,y)=>{
       const year=+y||d.getFullYear(),iso=date(year,+m-1,+n),use=!y&&iso<today?year+1:year;
       const out=date(use,+m-1,+n);return out===use+'-'+pad(+m)+'-'+pad(+n)?out:full;
     };
     s=s.replace(/\b(desde|del?|from)\s+el\s+(?=\d{1,2}\s+(?:hasta|al|until|to)\b)/gi,'$1 ')
       .replace(/\b(?:para |el )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/gi,exact)
       .replace(/\b(?:el )?(\d{1,2}) de ([a-z]+)(?: de (\d{4}))?\b/gi,(m,n,mon,y)=>months.includes(mon.toLowerCase())?exact(m,n,months.indexOf(mon.toLowerCase())+1,y):m)
       .replace(/\b(?:a )?fin de mes\b|\bend of month\b/i,date(d.getFullYear(),d.getMonth()+1,0))
       .replace(/\b(?:el )?(?:pr[oó]ximo mes|mes que viene|next month)\b/i,date(d.getFullYear(),d.getMonth()+1,Math.min(d.getDate(),new Date(d.getFullYear(),d.getMonth()+2,0).getDate())))
       .replace(/\b(?:este fin de semana|this weekend)\b/i,C.addDays(today,(6-d.getDay()+7)%7))
       .replace(/\b(?:dentro de|en) (\d+) (d[ií]as?|semanas?)\b(?! (?:h[aá]biles|laborables))/i,(_,n,u)=>relative(n,u))
       .replace(/\b(?:en|in|dentro de) (\d+) (?:d[ií]as? (?:h[aá]biles|laborables)|business days?)\b/i,(_,n)=>{let v=today;for(let i=0;i<Math.min(+n,365);){v=C.addDays(v,1);if(C.parseISODate(v).getDay()%6)i++}return v});
   }
   if(!ignored.includes('time')){
     s=s.replace(/\b(?:al |a |a las )?mediod[ií]a\b/i,'12:00').replace(/\b(?:a |a la )?medianoche\b/i,'00:00')
       .replace(/\b(?:por |en )la (mañana|tarde|noche)\b/i,(_,t)=>({mañana:'09:00',tarde:'15:00',noche:'20:00'})[t.toLowerCase()])
       .replace(/\b(?:en|in|dentro de) (\d+) (minutos?|minutes?|mins?|horas?|hours?)\b/i,(_,n,u)=>{const t=new Date(Date.now()+Number(n)*60000*(/^h/i.test(u)?60:1));return C.toISODate(t)+' '+pad(t.getHours())+':'+pad(t.getMinutes())})
       .replace(/\b(?:desde|from) (\d\d?(?::\d\d)?) (?:hasta|to|until) (\d\d?(?::\d\d)?)(?=\s|$)/i,'de $1 a $2');
   }
   if(!ignored.includes('duration'))s=s.replace(/\b(?:(?:por|durante) )?(?:una hora y media|hora y media)\b/i,'90m').replace(/\b(?:(?:por|durante) )?media hora\b/i,'30m').replace(/\b(?:durante|por) una hora\b/i,'60m').replace(/\b(\d+)h\s*(\d{1,2})m\b/i,(_,h,m)=>(+h*60 + +m)+'m');
   if(!ignored.includes('priority'))s=s.replace(/\bprioridad (alta|media|baja|urgente)\b/i,'!$1').replace(/\burgente\s*$/i,(m,i,text)=>text[i-1]==='!'?m:'!urgent');
   if(!ignored.includes('repeat'))s=s.replace(/\b(?:every day|daily$)\b/i,'cada día').replace(/\b(?:every week|weekly$)\b/i,'cada semana').replace(/\b(?:every month|monthly$)\b/i,'cada mes');
   if(!ignored.includes('date')){
     // Dates normalized above, plus the relative phrases understood by quick capture.
     const days='sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|domingo|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado';
     const month='jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
     const day='(?:el\\s+)?(?:\\d{4}-\\d{2}-\\d{2}|pasado mañana|hoy|mañana|today|tod|tomorrow|tmr|tmrw|next week|(?:la )?(?:pr[oó]xima semana|semana que viene)|(?:in|en)\\s+\\d+\\s+(?:days?|weeks?|d[ií]as?|semanas?)|(?:(?:next|this|on|este|pr[oó]ximo)\\s+)?(?:'+days+')|(?:'+month+')\\s+\\d{1,2}(?:st|nd|rd|th)?)';
     const range=s.match(new RegExp('(?:^|\\s)(?:desde|del?|from)\\s+('+day+'|\\d{1,2})\\s+(?:hasta|al|to|until)\\s+('+day+')(?=\\s|$|[.,;]$)','i'));
     const match=range||s.match(new RegExp('(?:^|\\s)(?:until|hasta)\\s+('+day+')(?=\\s|$|[.,;]$)','i'));
     if(match){
       const parseDay=value=>{
         const iso=base(value.replace(/^el\s+/i,''),[],[],[]).dueDate;
         return iso&&C.toISODate(C.parseISODate(iso))===iso?iso:null;
       };
       let end=parseDay(match[range?2:1]),start=end;
       if(range){
         start=/^\d{1,2}$/.test(range[1]) ? (end&&/^\d{4}/.test(range[2])?parseDay(end.slice(0,8)+pad(range[1])):null) : parseDay(range[1]);
         if(start&&end&&end<start&&new RegExp('^(?:el )?(?:'+days+')$','i').test(range[2]))end=C.addDays(end,7);
       }
       const remaining=s.replace(match[0],' ').trim().replace(/\s+[.,;]$/,'').trim();
       if(!start||!end||end<start||!remaining){
         const invalid=base(s,projects,tags,[...ignored,'date']);
         invalid.suggestEvent=false;
         return invalid;
       }
       const parsed=base(remaining,projects,tags,[...ignored,'date']);
       parsed.dueDate=start;
       parsed.suggestEvent=!task&&Boolean(range||/^event:\s*/i.test(s));
       if(range){
         parsed.endDate=end;
         parsed.allDay=!parsed.startTime;
       }
       parsed.tokens=parsed.tokens.filter(t=>t.key!=='date');
       parsed.tokens.push({key:'date',label:range?start+' → '+end:'Deadline: '+C.formatRelativeDate(end,today)});
       return parsed;
     }
   }
   const r=base(s,projects,tags,ignored);
   if(task)r.suggestEvent=false;
   return r;
 };
})();
