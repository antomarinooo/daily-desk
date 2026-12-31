/* Render regions independently. DOM owned by extensions stays attached until
   the corresponding source markup changes. */
const PlanUI=(()=>{
  const parts=new Map();
  const columns=new WeakMap();
  const iconCache=new Map();
  function icons(container){
    for(const node of container.querySelectorAll('i[data-lucide]')){
      const name=node.dataset.lucide.replace(/(^|-)([a-z0-9])/g,(_,s,c)=>c.toUpperCase());
      const key=name+' '+node.className;
      if(!iconCache.has(key)){
        const svg=lucide.createElement(lucide.icons[name]||lucide.icons.Circle);
        svg.setAttribute('class','lucide '+node.className);
        svg.setAttribute('aria-hidden','true');
        svg.setAttribute('stroke-width','1.75');
        iconCache.set(key,svg);
      }
      node.replaceWith(iconCache.get(key).cloneNode(true));
    }
  }
  function patchGrid(oldGrid,grid){
    const rows=grid.firstElementChild.children;
    const prior=oldGrid?.firstElementChild.children;
    const reuse=prior&&prior[0].style.gridTemplateColumns===rows[0].style.gridTemplateColumns;
    for(let r=0;r<rows.length;r++){
      for(const [i,next] of Array.from(rows[r].children).entries()){
        const html=next.outerHTML, prev=reuse&&prior[r].children[i];
        if(prev&&columns.get(prev)===html)continue;
        columns.set(next,html);
        if(reuse){icons(next);prev.replaceWith(next);}
      }
    }
    return !!reuse;
  }
  let viewKey;
  function render(root,regions,key){
    const same=viewKey===key;
    viewKey=key;
    for(const [name,raw] of Object.entries(regions)){
      const html=raw.trim();
      if(!parts.has(name)){
        const anchor=document.createComment(name);
        root.append(anchor);parts.set(name,{anchor});
      }
      const part=parts.get(name);
      if(part.html===html)continue;
      const template=document.createElement('template');
      template.innerHTML=html;
      const content=template.content;
      const grid=content.querySelector('#x-scroll');
      const oldGrid=same&&grid?root.querySelector('#x-scroll'):null;
      if(name==='main')hideTip();
      if(grid){
        const reuse=patchGrid(oldGrid,grid);
        // Only patch siblings of the timeline. Detaching the scroller resets
        // scrollTop, even when the same element is inserted again.
        const selectors=['header','.dock-left','.dock-right','aside[data-cal-filters]','.planner-bar','.cal-tools','[data-day-strip]'];
        part.surfaces ||= new Map();
        for(const selector of selectors){
          const next=content.querySelector(selector);
          if(!next)continue;
          const source=next.outerHTML;
          if(reuse&&part.surfaces.get(selector)!==source){
            const prior=root.querySelector(selector);
            const positions=new Map([...prior.querySelectorAll('[data-panel-scroll]')].map(n=>[n.dataset.panelScroll,[n.scrollTop,n.scrollLeft]]));
            icons(next);
            prior.replaceWith(next);
            for(const n of next.querySelectorAll('[data-panel-scroll]'))if(positions.has(n.dataset.panelScroll))n.scrollTo(...positions.get(n.dataset.panelScroll).reverse());
          }
          part.surfaces.set(selector,source);
        }
        if(reuse){part.html=html;continue}
      }
      // Keep the editor mounted when a blur commits the field just typed.
      // Otherwise the following click could land on a detached button.
      if(name==='drawer'&&html&&part.html){
        const prev=part.nodes[0];
        const fields='[data-event-edit],[data-task-edit]';
        const input=prev.querySelector(fields);
        if(input&&input.dataset.id===content.querySelector(fields)?.dataset.id){
          const details=content.querySelector('.item-details');
          if(details&&prev.querySelector('.item-details')?.open)details.open=true;
          const a=document.createElement('template'),b=document.createElement('template');
          a.innerHTML=part.html;b.innerHTML=html;
          const editable='textarea[data-event-edit],textarea[data-task-edit],input[type=text][data-task-edit],input[type=text][data-event-edit]';
          for(const fragment of [a.content,b.content])fragment.querySelectorAll(editable).forEach(n=>n.remove());
          if(a.innerHTML===b.innerHTML){
            const current=prev.querySelectorAll(editable);
            content.querySelectorAll(editable).forEach((field,i)=>{
              if(current[i]&&current[i].value!==field.value)current[i].value=field.value;
            });
            part.html=html;continue;
          }
        }
      }
      // Keep the decoded brand images and mobile header when regenerating a view.
      if(name==='main'){
        const next=content.querySelector('header.md\\:hidden');
        const source=next?.outerHTML;
        const prior=part.nodes?.[0]?.querySelector('header.md\\:hidden');
        if(next && prior && part.headerSource===source)next.replaceWith(prior);
        part.headerSource=source;
      }
      if(name==='navigation'){
        for(const next of content.querySelectorAll('img.desk-brand')){
          const prior=part.nodes?.[0]?.querySelector('img[src="'+next.getAttribute('src')+'"]');
          if(prior)next.replaceWith(prior);
        }
      }
      const nodes=Array.from(content.childNodes);
      const scrollables='main,aside,[data-panel-scroll],.overflow-y-auto,.overflow-x-auto,.overflow-auto';
      const offsets=new Map();
      if(same)for(const node of part.nodes||[]){
        if(node.nodeType!==1)continue;
        for(const el of [node,...node.querySelectorAll(scrollables)]){
          if(el.scrollTop||el.scrollLeft)offsets.set(el.dataset.panelScroll||el.id||el.className,[el.scrollLeft,el.scrollTop]);
        }
      }
      for(const node of part.nodes||[])node.remove();
      if(window.lucide)icons(content);
      const entering = !part.html && html;
      part.anchor.before(content);
      // Only animate navigation and newly opened surfaces, never field edits.
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        if(name==='main'&&!same){
          nodes[0].querySelector('main').animate([{opacity:.88},{opacity:1}],{duration:145,easing:'ease-out'});
        }else if(entering&&['drawer','modal','confirm','menu','toast'].includes(name)){
          const surface=nodes[0].firstElementChild||nodes[0];
          surface.animate([{opacity:.84,translate:'0 3px'},{opacity:1,translate:'0 0'}],{duration:140,easing:'ease-out'});
        }
      }
      part.nodes=nodes;part.html=html;
      if(same&&offsets.size)for(const node of nodes){
        if(node.nodeType!==1)continue;
        for(const el of [node,...node.querySelectorAll(scrollables)]){
          const xy=offsets.get(el.dataset.panelScroll||el.id||el.className);
          if(xy)el.scrollTo(...xy);
        }
      }
    }
  }

  let owner,delay;
  const tip=document.createElement('div');
  tip.id='event-preview';tip.setAttribute('role','tooltip');tip.hidden=true;
  const selector='main [data-action="open-event"]';
  function hideTip(){
    clearTimeout(delay);tip.hidden=true;
    owner?.removeAttribute('aria-describedby');owner=null;
  }
  function preview(el){
    if(owner===el)return;
    hideTip();
    if(!el||document.body.classList.contains('moving'))return;
    el.removeAttribute('title');
    owner=el;
    delay=setTimeout(()=>{
      if(!el.isConnected||document.body.classList.contains('moving'))return hideTip();
      const state=Store.state;
      const event=state.events.find(e=>e.id===el.dataset.id);
      if(!event)return hideTip();
      const C=CalendarLogic, time=t=>C.formatTime(t,state.preferences.timeFormat);
      const date=C.parseISODate(event.date).toLocaleDateString('en',{weekday:'short',month:'short',day:'numeric'});
      const hours=event.allDay||!event.startTime?'All day':time(event.startTime)+(event.endTime?' – '+time(event.endTime):'');
      const project=state.projects.find(p=>p.id===event.projectId);
      const detail=[event.badgeLabel,project?.name].filter(Boolean).join(' · ');
      tip.replaceChildren();
      for(const [tag,value] of [['strong',event.title],['div',date+' · '+hours],['small',detail],['p',event.description?.trim()]]){
        if(!value)continue;
        const line=document.createElement(tag);line.textContent=value;tip.append(line);
      }
      tip.style.setProperty('--event-color',/^#[a-f0-9]{6}$/i.test(event.color)?event.color:'#b595db');
      if(!tip.isConnected)document.body.append(tip);
      el.setAttribute('aria-describedby',tip.id);
      tip.hidden=false;
      const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
      const x=r.right+w+10<=innerWidth-8?r.right+9:r.left>w+18?r.left-w-9:r.left;
      const y=x===r.left?(r.top>h+16?r.top-h-8:r.bottom+8):r.top;
      tip.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';
      tip.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
    },240);
  }
  document.addEventListener('pointerover',e=>{
    if(e.pointerType!=='touch'&&!e.buttons)preview(e.target.closest(selector));
  });
  document.addEventListener('pointerout',e=>{if(owner&&!owner.contains(e.relatedTarget))hideTip()});
  document.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))preview(e.target.closest(selector))});
  document.addEventListener('focusout',hideTip);
  for(const type of ['scroll','resize','pointerdown','planify-dragstart','blur'])window.addEventListener(type,hideTip,true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')hideTip();
    if(e.key==='Enter'&&e.target.matches('div[data-action="open-event"][tabindex]'))e.target.click();
  });
  return {render};
})();

document.addEventListener('DOMContentLoaded',()=>{
  // Store only local choices. The backend will own credentials and sync cursors.
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const statuses=s=>new Map(s.tasks.map(t=>[t.id,!!t.completed]));
  let before=statuses(Store.state);
  let last=Store.state.ui.calendarMode;
  Store.subscribe(s=>{

    const next=statuses(s),changed=new Set();
    next.forEach((done,id)=>{if(before.has(id)&&before.get(id)!==done)changed.add(id)});
    before=next;
    const switched=last!==s.ui.calendarMode;
    last=s.ui.calendarMode;
    if(reduced.matches)return;
    const ease={duration:235,easing:'cubic-bezier(.2,.65,.3,1)'};
    if(switched)document.querySelector('[data-calendar-mode] .planner-bar~div:last-child')?.animate([{opacity:.88,translate:'0 2px'},{opacity:1,translate:'0 0'}],ease);
    if(!changed.size)return;
    requestAnimationFrame(()=>{
      for(const row of document.querySelectorAll('[data-complete][data-context-type=task]')){
        if(!changed.has(row.dataset.contextId)||!row.getClientRects().length)continue;
        const done=row.dataset.complete==='true';
        row.animate([{opacity:done?1:.78,translate:'0 0'},{opacity:.84,translate:'1px 0'},{translate:'0 0'}],ease);
        row.querySelector('input[data-action=toggle-task]')?.animate([{scale:'.94'},{scale:'1.045'},{scale:'1'}],ease);
      }
    });
  });
});
