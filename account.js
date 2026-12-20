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
const returning = callback.searchParams.has('account-confirm');
const expired = [callback.searchParams, new URLSearchParams(location.hash.slice(1))]
  .some(params => params.get('error_code') === 'otp_expired');
let auth, session, mode, email = '', busy = false, opener;
let clientPromise;
function connect() {
  return clientPromise ??= import('https://esm.sh/@supabase/supabase-js@2.49.8').then(module => {
    auth = module.createClient(projectUrl, publishableKey).auth;
    auth.onAuthStateChange((event, next) => {
      session = next;
      refreshEntries();
      if (dialog.open && !busy && (mode === 'account') !== Boolean(session)) render(session ? 'account' : 'login');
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
    button.title = button.ariaLabel = label;
    button.querySelector('b').textContent = identity ? identity[0].toUpperCase() : '↪';
    button.querySelector('span').textContent = label;
    this.toggleAttribute('signed-in', Boolean(identity));
  }
}
customElements.define('daily-desk-account',AccountEntry);
function openPanel(button) {
  opener = button;
  render(session ? 'account' : 'login');
  dialog.showModal();
  dialog.querySelector('h2').focus();
}
function render(next) {
  mode = next;
  const signup = mode === 'signup', pending = mode === 'pending', account = mode === 'account';
  const title = account ? 'Account' : pending ? 'Check your email' : signup ? 'Create account' : 'Log in';
  dialog.innerHTML = `<button type="button" class="account-close" aria-label="Close">×</button>
    <h2 tabindex="-1" id="account-heading">${title}</h2>
    <p class="account-intro"></p>
    <form><fieldset>${account || pending ? '' : `<label>Email<input type="email" required name="email" autocomplete="username"></label>
      <label>Password<span class="account-password"><input type="password" required name="password" autocomplete="${signup?'new-password':'current-password'}"><button type="button" data-show aria-pressed="false">Show</button></span></label>`}
      <button class="account-primary">${account?'Log out':pending?'Resend confirmation':title}</button></fieldset></form>
    <p role="status" class="account-status"></p>
    ${account?'':`<p>${pending?'Confirmed already?':signup?'Already have an account?':'New here?'} <button type="button" data-switch>${pending||signup?'Log in':'Create account'}</button></p>`}
    <small>Tasks and events are saved on this device.</small>`;
  dialog.querySelector('.account-intro').textContent = account ? session.user.email : pending ? 'Open the confirmation link sent to '+email+'.' : signup ? 'Use your email to create a Daily Desk account.' : 'Use your Daily Desk account.';
  const form = dialog.querySelector('form');
  if (form.elements.email) form.elements.email.value = email;
  form.onsubmit = submit;
  dialog.querySelector('.account-close').onclick = () => dialog.close();
  const toggle = dialog.querySelector('[data-switch]');
  if (toggle) toggle.onclick = () => {
    email = form.elements.email?.value || email;
    render(mode === 'login' ? 'signup' : 'login');
    dialog.querySelector('h2').focus();
  };
  const show = dialog.querySelector('[data-show]');
  if (show) show.onclick = () => {
    const input = form.elements.password, reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    show.textContent = reveal ? 'Hide' : 'Show';
    show.setAttribute('aria-pressed',reveal);
    input.focus();
  };
}
const message = text => { dialog.querySelector('[role=status]').textContent = text; };
async function submit(event) {
  event.preventDefault();
  if (busy) return;
  const form = event.currentTarget, action = mode;
  const primary = form.querySelector('.account-primary'), original = primary.textContent;
  const credentials = {email:form.elements.email?.value.trim() || email,password:form.elements.password?.value};
  email = credentials.email;
  if (!navigator.onLine) return message('You’re offline. Reconnect and try again.');
  busy = true;
  dialog.querySelectorAll('button').forEach(b => b.disabled = true);
  primary.textContent = {login:'Logging in…',signup:'Creating account…',account:'Logging out…',pending:'Sending…'}[action];
  try {
    const api = await connect();
    const redirect = new URL(location.pathname, location.origin);
    redirect.searchParams.set('account-confirm','1');
    const options = {emailRedirectTo:redirect.href};
    if (action === 'signup' || action === 'pending') {
      const ui = Store.state.ui;
      localStorage.setItem('dd-auth-return', JSON.stringify({view:ui.currentView, date:ui.calendarAnchorDate, mode:ui.calendarMode}));
    }
    const result = action === 'account' ? await api.signOut({scope:'local'})
      : action === 'pending' ? await api.resend({type:'signup',email,options})
      : action === 'signup' ? await api.signUp({...credentials,options})
      : await api.signInWithPassword(credentials);
    if (result.error) throw result.error;
    if (action === 'pending') { render('pending'); message('Confirmation email requested. Check your inbox.'); }
    else if (action === 'signup' && !result.data.session) render('pending');
    else { dialog.close(); email = ''; announce(action === 'account' ? 'You’re logged out.' : 'You’re logged in.'); }
  } catch (error) {
    message(error.code === 'invalid_credentials' ? 'Email or password is incorrect. Try again.' : !navigator.onLine ? 'You’re offline. Reconnect and try again.' : error.message);
  } finally {
    busy = false;
    primary.textContent = original;
    dialog.querySelectorAll('button').forEach(b => b.disabled = false);
  }
}
dialog.oncancel = event => { if (busy) event.preventDefault(); };
dialog.onclose = () => { dialog.replaceChildren(); opener?.focus(); };
connect().then(async api => {
  const {data} = await api.getSession();
  session = data.session;
  refreshEntries();
  if (!returning && !expired) return;
  if (returning && session) {
    const saved = JSON.parse(localStorage.getItem('dd-auth-return') || 'null');
    Store.actions.setView(saved?.view || 'calendar');
    if (saved?.date) Store.actions.setCalendarDate(saved.date);
    if (saved?.mode) Store.actions.setCalendarMode(saved.mode);
    localStorage.removeItem('dd-auth-return');
    announce('Email confirmed. You’re logged in.');
  } else {
    openPanel(null);
    message(expired ? 'This link has expired. Enter your email to request another.' : 'Log in to continue.');
    if (expired) {
      const form = dialog.querySelector('form');
      form.elements.password.closest('label').remove();
      form.querySelector('.account-primary').textContent = 'Resend confirmation';
      mode = 'pending';
    }
  }
  history.replaceState(history.state,'',location.pathname);
}).catch(() => {});
