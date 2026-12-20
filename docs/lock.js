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
      (s.code ? '<div class="code">' + s.code + '</div><button class="go" data-k="done">লিখে রেখেছি ✔</button>' :
        '<div class="dots"></div><div class="pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, 'OK'].map(k => '<button data-k="' + k + '"' + (k === 'OK' ? ' class="ok"' : '') + '>' + k + '</button>').join('') + '</div>' +
        (s.forgot ? '<button class="link" data-k="forgot">PIN ভুলে গেছি</button>' : '') + (s.cancel ? '<button class="link" data-k="cancel">বাতিল</button>' : ''));
  }
  const msg = t => { const m = el && el.querySelector('.msg'); if (m) m.textContent = t; };
  const dots = () => { const d = el && el.querySelector('.dots'); if (d) d.textContent = '●'.repeat(entry.length); };

  async function onTap(e) {
    const b = e.target.closest('[data-k]');
    if (!b || !step || step.busy) return;
    const k = b.dataset.k, s = step;
    if (k === 'cancel') { const c = s.onCancel; close(); if (c) c(); return; }
    if (k === 'done') return s.done();
    if (k === 'forgot') return recover();
    if (k === '⌫') { entry = entry.slice(0, -1); return dots(); }
    if (k !== 'OK') {
      if (entry.length < s.len) entry += k;
      dots();
      if (entry.length < s.len) return;
    }
    if (entry.length !== s.len) return msg(s.len + ' সংখ্যা দাও');
    const code = entry;
    s.busy = true;
    try { await s.done(code); }
    catch (x) { msg('সমস্যা হয়েছে: ' + x.message); }
    s.busy = false;
    if (step === s) { entry = ''; dots(); }
  }

  /* checks a PIN or recovery code; after 5 wrong tries you must wait */
  async function check(code, field) {
    const v = read(), wait = Math.ceil(((v.until || 0) - Date.now()) / 1000);
    if (wait > 0) { msg(wait + ' সেকেন্ড অপেক্ষা করো'); return false; }
    const ok = await scramble(code, v.salt) === v[field];
    if (ok) { v.fails = 0; v.until = 0; }
    else {
      v.fails = (v.fails || 0) + 1;
      if (v.fails >= 5) v.until = Date.now() + Math.min(30000 * (v.fails - 4), 300000);
      msg(v.fails >= 5 ? 'অনেকবার ভুল হলো, একটু অপেক্ষা করো' : 'ভুল হয়েছে');
    }
    write(v);
    return ok;
  }

  function unlock() { close(); leftAt = 0; }
  function lockNow() {
    if (!isOn()) return;
    if (root.onAppLock) root.onAppLock();
    show({ title: '🔒 PIN দাও', note: '', len: LEN, forgot: true, done: async c => { if (await check(c, 'hash')) unlock(); } });
  }
  function recover() {
    show({ title: 'রিকভারি কোড', note: 'PIN বসানোর সময় যে ৮ সংখ্যার কোড লিখে রেখেছিলে', len: 8, done: async c => { if (await check(c, 'rhash')) newPin(false); } });
  }
  function newPin(canCancel, onCancel) {
    show({ title: 'নতুন PIN', note: (LEN === 6 ? '৬' : '৪') + ' সংখ্যা দাও', len: LEN, cancel: canCancel, onCancel, done: async first => {
      show({ title: 'আবার দাও', note: 'একই PIN আর একবার', len: LEN, cancel: canCancel, onCancel, done: async again => {
        if (again !== first) { newPin(canCancel, onCancel); return msg('দুটো মেলেনি, আবার দাও'); }
        const salt = hex(rand(16)), code = Array.from(rand(8), b => b % 10).join('');
        const v = { salt, hash: await scramble(first, salt), rhash: await scramble(code, salt), fails: 0, until: 0 };
        if (LEN === 6) { write(v); unlock(); if (Lock.onChange) Lock.onChange(); return; } // staff PIN: the owner can always set a new one, no recovery code
        show({ title: 'রিকভারি কোড', note: 'PIN ভুলে গেলে এটা লাগবে। কাগজে লিখে রাখো, আর দেখানো হবে না।', code, done: () => {
          write(v); unlock();
          if (Lock.onChange) Lock.onChange();
        } });
      } });
    } });
  }
  function askOld(then) {
    show({ title: 'এখনকার PIN', note: '', len: LEN, cancel: true, done: async c => { if (await check(c, 'hash')) then(); } });
  }

  /* asks the PIN once; true if right, false if cancelled. When no PIN is set yet it asks to make one first. */
  function ask(title, note) {
    return new Promise(res => {
      const go = () => show({ title: title || 'PIN দাও', note: note || '', len: LEN, cancel: true, onCancel: () => res(false), done: async c => { if (await check(c, 'hash')) { close(); res(true); } } });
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
    onChange: null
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
