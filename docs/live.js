/* Gemini Live: one open line to Gemini. The microphone stays on, Gemini talks with its own voice,
   and you can talk over it. No phone recogniser (so no beep) and no phone voice. */
(function (root) {
  'use strict';
  const MODELS = ['gemini-3.8-live', 'gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-preview-12-2025'];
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
    const s = { o, ac: new AC(), ws: null, mic: null, node: null, src: null, playing: [], at: 0, ready: false, model: 0, closed: false, retries: 0, waiting: [], handle: '' };
    cur = s;
    s.ac.resume();
    try {
      s.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) { return fail(s, 'Allow the microphone for this app'); }
    if (s.closed) return s.mic.getTracks().forEach(t => t.stop());
    s.src = s.ac.createMediaStreamSource(s.mic);
    s.node = s.ac.createScriptProcessor(2048, 1, 1);
    s.node.onaudioprocess = e => {
      e.outputBuffer.getChannelData(0).fill(0);
      if (s.ready) send(s, { realtimeInput: { audio: { data: b64(to16k(e.inputBuffer.getChannelData(0), s.ac.sampleRate)), mimeType: 'audio/pcm;rate=16000' } } });
    };
    s.src.connect(s.node);
    s.node.connect(s.ac.destination);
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
        model: 'models/' + MODELS[s.model],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.o.voice } } } },
        systemInstruction: { parts: [{ text: s.o.system() }] },
        tools: [{ functionDeclarations: s.o.tools }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: s.handle ? { handle: s.handle } : {}
      }
    });
    ws.onmessage = ev => {
      if (s.ws !== ws || s.closed) return;
      let m;
      try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data)); } catch (e) { return; }
      if (m.setupComplete) {
        setupDone = true; s.ready = true;
        s.o.onReady(s.retries > 0);
        s.waiting.splice(0).forEach(t => say(t));
        return;
      }
      if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.newHandle) s.handle = m.sessionResumptionUpdate.newHandle;
      if (m.goAway) { s.retries++; ws.close(); connect(s); return; }
      if (m.toolCall) runTools(s, m.toolCall.functionCalls || []);
      const c = m.serverContent;
      if (!c) return;
      if (c.interrupted) hush(s);
      if (c.inputTranscription && c.inputTranscription.text) s.o.onText('you', c.inputTranscription.text);
      if (c.outputTranscription && c.outputTranscription.text) s.o.onText('ai', c.outputTranscription.text);
      ((c.modelTurn || {}).parts || []).forEach(p => { if (p.inlineData && p.inlineData.data) play(s, p.inlineData.data); });
      if (c.turnComplete) s.o.onTurnEnd();
    };
    ws.onclose = ev => {
      if (s.ws !== ws || s.closed) return;
      s.ready = false;
      if (!setupDone && s.model < MODELS.length - 1) { s.model++; s.handle = ''; connect(s); return; }
      if (setupDone && s.retries < 3) { s.retries++; connect(s); return; }
      fail(s, 'Gemini Live closed: ' + (ev.reason || ('code ' + ev.code)));
    };
  }

  async function runTools(s, calls) {
    for (const f of calls) {
      let out;
      try { out = await s.o.onTool(f.name, f.args || {}); } catch (e) { out = { ok: false, error: e.message || String(e) }; }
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
    node.connect(s.ac.destination);
    s.at = Math.max(s.at, s.ac.currentTime + 0.05);
    node.start(s.at);
    s.at += buf.duration;
    s.playing.push(node);
    node.onended = () => { s.playing = s.playing.filter(x => x !== node); };
  }

  /* you started talking: stop what Gemini was saying */
  function hush(s) {
    s.playing.splice(0).forEach(n => { try { n.stop(); } catch (e) { } });
    s.at = 0;
  }

  /* tell Gemini something that happened on the screen */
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
    try { if (s.node) { s.node.onaudioprocess = null; s.node.disconnect(); } if (s.src) s.src.disconnect(); } catch (e) { }
    if (s.mic) s.mic.getTracks().forEach(t => t.stop());
    if (s.ws) try { s.ws.close(); } catch (e) { }
    try { s.ac.close(); } catch (e) { }
  }

  function fail(s, why) {
    if (cur === s) stop();
    s.o.onFail(why);
  }

  const left = () => cur ? Math.max(0, cur.at - cur.ac.currentTime) : 0;

  root.Live = { start, stop, say, left, get on() { return !!cur; }, _to16k: to16k };
})(typeof window !== 'undefined' ? window : globalThis);
