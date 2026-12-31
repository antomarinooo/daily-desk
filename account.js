import {projectUrl, publishableKey} from './account-config.js';

const dialog = document.createElement('dialog');
dialog.id = 'account-panel';
dialog.setAttribute('aria-labelledby','account-heading');
document.body.append(dialog);
const notice = document.createElement('div');
notice.id = 'account-notice';
notice.setAttribute('role','status');
document.body.append(notice);
let noticeTimer;
function announce(text) {
  clearTimeout(noticeTimer);
  notice.textContent = text;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 3500);
}
const callback = new URL(location.href);
const recovering=callback.searchParams.has('account-reset')||new URLSearchParams(location.hash.slice(1)).get('type')==='recovery';
const returning = callback.searchParams.has('account-confirm');
const expired = [callback.searchParams, new URLSearchParams(location.hash.slice(1))]
  .some(params => params.get('error_code') === 'otp_expired');
let client, auth, session, mode, email = '', busy = false, opener;
let clientPromise;
function connect() {
  return clientPromise ??= import('https://esm.sh/@supabase/supabase-js@2.49.8').then(module => {
    client = module.createClient(projectUrl, publishableKey);auth=client.auth;
    auth.onAuthStateChange((event, next) => {
      session = next;
      if(!recovering&&event!=='INITIAL_SESSION')setTimeout(()=>DDCloud.login(client,session?.user),0);
      refreshEntries();
      if(dialog.open&&!busy){
        if(!session&&['account','update'].includes(mode))render('login');
        else if(session&&mode!=='update'&&mode!=='account')render('account');
      }
    });
    return auth;
  }).catch(error => { clientPromise = undefined; throw error; });
}
function refreshEntries() {
  document.querySelectorAll('daily-desk-account').forEach(el => el.refresh());
}
class AccountEntry extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<button type="button" aria-haspopup="dialog"><b aria-hidden="true"></b><span></span></button>';
    this.firstChild.onclick = () => openPanel(this.firstChild);
    this.refresh();
  }
  refresh() {
    const button = this.firstElementChild;
    if (!button) return;
    const identity = session?.user.email;
    const label = identity ? (this.hasAttribute('placement') ? identity : 'Manage account') : 'Log in';
    button.title = label;button.setAttribute('aria-label',label);
    button.querySelector('b').textContent = identity ? identity[0].toUpperCase() : '';
    if(!identity&&window.lucide)button.querySelector('b').append(lucide.createElement(lucide.icons.UserRound||lucide.icons.User));
    button.querySelector('span').textContent = label;
    this.toggleAttribute('signed-in', Boolean(identity));
  }
}
customElements.define('daily-desk-account',AccountEntry);
const views={
  login:['Log in','Log in','Logging in…'],
  signup:['Create account','Create account','Creating account…'],
  pending:['Check your email','Resend confirmation','Sending…'],
  forgot:['Reset password','Send reset link','Sending…'],
  update:['New password','Save password','Saving…'],
  account:['Account','Log out on this device','Logging out…']
};
function openPanel(button,next=session?'account':'login'){
  opener=button;render(next);
  if(!dialog.open)dialog.showModal();
  dialog.querySelector('h2').focus();
}
function render(next){
  mode=next;
  const [title,action]=views[mode];
  const account=mode==='account',login=mode==='login',signup=mode==='signup',update=mode==='update';
  const requiresEmail=login||signup||mode==='forgot'||(mode==='pending'&&!email);
  const description={
    login:'Enter your Daily Desk email and password.',
    signup:'Use your email to get started with Daily Desk.',
    pending:email?'Open the confirmation link sent to '+email+'.':'Enter your email to request a new confirmation link.',
    forgot:'We’ll email you a link to choose a new password.',
    update:'Choose a new password for your Daily Desk account.',
    account:session?.user.email
  };
  dialog.innerHTML=`<button type="button" class="account-close" aria-label="Close">×</button>
    <h2 tabindex="-1" id="account-heading">${title}</h2>
    <p class="account-intro"></p>
    ${account?'<button class="account-calendar" type="button">Google Calendar settings <span aria-hidden="true">→</span></button>':''}
    <form><fieldset>
    ${requiresEmail?'<label>Email<input type="email" autocomplete="username" required name="email" autocapitalize="none"></label>':''}
    ${signup||login||update?`<label>${update?'New password':'Password'}<span class="account-password"><input aria-label="${update?'New password':'Password'}" type="password" required name="password" ${login?'':'minlength="6"'} autocomplete="${login?'current-password':'new-password'}"><button type="button" data-show aria-pressed="false">Show</button></span></label>`:''}
    ${login?'<button type="button" data-switch="forgot" class="forgot-link">Forgot password?</button>':''}
    <button type="submit" class="account-primary">${action}</button></fieldset></form>
    <p role="status" class="account-status"></p>
    ${account||update?'':`<p class="account-switch">${login?'New here?':signup?'Already have an account?':''} <button type="button" data-switch="${login?'signup':'login'}">${login?'Create account':signup?'Log in':'Back to log in'}</button></p>`}
    <small>${account?'<span data-cloud-status>'+DDCloud.status+'</span>':'Log in to sync tasks, events and projects across devices.'}</small>`;
  dialog.querySelector('.account-intro').textContent=description[mode];
  const form=dialog.querySelector('form');
  if(form.elements.email)form.elements.email.value=email;
  form.onsubmit=submit;
  dialog.querySelector('.account-close').onclick=()=>dialog.close();
  dialog.querySelectorAll('[data-switch]').forEach(button=>button.onclick=()=>{
    email=form.elements.email?.value.trim()??email;
    render(button.dataset.switch);
  });
  if(account)dialog.querySelector('.account-calendar').onclick=()=>{
    dialog.close();Store.actions.setView('settings',{section:'integrations'});
  };
  const show=dialog.querySelector('[data-show]');
  if(show)show.onclick=()=>{
    const input=form.elements.password,reveal=input.type==='password';
    input.type=reveal?'text':'password';show.textContent=reveal?'Hide':'Show';
    show.setAttribute('aria-pressed',String(reveal));input.focus();
  };
  if(dialog.open)dialog.querySelector('h2').focus();
}
function message(text,error=false){
  const status=dialog.querySelector('[role=status]');
  if(status){status.textContent=text;status.classList.toggle('error',error)}
}
async function submit(event){
  event.preventDefault();
  if(busy)return;
  const form=event.currentTarget,action=mode;
  email=form.elements.email?.value.trim()??email;
  const password=form.elements.password?.value;
  if(!navigator.onLine)return message('You’re offline. Reconnect and try again.',true);
  busy=true;message('');
  const primary=form.querySelector('.account-primary');
  const buttons=dialog.querySelectorAll('button,input');
  buttons.forEach(b=>b.disabled=true);primary.textContent=views[action][2];
  dialog.setAttribute('aria-busy','true');
  try{
    const api=await connect();
    const redirect=new URL(location.pathname,location.origin);
    redirect.searchParams.set(action==='forgot'?'account-reset':'account-confirm','1');
    const options={emailRedirectTo:redirect.href};
    if(['signup','pending'].includes(action)){
      const ui=Store.state.ui;
      localStorage.setItem('dd-auth-return',JSON.stringify({view:ui.currentView,date:ui.calendarAnchorDate,mode:ui.calendarMode}));
    }
    const result=await ({
      login:()=>api.signInWithPassword({email,password}),
      signup:()=>api.signUp({email,password,options}),
      pending:()=>api.resend({type:'signup',email,options}),
      forgot:()=>api.resetPasswordForEmail(email,{redirectTo:redirect.href}),
      update:()=>api.updateUser({password}),
      account:()=>api.signOut({scope:'local'})
    })[action]();
    if(result.error)throw result.error;
    if(action==='forgot')message('If this email is registered, a reset link is on its way.');
    else if(action==='pending'){render('pending');message('Confirmation requested. Check your inbox.')}
    else if(action==='signup'&&!result.data.session)render('pending');
    else{
      dialog.close();email='';if(action==='update')location.reload();
      announce(action==='account'?'Logged out on this device.':action==='update'?'Password updated.':'You’re logged in.');
    }
  }catch(err){
    if(err.code==='email_not_confirmed')render('pending');
    const hints={invalid_credentials:'Incorrect email or password. Please try again.',email_not_confirmed:'Confirm your email before logging in.',over_email_send_rate_limit:'Wait a minute before requesting another email.',weak_password:'Try a longer password with a mix of characters.'};
    message(hints[err.code]||(!navigator.onLine?'You’re offline. Check your connection.':err instanceof TypeError?'Could not reach Daily Desk. Check your connection and try again.':err.message),true);
  }finally{
    busy=false;dialog.removeAttribute('aria-busy');primary.textContent=views[action][1];
    buttons.forEach(b=>b.disabled=false);
  }
}
dialog.oncancel=e=>{if(busy)e.preventDefault()};
dialog.onclose=()=>{if(!dialog.open){dialog.replaceChildren();opener?.focus()}};
connect().then(async api=>{
  const {data}=await api.getSession();
  session=data.session;refreshEntries();
  if(!recovering)setTimeout(()=>DDCloud.login(client,session?.user),0);
  if(!returning&&!expired&&!recovering)return;
  if(recovering){
    openPanel(null,session&&!expired?'update':'forgot');
    if(!session||expired)message('This link is no longer valid. Request another reset link.',true);
  }else if(returning&&session&&!expired){
    const saved=JSON.parse(localStorage.getItem('dd-auth-return')||'null');
    Store.actions.setView(saved?.view||'calendar');
    if(saved?.date)Store.actions.setCalendarDate(saved.date);
    if(saved?.mode)Store.actions.setCalendarMode(saved.mode);
    localStorage.removeItem('dd-auth-return');announce('Email confirmed. You’re logged in.');
  }else{
    openPanel(null,expired?'pending':'login');
    message(expired?'This confirmation link has expired.':'Log in to continue.',expired);
  }
  history.replaceState(history.state,'',location.pathname);
}).catch(()=>{if(returning||recovering||expired)announce('Check your connection and reopen the email link.')});
