// The account control in the header. Renders from state alone, so it still says something
// when Firebase never arrives. js/auth.js supplies the provider. See spec player-accounts.
(() => {
  const h = CR.h, host = document.getElementById('account');
  let api = null, mode = 'loading', user = null, form = 'in', email = '', error = '', busy = false, open = false;

  const run = (p, keep = '') => { // keep: the address to leave in the form if this fails
    busy = true; error = ''; email = keep; render();
    // Google and sign out are header buttons: with no panel open the message needs a toast.
    p.catch(e => { error = e.message; if (!open) CR.account.notice(e.message); }).finally(() => { busy = false; render(); });
  };

  const out = () => {
    if (!confirm('Sign out? Your progress is removed from this browser and comes back the next time you sign in.')) return;
    run(api.signOut());
  };

  const panel = () => {
    const up = form === 'up';
    const mail = h('input', { type: 'email', name: 'email', required: true, value: email, autocomplete: 'username', placeholder: 'you@example.com' });
    const pass = h('input', { type: 'password', name: 'password', required: true, autocomplete: up ? 'new-password' : 'current-password' });
    const flip = () => { form = up ? 'in' : 'up'; error = ''; email = mail.value; render(); };
    return h('div.account-panel',
      h('form', { onsubmit: e => { e.preventDefault(); run(up ? api.register(mail.value, pass.value) : api.signIn(mail.value, pass.value), mail.value); } },
        h('label', h('span', 'Email'), mail),
        h('label', h('span', 'Password'), pass),
        h('button.btn.primary', { type: 'submit', disabled: busy }, up ? 'Create account' : 'Sign in')),
      error && h('p.err', { role: 'alert' }, error),
      h('button.link', { type: 'button', onclick: flip }, up ? 'I already have an account' : 'Create an account'));
  };

  const TRIANGLE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7.13 1.7a1 1 0 0 1 1.74 0l6.9 12.05A1 1 0 0 1 14.9 15.3H1.1a1 1 0 0 1-.87-1.55Z"/><rect class="mark" x="7.15" y="5.6" width="1.7" height="4.9" rx=".85"/><circle class="mark" cx="8" cy="12.2" r="1.02"/></svg>';
  const warn = why => h('span.warn', { title: why, role: 'img', 'aria-label': why, html: TRIANGLE });

  const show = (label, to) => h('button.btn.thin', { type: 'button', onclick: () => { open = !(open && form === to); form = to; error = ''; render(); } }, label);

  const render = () => {
    if (mode === 'loading') return CR.put(host, h('small', 'Checking your account…'));
    if (mode === 'off') return CR.put(host, warn(error), h('small', 'Sign-in unavailable'));
    if (mode === 'in') return CR.put(host, h('small.who', user.name), h('button.btn.thin', { type: 'button', disabled: busy, onclick: out }, 'Sign out'));
    CR.put(host,
      warn('Progress is saved in this browser only. Sign in to keep it in your account.'),
      h('button.btn.thin', { type: 'button', disabled: busy, onclick: () => run(api.google(), email) }, 'Continue with Google'),
      show('Sign in', 'in'), show('Register', 'up'), open && panel());
  };

  CR.account = {
    ready(provider) { api = provider; if (mode === 'loading') mode = 'out'; render(); },
    unavailable(why) { mode = 'off'; error = why; render(); },
    signedIn(u) { mode = 'in'; user = u; open = false; error = ''; render(); },
    signedOut() { mode = 'out'; user = null; open = false; render(); },
    notice: text => CR.toast && CR.toast(text),
  };

  // The module may never load: CDN blocked, no network, or opened from file://.
  setTimeout(() => mode === 'loading' && CR.account.unavailable('Sign-in unavailable. Progress is saved in this browser only.'), 8000);
  render();
})();
