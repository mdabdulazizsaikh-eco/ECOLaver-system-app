/* Voice line: one open line to Voice service. The microphone stays on, Voice service talks with its own voice,
   and you can talk over it. No phone recogniser (so no beep) and no phone voice. */
(function (root) {
  'use strict';
  /* Library voices like Tavi work only on Voice service 4 Live. The 30 basic voices also work on 3.8 Live, so only
     those may fall back. A chosen voice is never swapped for another one. */
  const BASIC = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'];
  const modelsFor = name => BASIC.includes(name) ? ['gemini-4-live', 'gemini-3.8-live'] : ['gemini-4-live'];
  const VOICES_URL = 'https://generativelanguage.googleapis.com/v1beta/voices';
  const found = {};
  /* the voice list tells which id belongs to a library voice name */
  async function voiceId(name, key) {
    if (BASIC.includes(name)) return name;
    if (found[name]) return found[name];
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(VOICES_URL + '?page_size=200&search=' + encodeURIComponent(name), { headers: { 'x-goog-api-key': key }, signal: ctl.signal });
      clearTimeout(tm);
      if (r.ok) {
        const l = ((await r.json()).voices || []).filter(v => String(v.display_name || v.displayName || v.id || '').toLowerCase() === name.toLowerCase());
        const v = l.find(x => /^bn/i.test(x.language_code || x.languageCode || '')) || l[0];
        if (v && v.id) return (found[name] = v.id);
      }
    } catch (e) { /* use the name itself */ }
    return name;
  }
  const URL0 = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=';
  let cur = null;

  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  function to16k(f32, rate) {
    const step = rate / 16000, n = Math.floor(f32.length / step), out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * step), z = Math.max(a + 1, Math.floor((i + 1) * step));
      let v = 0;
      for (let k = a; k < z; k++) v += f32[k] || 0;
      v /= (z - a);
      out[i] = Math.max(-1, Math.min(1, v)) * 32767;
    }
    return new Uint8Array(out.buffer);
  }

  /* must be called straight from a button tap, so that sound is allowed */
  async function start(o) {
    stop();
    const AC = root.AudioContext || root.webkitAudioContext;
    const s = { o, ac: new AC(), ws: null, mic: null, node: null, src: null, playing: [], at: 0, ready: false, model: 0, models: modelsFor(o.voice), voice: o.voice, closed: false, retries: 0, waiting: [], handle: '' };
    cur = s;
    s.ac.resume();
    if (o.spkId && s.ac.setSinkId) { try { s.ac.setSinkId(o.spkId).catch(() => { }); } catch (e) { } } // chosen speaker (Chrome)
    try {
      s.mic = await navigator.mediaDevices.getUserMedia({ audio: Object.assign({ echoCancellation: !o.echoOff, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, o.micId ? { deviceId: { ideal: o.micId } } : {}) });
    } catch (e) { return fail(s, 'Allow the microphone for this app'); }
    if (s.closed) return s.mic.getTracks().forEach(t => t.stop());
    s.src = s.ac.createMediaStreamSource(s.mic);
    /* engine rumble, wind and traffic hum sit below speech: cut them before anything else */
    s.hp = s.ac.createBiquadFilter(); s.hp.type = 'highpass'; s.hp.frequency.value = 200; s.hp.Q.value = 0.7;
    /* output: volume boost, with a limiter so it never crackles */
    s.out = s.ac.createGain(); s.out.gain.value = Math.min(Math.max(+o.volume || 1, 0.5), 3);
    s.comp = s.ac.createDynamicsCompressor(); s.comp.threshold.value = -14; s.comp.knee.value = 12; s.comp.ratio.value = 8; s.comp.attack.value = 0.003; s.comp.release.value = 0.2;
    s.out.connect(s.comp); s.comp.connect(s.ac.destination);
    s.node = s.ac.createScriptProcessor(2048, 1, 1);
    /* near-voice gate: the owner's voice, close to the mic, is much louder than the shop around him.
       Quiet sounds (far voices, music, traffic) are replaced by silence before they reach Voice service. */
    const g = { floor: 0.004, voice: 0, open: 0, pre: [], run: 0 };
    s.node.onaudioprocess = e => {
      e.outputBuffer.getChannelData(0).fill(0);
      if (!s.ready) return;
      const raw = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < raw.length; i++) sum += raw[i] * raw[i];
      const rms = Math.sqrt(sum / raw.length);
      if (rms < g.floor * 1.6) g.floor = Math.max(0.003, g.floor * 0.95 + rms * 0.05); else g.floor = Math.min(0.05, g.floor * 1.002);
      let limit = Math.max(0.014, g.floor * 3, g.voice * 0.3);
      /* with the echo filter off (Bluetooth mode) our own speaker would leak in: while it plays, only a clearly louder, closer voice counts */
      if (o.echoOff && s.at > s.ac.currentTime) limit = Math.max(limit, g.voice * 0.55, 0.035);
      g.run = rms > limit ? g.run + 1 : 0;
      const loud = rms > limit && (g.open > 0 || g.run >= 2); // a short bang or horn is not a voice
      s.gateOpen = g.open > 0 || loud;
      if (loud) { g.open = 10; g.voice = g.voice ? g.voice * 0.9 + rms * 0.1 : rms; } // learns how loud he talks
      /* With the echo filter off: while the assistant talks (and a moment after), the mic hears nothing, so it cannot interrupt itself */
      const deaf = o.echoOff && !o.interrupt && s.at + 0.5 > s.ac.currentTime;
      if (deaf) { g.open = 0; g.pre = []; g.run = 0; }
      const pcm = to16k(raw, s.ac.sampleRate), quiet = new Int16Array(pcm.length), sendIt = p => send(s, { realtimeInput: { audio: { data: b64(p), mimeType: 'audio/pcm;rate=16000' } } });
      if (g.open > 0 && !deaf) {
        if (!loud) g.open--;
        g.pre.forEach(sendIt); g.pre = [];   // the quiet start of a word, kept for a moment
        sendIt(pcm);
      } else {
        g.pre.push(pcm); if (g.pre.length > 3) g.pre.shift();
        sendIt(quiet);
      }
    };
    s.src.connect(s.hp);
    s.hp.connect(s.node);
    s.node.connect(s.ac.destination);
    s.voice = await voiceId(o.voice, o.key);
    if (s.closed) return;
    connect(s);
  }

  function send(s, m) { if (s.ws && s.ws.readyState === 1) s.ws.send(JSON.stringify(m)); }

  function connect(s) {
    s.ready = false;
    const ws = new WebSocket(URL0 + encodeURIComponent(s.o.key));
    s.ws = ws;
    ws.binaryType = 'arraybuffer';
    let setupDone = false;
    ws.onopen = () => send(s, {
      setup: {
        model: 'models/' + s.models[s.model],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: BASIC.includes(s.voice) ? { prebuiltVoiceConfig: { voiceName: s.voice } } : { voice: s.voice } } },
        systemInstruction: { parts: [{ text: s.o.system() }] },
        tools: [{ functionDeclarations: s.o.tools }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: s.handle ? { handle: s.handle } : {},
        /* Voice service's own speech detection: less eager to treat outside noise as a voice (dropped automatically if this model refuses it) */
        ...(s.noVad ? {} : { realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', prefixPaddingMs: 200, silenceDurationMs: 800 } } })
      }
    });
    ws.onmessage = ev => {
      if (s.ws !== ws || s.closed) return;
      let m;
      try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data)); } catch (e) { return; }
      if (m.setupComplete) {
        setupDone = true; s.ready = true;
        s.o.onReady(s.retries > 0, s.models[s.model]);
        s.waiting.splice(0).forEach(t => say(t));
        return;
      }
      if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.newHandle) s.handle = m.sessionResumptionUpdate.newHandle;
      if (m.goAway) { note(s, 'goAway: Voice service asked to reconnect'); s.retries++; ws.close(); connect(s); return; }
      if (m.toolCall) runTools(s, m.toolCall.functionCalls || []);
      const c = m.serverContent;
      if (!c) return;
      if (c.interrupted) { note(s, 'interrupted (voice heard' + (s.gateOpen ? ' through the gate' : '') + ')'); hush(s); s.o.onInterrupt && s.o.onInterrupt(); }
      if (c.inputTranscription && c.inputTranscription.text) s.o.onText('you', c.inputTranscription.text);
      if (c.outputTranscription && c.outputTranscription.text) s.o.onText('ai', c.outputTranscription.text);
      ((c.modelTurn || {}).parts || []).forEach(p => { if (p.inlineData && p.inlineData.data) play(s, p.inlineData.data); });
      if (c.turnComplete) s.o.onTurnEnd();
    };
    ws.onclose = ev => {
      if (s.ws !== ws || s.closed) return;
      s.ready = false;
      note(s, 'connection closed: code ' + ev0(ev) + (setupDone ? '' : ' (before ready)'));
      if (!setupDone && !s.noVad) { s.noVad = true; connect(s); return; } // maybe the noise setting was refused: try once without it
      if (!setupDone && s.model < s.models.length - 1) { s.model++; s.handle = ''; connect(s); return; }
      if (setupDone && s.retries < 3) { s.retries++; connect(s); return; }
      fail(s, 'Voice line (voice ' + s.o.voice + ') closed: ' + (ev.reason || ('code ' + ev.code)));
    };
  }

  const note = (s, t) => { try { s.o.onEvent && s.o.onEvent(t); } catch (e) { } };
  const ev0 = e => (e && (e.code + (e.reason ? ' ' + e.reason : ''))) || '?';
  async function runTools(s, calls) {
    for (const f of calls) {
      let out;
      try { out = await s.o.onTool(f.name, f.args || {}); } catch (e) { out = { ok: false, error: e.message || String(e) }; }
      note(s, 'tool ' + f.name + (out && out.ok === false ? ' FAILED: ' + String(out.error || '').slice(0, 70) : ' ok'));
      if (s.closed) return;
      send(s, { toolResponse: { functionResponses: [{ id: f.id, name: f.name, response: { result: out } }] } });
    }
  }

  function play(s, data) {
    const bin = atob(data), n = bin.length >> 1;
    if (!n) return;
    const buf = s.ac.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      if (v > 32767) v -= 65536;
      ch[i] = v / 32768;
    }
    const node = s.ac.createBufferSource();
    node.buffer = buf;
    node.connect(s.out);
    const rate = Math.min(Math.max(+s.o.speed || 1, 0.8), 1.5);
    node.playbackRate.value = rate;
    s.at = Math.max(s.at, s.ac.currentTime + (s.o.btMode ? 0.2 : 0.05)); // Bluetooth needs a little more buffer to avoid stutter
    node.start(s.at);
    s.at += buf.duration / rate;
    s.playing.push(node);
    node.onended = () => { s.playing = s.playing.filter(x => x !== node); };
  }

  /* you started talking: stop what Voice service was saying */
  function hush(s) {
    s.playing.splice(0).forEach(n => { try { n.stop(); } catch (e) { } });
    s.at = 0;
  }

  /* tell Voice service something that happened on the screen */
  function say(text) {
    if (!cur) return;
    if (cur.ready) send(cur, { realtimeInput: { text } });
    else cur.waiting.push(text);
  }

  function stop() {
    const s = cur;
    if (!s) return;
    cur = null;
    s.closed = true; s.ready = false;
    hush(s);
    try { if (s.node) { s.node.onaudioprocess = null; s.node.disconnect(); } if (s.src) s.src.disconnect(); if (s.hp) s.hp.disconnect(); if (s.out) s.out.disconnect(); if (s.comp) s.comp.disconnect(); } catch (e) { }
    if (s.mic) s.mic.getTracks().forEach(t => t.stop());
    if (s.ws) try { s.ws.close(); } catch (e) { }
    try { s.ac.close(); } catch (e) { }
  }

  function fail(s, why) {
    if (cur === s) stop();
    s.o.onFail(why);
  }

  /* mics and speakers of this computer (asks for the mic once, so that the names show) */
  async function devices(ask) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) throw new Error('This browser cannot list devices');
    if (ask !== false) try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); } catch (e) { }
    const l = await navigator.mediaDevices.enumerateDevices(), pick = k => l.filter(d => d.kind === k).map(d => ({ id: d.deviceId, label: d.label }));
    return { mics: pick('audioinput'), spk: pick('audiooutput') };
  }
  const left = () => cur ? Math.max(0, cur.at - cur.ac.currentTime) : 0;

  const setVoiceId = (name, id) => { if (name && id) found[name] = id; };
  root.Live = { devices, start, stop, say, left, voiceId, setVoiceId, BASIC, get on() { return !!cur; }, _to16k: to16k };
})(typeof window !== 'undefined' ? window : globalThis);
