// The account control in the header. Renders from state alone, so it still says something
// when Firebase never arrives. js/auth.js supplies the provider. See spec player-accounts.
(() => {
  const h = CR.h, host = document.getElementById('account');
  let api = null, mode = 'loading', user = null, form = 'in', email = '', error = '', busy = false, open = false;

  const run = (p, keep = '') => { // keep: the address to leave in the form if this fails
    busy = true; error = ''; email = keep; render();
    p.catch(e => { error = e.message; }).finally(() => { busy = false; render(); });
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
      h('button.btn.thin', { type: 'button', disabled: busy, onclick: () => run(api.google(), email) }, 'Continue with Google'),
      h('p.or', 'or with an email address'),
      h('form', { onsubmit: e => { e.preventDefault(); run(up ? api.register(mail.value, pass.value) : api.signIn(mail.value, pass.value), mail.value); } },
        h('label', h('span', 'Email'), mail),
        h('label', h('span', 'Password'), pass),
        h('button.btn.primary', { type: 'submit', disabled: busy }, up ? 'Create account' : 'Sign in')),
      error && h('p.err', { role: 'alert' }, error),
      h('button.link', { type: 'button', onclick: flip }, up ? 'I already have an account' : 'Create an account'));
  };

  const show = (label, to) => h('button.btn.thin', { type: 'button', onclick: () => { open = !(open && form === to); form = to; error = ''; render(); } }, label);

  const render = () => {
    if (mode === 'loading') return CR.put(host, h('small', 'Checking your account…'));
    if (mode === 'off') return CR.put(host, h('small', { title: error }, 'Sign-in unavailable')); // the reason would widen the header
    if (mode === 'in') return CR.put(host, h('small.who', user.name), h('button.btn.thin', { type: 'button', disabled: busy, onclick: out }, 'Sign out'));
    CR.put(host, h('small', 'This browser only'), show('Sign in', 'in'), show('Register', 'up'), open && panel());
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
