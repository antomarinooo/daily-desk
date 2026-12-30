(() => {
  const calendars=()=>TypesAndContracts.EVENT_STREAMS;
  const editor=document.createElement('dialog');
  editor.className='desk-dialog';
  editor.setAttribute('aria-label','Manage calendars');
  editor.innerHTML=`<h2>Calendars</h2><form><label>Calendar<select name="calendar"></select></label>
    <label>Name<input name="label" required maxlength="60"></label>
    <label>Color<input type="color" name="color"></label>
    <footer><button type="button" data-close>Close</button><button>Save calendar</button></footer></form>`;
  document.body.append(editor);
  const form=editor.querySelector('form'),fields=form.elements;
  function fill(){
    const selected=calendars().find(c=>c.id===fields.calendar.value);
    fields.label.value=selected?.label||'';fields.color.value=selected?.color||'#64a9df';
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest('[data-manage-calendars]'))return;
    if(editor.open)return;fields.calendar.replaceChildren(new Option('New calendar',''),...calendars().map(c=>new Option(c.label,c.id)));
    fill();editor.showModal();
  });
  fields.calendar.onchange=fill;
  form.querySelector('[data-close]').onclick=()=>editor.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const label=fields.label.value.trim();
    if(!label){fields.label.focus();return}
    const id=fields.calendar.value||'cal-'+crypto.randomUUID(),entry={id,label,color:fields.color.value};
    const next=calendars().filter(c=>c.id!==id);
    const index=calendars().findIndex(c=>c.id===id);
    next.splice(index<0?next.length:index,0,entry);
    Store.actions.updatePreferences({calendars:next});editor.close();
  };
})();
customElements.define('desk-day-strip',class extends HTMLElement{
  connectedCallback(){
    requestAnimationFrame(()=>{
      const day=this.querySelector('[aria-current=date]');
      if(day && this.isConnected)this.scrollLeft+=day.getBoundingClientRect().left-this.getBoundingClientRect().left-(this.clientWidth-day.clientWidth)/2;
    });
  }
});

// Keep page shortcuts from opening another panel behind a modal.
window.addEventListener('keydown',e=>{
  if(e.target.closest?.('dialog[open]')&&
    (e.key==='Escape'||!e.target.matches('input,textarea,select')||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')))
    e.stopPropagation();
},true);
document.addEventListener('click',e=>{
  const dialog=e.target;
  if(!dialog.matches?.('dialog.desk-dialog,dialog#account-panel')||dialog.getAttribute('aria-busy')==='true')return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
