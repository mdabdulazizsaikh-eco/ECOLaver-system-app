/* All Assistant voices, female and male: the 30 basic ones always, plus the library ones fetched with the shop's key. */
(function (root) {
  'use strict';
  const URL0 = 'https://generativelanguage.googleapis.com/v1beta/voices';
  const BASIC = ['Achernar', 'Aoede', 'Autonoe', 'Callirrhoe', 'Despina', 'Erinome', 'Gacrux', 'Kore', 'Laomedeia', 'Leda', 'Pulcherrima', 'Sulafat', 'Vindemiatrix', 'Zephyr',
    'Puck', 'Charon', 'Fenrir', 'Orus', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Algenib', 'Rasalgethi', 'Alnilam', 'Schedar', 'Achird', 'Zubenelgenubi', 'Sadachbia', 'Sadaltager']
    .map((n, i) => ({ id: n, name: n, lang: '', info: i < 14 ? 'basic · female' : 'basic · male', basic: true }));

  function tidy(v) {
    const m = v.prompted || v;
    const get = k => m[k] || v[k] || '';
    const lang = String(get('language_code') || get('languageCode'));
    return { id: v.id, name: v.display_name || v.displayName || v.id, lang, info: [lang, get('accent'), get('pitch'), get('persona')].filter(Boolean).join(' · ') };
  }

  async function library(key) {
    const out = [];
    let token = '';
    for (let page = 0; page < 6; page++) {
      const r = await fetch(URL0 + '?type=prebuilt&page_size=1000' + (token ? '&page_token=' + encodeURIComponent(token) : ''), { headers: { 'x-goog-api-key': key } });
      if (!r.ok) throw new Error('Voice service ' + r.status);
      const j = await r.json();
      (j.voices || []).forEach(v => { if (v.id && !BASIC.some(b => b.id === v.id)) out.push(tidy(v)); });
      token = j.next_page_token || j.nextPageToken || '';
      if (!token) break;
    }
    return out;
  }

  const GROUPS = [['bn', 'Bengali', v => /^bn/i.test(v.lang)], ['hi', 'Hindi', v => /^hi/i.test(v.lang)], ['en', 'English (India)', v => /^en-IN/i.test(v.lang)], ['basic', 'Basic 14', v => !!v.basic], ['all', 'সব', () => true]];
  const filter = (list, group, q) => {
    const g = GROUPS.find(x => x[0] === group) || GROUPS[GROUPS.length - 1], k = String(q || '').trim().toLowerCase();
    return list.filter(v => g[2](v) && (!k || (v.name + ' ' + v.info).toLowerCase().includes(k)));
  };
  root.Voices = { BASIC, GROUPS, library, filter };
})(window);
