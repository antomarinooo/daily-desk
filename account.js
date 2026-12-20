import {projectUrl, publishableKey} from './account-config.js';

let clientPromise;
function client() {
  return clientPromise ??= import('https://esm.sh/@supabase/supabase-js@2.49.8')
    .then(({createClient}) => createClient(projectUrl, publishableKey))
    .catch(error => { clientPromise = undefined; throw error; });
}

class DailyDeskAccount extends HTMLElement {
  async connectedCallback() {
    if (!projectUrl || !publishableKey) return;
    this.innerHTML = `<section class="prefs-box"><h2>Account</h2>
      <p>Your planner data is stored on this device.</p>
      <form hidden><label>Email<input required type="email" name="email" autocomplete="username"></label>
      <label>Password<input required type="password" name="password" autocomplete="current-password"></label>
      <button value="login">Log in</button> <button value="signup">Sign up</button></form>
      <button type="button" hidden>Log out</button><p role="status"></p></section>`;
    const form = this.querySelector('form');
    const logout = this.querySelector('[type=button]');
    const status = this.querySelector('[role=status]');
    try {
      const {auth} = await client();
      if (!this.isConnected) return;
      this.subscription = auth.onAuthStateChange((event, session) => {
        form.hidden = Boolean(session);
        logout.hidden = !session;
        if (session) status.textContent = session.user.email;
        if (event === 'SIGNED_OUT') status.textContent = 'Logged out.';
      }).data.subscription;
      form.onsubmit = async event => {
        event.preventDefault();
        if (this.busy) return;
        this.busy = true;
        const credentials = {email: form.elements.email.value.trim(), password: form.elements.password.value};
        const signup = event.submitter?.value === 'signup';
        try {
          const {data, error} = signup
            ? await auth.signUp({...credentials, options: {emailRedirectTo: location.origin + location.pathname}})
            : await auth.signInWithPassword(credentials);
          if (error) throw error;
          form.reset();
          if (!data.session) status.textContent = 'Check your email to confirm your account.';
        } catch (error) { status.textContent = error.message; }
        finally { this.busy = false; }
      };
      logout.onclick = async () => {
        try {
          const {error} = await auth.signOut({scope:'local'});
          if (error) throw error;
        } catch (error) { status.textContent = error.message; }
      };
    } catch { status.textContent = 'Account access is unavailable. Reopen Profile to retry.'; }
  }
  disconnectedCallback() { this.subscription?.unsubscribe(); }
}
customElements.define('daily-desk-account', DailyDeskAccount);
if (projectUrl && publishableKey) client().catch(() => {});
