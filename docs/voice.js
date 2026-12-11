/* ECOLaver Business - turns a spoken sentence into bill details (no screen code here).
   Example: "নাম রহিম নম্বর 9876543210 খেজুর 500 গ্রাম আর মধু 250 গ্রাম" */
(function (root) {
  'use strict';

  const N = s => String(s || '').normalize('NFC').toLowerCase();
  const list = s => N(s).split(/\s+/).filter(Boolean);
  const dict = o => { const m = new Map(); Object.keys(o).forEach(k => list(o[k]).forEach(w => m.set(w, k))); return m; };

  /* different ways of saying the same thing -> one word */
  const CANON = dict({
    dates: 'date dates খেজুর খেজুরের khajur khejur',
    honey: 'honey মধু মধুর madhu',
    oil: 'oil তেল তেলের',
    mustard: 'mustard সরষে সরষের সর্ষে সর্ষের সরিষা সরিষার',
    coconut: 'coconut নারকেল নারকেলের নারিকেল',
    sesame: 'sesame তিল তিলের',
    ghee: 'ghee ঘি ঘিয়ের',
    ajwa: 'ajwa আজওয়া আজোয়া আজুয়া',
    turmeric: 'turmeric haldi হলুদ হলুদের',
    chilli: 'chilli chili chillies মরিচ মরিচের লঙ্কা লঙ্কার',
    cumin: 'cumin jeera জিরা জিরে জিরার জিরের',
    coriander: 'coriander dhania ধনে ধনিয়া',
    powder: 'powder গুঁড়ো গুড়ো গুঁড়া পাউডার',
    masala: 'masala মশলা মসলা',
    garam: 'garam গরম',
    cashew: 'cashew cashews kaju কাজু কাজুবাদাম',
    almond: 'almond almonds কাঠবাদাম আমন্ড',
    peanut: 'peanut peanuts চিনাবাদাম',
    raisin: 'raisin raisins kismis kishmish কিশমিশ কিসমিস',
    pistachio: 'pistachio pista পেস্তা',
    walnut: 'walnut walnuts আখরোট',
    jaggery: 'jaggery gur গুড় গুড়ের',
    sugar: 'sugar চিনি',
    salt: 'salt লবণ নুন'
  });

  const UNIT = dict({
    kg: 'kg kgs kilo kilos kilogram কেজি কেজির কিলো কিলোগ্রাম',
    g: 'g gm gms gram grams গ্রাম গ্রামের',
    litre: 'l ltr litre litres liter liters লিটার লিটারের',
    ml: 'ml mili millilitre এমএল মিলি মিলিলিটার',
    pcs: 'pcs pc piece pieces packet packets bottle bottles jar jars পিস প্যাকেট বোতল বয়াম টা টি টো টে খানা'
  });

  const NUM = {};
  [['1', 'এক একটা একটি one'], ['2', 'দুই দু two দুটো দুটি দুটা'], ['3', 'তিন three তিনটে তিনটি তিনটা'], ['4', 'চার four'], ['5', 'পাঁচ five'], ['6', 'ছয় ছ six'], ['7', 'সাত seven'], ['8', 'আট eight'], ['9', 'নয় নয়টা nine'], ['10', 'দশ ten'],
    ['12', 'বারো twelve'], ['15', 'পনেরো পনের fifteen'], ['20', 'কুড়ি বিশ twenty'], ['25', 'পঁচিশ'], ['30', 'তিরিশ ত্রিশ thirty'], ['40', 'চল্লিশ forty'], ['50', 'পঞ্চাশ fifty'], ['60', 'ষাট'], ['70', 'সত্তর'], ['75', 'পঁচাত্তর'], ['80', 'আশি'], ['90', 'নব্বই'],
    ['0.5', 'আধ আধা অর্ধেক হাফ half'], ['1.5', 'দেড়'], ['2.5', 'আড়াই']].forEach(a => list(a[1]).forEach(w => { NUM[w] = +a[0]; }));
  const DIGIT_WORD = {};
  ['শূন্য জিরো zero', 'এক ওয়ান one', 'দুই টু two', 'তিন থ্রি three', 'চার ফোর four', 'পাঁচ ফাইভ five', 'ছয় সিক্স six', 'সাত সেভেন seven', 'আট এইট eight', 'নয় নাইন nine'].forEach((s, i) => list(s).forEach(w => { DIGIT_WORD[w] = String(i); }));

  const NAME_KEY = new Set(list('নাম নামে name'));
  const PHONE_KEY = new Set(list('নম্বর নাম্বার নং মোবাইল ফোন number mobile phone'));
  const FILLER = new Set(list('আর এবং ও তারপর আরো আরও হচ্ছে হলো হল হবে is and এর র নিয়েছে নিয়েছেন নিলো নিল নিলেন নেবে দাও দিন বিল করো কর কাস্টমার customer bill দিয়ে মাল জিনিস প্লিজ please'));

  function tokens(text) {
    let s = N(text).replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    s = s.replace(/এম\.?\s*এল/g, 'এমএল').replace(/(\d)\.(?!\d)/g, '$1 ').replace(/[,;:।!?()+\-–]/g, ' ')
      .replace(/(\d)(?=[^\d\s.])/g, '$1 ').replace(/([^\d\s.])(?=\d)/g, '$1 ');
    return s.split(/\s+/).filter(Boolean);
  }
  const canon = w => CANON.get(w) || (/^[a-z]{4,}s$/.test(w) ? w.slice(0, -1) : w);
  const nameWords = name => tokens(name).filter(w => !/^[\d.]+$/.test(w) && !UNIT.has(w) && w !== 'packet').map(canon);

  /* a number (digits or words) starting at i */
  function readNumber(t, i) {
    const w = t[i];
    if (/^\d+(\.\d+)?$/.test(w)) {
      let v = +w, j = i + 1;
      if (/^(শো|শ|শত|hundred)$/.test(t[j] || '')) { v *= 100; j++; }
      if (/^(হাজার|thousand)$/.test(t[j] || '')) { v *= 1000; j++; }
      return { v, end: j };
    }
    if (w === 'সাড়ে'.normalize('NFC') || w === 'সোয়া'.normalize('NFC') || w === 'পৌনে') {
      const n = readNumber(t, i + 1);
      if (n) return { v: n.v + (w === 'পৌনে' ? -0.25 : w === 'সোয়া'.normalize('NFC') ? 0.25 : 0.5), end: n.end };
      if (w === 'সোয়া'.normalize('NFC')) return { v: 1.25, end: i + 1 };
      return null;
    }
    const m = w.match(/^(.+?)(শো|শত|শ)$/);
    let v, j = i + 1;
    if (m && NUM[m[1]] != null) v = NUM[m[1]] * 100;
    else if (w === 'একশো' || w === 'শো') v = 100;
    else if (NUM[w] != null) {
      v = NUM[w];
      if (/^(শো|শ|শত|hundred)$/.test(t[j] || '')) { v *= 100; j++; }
    } else if (w === 'হাজার') v = 1000;
    else return null;
    if (/^(হাজার|thousand)$/.test(t[j] || '')) { v *= 1000; j++; }
    return { v, end: j };
  }

  function readQty(t, i) {
    if (t[i] === 'পোয়া'.normalize('NFC')) return { v: 250, unit: 'g', end: i + 1 };
    const n = readNumber(t, i);
    if (!n) return null;
    if (t[n.end] === 'পোয়া'.normalize('NFC')) return { v: n.v * 250, unit: 'g', end: n.end + 1 };
    const u = UNIT.get(t[n.end]);
    return { v: n.v, unit: u || '', end: u ? n.end + 1 : n.end };
  }

  /* mobile number: 10 digits, may be spoken in pieces */
  function findPhone(t) {
    for (let i = 0; i < t.length; i++) {
      const keyed = PHONE_KEY.has(t[i - 1]) || PHONE_KEY.has(t[i - 2]);
      let d = '', j = i;
      while (j < t.length) {
        const x = /^\d+$/.test(t[j]) ? t[j] : (keyed ? DIGIT_WORD[t[j]] : undefined);
        if (x === undefined || UNIT.has(t[j + 1]) || d.length >= 10 && !(d.startsWith('91') && d.length < 12)) break;
        d += x; j++;
      }
      if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
      if (d.length === 10) return { phone: d, from: i, to: j };
      if (keyed && d.length >= 4) return { phone: '', bad: d, from: i, to: j };
    }
    return null;
  }

  /* one "group" = one thing a person asks for by name (all pack sizes of Dates are one group) */
  function groups(items, learned) {
    const g = new Map();
    items.filter(i => !i.archived && i.kind !== 'pack').forEach(i => {
      const raw = i.kind === 'raw' ? i : (i.rawId ? items.find(x => x.id === i.rawId) : null);
      const base = raw || i;
      let x = g.get(base.id);
      if (!x) g.set(base.id, x = { id: base.id, name: base.name, words: nameWords(base.name), raw: null, products: [], single: null });
      if (i.kind === 'raw') x.raw = i;
      else if (i.rawId && i.size) x.products.push(i);
      else x.single = i;
    });
    const all = Array.from(g.values()).filter(x => x.words.length);
    all.forEach(x => { x.said = Object.keys(learned || {}).filter(k => learned[k] === x.id).map(k => tokens(k).map(canon)); });
    return all;
  }

  /* where in the sentence are item names? */
  function mentions(t, gs, used) {
    const out = [];
    const c = t.map(canon);
    for (let i = 0; i < t.length;) {
      if (used[i]) { i++; continue; }
      let learnt = null;
      gs.forEach(g => g.said.forEach(p => {
        if (p.every((w, k) => c[i + k] === w && !used[i + k]) && (!learnt || p.length > learnt.len)) learnt = { g, len: p.length };
      }));
      let cand = gs, j = i;
      while (j < t.length && !used[j] && !readQty(t, j)) {
        const next = cand.filter(g => g.words.includes(c[j]));
        if (!next.length) break;
        cand = next; j++;
      }
      if (learnt && learnt.len >= j - i) { j = i + learnt.len; cand = [learnt.g]; }
      if (j === i) { i++; continue; }
      const said = c.slice(i, j);
      const exact = cand.filter(g => g.words.length === said.length && said.every(w => g.words.includes(w)));
      const pick = exact.length === 1 ? exact : cand;
      out.push({ from: i, to: j, text: t.slice(i, j).join(' '), options: pick });
      for (let k = i; k < j; k++) used[k] = 1;
      i = j;
    }
    return out;
  }

  const FACT = { kg: ['g', 1000], g: ['g', 1], litre: ['ml', 1000], ml: ['ml', 1], pcs: ['pcs', 1] };
  const base = (v, u) => ({ v: v * FACT[u][1], u: FACT[u][0] });
  const fmt = n => String(Math.round(n * 1000) / 1000);

  /* choose the real stock item and quantity for one asked thing */
  function lineFor(g, size, count) {
    const sellRaw = g.raw && g.raw.price > 0 ? g.raw : null;
    const packs = g.products.slice().sort((a, b) => b.size - a.size);
    const line = (it, qty, unit, note) => ({
      line: { itemId: it.id, qty: fmt(qty), unit, rate: it.price ? String(+(it.price * (unit === it.unit ? 1 : base(1, unit).v / base(1, it.unit).v)).toPrecision(6)) : '' },
      note: [note, it.price ? '' : it.name + ': no selling price saved, type the rate'].filter(Boolean).join('. ')
    });
    if (size) {
      const want = base(size.v, size.unit);
      const same = packs.find(p => { const s = base(+p.size, p.sizeUnit); return s.u === want.u && Math.abs(s.v - want.v) < 1e-6; });
      if (same) return line(same, count || 1, 'pcs');
      const total = want.v * (count || 1);
      const loose = [g.raw, g.single].find(x => x && x.price > 0 && base(1, x.unit).u === want.u);
      if (loose) return line(loose, total / base(1, size.unit).v, size.unit);
      const fit = packs.find(p => { const s = base(+p.size, p.sizeUnit); const n = total / s.v; return s.u === want.u && n >= 1 && Math.abs(n - Math.round(n)) < 1e-6; });
      if (fit) { const n = Math.round(total / base(+fit.size, fit.sizeUnit).v); return line(fit, n, 'pcs', fit.name + ' × ' + n + ' used for ' + fmt(size.v * (count || 1)) + ' ' + size.unit); }
      const any = [g.raw, g.single].find(x => x && base(1, x.unit).u === want.u);
      if (any) return line(any, total / base(1, size.unit).v, size.unit);
      return { problem: g.name + ': no pack or loose stock for ' + fmt(size.v) + ' ' + size.unit };
    }
    const one = g.single || (packs.length === 1 ? packs[0] : null) || (!packs.length ? g.raw : null) || (!packs.length || !count ? sellRaw : null);
    if (one) return line(one, count || 1, one.unit, count ? '' : one.name + ': you did not say how much, check the quantity');
    return { problem: g.name + ': say the pack size (' + packs.map(p => p.label).join(', ') + ')' };
  }

  function parse(text, items, learned) {
    const t = tokens(text), used = [];
    const mark = (a, b) => { for (let i = a; i < b; i++) used[i] = 1; };
    const res = { name: '', phone: '', lines: [], notes: [], unknown: [] };

    const ph = findPhone(t);
    if (ph) {
      res.phone = ph.phone;
      if (ph.bad) res.notes.push('Mobile number heard as ' + ph.bad + ' (not 10 digits), please type it');
      mark(ph.from, ph.to);
    }
    t.forEach((w, i) => { if (PHONE_KEY.has(w)) used[i] = 1; });

    const gs = groups(items, learned);

    /* name: after the word "নাম", or the first words before the number / first item */
    let nk = t.findIndex(w => NAME_KEY.has(w));
    const vocab = new Set();
    gs.forEach(g => { g.words.forEach(w => vocab.add(w)); g.said.forEach(p => p.forEach(w => vocab.add(w))); });
    let i = nk >= 0 ? nk + 1 : 0;
    if (nk >= 0) used[nk] = 1;
    while (i < t.length && FILLER.has(t[i])) i++;
    const parts = [];
    const start = i;
    while (i < t.length && !used[i] && !FILLER.has(t[i]) && !PHONE_KEY.has(t[i]) && !/^\d/.test(t[i]) && !vocab.has(canon(t[i])) && !(nk < 0 && readQty(t, i)) && parts.length < 4) parts.push(t[i++]);
    /* "নাম সুমন চা 100 গ্রাম": the word just before a quantity is an item, not part of the name */
    if (parts.length > 1 && i < t.length && readQty(t, i)) { parts.pop(); i--; }
    const followed = i < t.length && (used[i] || vocab.has(canon(t[i])) || FILLER.has(t[i]));
    if (parts.length && (nk >= 0 || followed || (i === t.length && !gs.length))) { res.name = parts.join(' '); mark(start, i); }

    const ms = mentions(t, gs, used);
    const qs = [];
    for (let k = 0; k < t.length;) {
      const q = !used[k] && readQty(t, k);
      if (q) { qs.push({ from: k, to: q.end, v: q.v, unit: q.unit }); mark(k, q.end); k = q.end; } else k++;
    }

    /* words that are not a known item but have a quantity next to them */
    const unknown = [];
    for (let k = 0; k < t.length;) {
      if (used[k] || FILLER.has(t[k])) { k++; continue; }
      let j = k;
      while (j < t.length && !used[j] && !FILLER.has(t[j])) j++;
      if (qs.some(q => q.to === k || q.from === j)) unknown.push({ from: k, to: j, text: t.slice(k, j).join(' '), options: [] });
      k = j;
    }

    /* give every quantity to the item it belongs to */
    const things = ms.concat(unknown).sort((a, b) => a.from - b.from);
    things.forEach(m => { m.qs = []; });
    const qtyFirst = things.length && qs.length && qs[0].from < things[0].from;
    qs.forEach(q => {
      let m = null;
      if (qtyFirst) m = things.find(x => x.from >= q.to);
      else for (let k = things.length - 1; k >= 0; k--) if (things[k].to <= q.from) { m = things[k]; break; }
      (m || things[0] || { qs: [] }).qs.push(q);
    });

    things.forEach(m => {
      const size = m.qs.find(q => q.unit && q.unit !== 'pcs') || null;
      const c = m.qs.find(q => q !== size);
      const count = c ? c.v : 0;
      const amount = { size: size ? { v: size.v, unit: size.unit } : null, count };
      if (m.options.length === 1) {
        const r = lineFor(m.options[0], amount.size, amount.count);
        if (r.line) { res.lines.push(r.line); if (r.note) res.notes.push(r.note); }
        else res.unknown.push(Object.assign({ phrase: m.text, why: r.problem, options: [] }, amount));
      } else {
        res.unknown.push(Object.assign({ phrase: m.text, why: '', options: m.options.map(g => g.id) }, amount));
      }
    });
    return res;
  }

  /* after the shopkeeper picks the right item by hand */
  function lineForItem(itemId, size, count, items) {
    const it = items.find(x => x.id === itemId);
    if (!it) return null;
    const g = groups(items, {}).find(x => x.raw === it || x.single === it || x.products.includes(it));
    const only = { name: it.name, raw: it.kind === 'raw' ? it : null, single: it.kind !== 'raw' && !(it.rawId && it.size) ? it : null, products: it.kind !== 'raw' && it.rawId && it.size ? [it] : [] };
    const r = lineFor(only, size, count);
    const line = r.line || { itemId: it.id, qty: String(count || 1), unit: it.unit, rate: it.price ? String(it.price) : '' };
    return { line, groupId: g ? g.id : it.id };
  }

  /* used by Gemini Live: it already knows the exact item name */
  function lineByName(name, size, count, items) {
    const key = nameWords(name).join(' ');
    const g = groups(items, {}).find(x => N(x.name) === N(name)) || groups(items, {}).find(x => x.words.join(' ') === key);
    return g ? lineFor(g, size, count) : { problem: 'No item called ' + name };
  }
  const catalogue = items => groups(items, {}).map(g => g.name + (g.products.length ? ' [packs: ' + g.products.map(p => p.label).join(', ') + ']' : '') + (g.raw && g.raw.price > 0 ? ' [loose, per ' + g.raw.unit + ']' : '') + (g.single ? ' [sold per ' + g.single.unit + ']' : ''));

  const VB = { parse, lineForItem, lineByName, catalogue, tokens };
  if (typeof module !== 'undefined' && module.exports) module.exports = VB;
  else root.VoiceBill = VB;
})(typeof window !== 'undefined' ? window : globalThis);
