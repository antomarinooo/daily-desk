/* Daily Desk's bilingual, deterministic quick capture parser. No network or AI required. */
(function(root){
  function create(C,types){
    const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const pad=n=>String(n).padStart(2,'0');
    const weekdays=['domingo sunday sun','lunes monday mon','martes tuesday tue tues','miercoles wednesday wed','jueves thursday thu thur thurs','viernes friday fri','sabado saturday sat'];
    const months=['enero january jan','febrero february feb','marzo march mar','abril april apr','mayo may','junio june jun','julio july jul','agosto august aug','septiembre setiembre september sept sep','octubre october oct','noviembre november nov','diciembre december dec'];
    const variants=list=>list.flatMap(s=>s.split(' ')).sort((a,b)=>b.length-a.length).join('|');
    const wd=variants(weekdays),mo=variants(months);
    const dayWord='(?:'+wd+')',monthWord='(?:'+mo+')';
    const lookup=(word,list)=>list.findIndex(s=>s.split(' ').includes(word));
    const rel='(?:pasado manana|day after tomorrow|hoy|today|tod|ayer|yesterday|manana|tomorrow|tmrw|tmr|(?:la )?(?:proxima semana|semana que viene)|next week|(?:el )?(?:proximo mes|mes que viene)|next month|(?:a )?fin de mes|end of (?:the )?month|(?:este )?fin de semana|this weekend)';
    const numberDate='(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?)';
    const namedDate='(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:de\\s+)?'+monthWord+'(?:\\s+(?:de\\s+)?\\d{4})?|'+monthWord+'\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?)';
    const weekday='(?:(?:el|este|esta|proximo|proxima|el proximo|la proxima|this|next|on)\\s+)?'+dayWord;
    const relative='(?:en|in|dentro de)\\s+\\d+\\s+(?:dias?\\s+(?:habiles|laborables)|business days?|dias?|days?|semanas?|weeks?)';
    const fullDate='(?:'+numberDate+'|'+namedDate+'|'+relative+'|'+rel+'|'+weekday+')';
    const withArticle='(?:(?:el|la|on)\\s+)?'+fullDate;
    const shortDate='(?:el\\s+)?\\d{1,2}';
    const clock='(?:\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s*m\\.?|p\\.?\\s*m\\.?|de la (?:manana|tarde|noche))?)';
    const timeEnd='(?=$|[\\s,;!?)]|\\.(?!\\d))';
    const dateEnd='(?=$|[\\s,;!?)]|\\.(?!\\d))';
    const boundary='(?<![\\p{L}\\p{N}_@#/.:-])';
    const clean=s=>s.replace(/\s+/g,' ').replace(/\s+([,.;!?])/g,'$1').replace(/^[\s,;:]+|[\s,;:]+$/g,'').trim();
    function parseQuickInput(raw,projects=[],tags=[],ignoredKeys=[],now=new Date()){
      raw=String(raw??'');let s=raw.trim();
      const skip=new Set(ignoredKeys);
      const today=C.toISODate(now),todayDate=C.parseISODate(today);
      const r={cleanTitle:'',dueDate:null,endDate:null,startTime:null,endTime:null,durationMinutes:null,priority:null,projectId:null,projectName:null,tagIds:[],detectedTagNames:[],repeat:'',suggestEvent:false,allDay:false,tokens:[],warning:''};
      const token=(key,label)=>r.tokens.push({key,label});
      const scan=(pattern,end=dateEnd)=>normalize(s).match(new RegExp(boundary+pattern+end,'iu'));
      const remove=m=>{s=s.slice(0,m.index)+' '+s.slice(m.index+m[0].length)};
      const dateOf=(y,m,d)=>{const dt=new Date(y,m,d);return dt.getFullYear()===y&&dt.getMonth()===m&&dt.getDate()===d?C.toISODate(dt):null};
      const exact=(m,d,y,ref=today)=>{
        const yr=y?Number(y)+(String(y).length===2?2000:0):C.parseISODate(ref).getFullYear();
        if(yr<1900||yr>9999)return null;
        let iso=dateOf(yr,m,d);
        // Missing year means the next occurrence; invalid dates never roll into another month.
        if(!y&&(!iso||iso<ref)){
          for(let n=1;n<=8;n++){const candidate=dateOf(yr+n,m,d);if(candidate)return candidate}
        }
        return iso;
      };
      function datePart(x,ref=today,shortRef=null){
        x=normalize(x).trim().replace(/^(?:el|la|on)\s+/,'');
        let m=x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if(m)return dateOf(+m[1],+m[2]-1,+m[3]);
        m=x.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/);
        if(m)return exact(+m[2]-1,+m[1],m[3],ref);
        m=x.match(new RegExp('^(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:de\\s+)?('+monthWord+')(?:\\s+(?:de\\s+)?(\\d{4}))?$'));
        if(m)return exact(lookup(m[2],months),+m[1],m[3],ref);
        m=x.match(new RegExp('^('+monthWord+')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?$'));
        if(m)return exact(lookup(m[1],months),+m[2],m[3],ref);
        if(/^\d{1,2}$/.test(x)){
          const d=+x,base=C.parseISODate(shortRef||ref);
          if(shortRef)return dateOf(base.getFullYear(),base.getMonth(),d);
          for(let i=0;i<12;i++){const a=new Date(base.getFullYear(),base.getMonth()+i,1);const iso=dateOf(a.getFullYear(),a.getMonth(),d);if(iso&&iso>=ref)return iso}
          return null;
        }
        if(/^(?:hoy|today|tod)$/.test(x))return today;
        if(/^(?:manana|tomorrow|tmr|tmrw)$/.test(x))return C.addDays(today,1);
        if(/^(?:pasado manana|day after tomorrow)$/.test(x))return C.addDays(today,2);
        if(/^(?:ayer|yesterday)$/.test(x))return C.addDays(today,-1);
        if(/^(?:proxima semana|semana que viene|next week)$/.test(x))return C.addDays(today,7);
        if(/^(?:proximo mes|mes que viene|next month)$/.test(x))return C.toISODate(new Date(todayDate.getFullYear(),todayDate.getMonth()+1,Math.min(todayDate.getDate(),new Date(todayDate.getFullYear(),todayDate.getMonth()+2,0).getDate())));
        if(/^(?:a )?fin de mes$|^end of (?:the )?month$/.test(x))return C.toISODate(new Date(todayDate.getFullYear(),todayDate.getMonth()+1,0));
        if(/^(?:este )?fin de semana$|^this weekend$/.test(x))return C.addDays(today,(6-todayDate.getDay()+7)%7);
        m=x.match(/^(?:en|in|dentro de)\s+(\d+)\s+(.+)$/);
        if(m){
          const n=+m[1];if(n>3650)return null;
          if(/habi|labor|business/.test(m[2])){let iso=today,left=n;while(left){iso=C.addDays(iso,1);if(C.parseISODate(iso).getDay()%6)left--}return iso}
          return C.addDays(today,n*(/semana|week/.test(m[2])?7:1));
        }
        m=x.match(new RegExp('^(?:(este|esta|proximo|proxima|this|next)\\s+)?('+dayWord+')$'));
        if(m){
          const base=C.parseISODate(ref),target=lookup(m[2],weekdays);
          let diff=(target-base.getDay()+7)%7;
          if(/^(next|proximo|proxima)$/.test(m[1]||'')){
            // "next" refers to the following Monday–Sunday calendar week.
            const monIndex=(base.getDay()+6)%7;diff=7-monIndex+(target+6)%7;
          }
          return C.addDays(ref,diff);
        }
        return null;
      }
      function clockPart(x,inherited=''){
        const m=normalize(x).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(.*)$/);
        if(!m)return null;
        let h=+m[1],min=+(m[2]||0),suffix=m[3].replace(/[.\s]/g,'')||inherited;
        if(min>59||h>23)return null;
        if(suffix){if(h>12||h<1)return null;h=h%12+(/pm|tarde|noche/.test(suffix)?12:0)}
        return pad(h)+':'+pad(min);
      }
      const mail=scan('email\\s+noti(?:fication)?');
      if(mail){
        remove(mail);
        if(!skip.has('email')){r.reminder='email';token('email','Email notification')}
      }
      const prefix=s.match(/^(event|evento|task|tarea)\s*:\s*/i);
      const forced=prefix&&!skip.has('type')?(/event/i.test(prefix[1])?'event':'task'):null;
      if(prefix&&!skip.has('type'))s=s.slice(prefix[0].length);
      let dateRange=false,deadline=false,timeRange=false,repeatDay=null;
      // Explicit date spans take priority over ordinary date or time words.
      if(!skip.has('date')){
        const endpoint='('+withArticle+'|'+shortDate+')';
        // A pair of dates can each carry a clock time, including overnight events.
        const timed=!skip.has('time')&&scan('(?:desde|from|del|de)\\s+('+withArticle+')\\s+(?:a las?|at)\\s+('+clock+')\\s+(?:hasta|until|al|to|through)\\s+('+withArticle+')\\s+(?:a las?|at)\\s+('+clock+')',timeEnd);
        if(timed){
          const start=datePart(timed[1]),end=start&&datePart(timed[3],start);
          const a=clockPart(timed[2]),b=clockPart(timed[4]);
          if(start&&end&&a&&b&&(end>start||end===start&&b>a)){
            r.dueDate=start;r.endDate=end;r.startTime=a;r.endTime=b;dateRange=true;timeRange=true;remove(timed);
          }else r.warning='Check the date and time range. No dates have been assigned.';
        }
        const range=!dateRange&&!r.warning&&scan('(?:desde|from|del|de)\\s+'+endpoint+'\\s+(?:hasta|until|al|to|through)\\s+'+endpoint);
        if(range){
          const a=range[1],b=range[2],aShort=/^(?:el )?\d{1,2}$/.test(a),bShort=/^(?:el )?\d{1,2}$/.test(b);
          // Bare numbers without an article belong to the time-range parser.
          if(!(aShort&&bShort&&!/^(?:del|desde el|de el)\b/.test(range[0])&&!/^el /.test(b))){
            let start,end;
            if(aShort&&!bShort){end=datePart(b);start=end&&datePart(a,today,end)}
            else{start=datePart(a);end=start&&datePart(b,start,bShort?start:null)}
            if(start&&end&&end>=start){r.dueDate=start;r.endDate=end;dateRange=true;remove(range)}
            else r.warning='Check the date range. No dates have been assigned.';
          }
        }
        if(!dateRange&&!r.warning){
          const due=scan('(?:hasta|until|by|deadline:?|fecha limite:?|a mas tardar(?: el)?)\\s+('+withArticle+'|el\\s+\\d{1,2})');
          if(due){
            const value=datePart(due[1]);
            if(skip.has('deadline')){r.literalDeadline=s.slice(due.index,due.index+due[0].length);remove(due)}
            else if(value){
              r.deadlineDate=value;deadline=true;
              const suffix=normalize(s).slice(due.index+due[0].length);
              const at=!skip.has('time')&&suffix.match(new RegExp('^\\s+(?:a las?|at)\\s+('+clock+')'+timeEnd,'iu'));
              if(at&&clockPart(at[1])){
                r.deadlineTime=clockPart(at[1]);due[0]+=at[0];
              }
              remove(due);
            }else r.warning='Check the deadline date.';
          }
        }
      }
      if(!skip.has('date')&&!r.dueDate&&!r.warning&&
        /(?:^|\s)(?:hasta|until|by|deadline|fecha limite|a mas tardar)\s+(?:el\s+)?(?:\d{1,4}[/.:-]\d*|\d{4}-\d{1,2}-\d*)$/i.test(normalize(s)))r.warning='Check the deadline date.';
      if(!skip.has('repeat')){
        const weekly=scan('(?:cada|every)\\s+('+dayWord+')');
        const simple=scan('(?:cada dia|todos los dias|diariamente|every day|daily|cada semana|semanalmente|every week|weekly|cada mes|mensualmente|every month|monthly)');
        const m=weekly||simple;
        if(m){r.repeat=weekly?'weekly':/dia|day|daily/.test(m[0])?'daily':/semana|week/.test(m[0])?'weekly':'monthly';if(weekly)repeatDay=datePart(weekly[1]);remove(m);token('repeat',({daily:'Every day',weekly:'Every week',monthly:'Every month'})[r.repeat])}
      }
      if(!skip.has('time')&&!r.warning){
        const tr=!r.startTime&&(scan('(?:(?:desde(?: las)?|from|de(?: las)?|entre)\\s+)('+clock+')\\s+(?:hasta(?: las)?|until|a(?: las)?|to|and|y)\\s+('+clock+')',timeEnd)
          ||scan('('+clock+')\\s*[-–]\\s*('+clock+')',timeEnd));
        if(tr){
          const suffix=tr[2].match(/(?:a\.?\s*m\.?|p\.?\s*m\.?|de la (?:manana|tarde|noche))$/)?.[0].replace(/[.\s]/g,'')||'';
          // A numeric hyphen alone is not a time range (e.g. invoice numbers).
          if(/[:a-z]/.test(tr[0])||/^(?:de|desde|from|entre)\s/.test(tr[0])){
            let a=clockPart(tr[1],suffix),b=clockPart(tr[2]);
            if(a&&b&&C.timeToMinutes(b)<=C.timeToMinutes(a)&&suffix&&!/[ap]m|de la/.test(tr[1]))a=clockPart(tr[1]);
            if(a&&b){let mins=C.timeToMinutes(b)-C.timeToMinutes(a);if(mins<=0)mins+=1440;
              if(mins<=720){r.startTime=a;r.endTime=b;timeRange=true;if(!skip.has('duration'))r.durationMinutes=mins;remove(tr)}
            }
          }
        }
        if(!r.startTime){
          const relativeTime=scan('(?:en|in|dentro de)\\s+(\\d+)\\s+(minutos?|minutes?|mins?|horas?|hours?)');
          const time=scan('(?:a las?|at)\\s+('+clock+')',timeEnd)||scan('(\\d{1,2}:\\d{2}(?:\\s*(?:a\\.?\\s*m\\.?|p\\.?\\s*m\\.?))?|\\d{1,2}\\s*(?:a\\.?\\s*m\\.?|p\\.?\\s*m\\.?))',timeEnd);
          const part=scan('(?:por la |en la |in the |this |at |al |a la )?(?:mediodia|noon|medianoche|midnight)|(?:por la|en la|de la|in the|this)\\s+(?:manana|tarde|noche|morning|afternoon|evening)|(?:morning|afternoon|evening)',timeEnd);
          if(relativeTime&&+relativeTime[1]<=10080){
            const dt=new Date(now.getTime()+Number(relativeTime[1])*60000*(/^h/.test(relativeTime[2])?60:1));
            r.startTime=pad(dt.getHours())+':'+pad(dt.getMinutes());if(!skip.has('date')&&!r.dueDate)r.dueDate=C.toISODate(dt);remove(relativeTime)
          }else if(time){
            r.startTime=clockPart(time[1]);if(r.startTime)remove(time);
          }else if(part){
            const p=part[0].split(' ').at(-1);r.startTime=({mediodia:'12:00',noon:'12:00',medianoche:'00:00',midnight:'00:00',manana:'09:00',morning:'09:00',tarde:'15:00',afternoon:'15:00',noche:'20:00',evening:'18:00'})[p];if(r.startTime)remove(part)
          }
        }
        if(r.startTime)token('time',C.formatTime(r.startTime,'12h')+(r.endTime?' – '+C.formatTime(r.endTime,'12h'):''));
      }
      if(!skip.has('date')&&!r.warning&&!r.dueDate){
        const dt=scan('(?:(?:para(?: el)?|el|on|for)\\s+)?'+fullDate);
        if(dt){
          const value=datePart(dt[0].replace(/^(?:para(?: el)?|for)\s+/,''));
          if(value){r.dueDate=value;remove(dt)}else r.warning='Check the date. It has not been assigned.';
        }
        if(!r.dueDate&&repeatDay)r.dueDate=repeatDay;
      }
      r.overnight=Boolean(timeRange&&!r.endDate&&r.endTime&&r.endTime<=r.startTime);
      if(r.overnight&&r.dueDate)r.endDate=C.addDays(r.dueDate,1);
      if(deadline){
        token('deadline','Deadline: '+C.formatRelativeDate(r.deadlineDate,today)+(r.deadlineTime?' '+r.deadlineTime:''));
        if(!r.deadlineTime&&!r.dueDate&&r.startTime&&!timeRange){r.deadlineTime=r.startTime;r.startTime=null}
      }
      if(r.dueDate)token('date',dateRange?r.dueDate+' → '+r.endDate:C.formatRelativeDate(r.dueDate,today));
      if(!skip.has('duration')&&!timeRange){
        const dur=scan('(?:(?:for|por|durante)\\s+)?(?:una hora y media|hora y media|an hour and a half|media hora|half an hour|una hora|an hour|\\d+\\s*h\\s*\\d{1,2}\\s*m(?:in)?|\\d+(?:[.,]\\d+)?\\s*(?:horas?|hours?|hrs?|h|minutos?|minutes?|mins?|min|m))');
        if(dur){
          const value=dur[0].replace(/^(?:for|por|durante)\s+/,'');
          const compound=value.match(/^(\d+)\s*h\s*(\d+)\s*m/),single=value.match(/^(\d+(?:[.,]\d+)?)\s*(.+)$/);
          let mins=compound?+compound[1]*60+(+compound[2]):single?Math.round(Number(single[1].replace(',','.'))*(/^h/.test(single[2])?60:1)):/hora y media|hour and a half/.test(value)?90:/media hora|half an hour/.test(value)?30:60;
          if(mins>0&&mins<=720){r.durationMinutes=mins;remove(dur)}
        }
      }
      if(r.durationMinutes)token('duration',C.formatDuration(r.durationMinutes));
      if(!skip.has('priority')){
        const p=scan('(?:prioridad\\s+(?:alta|media|baja|urgente)|priority\\s+(?:high|medium|low|urgent)|!(?:high|medium|low|urgent|alta|media|baja|urgente)|p[1-4]|!{1,3}|urgente|urgent)');
        if(p){const val=p[0];r.priority=/alta|high|urgent|p1|!!!/.test(val)?'high':/media|medium|p2|!!/.test(val)?'medium':/p4/.test(val)?'none':'low';remove(p);const meta=types.PRIORITY_META[r.priority];token('priority',meta?meta.code+' · '+meta.label:r.priority)}
      }
      const slug=x=>normalize(x).replace(/[^a-z0-9]/g,'');
      const resolve=(list,name)=>{const q=slug(name),matches=list.filter(p=>slug(p.name)===q);if(matches.length===1)return matches[0];const prefixes=list.filter(p=>slug(p.name).startsWith(q)||normalize(p.name).split(/\s+/).some(w=>slug(w).startsWith(q)));return prefixes.length===1?prefixes[0]:null};
      if(!skip.has('project')){
        const m=scan('@(?:"([^"]+)"|([\\p{L}\\p{N}_-]+))');
        if(m){const p=resolve(projects,m[1]||m[2]);if(p){r.projectId=p.id;r.projectName=p.name;remove(m);token('project','@'+p.name)}}
      }
      if(!skip.has('tags')){
        const matches=[...normalize(s).matchAll(new RegExp(boundary+'#(?:"([^"]+)"|([\\p{L}\\p{N}_-]+))'+dateEnd,'giu'))];
        for(const m of matches.reverse()){const t=tags.find(x=>slug(x.name)===slug(m[1]||m[2]));if(t){if(!r.tagIds.includes(t.id)){r.tagIds.unshift(t.id);r.detectedTagNames.unshift(t.name)}remove(m)}}
        if(r.tagIds.length)token('tags',r.detectedTagNames.map(x=>'#'+x).join(', '));
      }
      r.cleanTitle=clean(s);
      if(!r.cleanTitle){r.cleanTitle=raw.trim();if(r.tokens.length)r.warning='Add a title before saving.'}
      if(r.literalDeadline)r.cleanTitle=clean(r.cleanTitle+' '+r.literalDeadline);
      r.suggestEvent=forced?forced==='event':!skip.has('type')&&!deadline&&!/^(?:hacer|do)\b/i.test(r.cleanTitle)&&(dateRange||timeRange||Boolean(r.startTime&&/\b(meeting|call|sync|standup|interview|appointment|lunch|dinner|demo|workshop|reunion|llamada|cita|junta|almuerzo|cena|entrevista|clase|taller)\b/i.test(normalize(r.cleanTitle))));
      r.allDay=Boolean(r.suggestEvent&&(dateRange||forced==='event'&&r.dueDate)&&!r.startTime);
      r.deadline=deadline;
      return r;
    }
    return {parseQuickInput};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=create;
  else root.DailyDeskNLP=create;
})(typeof window!=='undefined'?window:this);
