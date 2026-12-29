/* App lock: a 4 digit PIN on opening the app. It keeps other people from using the app;
   it does not encrypt the data. The PIN is kept only as a scrambled hash, never in a backup. */
(function (root) {
  'use strict';
  const AWAY = 60000;
  const LS = root.localStorage;
  /* one lock for the whole app and a second, separate one for Partners & Profit */
  function make(KEY, main, LEN) {
  LEN = LEN || 4;
  let el = null, entry = '', step = null, leftAt = 0;

  const read = () => { try { return JSON.parse(LS.getItem(KEY)) || null; } catch (e) { return null; } };
  const write = v => LS.setItem(KEY, JSON.stringify(v));
  const isOn = () => !!(read() || {}).hash;
  const hex = u => Array.from(u, b => b.toString(16).padStart(2, '0')).join('');
  const rand = n => crypto.getRandomValues(new Uint8Array(n));
  async function scramble(text, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, k, 256);
    return hex(new Uint8Array(bits));
  }

  /* fingerprint: an extra, quicker way in. The PIN pad is always there too and PINs are never removed. */
  const BIO = 'ecolaver_bio';
  const bioPlug = () => (root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.Biometric) || null;
  const bioOn = () => LS.getItem(BIO) === '1' && !!bioPlug();
  function bioTry(s) {
    const p = bioPlug();
    if (!bioOn() || !p || !s || !s.bioOk || s.bioBusy) return;
    s.bioBusy = true;
    p.verify({ title: 'Place your finger', sub: s.title ? String(s.title).replace(/<[^>]*>/g, '') : '', neg: 'Use PIN' })
      .then(() => { s.bioBusy = false; if (step === s) s.bioOk(); })
      .catch(() => { s.bioBusy = false; });
  }

  function cover(on) {
    ['view', 'nav'].forEach(id => { const e = document.getElementById(id); if (e) e.inert = on; });
    if (on && document.activeElement) document.activeElement.blur();
  }
  function close() { if (el) el.remove(); el = null; step = null; entry = ''; cover(false); }

  /* step: { title, note, len, done(code), cancel (bool), forgot (bool) } or { title, note, code, done() } */
  function show(s) {
    step = s; entry = '';
    if (!el) { el = document.createElement('div'); el.id = 'lockscr'; el.addEventListener('click', onTap); document.body.appendChild(el); }
    cover(true);
    el.innerHTML = '<h2>' + s.title + '</h2><p class="msg">' + (s.note || '') + '</p>' +
      (s.code ? '<div class="code">' + s.code + '</div><button class="go" data-k="done">I have written it ✔</button>' :
        '<div class="dots"></div><div class="pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, 'OK'].map(k => '<button data-k="' + k + '"' + (k === 'OK' ? ' class="ok"' : '') + '>' + k + '</button>').join('') + '</div>' +
        (s.bioOk && bioOn() ? '<button class="link" data-k="bio">👆 Use fingerprint</button>' : '') + (s.forgot ? '<button class="link" data-k="forgot">Forgot PIN</button>' : '') + (s.cancel ? '<button class="link" data-k="cancel">বাতিল</button>' : ''));
  }
  const msg = t => { const m = el && el.querySelector('.msg'); if (m) m.textContent = t; };
  const dots = () => { const d = el && el.querySelector('.dots'); if (d) d.textContent = '●'.repeat(entry.length); };

  async function onTap(e) {
    const b = e.target.closest('[data-k]');
    if (!b || !step || step.busy) return;
    const k = b.dataset.k, s = step;
    if (k === 'cancel') { const c = s.onCancel; close(); if (c) c(); return; }
    if (k === 'done') return s.done();
    if (k === 'bio') return bioTry(s);
    if (k === 'forgot') return recover();
    if (k === '⌫') { entry = entry.slice(0, -1); return dots(); }
    if (k !== 'OK') {
      if (entry.length < s.len) entry += k;
      dots();
      if (entry.length < s.len) return;
    }
    if (entry.length !== s.len) return msg(s.len + ' digits needed');
    const code = entry;
    s.busy = true;
    try { await s.done(code); }
    catch (x) { msg('Problem: ' + x.message); }
    s.busy = false;
    if (step === s) { entry = ''; dots(); }
  }

  /* checks a PIN or recovery code; after 5 wrong tries you must wait */
  async function check(code, field) {
    const v = read(), wait = Math.ceil(((v.until || 0) - Date.now()) / 1000);
    if (wait > 0) { msg(wait + ' seconds, please wait'); return false; }
    const ok = await scramble(code, v.salt) === v[field];
    if (ok) { v.fails = 0; v.until = 0; }
    else {
      v.fails = (v.fails || 0) + 1;
      if (v.fails >= 5) v.until = Date.now() + Math.min(30000 * (v.fails - 4), 300000);
      msg(v.fails >= 5 ? 'Too many wrong tries, please wait' : 'Wrong PIN');
    }
    write(v);
    return ok;
  }

  function unlock() { close(); leftAt = 0; }
  function lockNow() {
    if (!isOn()) return;
    if (root.onAppLock) root.onAppLock();
    const s = { title: '🔒 Enter PIN', note: '', len: LEN, forgot: true, bioOk: unlock, done: async c => { if (await check(c, 'hash')) unlock(); } };
    show(s); bioTry(s);
  }
  function recover() {
    show({ title: 'Recovery code', note: 'The 8-digit code you wrote down when you set the PIN', len: 8, done: async c => { if (await check(c, 'rhash')) newPin(false); } });
  }
  function newPin(canCancel, onCancel) {
    show({ title: 'New PIN', note: (LEN === 6 ? '6' : '4') + ' digits needed', len: LEN, cancel: canCancel, onCancel, done: async first => {
      show({ title: 'Enter again', note: 'The same PIN once more', len: LEN, cancel: canCancel, onCancel, done: async again => {
        if (again !== first) { newPin(canCancel, onCancel); return msg('They do not match, enter again'); }
        const salt = hex(rand(16)), code = Array.from(rand(8), b => b % 10).join('');
        const v = { salt, hash: await scramble(first, salt), rhash: await scramble(code, salt), fails: 0, until: 0 };
        if (LEN === 6) { write(v); unlock(); if (Lock.onChange) Lock.onChange(); return; } // staff PIN: the owner can always set a new one, no recovery code
        show({ title: 'Recovery code', note: 'You need this if you forget the PIN. Write it on paper, it will not be shown again.', code, done: () => {
          write(v); unlock();
          if (Lock.onChange) Lock.onChange();
        } });
      } });
    } });
  }
  function askOld(then) {
    const s = { title: 'Current PIN', note: '', len: LEN, cancel: true, bioOk: then, done: async c => { if (await check(c, 'hash')) then(); } };
    show(s); bioTry(s);
  }

  /* asks the PIN once; true if right, false if cancelled. When no PIN is set yet it asks to make one first. */
  function ask(title, note) {
    return new Promise(res => {
      const go = () => { const s = { title: title || 'Enter PIN', note: note || '', len: LEN, cancel: true, onCancel: () => res(false), bioOk: () => { close(); res(true); }, done: async c => { if (await check(c, 'hash')) { close(); res(true); } } }; show(s); bioTry(s); };
      if (!isOn()) {
        const prev = Lock.onChange; Lock.onChange = () => { Lock.onChange = prev; if (prev) prev(); res(true); };
        newPin(true, () => res(false));
      } else go();
    });
  }

  const Lock = {
    isOn, lockNow, ask,
    fresh: () => newPin(true),
    locked: () => !!el,
    setup: () => { if (!isOn()) newPin(true); },
    change: () => askOld(() => newPin(true)),
    disable: () => askOld(() => { LS.removeItem(KEY); close(); if (Lock.onChange) Lock.onChange(); }),
    onChange: null,
    bio: {
      isOn: () => LS.getItem(BIO) === '1',
      supported: () => { const p = bioPlug(); return p ? p.available().then(r => !!(r && r.ok)).catch(() => false) : Promise.resolve(false); },
      /* turning on needs one real fingerprint now, so we know it works */
      enable: () => { const p = bioPlug(); if (!p) return Promise.reject(new Error('Fingerprint works only in the app')); return p.verify({ title: 'Place your finger to turn it on', sub: '', neg: 'Cancel' }).then(() => LS.setItem(BIO, '1')); },
      disable: () => LS.removeItem(BIO)
    }
  };
  if (main) {
    document.addEventListener('visibilitychange', () => {
      if (!isOn() || el) return;
      if (document.hidden) leftAt = Date.now();
      else if (leftAt && Date.now() - leftAt > AWAY) lockNow();
    });
    if (isOn()) lockNow(); // every time the app starts
  }
  return Lock;
  }
  root.Lock = make('ecolaver_lock', true);
  root.PLock = make('ecolaver_plock', false);
  root.SLock = make('ecolaver_slock', false, 6); // counter staff PIN (6 digits), only for customer mode
})(window);
