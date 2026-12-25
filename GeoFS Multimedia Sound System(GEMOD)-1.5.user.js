// ==UserScript==
// @name         GeoFS Multimedia Sound System(GEMOD)
// @version      1.5
// @description  FMOD-style rebuild of the GeoFS Sound Pack Ultimate V1.4
// @icon         https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/GEMOD%20logo.png
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://beta.geo-fs.com/geofs.php
// @match        https://play.geofs.com/*
// @match        http://*/geofs.php*
// @match        https://*/geofs.php*
// @run-at       document-start
// @author       Christian Pilot Alex 003 (original packs); combined build with GGamerGGuy; Cabin Safety Audio originally by SirJackie
// @grant        none
// ==/UserScript==
;(function GE_ATCStatic(){
  'use strict';
  const BASE = 'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/';
  const CFG = window.GE_ATC_STATIC = Object.assign({
    enabled: true,
    startUrl: BASE + 'StaticStart.wav',
    loopUrl: BASE + 'Static%20Looper.wav',
    endUrl: BASE + 'StaticStop.wav',
    volume: 1.2,
    voiceBoost: 1.0,
    duckLevel: 0.5,
    xfadeSec: 0.06,
    loopFadeSec: 0.25,
    fadeOutSec: 0.02,
    endHoldMs: 200,
    startTimeoutMs: 3000,
    maxSessionSec: 90,
    matchBlobAudio: true,
    match: null,
    filter: null,
    isSpeaking: null,
    debug: false
  }, window.GE_ATC_STATIC || {});
  const log = (...a) => { if (CFG.debug) console.log('[GE ATC static]', ...a); };
  let lastError = null, loadError = null, ctx = null, master = null, startBuf = null, loopBuf = null, endBuf = null, loading = false, retryAt = 0, gestured = false, sess = null, manual = 0;
  function getCtx(){
    if (ctx && ctx.state !== 'closed') return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
    ctx._GE90_owned = true;
    master = ctx.createGain(); master._GE90_TAG = true; master.gain.value = 0; master.connect(ctx.destination);
    return ctx;
  }
  function seamless(buf, fadeSec){
    try {
      const sr = buf.sampleRate, len = buf.length;
      const fade = Math.floor(Math.min(fadeSec, (len / sr) * 0.4) * sr), outLen = len - fade;
      if (fade < 64 || outLen < sr * 0.2) return buf;
      const out = ctx.createBuffer(buf.numberOfChannels, outLen, sr);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const d = buf.getChannelData(ch), o = out.getChannelData(ch);
        for (let i = 0; i < outLen; i++) o[i] = d[i];
        for (let i = 0; i < fade; i++) { const x = (i / fade) * Math.PI / 2; o[i] = d[i] * Math.sin(x) + d[outLen + i] * Math.cos(x); }
      }
      return out;
    } catch (e) { return buf; }
  }
  const allLoaded = () => (startBuf || !CFG.startUrl) && (loopBuf || !CFG.loopUrl) && (endBuf || !CFG.endUrl);
  async function load(){
    if (loading || allLoaded() || !CFG.enabled || performance.now() < retryAt) return;
    loading = true;
    try {
      const c = getCtx(); if (!c) return;
      const get = async u => { const r = await fetch(u, { mode: 'cors' }); if (!r.ok) throw new Error('HTTP ' + r.status); return c.decodeAudioData(await r.arrayBuffer()); };
      const [s, l, e] = await Promise.allSettled([startBuf || !CFG.startUrl ? null : get(CFG.startUrl), loopBuf || !CFG.loopUrl ? null : get(CFG.loopUrl), endBuf || !CFG.endUrl ? null : get(CFG.endUrl)]);
      if (s.status === 'fulfilled' && s.value) startBuf = s.value;
      if (l.status === 'fulfilled' && l.value) loopBuf = seamless(l.value, CFG.loopFadeSec);
      if (e.status === 'fulfilled' && e.value) endBuf = e.value;
      if (s.status === 'rejected' || l.status === 'rejected' || e.status === 'rejected') { const why = s.reason || l.reason || e.reason; loadError = String(why); console.warn('[GE ATC static] a sound failed to load', why); retryAt = performance.now() + 30000; }
    } catch (e) { loadError = String(e); retryAt = performance.now() + 30000; }
    finally { loading = false; }
  }
  const curve = up => { const n = 32, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * Math.PI / 2; a[i] = up ? Math.sin(x) : Math.cos(x); } return a; };
  function voice(buf, loop){
    const src = ctx.createBufferSource(); src._GE90_TAG = true; src.buffer = buf; src.loop = !!loop;
    const g = ctx.createGain(); g._GE90_TAG = true; g.gain.value = 0; src.connect(g);
    return { src, g };
  }
  function begin(){
    const c = getCtx(); if (!c || sess || (!startBuf && !loopBuf)) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const t0 = c.currentTime + 0.02;
    const sg = c.createGain(); sg._GE90_TAG = true; sg.gain.value = 1; sg.connect(master);
    const s = { sg, voices: [], startedAt: performance.now() };
    const X = Math.max(0.005, Math.min(CFG.xfadeSec || 0.05, startBuf ? startBuf.duration * 0.5 : 1));
    let loopAt = t0;
    if (startBuf) {
      const v = voice(startBuf, false); v.g.connect(sg);
      const dur = startBuf.duration;
      v.g.gain.setValueAtTime(0, t0); v.g.gain.linearRampToValueAtTime(1, t0 + 0.005);
      if (loopBuf) { loopAt = t0 + dur - X; v.g.gain.setValueCurveAtTime(curve(false), loopAt, X); }
      v.src.start(t0); v.src.stop(t0 + dur + 0.05); s.voices.push(v);
    }
    if (loopBuf) {
      const v = voice(loopBuf, true); v.g.connect(sg);
      v.g.gain.setValueCurveAtTime(curve(true), loopAt, X);
      v.src.start(loopAt); s.voices.push(v);
    }
    sess = s; log('start');
  }
  function end(){
    const s = sess; if (!s) return; sess = null;
    const now = ctx.currentTime, f = Math.max(0.02, CFG.fadeOutSec);
    try { s.sg.gain.cancelScheduledValues(now); s.sg.gain.setValueAtTime(s.sg.gain.value, now); s.sg.gain.linearRampToValueAtTime(0, now + f); } catch (e) {}
    s.voices.forEach(v => { try { v.src.stop(now + f + 0.05); } catch (e) {} });
    if (endBuf) { try { const v = voice(endBuf, false); v.g.gain.value = 1; v.g.connect(master); v.src.start(now); v.src.onended = () => { try { v.src.disconnect(); v.g.disconnect(); } catch (e) {} }; } catch (e) {} }
    setTimeout(() => { try { s.sg.disconnect(); } catch (e) {} s.voices.forEach(v => { try { v.src.disconnect(); v.g.disconnect(); } catch (e) {} }); }, (f + 0.4) * 1000);
    log('end');
  }
  const utts = new Set(); let hookSeen = false;
  const ducks = new Map();
  const nativeConnect = window.AudioNode && AudioNode.prototype.connect;
  if (nativeConnect) {
    const nativeDisconnect = AudioNode.prototype.disconnect;
    AudioNode.prototype.connect = function(node, ...rest){
      try {
        if (window.AudioDestinationNode && node instanceof AudioDestinationNode && this.context !== ctx && !(window.OfflineAudioContext && this.context instanceof OfflineAudioContext)) {
          let d = ducks.get(this.context);
          if (!d) { d = this.context.createGain(); d._GE90_TAG = true; nativeConnect.call(d, node); ducks.set(this.context, d); }
          nativeConnect.call(this, d, ...rest);
          return node;
        }
      } catch (e) {}
      return nativeConnect.call(this, node, ...rest);
    };
    AudioNode.prototype.disconnect = function(node, ...rest){
      if (arguments.length && window.AudioDestinationNode && node instanceof AudioDestinationNode && ducks.has(this.context)) return nativeDisconnect.call(this, ducks.get(this.context), ...rest);
      return nativeDisconnect.apply(this, arguments);
    };
  }
  const others = new Set(), silenced = new Set();
  let speechPaused = false;
  function globalControl(muted, paused){
    const off = muted || paused;
    others.forEach(el => {
      if (off) { if (!el.muted) { el.muted = true; silenced.add(el); } }
      else if (silenced.delete(el)) el.muted = false;
      if (!off && (el.ended || el.paused)) others.delete(el);
    });
    const ss = window.speechSynthesis;
    if (!ss) return;
    if (muted && ss.speaking) ss.cancel();
    if (paused && !speechPaused && ss.speaking) { ss.pause(); speechPaused = true; }
    else if (!paused && speechPaused) { ss.resume(); speechPaused = false; }
  }
  function duck(on){
    const off = !!window._GE_gpwsSKeyMuted || !!window.geofs?.isPaused?.();
    ducks.forEach((d, c) => { try { d.gain.setTargetAtTime(off ? 0 : on ? CFG.duckLevel : 1, c.currentTime, on ? 0.08 : 0.3); } catch (e) {} });
  }
  function track(u){
    if (CFG.filter) { let ok = true; try { ok = CFG.filter(u.text, u); } catch (e) {} if (!ok) return; }
    log('utterance:', u.text);
    const off = () => utts.delete(u);
    u.addEventListener('start', () => utts.add(u)); u.addEventListener('end', off); u.addEventListener('error', off);
  }
  // ATC speech: our own queue, one message at a time.
  // Each message gets: GeoFS's voice, the same voice again, then a local English voice.
  const held = new Set(); // strong refs, so Chrome can't garbage-collect an utterance mid-speech
  function installSpeechQueue(){
    const ss = window.speechSynthesis;
    if (!ss || !ss.speak) return;
    const nativeSpeak = ss.speak, nativeCancel = ss.cancel;
    let queue = [], cur = null, gap = 0, busySince = 0;
    const emit = (u, type) => { try { u.dispatchEvent(new Event(type)); } catch (e) {} };
    const now = () => performance.now();
    function localVoice(){
      const l = ss.getVoices().filter(v => v.localService && /^en/i.test(v.lang));
      return l.find(v => /en[-_]US/i.test(v.lang)) || l[0] || null;
    }
    function attempt(job){
      const orig = job.u;
      let u = orig;
      if (job.tries > 0) {
        u = new SpeechSynthesisUtterance(orig.text);
        u.voice = orig.voice; u.lang = orig.lang; u.rate = orig.rate; u.pitch = orig.pitch; u.volume = orig.volume;
        if (job.tries === 2) { const v = localVoice(); if (v) { u.voice = v; u.lang = v.lang; } }
        held.add(u);
      }
      const a = job.active = { u, started: false, at: now(), deadline: 0 };
      u.addEventListener('start', () => {
        if (job.active !== a) return;
        a.started = true;
        a.deadline = now() + 8000 + (orig.text.length * 120) / (orig.rate || 1);
        if (u !== orig) emit(orig, 'start');
      });
      ['end', 'error'].forEach(type => u.addEventListener(type, () => {
        held.delete(u);
        // an error before 'start' is left to the timeout below, which retries
        if (job.active !== a || cur !== job || (type === 'error' && !a.started)) return;
        cur = null; gap = now() + 150; held.delete(orig);
        if (u !== orig) emit(orig, type);
      }));
      try { track(u); } catch (e) {}
      nativeSpeak.call(ss, u);
    }
    function pump(){
      const t = now();
      if (window._GE_gpwsSKeyMuted) { if (cur || queue.length) ss.cancel(); return; }
      if (window.geofs?.isPaused?.()) { if (cur && cur.active) { cur.active.at = t; if (cur.active.deadline) cur.active.deadline += 100; } return; }
      if (ss.paused) ss.resume();
      if (cur && cur.active) {
        const a = cur.active;
        if (!a.started && t - a.at > CFG.startTimeoutMs) {
          cur.tries++; cur.active = null;
          nativeCancel.call(ss);
          if (cur.tries > 2) { console.warn('[GE ATC static] gave up on:', cur.u.text); held.delete(cur.u); emit(cur.u, 'end'); cur = null; }
          else console.warn('[GE ATC static] speech never started, retry ' + cur.tries + ':', cur.u.text);
          gap = t + 250;
        } else if (a.started && t > a.deadline) {
          console.warn('[GE ATC static] speech stuck, skipping:', cur.u.text);
          const u = cur.u; cur = null; nativeCancel.call(ss); held.delete(u); emit(u, 'end'); gap = t + 250;
        }
      }
      if (t < gap) return;
      if (cur) { if (!cur.active) attempt(cur); return; }
      if (!queue.length) { busySince = 0; return; }
      if (ss.speaking || ss.pending) {
        busySince = busySince || t;
        if (t - busySince > 5000) { nativeCancel.call(ss); gap = t + 250; busySince = 0; }
        return;
      }
      busySince = 0;
      cur = { u: queue.shift(), tries: 0, active: null };
      attempt(cur);
    }
    ss.speak = function(u){ hookSeen = true; held.add(u); queue.push(u); };
    ss.cancel = function(){
      const dropped = queue; queue = []; cur = null; gap = now() + 150;
      nativeCancel.call(ss);
      dropped.forEach(u => { held.delete(u); emit(u, 'error'); });
    };
    setInterval(pump, 100);
  }
  try { installSpeechQueue(); } catch (e) { console.warn('[GE ATC static] speech queue not installed', e); }
  const medias = new Set();
  function isAtc(el){
    try {
      if (el._GE90_TAG || el._GE_safetyViewGated) return false;
      if (el.dataset && (el.dataset.geofsAllow || el.dataset.gpwsAllow || el.dataset.ge90Allow)) return false;
      if (CFG.match) { const r = CFG.match(el); if (r != null) return !!r; }
      const s = String(el.currentSrc || el.src || '');
      if (/(^|[^a-z])atc([^a-z]|$)/i.test(s + ' ' + el.id + ' ' + el.className)) return true;
      if (CFG.matchBlobAudio && /^(blob|data):/i.test(s) && !el.loop) return true;
    } catch (e) {}
    return false;
  }
  window._GE_isAtcAudio = isAtc;
  const boosted = new WeakSet();
  function boost(el){
    // Only blob:/data: audio is rerouted; cross-origin files would go silent.
    if (!(CFG.voiceBoost > 1) || boosted.has(el) || !/^(blob|data):/i.test(String(el.currentSrc || el.src || ''))) return;
    load();
    if (!ctx || ctx.state !== 'running') return;
    const g = ctx.createGain(); g.gain.value = CFG.voiceBoost;
    ctx.createMediaElementSource(el).connect(g); g.connect(ctx.destination);
    boosted.add(el);
  }
  try {
    const op = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function(){
      try { if (!medias.has(this) && isAtc(this)) { medias.add(this); log('audio element:', this.currentSrc || this.src); } } catch (e) {}
      try { if (medias.has(this)) boost(this); } catch (e) {}
      try { if (!this._GE90_TAG) { this._GE_other = true; others.add(this); } } catch (e) {}
      return op.apply(this, arguments);
    };
  } catch (e) {}
  try {
    if (window.AudioBufferSourceNode) {
      const os = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(){
        if (CFG.debug && !this._GE90_TAG) log('untagged buffer source, duration', this.buffer && this.buffer.duration, 'loop', this.loop);
        return os.apply(this, arguments);
      };
    }
  } catch (e) {}
  function speaking(){
    if (manual > 0) return true;
    if (typeof CFG.isSpeaking === 'function') { try { if (CFG.isSpeaking()) return true; } catch (e) {} }
    try {
      const ss = window.speechSynthesis;
      if (ss) {
        if (!ss.speaking) utts.clear();
        if (ss.speaking && !ss.paused && (hookSeen ? utts.size > 0 : true)) return true;
      }
    } catch (e) {}
    for (const el of Array.from(medias)) {
      if (el.ended || el.paused) { medias.delete(el); continue; }
      if (!el.muted && el.volume > 0.001 && el.readyState >= 2) return true;
    }
    return false;
  }
  let lastSpeaking = 0, ignoreUntilQuiet = false;
  function tick(){
    try {
      if (!CFG.enabled) { duck(false); if (sess) end(); return; }
      const sp = speaking(), now = performance.now();
      duck(sp);
      globalControl(!!window._GE_gpwsSKeyMuted, !!window.geofs?.isPaused?.());
      if ((sp || gestured) && !allLoaded()) load();
      if (!sp) ignoreUntilQuiet = false;
      if (sp && !ignoreUntilQuiet) {
        lastSpeaking = now;
        if (!sess) begin();
        else if (now - sess.startedAt > CFG.maxSessionSec * 1000) { end(); ignoreUntilQuiet = true; }
      } else if (sess && now - lastSpeaking > CFG.endHoldMs) end();
      if (master && ctx) {
        let paused = false; try { paused = !!(window.geofs && typeof window.geofs.isPaused === 'function' && window.geofs.isPaused()); } catch (e) {}
        const muted = !!window._GE_gpwsSKeyMuted || paused;
        master.gain.setTargetAtTime(muted ? 0 : CFG.volume, ctx.currentTime, 0.05);
      }
    } catch (e) { if (!lastError) console.warn('[GE ATC static] error', e); lastError = String(e && e.stack || e); }
  }
  setInterval(tick, 80);
  console.info('[GE ATC static] ready. Console: GE_ATC_STATIC.test(4) to preview, GE_ATC_STATIC.status() to inspect.');
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => {
    gestured = true;
    try { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch (e) {}
  }, { passive: true, capture: true }));
  CFG.test = (sec) => { manual++; setTimeout(() => { manual = Math.max(0, manual - 1); }, (sec || 4) * 1000); };
  CFG.status = () => ({ masterGain: master ? +master.gain.value.toFixed(3) : null, muted: !!window._GE_gpwsSKeyMuted, lastError: lastError, loadError: loadError, loaded: { start: !!startBuf, loop: !!loopBuf, end: !!endBuf }, session: !!sess, ctx: ctx ? ctx.state : 'none', speaking: speaking(), utterances: utts.size, audioElements: medias.size, ttsHooked: hookSeen });
})();
(function(){
  'use strict';
  const _ORIG = {
    AudioContext: window.AudioContext || window.webkitAudioContext || null,
    HTMLMediaElementPlay: HTMLMediaElement.prototype.play,
    DocumentCreateElement: Document.prototype.createElement,
    ServiceWorkerRegister: navigator.serviceWorker?.register || null,
    HowlProtoPlay: window.Howl?.prototype?.play || null
  };
  (function _GE_bridgeInstanceId(){
    const PATCH_FLAG = '_GE_idBridged';
    let lastInstance = null;
    function patch(inst){
      if (!inst || inst[PATCH_FLAG]) return;
      let backing = inst.id;
      try {
        Object.defineProperty(inst, 'id', {
          configurable: true,
          enumerable: true,
          get(){
            const rec = this.aircraftRecord;
            return (rec && rec.id != null) ? rec.id : backing;
          },
          set(v){ backing = v; }
        });
        Object.defineProperty(inst, PATCH_FLAG, { value: true, configurable: true });
      } catch(e){
      }
    }
    setInterval(() => {
      try {
        const inst = window.geofs?.aircraft?.instance;
        if (!inst) return;
        if (inst !== lastInstance) lastInstance = inst;
        patch(inst);
      } catch(e){}
    }, 250);
  })();
  window._GEPacks = window._GEPacks || {};
  const _GE_HYBRID_CODES = new Set(['a330x']);
  const A330X_DETECT_WAIT_MS = 6000;   // how long to wait for the A330 Expansion to show up before going standalone
  let _GE_a330xPresentLatched = false;
  // finds the A330 Expansion's state object (Full or Standard edition); falls back to a shape scan if the usual name is absent
  let _GE_a330xRadarKey = null, _GE_a330xRadarScanAt = 0;
  window._GE_a330xRadar = function(){
    try {
      const w = window, good = o => !!(o && typeof o === 'object' && (o.eng2 || o.overhead || o.build || o.instanceId));
      if (good(w.__a330Radar)) return w.__a330Radar;
      if (_GE_a330xRadarKey && good(w[_GE_a330xRadarKey])) return w[_GE_a330xRadarKey];
      const now = performance.now();
      if (now - _GE_a330xRadarScanAt < 1000) return null;
      _GE_a330xRadarScanAt = now;
      for (const k of Object.getOwnPropertyNames(w)) {
        if (!/^__a330/i.test(k)) continue;
        let o; try { o = w[k]; } catch(e){ continue; }
        if (o && typeof o === 'object' && o.eng2 && o.overhead) { _GE_a330xRadarKey = k; return o; }
      }
    } catch(e){}
    return null;
  };
  window._GE_a330xEdition = function(){ try { const r = window._GE_a330xRadar(); return r && r.edition != null ? String(r.edition) : null; } catch(e){ return null; } };
  // true while the Expansion (Full or Standard) is running on the A330-200: it supplies its own GPWS and alerts
  window._GE_expansionOwnsGpws = function(){
    try { const present = !!window._GE_a330xExpansionPresent(); return present && String(window.geofs?.aircraft?.instance?.id ?? '') === '6098'; } catch(e){ return false; }
  };
  window._GE_a330xExpansionPresent = function(){
    try {
      const id = String(window.geofs?.aircraft?.instance?.id ?? '');
      if (id && id !== '6098') _GE_a330xPresentLatched = false;
      const r = window._GE_a330xRadar();
      if (r && typeof r === 'object' && (r.eng2 || r.overhead || r.build || r.instanceId)) _GE_a330xPresentLatched = true;
    } catch(e){}
    return _GE_a330xPresentLatched;
  };
  let _GE_a330xSeenAt = 0;
  window._GE_a330xStandaloneGate = function(){
    try {
      const id = String(window.geofs?.aircraft?.instance?.id ?? '');
      if (id !== '6098') { _GE_a330xSeenAt = 0; window._GE_a330xExpansionPresent(); return false; }
      if (window._GE_a330xExpansionPresent()) return false;
      const now = performance.now();
      if (!_GE_a330xSeenAt) _GE_a330xSeenAt = now;
      return now - _GE_a330xSeenAt > A330X_DETECT_WAIT_MS;
    } catch(e){ return false; }
  };
  window._GE_hybridActive = function(){ try { return window._GEPacks && window._GEPacks.a330x === true; } catch(e){ return false; } };
  function _GE_nonHybridActive(){
    try { return Object.entries(window._GEPacks || {}).some(([k,v]) => v === true && !_GE_HYBRID_CODES.has(k)); } catch(e){ return false; }
  }
  const _GE_A330X_KILL = new Set(["184554:262825390", "161297:218232786", "37115:2561153000", "37168:640722680", "36456:2906786989", "37056:2723349001", "114667:1511773137", "35074:575416332", "35122:1471293842", "33784:2120838602", "33762:570254810", "115683:116752158"]);
  const _GE_a330xKilled = new WeakSet();
  // extra expansion sounds to silence (found with _GE_a330xKillLoops / _GE_a330xKillAdd), saved in this browser
  const _GE_A330X_EXTRA_KEY = 'GE90_A330X_KILL_EXTRA';
  try { (JSON.parse(localStorage.getItem(_GE_A330X_EXTRA_KEY) || '[]') || []).forEach(f => { if (typeof f === 'string') _GE_A330X_KILL.add(f); }); } catch(e){}
  const _GE_a330xBufFp = new WeakMap();
  const _GE_a330xSeen = new Map();      // fp -> { fp, dur, ch, plays, loop, bufs:[WeakRef] }
  const _GE_a330xLoops = new Set();     // { src, fp } for expansion/GeoFS looping sources now playing
  function _GE_a330xNoteBuf(b, fp){
    if (!b || !fp) return;
    _GE_a330xBufFp.set(b, fp);
    let e = _GE_a330xSeen.get(fp);
    if (!e) { e = { fp, dur: +(b.duration || 0).toFixed(2), ch: b.numberOfChannels, plays: 0, loop: false, bufs: [] }; _GE_a330xSeen.set(fp, e); }
    try { e.bufs.push(new WeakRef(b)); } catch(e2){}
  }
  function _GE_a330xKillFp(fp){
    _GE_A330X_KILL.add(fp);
    const e = _GE_a330xSeen.get(fp);
    if (e) for (const w of e.bufs) { try { const b = w.deref(); if (b) _GE_a330xKilled.add(b); } catch(x){} }
    for (const rec of Array.from(_GE_a330xLoops)) if (rec.fp === fp) { try { rec.src.disconnect(); } catch(x){} _GE_a330xLoops.delete(rec); }
    try {
      const cur = JSON.parse(localStorage.getItem(_GE_A330X_EXTRA_KEY) || '[]') || [];
      if (!cur.includes(fp)) { cur.push(fp); localStorage.setItem(_GE_A330X_EXTRA_KEY, JSON.stringify(cur)); }
    } catch(x){}
  }
  window._GE_a330xAudioList = function(){
    const rows = [];
    const playing = new Set(Array.from(_GE_a330xLoops).map(r => r.fp));
    for (const e of _GE_a330xSeen.values()) rows.push({ fp: e.fp, seconds: e.dur, ch: e.ch, plays: e.plays, loop: e.loop, loopingNow: playing.has(e.fp), silenced: _GE_A330X_KILL.has(e.fp) });
    try { console.table(rows.filter(r => r.plays > 0)); } catch(x){}
    return rows;
  };
  window._GE_a330xKillAdd = function(fp){ _GE_a330xKillFp(String(fp)); return true; };
  // press once while the unwanted expansion loop (air conditioning) is audible
  window._GE_a330xKillLoops = function(){
    const done = [];
    for (const rec of Array.from(_GE_a330xLoops)) if (!_GE_A330X_KILL.has(rec.fp)) { _GE_a330xKillFp(rec.fp); done.push(rec.fp); }
    console.log('[GE90 A330X] silenced looping expansion sounds:', done);
    return done;
  };
  window._GE_a330xKillReset = function(){
    try { const extra = JSON.parse(localStorage.getItem(_GE_A330X_EXTRA_KEY) || '[]') || []; extra.forEach(f => _GE_A330X_KILL.delete(f)); localStorage.removeItem(_GE_A330X_EXTRA_KEY); } catch(x){}
    return true;
  };
  function _GE_a330xFp(ab){
    const u = new Uint8Array(ab), n = u.length; let h = 2166136261; const lim = Math.min(n, 1024);
    for (let i = 0; i < lim; i++){ h ^= u[i]; h = Math.imul(h, 16777619) >>> 0; }
    for (let i = Math.max(lim, n - 1024); i < n; i++){ h ^= u[i]; h = Math.imul(h, 16777619) >>> 0; }
    return n + ':' + (h >>> 0);
  }
  const _GE_hyNative = { sounds: null, map: new Map() };
  function _GE_hybridNativeTrim(on){
    try {
      const au = window.audio, S = au && au.sounds;
      if (!S || typeof S !== 'object') return;
      if (_GE_hyNative.sounds !== S){ _GE_hyNative.sounds = S; _GE_hyNative.map = new Map(); }
      if (!on){
        for (const [k, v] of _GE_hyNative.map) if (!Object.prototype.hasOwnProperty.call(S, k)){ v.stopped = false; v.playing = false; S[k] = v; }
        _GE_hyNative.map = new Map();
        return;
      }
      for (const id of ['flaps', 'flapsIn']){
        const snd = S[id];
        if (snd){
          try { au.soundplayer && au.soundplayer.stopSound && au.soundplayer.stopSound(snd); } catch(e){}
          snd.stopped = true; snd.playing = false;
          _GE_hyNative.map.set(id, snd); delete S[id];
        }
      }
    } catch(e){}
  }
  setInterval(() => { try { _GE_hybridNativeTrim(window._GE_hybridActive()); } catch(e){} }, 400);
  // ===== A330X: per-engine tracking, pause/resume freeze, cabin power =====
  const A330X_FALLBACK_START_MS = 22000;
  const A330X_RESUME_HOLD_MS = 2500;
  const A330X_SPIN_MIN = 1;        // expansion engine rpm at/above this = engine is really turning
  const A330X_LOW_RPM_MS = 2000;   // master on but not turning this long = aborted start
  const _GE_a330xEng = {
    m: [false, false], phase: ['off', 'off'], t0: [0, 0], seeded: false, lowSince: [0, 0], rpmRaw: null,
    startMs: A330X_FALLBACK_START_MS, evq: [], layerMul: 1, lastMulT: 0,
    wasPaused: false, frozenUntil: 0, lastBat: false
  };
  function _GE_a330xPausedNow(){
    try {
      const g = window.geofs;
      if (!g) return false;
      if (typeof g.isPaused === 'function') return !!g.isPaused();
      return !!g.pause;
    } catch(e){ return false; }
  }
  window._GE_a330xFrozen = function(){
    const E = _GE_a330xEng, now = performance.now();
    if (_GE_a330xPausedNow()) { E.wasPaused = true; return true; }
    if (E.wasPaused) { E.wasPaused = false; E.frozenUntil = now + A330X_RESUME_HOLD_MS; }
    return now < E.frozenUntil;
  };
  function _GE_a330xEngUpdate(){
    const E = _GE_a330xEng;
    try {
      if (!window._GE_hybridActive()) { E.seeded = false; E.evq.length = 0; return; }
      if (window._GE_a330xFrozen()) return;
      const st = (window._GE_a330xRadar() || {}).eng2 && window._GE_a330xRadar().eng2.state;
      if (!st || !Array.isArray(st.master)) return;
      const now = performance.now();
      const rp = Array.isArray(st.rpm) ? st.rpm : null;
      const hasRpm = !!(rp && rp.length >= 2 && Number.isFinite(Number(rp[0])) && Number.isFinite(Number(rp[1])));
      E.rpmRaw = hasRpm ? [Number(rp[0]), Number(rp[1])] : null;
      const prev = E.m.slice();
      const act = [false, false];
      // an engine is "active" only once the expansion's engine is really turning
      for (let i = 0; i < 2; i++){
        const master = !!st.master[i];
        if (!hasRpm) { act[i] = master; continue; }
        const spin = Number(rp[i]) >= A330X_SPIN_MIN;
        if (spin) E.lowSince[i] = 0; else if (!E.lowSince[i]) E.lowSince[i] = now;
        if (!E.seeded || !prev[i]) act[i] = master && spin;
        else act[i] = master && !(E.lowSince[i] && now - E.lowSince[i] > A330X_LOW_RPM_MS);
      }
      for (let i = 0; i < 2; i++){
        if (!E.seeded) { E.m[i] = act[i]; E.phase[i] = act[i] ? 'run' : 'off'; continue; }
        if (act[i] && !prev[i]) {
          E.evq.push({ type: 'start', i, others: !!prev[1 - i] });
          E.phase[i] = 'start'; E.t0[i] = now;
        } else if (!act[i] && prev[i]) {
          E.phase[i] = 'off';
          E.evq.push({ type: 'stop', i, others: !!act[1 - i] });
        }
        E.m[i] = act[i];
        if (E.phase[i] === 'start' && now - E.t0[i] >= E.startMs) E.phase[i] = 'run';
      }
      E.seeded = true;
      let sum = 0;
      for (let i = 0; i < 2; i++){
        if (E.phase[i] === 'run') sum += 1;
        else if (E.phase[i] === 'start') { const x = Math.min(1, (now - E.t0[i]) / E.startMs); sum += x * x * (3 - 2 * x); }
      }
      const target = sum <= 0 ? 1 : Math.sqrt(Math.max(0.5, Math.min(2, sum)) / 2);
      const dt = E.lastMulT ? Math.min(1000, now - E.lastMulT) : 100;
      E.lastMulT = now;
      E.layerMul += (target - E.layerMul) * (1 - Math.exp(-dt / 400));
    } catch(e){}
  }
  window._GE_a330xEngInfo = function(){ const E = _GE_a330xEng; return { phase: E.phase.slice(), active: E.m.slice(), expansionRpm: E.rpmRaw, expansionState: (()=>{ try { return window._GE_a330xRadar().eng2.state; } catch(e){ return null; } })(), startMs: E.startMs, layerMul: +E.layerMul.toFixed(3), frozen: window._GE_a330xFrozen() }; };
  window._GE_a330xBatOn = function(){
    try {
      if (window._GE_a330xFrozen()) return _GE_a330xEng.lastBat;
      const _r = window._GE_a330xRadar(), sw = _r && _r.overhead && _r.overhead.sw;
      const on = !!(sw && sw.ovh_elec_bat1 && sw.ovh_elec_bat2);
      _GE_a330xEng.lastBat = on;
      return on;
    } catch(e){ return false; }
  };
  window._GE_a330xCabinPower = function(){
    const E = _GE_a330xEng;
    try {
      if (window._GE_a330xFrozen()) return E.lastPower !== false;
      const r = window._GE_a330xRadar();
      const sw = r && r.overhead && r.overhead.sw;
      const b1 = sw ? sw.ovh_elec_bat1 : undefined, b2 = sw ? sw.ovh_elec_bat2 : undefined;
      let on;
      if (b1 === undefined && b2 === undefined) on = true;          // battery switches not readable: do not gate
      else if (b1 || b2) on = true;
      else if (E.m[0] || E.m[1]) on = true;
      else {
        const st = r && r.eng2 && r.eng2.state;
        on = !!((st && Array.isArray(st.master) && (st.master[0] || st.master[1])) ||
                (window.geofs && geofs.aircraft && geofs.aircraft.instance && geofs.aircraft.instance.engine && geofs.aircraft.instance.engine.on));
      }
      E.lastPower = on;
      return on;
    } catch(e){ return true; }
  };
  setInterval(() => {
    try {
      const gates = window._GE90A330X_batGates;
      if (!gates || !gates.length) return;
      const on = window._GE_hybridActive() && window._GE_a330xCabinPower();
      for (const g of gates){
        const t = g.context.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(on ? 1 : 0, t, on ? 1.6 : 1.0);
      }
    } catch(e){}
  }, 250);
  function _GE_hybridEngine(B, eng){
    if (!B.hybrid || !eng || typeof Proxy !== 'function') return eng;
    return new Proxy(eng, {
      get(t, p){
        if (p === 'on'){
          try {
            _GE_a330xEngUpdate();
            const E = _GE_a330xEng;
            if (E.seeded) return !!(E.m[0] || E.m[1]);
          } catch(e){}
        }
        if (p === 'rpm'){
          try {
            _GE_a330xEngUpdate();
            const E = _GE_a330xEng, real = Number(Reflect.get(t, p, t)) || 0;
            if (E.seeded){
              const id = String(window.geofs?.aircraft?.instance?.id ?? '');
              const rmin = Number((B.engine.rpmMinById && B.engine.rpmMinById[id] != null) ? B.engine.rpmMinById[id] : B.engine.rpmMin) || 0;
              const anyRun = E.phase[0] === 'run' || E.phase[1] === 'run';
              if (anyRun) return Math.max(real, rmin * 1.05);
              let pr = -1; const now = performance.now();
              for (let i = 0; i < 2; i++) if (E.phase[i] === 'start') pr = Math.max(pr, Math.min(1, (now - E.t0[i]) / E.startMs));
              if (pr >= 0) { const sm = pr * pr * (3 - 2 * pr); return (rmin + 1) * sm; }
            }
          } catch(e){}
        }
        return Reflect.get(t, p, t);
      },
      set(t, p, v){ return Reflect.set(t, p, v, t); }
    });
  }
  function _GE_anyPackActive(){
    try {
      return _GE_nonHybridActive();
    } catch(e){
      return false;
    }
  }
  function _GE_isTypingInTextField(e){
    try {
      const el = e?.target;
      if (!el) return false;
      const tag = String(el.tagName || '').toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || !!el.isContentEditable;
    } catch(e){
      return false;
    }
  }
  function _GE_stopPackTransientAudio(prefix){
    try {
      const src = window[`_${prefix}_startupSrc`];
      if (src) { try { src.stop(); } catch(e){} window[`_${prefix}_startupSrc`] = null; }
    } catch(e){}
    try {
      const src = window[`_${prefix}_startupIntSrc`];
      if (src) { try { src.stop(); } catch(e){} window[`_${prefix}_startupIntSrc`] = null; }
    } catch(e){}
    try {
      const timer = window[`_${prefix}_startupViewInterval`];
      if (timer) { clearInterval(timer); window[`_${prefix}_startupViewInterval`] = null; }
    } catch(e){}
    try { window[`_${prefix}_startupPlaying`] = false; } catch(e){}
    try {
      const stopRattle = window[`${prefix.replace(/^GE90/, 'GE90')}_stopRattleLoop`];
      if (typeof stopRattle === 'function') stopRattle();
    } catch(e){}
  }
  const GE_B787_IDS = ['3179', '235', '3180', '2386', '3575'];
  const _GE_PACKS = [
    { code: 'a320neo', prefix: 'GE90A320NEO', ids: ['5847','2871','2865','242','4646','33'] },
    { code: 'a320', prefix: 'GE90A320', ids: ['5156', '2879', '3534', '3011', '5086', '2870'] },
    { code: 'a330', prefix: 'GE90A330', ids: ['244', '2856', '6012'] },
    { code: 'a330x', prefix: 'GE90A330X', ids: ['6098'], hybrid: true },
    { code: 'a330c', prefix: 'GE90A330C', ids: ['6098'] },
    { code: 'a339', prefix: 'GE90A339', ids: ['4631'] },
    { code: 'a380', prefix: 'GE90A380', ids: ['10'] },
    { code: 'a340', prefix: 'GE90A340', ids: ['6006', '2153', '5998'] },
    { code: 'a350', prefix: 'GE90A350', ids: ['24', '2973', '239'] },
    { code: 'b737', prefix: 'GE90B737', ids: ['4', '3054', '5203','1001'] },
    { code: 'b737max', prefix: 'GE90B737MAX', ids: ['2772', '2769'] },
    { code: 'b777', prefix: 'GE90B777', ids: ['25', '4402', '240', '1004'] },
    { code: 'b748', prefix: 'GE90B748', ids: ['5193', '252'] },
    { code: 'b744', prefix: 'GE90B744', ids: ['5527', '5409', '5516'] },
    { code: 'b787', prefix: 'GE90B787', ids: GE_B787_IDS }
  ];
  function _GE_zeroPackAudio(prefix){
    try {
      const ctx = window[`_${prefix}_audioCtx`];
      const now = ctx?.currentTime || 0;
      const zeroGain = node => {
        try {
          if (!node?.gain) return;
          node.gain.cancelScheduledValues(now);
          node.gain.setValueAtTime(0, now);
        } catch(e){}
      };
      zeroGain(window[`_${prefix}_master`]);
      zeroGain(window[`_${prefix}_finalMaster`]);
      const layers = window[`${prefix}_layers`];
      if (layers) {
        Object.values(layers).forEach(layer => zeroGain(layer?.gainNode));
      }
    } catch(e){}
  }
  function _GE_silenceInactivePacks(activeCode){
    _GE_PACKS.forEach(info => {
      if (info.code === activeCode) return;
      _GE_stopPackTransientAudio(info.prefix);
      _GE_zeroPackAudio(info.prefix);
    });
  }
  function _GE_activePackInfo(){
    try {
      const id = String(window.geofs?.aircraft?.instance?.id ?? '');
      if (id) {
        const byId = _GE_PACKS.filter(info => info.ids.includes(id));
        if (byId.length) return byId.find(info => window._GEPacks?.[info.code] === true) || byId[0];
      }
      return _GE_PACKS.find(info => window._GEPacks?.[info.code] === true) || null;
    } catch(e){
      return null;
    }
  }
  function _GE_applyPackMuteState(prefix){
    try {
      const apply = window[`_${prefix}_applyEffectiveMute`];
      if (typeof apply === 'function') apply();
    } catch(e){}
    try {
      const muted =
        !!window[`_${prefix}_muted`] ||
        !!window[`_${prefix}_userMuted`] ||
        !!window[`_${prefix}_paused`] ||
        !!window[`_${prefix}_persistentlyMuted`];
      if (muted) {
        _GE_stopPackTransientAudio(prefix);
        _GE_zeroPackAudio(prefix);
      }
    } catch(e){}
  }
  function _GE_forwardPauseToGeoFS(desiredPaused){
    try {
      const ev = new KeyboardEvent('keydown', {
        key: 'p',
        code: 'KeyP',
        keyCode: 80,
        which: 80,
        bubbles: true,
        cancelable: true
      });
      try { Object.defineProperty(ev, 'keyCode', { get: () => 80 }); } catch(e){}
      try { Object.defineProperty(ev, 'which', { get: () => 80 }); } catch(e){}
      ev._GE_forwardedGeoFSPause = true;
      ev._GE_soundHotkeyHandled = true;
      (document || window).dispatchEvent(ev);
    } catch(e){}
    try {
      const ev = new KeyboardEvent('keyup', {
        key: 'p',
        code: 'KeyP',
        keyCode: 80,
        which: 80,
        bubbles: true,
        cancelable: true
      });
      try { Object.defineProperty(ev, 'keyCode', { get: () => 80 }); } catch(e){}
      try { Object.defineProperty(ev, 'which', { get: () => 80 }); } catch(e){}
      ev._GE_forwardedGeoFSPause = true;
      ev._GE_soundHotkeyHandled = true;
      (document || window).dispatchEvent(ev);
    } catch(e){}
    setTimeout(() => {
      try {
        if (typeof window.geofs?.pause === 'boolean' && window.geofs.pause !== !!desiredPaused) {
          window.geofs.pause = !!desiredPaused;
        }
      } catch(e){}
    }, 120);
  }
  const _GE_GPWS_AUDIO_VARS = [
    'a2500','a2000','a1000','a500','a400','a300','a200','a100','a50','a40',
    'a30','a20','a10','aRetard','a5','stall','glideSlope','tooLowFlaps',
    'tooLowGear','apDisconnect','minimumBaro','dontSink','masterA',
    'bankAngle','overspeed','v1Callout','v1CalloutAirbus'
  ];
  window._GE_GPWS_AUDIO_VARS = _GE_GPWS_AUDIO_VARS;
  window._GE_forceStopGpwsAudio = window._GE_forceStopGpwsAudio || function(skipV1){
    try {
      _GE_GPWS_AUDIO_VARS.forEach(name => {
        if (skipV1 && (name === 'v1Callout' || name === 'v1CalloutAirbus')) return;
        const a = window[name];
        if (!a) return;
        try { a.pause(); } catch(e){}
        try { a.currentTime = 0; } catch(e){}
      });
    } catch(e){}
  };
  window._GE_gpwsSKeyMuted = window._GE_gpwsSKeyMuted || false;
  window._GE_toggleGpwsMute = window._GE_toggleGpwsMute || function(){
    window._GE_gpwsSKeyMuted = !window._GE_gpwsSKeyMuted;
    window.soundsOn = !!window._GE_gpwsOn && !window._GE_gpwsSKeyMuted && !window._GE_expansionOwnsGpws();
    if (window._GE_gpwsSKeyMuted) _GE_forceStopGpwsAudio();
  };
  function _GE_packMuted(prefix){
    return !!(window[`_${prefix}_userMuted`] || window[`_${prefix}_persistentlyMuted`]);
  }
  function _GE_setGlobalMute(m){
    m = !!m;
    if (!!window._GE_gpwsSKeyMuted === m) return;
    window._GE_gpwsSKeyMuted = m;
    window.soundsOn = !!window._GE_gpwsOn && !m && !window._GE_expansionOwnsGpws();
    if (m) _GE_forceStopGpwsAudio();
  }
  let _GE_lastMuteSyncCode = null, _GE_lastMuteSyncState = null;
  function _GE_syncGlobalMuteToPack(){
    try {
      const info = _GE_activePackInfo();
      const code = info ? info.code : null;
      const st = info ? _GE_packMuted(info.prefix) : null;
      if (code === _GE_lastMuteSyncCode && st === _GE_lastMuteSyncState) return;
      _GE_lastMuteSyncCode = code; _GE_lastMuteSyncState = st;
      if (info) _GE_setGlobalMute(st);
    } catch(e){}
  }
  window._GENativeSilenced = window._GENativeSilenced || false;
  window._GE_silenceNative = window._GE_silenceNative || function(){
    try {
      const a = window.audio;
      if (!a) return;
      if (!window._GENativeSilenced) {
        window._GENativeSilenced = true;
        window._GE_nativeWanted = !!a.on;
        window._GE_lastButtonKey = null;
      }
      a.on = false;
      try { a.stop(); } catch(e){}
    } catch(e){}
  };
  window._GE_restoreNative = window._GE_restoreNative || function(){
    try {
      if (!window._GENativeSilenced) return;
      if (_GE_nonHybridActive()) return;
      window._GENativeSilenced = false;
      window._GE_lastButtonKey = null;
      const a = window.audio;
      if (!a) return;
      if (window._GE_nativeWanted !== false) {
        if (typeof a.unmute === 'function') a.unmute();
      } else {
        a.on = false;
        try { window.ui?.toggleButton?.('.geofs-button-mute', true); } catch(e){}
      }
    } catch(e){}
  };
  window._GE_syncMuteButton = window._GE_syncMuteButton || function(force){
    try {
      const info = _GE_activePackInfo();
      if (!info) return;
      const muted = _GE_packMuted(info.prefix);
      const key = info.code + ':' + muted;
      if (!force && window._GE_lastButtonKey === key) return;
      window._GE_lastButtonKey = key;
      window.ui?.toggleButton?.('.geofs-button-mute', muted);
    } catch(e){}
  };
  (function _GE_installMuteButtonWrap(){
    if (window._GE_muteBtnWrapTimer) return;
    window._GE_muteBtnWrapTimer = setInterval(() => {
      try {
        const a = window.audio;
        if (!a || typeof a.toggleMute !== 'function') return;
        clearInterval(window._GE_muteBtnWrapTimer);
        if (a.toggleMute._GE_wrapped) return;
        const origToggle = a.toggleMute;
        a.toggleMute = function(){
          const info = _GE_activePackInfo();
          if (!info) return origToggle.apply(this, arguments);
          if (performance.now() - (window._GE_lastSHotkeyAt || -1e9) < 60) return;
          const fn = window[`_${info.prefix}_toggleMuteGlobal`];
          if (typeof fn === 'function') fn();
          _GE_setGlobalMute(_GE_packMuted(info.prefix));
          _GE_applyPackMuteState(info.prefix);
          _GE_syncMuteButton(true);
        };
        a.toggleMute._GE_wrapped = true;
      } catch(e){}
    }, 250);
  })();
  window._GE_seamlessLoopBuffer = window._GE_seamlessLoopBuffer || function(ctx, srcBuf, fadeSec){
    try {
      if (!ctx || !srcBuf) return srcBuf;
      if (typeof fadeSec !== 'number' || !(fadeSec > 0)) fadeSec = 0.4;
      const sr = srcBuf.sampleRate;
      const length = srcBuf.length;
      const maxFadeSec = (length / sr) * 0.25;
      const effectiveFadeSec = Math.min(fadeSec, maxFadeSec);
      const fadeSamples = Math.floor(effectiveFadeSec * sr);
      if (fadeSamples < 8) return srcBuf;
      const out = ctx.createBuffer(srcBuf.numberOfChannels, length, sr);
      for (let ch = 0; ch < srcBuf.numberOfChannels; ch++) {
        const inData = srcBuf.getChannelData(ch);
        const outData = out.getChannelData(ch);
        for (let i = 0; i < length; i++) outData[i] = inData[i];
        for (let i = 0; i < fadeSamples; i++) {
          const x = i / fadeSamples;
          const fadeOut = Math.cos(x * Math.PI / 2);
          const fadeIn  = Math.sin(x * Math.PI / 2);
          const tailIdx = length - fadeSamples + i;
          outData[tailIdx] = inData[tailIdx] * fadeOut + inData[i] * fadeIn;
        }
      }
      return out;
    } catch(e){
      return srcBuf;
    }
  };
  window._GE_a350HudSound = window._GE_a350HudSound ||
    new Audio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350HUD.wav');
  try {
    window._GE_a350HudSound.dataset.geofsAllow = 'true';
    window._GE_a350HudSound.dataset.ge90Allow = 'true';
  } catch(e){}
  if (!window._GE_a350HudKeyInstalled) {
    window._GE_a350HudKeyInstalled = true;
    window.addEventListener('keydown', e => {
      try {
        if (_GE_isTypingInTextField(e) || e.repeat) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (String(e.key || '').toLowerCase() !== 'z') return;
        const info = _GE_activePackInfo();
        if (!info || info.code !== 'a350') return;
        const prefix = info.prefix;
        const isMuted =
          !!window[`_${prefix}_muted`] ||
          !!window[`_${prefix}_userMuted`] ||
          !!window[`_${prefix}_persistentlyMuted`];
        if (isMuted) return;
        const snd = window._GE_a350HudSound;
        try { snd.currentTime = 0; } catch(err){}
        snd.play().catch(()=>{});
      } catch(err){
        console.warn('[GE90 Ultimate] A350 HUD sound failed', err);
      }
    }, true);
  }
  if (!window._GE_sharedSoundHotkeysInstalled) {
    window._GE_sharedSoundHotkeysInstalled = true;
    window.addEventListener('keydown', e => {
      try {
        if (e._GE_forwardedGeoFSPause) return;
        if (_GE_isTypingInTextField(e) || e.repeat) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const key = String(e.key || '').toLowerCase();
        if (key !== 's' && key !== 'p') return;
        if (key === 's') { window._GE_lastSHotkeyAt = performance.now(); _GE_toggleGpwsMute(); }
        const info = _GE_activePackInfo();
        if (!info) {
          _GE_silenceInactivePacks(null);
          setTimeout(() => _GE_silenceInactivePacks(null), 80);
          if (key === 'p') {
            setTimeout(() => _GE_silenceInactivePacks(null), 350);
            setTimeout(() => _GE_silenceInactivePacks(null), 1000);
          }
          return;
        }
        e._GE_soundHotkeyHandled = true;
        try { e.preventDefault(); } catch(err){}
        try { e.stopImmediatePropagation(); } catch(err){}
        _GE_silenceInactivePacks(info.code);
        const fnName = key === 's' ? `_${info.prefix}_toggleMuteGlobal` : `_${info.prefix}_togglePauseGlobal`;
        const fn = window[fnName];
        if (typeof fn === 'function') fn();
        if (key === 's') _GE_setGlobalMute(_GE_packMuted(info.prefix));
        if (key === 'p') _GE_forwardPauseToGeoFS(!!window[`_${info.prefix}_paused`]);
        _GE_applyPackMuteState(info.prefix);
        if (key === 's') { try { _GE_syncMuteButton(true); } catch(err){} }
        setTimeout(() => {
          _GE_silenceInactivePacks(info.code);
          _GE_applyPackMuteState(info.prefix);
        }, 80);
        if (key === 'p') {
          setTimeout(() => {
            _GE_silenceInactivePacks(info.code);
            _GE_applyPackMuteState(info.prefix);
          }, 350);
          setTimeout(() => {
            _GE_silenceInactivePacks(info.code);
            _GE_applyPackMuteState(info.prefix);
          }, 1000);
        }
      } catch(err){
        console.warn('[GE90 Ultimate] shared hotkey routing failed', err);
      }
    }, true);
  }
  try {
    HTMLMediaElement.prototype.play = function(){
      try {
        if (!_GE_anyPackActive()) return _ORIG.HTMLMediaElementPlay.apply(this, arguments);
        if (this._GE90_TAG) return _ORIG.HTMLMediaElementPlay.apply(this, arguments);
        if (window._GE_isAtcAudio?.(this)) return _ORIG.HTMLMediaElementPlay.apply(this, arguments);
        if (this.dataset?.geofsAllow === 'true' || this.dataset?.ge90Allow === 'true' || this.dataset?.gpwsAllow === 'true')
          return _ORIG.HTMLMediaElementPlay.apply(this, arguments);
        return _ORIG.HTMLMediaElementPlay.apply(this, arguments);
      } catch(e){
        return Promise.resolve();
      }
    };
  } catch(e){}
  try {
    Document.prototype.createElement = function(tagName, options){
      const el = _ORIG.DocumentCreateElement.call(this, tagName, options);
      if (['audio','video'].includes(String(tagName).toLowerCase()))
        el._GE90_BLOCKED = false;
      return el;
    };
  } catch(e){}
  (function wrapA330xKill(){
    const AC = _ORIG.AudioContext;
    if (!AC) return;
    const proto = AC.prototype;
    const origDec = proto.decodeAudioData;
    if (origDec && !origDec._GE_a330x){
      proto.decodeAudioData = function(data){
        let kill = false, fp = null;
        try { if (data && data.byteLength) { fp = _GE_a330xFp(data); kill = _GE_A330X_KILL.has(fp); } } catch(e){}
        const p = origDec.apply(this, arguments);
        if (!fp || !p || typeof p.then !== 'function') return p;
        return p.then(b => { try { _GE_a330xNoteBuf(b, fp); if (kill) _GE_a330xKilled.add(b); } catch(e){} return b; });
      };
      proto.decodeAudioData._GE_a330x = true;
    }
    const origCBS = proto.createBufferSource;
    if (origCBS && !origCBS._GE_a330x){
      proto.createBufferSource = function(){
        const src = origCBS.apply(this, arguments);
        const os = src.start;
        src.start = function(){
          try {
            const bb = src.buffer, fp0 = bb && _GE_a330xBufFp.get(bb);
            if (fp0 && !src._GE90_TAG && window._GE_hybridActive()) {
              const e0 = _GE_a330xSeen.get(fp0);
              if (e0) { e0.plays++; if (src.loop) e0.loop = true; }
              if (src.loop) {
                const rec = { src, fp: fp0 };
                _GE_a330xLoops.add(rec);
                src.addEventListener('ended', () => _GE_a330xLoops.delete(rec));
              }
            }
          } catch(e){}
          return os.apply(this, arguments);
        };
        const oc = src.connect;
        src.connect = function(node, ...rest){
          try {
            if (window._GE_hybridActive() && !src._GE90_TAG && src.buffer && _GE_a330xKilled.has(src.buffer)){
              const g = (this.context || new AC()).createGain();
              g.gain.value = 0; g._GE90_TAG = true;
              return oc.call(this, g, ...rest);
            }
          } catch(e){}
          return oc.apply(this, arguments);
        };
        return src;
      };
      proto.createBufferSource._GE_a330x = true;
    }
  })();
  try {
    if (window.Howl?.prototype) {
      const orig = _ORIG.HowlProtoPlay || window.Howl.prototype.play;
      window.Howl.prototype.play = function(){
        if (!_GE_anyPackActive()) return orig.apply(this, arguments);
        if (this._GE90_TAG) return orig.apply(this, arguments);
        const srcs = [].concat(this._src || []).map(String);
        const native = srcs.some(u => !/^(blob|data):/i.test(u) && new URL(u, location.href).hostname === location.hostname);
        return native ? null : orig.apply(this, arguments);
      };
    }
  } catch(e){}
  try {
    if (navigator.serviceWorker?.register) {
      navigator.serviceWorker.register = () =>
        Promise.reject(new Error('blocked by GE90 userscript'));
    }
  } catch(e){}
  function _GE_apuAllowsEngineStart(){
    try {
      if (window._GE_hybridActive && window._GE_hybridActive()) return true;
      const s = window._GE_apuState;
      if (s === undefined || s === 'on') return true;
      const inst = window.geofs?.aircraft?.instance;
      if (inst && inst.groundContact === false) return true;
      return false;
    } catch(e){ return true; }
  }
  let _GE_apuNoticeAt = 0;
  function _GE_apuInterlockNotice(){
    try {
      const now = performance.now();
      if (now - _GE_apuNoticeAt < 400) return;
      _GE_apuNoticeAt = now;
      const existing = document.getElementById('geofs-apu-interlock-indicator');
      if (existing) existing.remove();
      const indicator = document.createElement('div');
      indicator.id = 'geofs-apu-interlock-indicator';
      indicator.textContent = '\u26D4 APU REQUIRED FOR ENGINE START';
      indicator.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: rgba(220, 53, 69, 0.9);
        color: white;
        padding: 12px 20px;
        border-radius: 8px;
        font-size: 14px;
        font-weight: bold;
        z-index: 10000;
        transition: opacity 0.3s;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        font-family: Arial, sans-serif;
      `;
      document.body.appendChild(indicator);
      setTimeout(() => {
        if (indicator.parentNode) {
          indicator.style.opacity = '0';
          setTimeout(() => {
            if (indicator.parentNode) {
              indicator.parentNode.removeChild(indicator);
            }
          }, 300);
        }
      }, 3000);
    } catch(e){}
  }
  function _GE_installApuStartEnginesGuard(){
    try {
      const proto = window.geofs?.aircraft?.Aircraft?.prototype;
      if (!proto || typeof proto.startEngines !== 'function') return false;
      if (proto.startEngines._GE_apuGuarded) return true;
      const origStartEngines = proto.startEngines;
      const wrapped = function(){
        if (!_GE_apuAllowsEngineStart()) { _GE_apuInterlockNotice(); return; }
        return origStartEngines.apply(this, arguments);
      };
      wrapped._GE_apuGuarded = true;
      proto.startEngines = wrapped;
      return true;
    } catch(e){
      return false;
    }
  }
  (function _GE_waitForApuStartEnginesGuard(){
    if (_GE_installApuStartEnginesGuard()) return;
    const poll = setInterval(() => {
      if (_GE_installApuStartEnginesGuard()) clearInterval(poll);
    }, 250);
  })();
  function createPack(B){
    const CODE = B.code;
    const SFX  = B.suffix;
    const NP   = 'GE90' + SFX;
    const IP   = '_GE90' + SFX;
  (function(){
  window[IP+'_active']  = false;
  window[IP+'_started'] = false;
(function initGE90(){
    try {
      window[IP+'_userMuted'] = window[IP+'_userMuted'] || false;
      window[IP+'_paused']    = window[IP+'_paused']    || false;
      window[IP+'_persistentlyMuted'] = window[IP+'_userMuted'];
      window[IP+'_toggleMuteGlobal'] = function(){
        if (typeof window[IP+'_toggleMuteFull'] === 'function') {
          return window[IP+'_toggleMuteFull']();
        }
        window[IP+'_userMuted'] = !window[IP+'_userMuted'];
        window[IP+'_persistentlyMuted'] = window[IP+'_userMuted'];
      };
      window[IP+'_togglePauseGlobal'] = function(){
        if (typeof window[IP+'_togglePauseFull'] === 'function') {
          return window[IP+'_togglePauseFull']();
        }
        window[IP+'_paused'] = !window[IP+'_paused'];
          window[IP+'_userPaused'] = window[IP+'_paused'];
      };
      window.addEventListener('keydown', e => {
        try {
          if (e._GE_soundHotkeyHandled || _GE_isTypingInTextField(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !window[IP+'_active']) return;
          if (e.key === 's' || e.key === 'S') {
            window[IP+'_toggleMuteGlobal']();
          } else if (e.key === 'p' || e.key === 'P') {
            window[IP+'_togglePauseGlobal']();
          }
        } catch(e){}
      });
      function layerSetFor(id){
        const o = B.layersForOtherIds;
        if (o && o.layers && !(o.keepIds || []).map(String).includes(String(id))) return { key: 'alt', files: o.layers };
        return { key: 'base', files: B.layers };
      }
      function currentAcId(){
        try { return String(window.geofs?.aircraft?.instance?.id ?? ''); } catch(e){ return ''; }
      }
      const start = () => {
        try {
          const AC = _ORIG.AudioContext || window.AudioContext || window.webkitAudioContext;
          if (!AC) return console.warn('[GE90] no AudioContext');
          const geCtx = new AC();
          geCtx._GE90_owned = true;
          geCtx[IP+'_owned'] = true;
          window[IP+'_audioCtx'] = geCtx;
          const master = geCtx.createGain();
          master.gain.setValueAtTime(1, geCtx.currentTime);
          master._GE90_TAG = true;
          master.connect(geCtx.destination);
          window[IP+'_master'] = master;
          window[IP+'_master_boost'] = window[IP+'_master_boost'] || B.mix.masterBoost;
          let startTime = performance.now();
          window[IP+'_resetStartTime'] = () => { startTime = performance.now(); };
          window[IP+'_startupSrc'] = null;
            let _engineStateArmed = false;
          let _engineStateArmTicks = 0;
          const ENGINE_ARM_TICKS = 12;
          async function fetchDecode(url){
            const r = await fetch(url, { mode: 'cors' });
            const ab = await r.arrayBuffer();
            return await geCtx.decodeAudioData(ab);
          }
          const _oneShotBufCache = {};
          function fetchDecodeCached(url){
            if (!_oneShotBufCache[url]) _oneShotBufCache[url] = fetchDecode(url).catch(e => { delete _oneShotBufCache[url]; throw e; });
            return _oneShotBufCache[url];
          }
          const _initialLayerSet = layerSetFor(currentAcId());
          window[IP+'_layerSetKey'] = _initialLayerSet.key;
          const FILES = _initialLayerSet.files;
          async function createLayer(key){
            try {
              const url = FILES[key];
              let buf = null;
              for (let attempt = 1; !buf; attempt++) {
                try { buf = await fetchDecode(url); }
                catch(e){ if (attempt >= 4) throw e; await new Promise(res => setTimeout(res, 1500 * attempt)); }
              }
              const src = geCtx.createBufferSource();
              src.buffer = window._GE_seamlessLoopBuffer(geCtx, buf, 0.4);
              src.loop = true;
              src._GE90_TAG = true;
              const g = geCtx.createGain();
              g.gain.setValueAtTime(key === 'idle' ? 1 : 0, geCtx.currentTime);
              g._GE90_TAG = true;
              const lp = geCtx.createBiquadFilter();
              lp.type = 'lowpass';
              lp.frequency.value = (B.layerLpf && B.layerLpf[key] != null) ? B.layerLpf[key] : 20000;
              if (B.engine.idleUnfiltered && key === 'idle') lp.Q.value = 0.7;
              src.connect(g);
              // optional fixed high-cut ahead of the layer filter (speaker crackle guard)
              let entry = lp;
              if (key === 'toga' && B.togaHighCut) {
                entry = geCtx.createBiquadFilter();
                entry.type = 'lowpass'; entry.frequency.value = B.togaHighCut; entry.Q.value = 0.5;
                entry._GE90_TAG = true;
                entry.connect(lp);
              }
              const _lc = (key === 'toga') ? B.togaLowCut : null;
              if (_lc) {
                const hpf = geCtx.createBiquadFilter();
                hpf.type = 'highpass';
                hpf.frequency.value = _lc.hpfFreq != null ? _lc.hpfFreq : 80;
                hpf.Q.value = _lc.hpfQ != null ? _lc.hpfQ : 0.707;
                hpf._GE90_TAG = true;
                const shelf = geCtx.createBiquadFilter();
                shelf.type = 'lowshelf';
                shelf.frequency.value = _lc.shelfFreq != null ? _lc.shelfFreq : 250;
                shelf.gain.value = _lc.shelfGainDb != null ? _lc.shelfGainDb : -6;
                shelf._GE90_TAG = true;
                g.connect(hpf);
                hpf.connect(shelf);
                shelf.connect(entry);
              } else {
                g.connect(entry);
              }
              if (B.engine.idleUnfiltered && key === 'idle' && window[IP+'_acousticChainInput']) {
                lp.connect(window[IP+'_acousticChainInput']);
              } else {
                lp.connect(master);
              }
              src.start(0);
              window[NP+'_layers'] = window[NP+'_layers'] || {};
              window[NP+'_layers'][key] = { src, gainNode: g, filter: lp };
              return true;
            } catch(e){
              console.warn('[GE90] createLayer failed', key, e);
              return false;
            }
          }
          async function swapLayerSet(setObj){
            const lay = window[NP+'_layers'];
            if (!(lay && lay.idle && lay.n1 && lay.toga)) return false;
            for (const key of ['idle', 'n1', 'toga']) {
              try {
                const L = lay[key];
                const buf = await fetchDecode(setObj.files[key]);
                const src2 = geCtx.createBufferSource();
                src2.buffer = window._GE_seamlessLoopBuffer(geCtx, buf, 0.4);
                src2.loop = true;
                src2._GE90_TAG = true;
                try { src2.playbackRate.value = L.src.playbackRate.value; } catch(e){}
                src2.connect(L.gainNode);
                src2.start(0);
                const old = L.src;
                L.src = src2;
                try { old.stop(); } catch(e){}
                try { old.disconnect(); } catch(e){}
              } catch(e){ console.warn('[GE90] engine sound swap failed', key, e); }
            }
            window[IP+'_layerSetKey'] = setObj.key;
            return true;
          }
          window[NP+'_ensureLayerSet'] = async function(){
            if (window[IP+'_layerSwapBusy']) { window[IP+'_layerSwapAgain'] = true; return; }
            window[IP+'_layerSwapBusy'] = true;
            try {
              do {
                window[IP+'_layerSwapAgain'] = false;
                const want = layerSetFor(currentAcId());
                if (want.key !== window[IP+'_layerSetKey']) await swapLayerSet(want);
              } while (window[IP+'_layerSwapAgain']);
            } catch(e){} finally { window[IP+'_layerSwapBusy'] = false; }
          };
async function createBuzzsawLayer(){
    try {
        const buf = await fetchDecode(B.assets.buzzsaw);
        const src = geCtx.createBufferSource();
        src.buffer = window._GE_seamlessLoopBuffer(geCtx, buf, 0.3);
        src.loop = true;
        src._GE90_TAG = true;
        const g = geCtx.createGain();
        g.gain.setValueAtTime(0, geCtx.currentTime);
        g._GE90_TAG = true;
        const lp = geCtx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = B.buzzsaw.lpf;
        lp.Q.value = 0.7;
        src.connect(g);
        g.connect(lp);
        lp.connect(master);
        src.start(0);
        window[NP+'_layers'] = window[NP+'_layers'] || {};
        window[NP+'_layers']["buzzsaw"] = { src, gainNode: g, filter: lp };
    } catch(e){
        console.warn("[GE90] Buzzsaw layer failed", e);
    }
}
(function setupAcousticChain(){
    const PROFILES = B.profiles;
    PROFILES.jumpseat = PROFILES.cockpit;
    const TRANSITION_TC = 0.35;
    const POLL_MS       = 120;
    let chainReady = false;
    let chainGain, chainLowShelf, chainPeak, chainHighShelf, chainLpf;
    function buildChain(){
        if (chainReady) return;
        chainGain = geCtx.createGain();
        chainGain.gain.value = 1.0;
        chainGain._GE90_TAG = true;
        chainLowShelf = geCtx.createBiquadFilter();
        chainLowShelf.type = 'lowshelf';
        chainLowShelf.frequency.value = 200;
        chainLowShelf.gain.value = 0;
        chainLowShelf._GE90_TAG = true;
        chainPeak = geCtx.createBiquadFilter();
        chainPeak.type = 'peaking';
        chainPeak.frequency.value = 1000;
        chainPeak.gain.value = 0;
        chainPeak.Q.value = 1.0;
        chainPeak._GE90_TAG = true;
        chainHighShelf = geCtx.createBiquadFilter();
        chainHighShelf.type = 'highshelf';
        chainHighShelf.frequency.value = 3000;
        chainHighShelf.gain.value = 0;
        chainHighShelf._GE90_TAG = true;
        chainLpf = geCtx.createBiquadFilter();
        chainLpf.type = 'lowpass';
        chainLpf.frequency.value = 20000;
        chainLpf.Q.value = 0.7;
        chainLpf._GE90_TAG = true;
        // duck stage lets reverse thrust lower the engines without lowering the rush
        const chainDuck = geCtx.createGain(); chainDuck._GE90_TAG = true;
        chainGain.connect(chainDuck); chainDuck.connect(chainLowShelf);
        window[IP+'_reverseDuck'] = chainDuck;
        window[IP+'_rushInput'] = chainLowShelf;
        window[IP+'_chainLpf'] = chainLpf;
        chainLowShelf.connect(chainPeak);
        chainPeak.connect(chainHighShelf);
        chainHighShelf.connect(chainLpf);
        let chainOut = master;
        if (!(B.spatial && B.spatial.pan === false) && typeof geCtx.createStereoPanner === 'function') {
            const sp = geCtx.createStereoPanner();
            sp.pan.value = 0; sp._GE90_TAG = true;
            sp.connect(master);
            window[IP+'_spatialPan'] = sp;
            chainOut = sp;
        }
        chainLpf.connect(chainOut);
        ['idle','n1','toga','buzzsaw'].forEach(k => {
            const layer = window[NP+'_layers']?.[k];
            if (!layer?.filter || layer._GE90_proximityOwned) return;
            try { layer.filter.disconnect(master); } catch(e){}
            layer.filter.connect(chainGain);
        });
        window[IP+'_acousticChainInput'] = chainGain;
        chainReady = true;
    }
    function ensureChainWired(){
        const layers = window[NP+'_layers'];
        if (!layers?.idle || !layers?.n1 || !layers?.toga) return false;
        if (!chainReady){
            buildChain();
            return true;
        }
        ['idle','n1','toga','buzzsaw'].forEach(k => {
            const layer = layers[k];
            if (!layer?.filter || layer._GE90_proximityOwned) return;
            try { layer.filter.disconnect(master); } catch(e){}
            try { layer.filter.connect(chainGain); } catch(e){}
        });
        return true;
    }
    function applyProfile(p){
        const now = geCtx.currentTime;
        const tc  = TRANSITION_TC;
        chainGain.gain.setTargetAtTime(p.gain, now, tc);
        chainLowShelf.frequency.setTargetAtTime(p.lowShelfFreq, now, tc);
        chainLowShelf.gain.setTargetAtTime(p.lowShelfGain, now, tc);
        chainPeak.frequency.setTargetAtTime(p.peakFreq, now, tc);
        chainPeak.gain.setTargetAtTime(p.peakGain, now, tc);
        chainPeak.Q.setTargetAtTime(p.peakQ, now, tc);
        chainHighShelf.frequency.setTargetAtTime(p.highShelfFreq, now, tc);
        chainHighShelf.gain.setTargetAtTime(p.highShelfGain, now, tc);
        chainLpf.frequency.setTargetAtTime(p.lpfFreq, now, tc);
    }
    function lerp(a, b, t){ return a + (b - a) * t; }
    function _dirLlaToEcef(lat, lon, alt){
        const a = 6378137;
        const e2 = 0.00669437999014;
        const latR = lat * Math.PI/180;
        const lonR = lon * Math.PI/180;
        const N = a / Math.sqrt(1 - e2 * Math.sin(latR)**2);
        const x = (N + alt) * Math.cos(latR) * Math.cos(lonR);
        const y = (N + alt) * Math.cos(latR) * Math.sin(lonR);
        const z = (N * (1-e2) + alt) * Math.sin(latR);
        return { x, y, z };
    }
    function computeFrontAmount(){
        try {
            const camPos = window.geofs?.camera?.cam?.position;
            const lla = window.geofs?.aircraft?.instance?.llaLocation;
            const heading = window.geofs?.animation?.values?.heading360;
            if (!camPos || !lla || typeof heading !== 'number') return null;
            const lat = lla[0], lon = lla[1], alt = lla[2];
            const acEcef = _dirLlaToEcef(lat, lon, alt);
            const dx = camPos.x - acEcef.x;
            const dy = camPos.y - acEcef.y;
            const dz = camPos.z - acEcef.z;
            const latR = lat * Math.PI/180;
            const lonR = lon * Math.PI/180;
            const east  = -Math.sin(lonR)*dx + Math.cos(lonR)*dy;
            const north = -Math.sin(latR)*Math.cos(lonR)*dx - Math.sin(latR)*Math.sin(lonR)*dy + Math.cos(latR)*dz;
            if (Math.abs(east) < 1e-6 && Math.abs(north) < 1e-6) return null;
            let bearingToCam = Math.atan2(east, north) * 180 / Math.PI;
            if (bearingToCam < 0) bearingToCam += 360;
            let rel = bearingToCam - heading;
            rel = ((rel + 180) % 360 + 360) % 360 - 180;
            return (Math.cos(rel * Math.PI/180) + 1) / 2;
        } catch(e){
            return null;
        }
    }
    function blendExteriorProfile(t){
        const PA = PROFILES.exteriorBehind, PB = PROFILES.exteriorFront;
        return {
            gain:          lerp(PA.gain, PB.gain, t),
            lowShelfFreq:  lerp(PA.lowShelfFreq, PB.lowShelfFreq, t),
            lowShelfGain:  lerp(PA.lowShelfGain, PB.lowShelfGain, t),
            peakFreq:      lerp(PA.peakFreq, PB.peakFreq, t),
            peakGain:      lerp(PA.peakGain, PB.peakGain, t),
            peakQ:         lerp(PA.peakQ, PB.peakQ, t),
            highShelfFreq: lerp(PA.highShelfFreq, PB.highShelfFreq, t),
            highShelfGain: lerp(PA.highShelfGain, PB.highShelfGain, t),
            lpfFreq:       lerp(PA.lpfFreq, PB.lpfFreq, t),
        };
    }
    let lastView = null;
    let smoothedFrontAmount = 0.5;
    const DIR_SMOOTH_ALPHA = 0.12;
    setInterval(() => {
        try {
            if (!ensureChainWired()) return;
            const view = (typeof getViewType === 'function')
                ? getViewType()
                : (window[IP+'_viewType'] || 'exterior');
            if (view === 'exterior') {
                const rawFront = computeFrontAmount();
                if (typeof rawFront === 'number') {
                    smoothedFrontAmount += (rawFront - smoothedFrontAmount) * DIR_SMOOTH_ALPHA;
                }
                lastView = view;
                applyProfile(blendExteriorProfile(smoothedFrontAmount));
                return;
            }
            if (view === lastView) return;
            lastView = view;
            const profile = PROFILES[view] || PROFILES.exterior;
            applyProfile(profile);
        } catch(e){}
    }, POLL_MS);
})();
          function resolveStartupExt(){
            const v = B.assets.startupExt;
            return typeof v === 'function' ? v() : v;
          }
          async function playOneShot(url, gain = 1.0, fadeOutSec = 0){
            try {
              if (performance.now() - startTime < B.engine.startupSuppressMs) return;
              const buf = await fetchDecodeCached(url);
              const src = geCtx.createBufferSource();
              const g = geCtx.createGain();
              const lpf = geCtx.createBiquadFilter();
              lpf.type = "lowpass";
              lpf.Q.value = 0.7;
              lpf._GE90_TAG = true;
              const proxVol   = window[IP+'_proximityVolMult']   || 1.0;
              const proxLpf   = window[IP+'_proximityLpfHz']     || 20000;
              const proxPitch = window[IP+'_proximityPitchMult'] || 1.0;
              g.gain.value = gain * proxVol;
              lpf.frequency.value = proxLpf;
              src.playbackRate.value = proxPitch;
              src.buffer = buf;
              src._GE90_TAG = true;
              g._GE90_TAG = true;
              src.connect(g);
              g.connect(lpf);
              if (fadeOutSec > 0 && buf.duration > 0) {
                const _rate = Math.max(0.1, proxPitch || 1);
                const _dur = buf.duration / _rate;
                const _fade = Math.min(fadeOutSec, _dur * 0.4);
                const _t0 = geCtx.currentTime;
                const _lvl = gain * proxVol;
                g.gain.setValueAtTime(_lvl, _t0);
                g.gain.setValueAtTime(_lvl, _t0 + _dur - _fade);
                g.gain.linearRampToValueAtTime(0, _t0 + _dur);
              }
              const chainTarget = window[IP+'_acousticChainInput'] || master;
              lpf.connect(chainTarget);
              src.start(0);
              if (url === resolveStartupExt()) {
                try {
                  if (window[IP+'_startupSrc']) {
                    try { window[IP+'_startupSrc'].stop(); } catch(e){}
                  }
                } catch(e){}
                window[IP+'_startupSrc'] = src;
              }
            } catch(e){
              console.warn('[GE90] one-shot failed', url, e);
            }
          }
async function playGearClick() {
    if (B.hybrid) return;
    try {
        const buf = await fetchDecodeCached(B.assets.gearClick);
        const src = geCtx.createBufferSource();
        const g = geCtx.createGain();
        src.buffer = buf;
        src._GE90_TAG = true;
        g._GE90_TAG = true;
        g.gain.value = 0.80;
        src.connect(g);
        g.connect(master);
        src.start(0);
    } catch(e){
        console.warn("[GE90] gear click failed", e);
    }
}
window[NP+'_playGearClick'] = playGearClick;
(function(){
    let lastTrayState = null;
    async function playTraySound() {
        try {
            const buf = await fetchDecodeCached(B.assets.tray);
            const src = geCtx.createBufferSource();
            const g = geCtx.createGain();
            src.buffer = buf;
            src._GE90_TAG = true;
            g._GE90_TAG = true;
            g.gain.value = 0.75;
            src.connect(g);
            g.connect(master);
            src.start(0);
        } catch(e){
            console.warn("[GE90] tray table sound failed", e);
        }
    }
    setInterval(() => {
        try {
            const anim = geofs?.animation?.values;
            if (!anim) return;
            const trayState = anim.optionalAnimatedPartTarget;
            if (trayState == null) return;
            if (lastTrayState === null) {
                lastTrayState = trayState;
                return;
            }
            if (trayState !== lastTrayState) {
                lastTrayState = trayState;
                const view = (typeof getViewType === "function")
                    ? getViewType()
                    : (window[IP+'_viewType'] || "exterior");
                if (view === "cockpit" || view === "jumpseat") {
                    playTraySound();
                }
            }
        } catch(e){}
    }, 120);
})();
function _GE_rpmMinNow(){
  try {
    const m = B.engine && B.engine.rpmMinById;
    if (m) {
      const id = String((window.geofs && window.geofs.aircraft && window.geofs.aircraft.instance && window.geofs.aircraft.instance.id) ?? '');
      if (id && m[id] != null && isFinite(Number(m[id]))) return Number(m[id]);
    }
  } catch(e){}
  return B.engine.rpmMin;
}
function startupXfadeMs(){
  return Math.max(300, Number(B.engine && B.engine.startupCrossfadeMs) || 2500);
}
function startupXfadeProgress(){
  const t0 = window[IP+'_startupXfadeAt'];
  if (t0 == null) return null;
  return Math.max(0, Math.min(1, (performance.now() - t0) / startupXfadeMs()));
}
function startupXfadeOutMul(){
  const p = startupXfadeProgress();
  return p == null ? 1 : Math.cos(p * Math.PI / 2);
}
function startupXfadeLayerMul(){
  const p = startupXfadeProgress();
  return p == null ? 1 : Math.sin(p * Math.PI / 2);
}
function startupAudibleEndSec(buf){
  try {
    if (!buf || !(buf.length > 0)) return 0;
    if (buf._geAudibleEnd != null) return buf._geAudibleEnd;
    const sr = buf.sampleRate, n = buf.length, chs = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    let peak = 0;
    for (const d of chs) for (let i = 0; i < n; i += 4) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    const thr = Math.max(0.002, peak * 0.04);
    let last = n;
    scan: for (let i = n - 1; i >= 0; i--) {
      for (const d of chs) { if (Math.abs(d[i]) > thr) { last = i + 1; break scan; } }
      if (i === 0) last = n;
    }
    buf._geAudibleEnd = last / sr;
    return buf._geAudibleEnd;
  } catch(e){ return (buf && buf.duration) || 0; }
}
function beginStartupCrossfade(){
  try {
    if (window[IP+'_startupXfadeAt'] != null) return;
    if (window[IP+'_engineOff']) return;
    if (!window[IP+'_startupSrc'] && !window[IP+'_startupIntSrc']) return;
    window[IP+'_startupXfadeAt'] = performance.now();
    window[IP+'_startupPlaying'] = false;
    if (!window[IP+'_xfadeDriver']) {
      window[IP+'_xfadeDriver'] = setInterval(() => {
        try {
          const p = startupXfadeProgress();
          if (p === null || p >= 1 || window[IP+'_engineOff']) {
            clearInterval(window[IP+'_xfadeDriver']);
            window[IP+'_xfadeDriver'] = null;
            return;
          }
          const rpm  = Math.max(0, Number(window[IP+'_lastRpm']) || 0);
          const norm = Math.max(0, Math.min(1, (rpm - _GE_rpmMinNow()) / (9200 - _GE_rpmMinNow())));
          if (typeof window[NP+'_applyRawThrottle'] === 'function') window[NP+'_applyRawThrottle'](norm);
        } catch(e){}
      }, 50);
    }
  } catch(e){}
}
function finishStartupCrossfade(){
  try {
    if (window[IP+'_startupSrc'])    { try { window[IP+'_startupSrc'].stop(); } catch(e){}    window[IP+'_startupSrc'] = null; }
    if (window[IP+'_startupIntSrc']) { try { window[IP+'_startupIntSrc'].stop(); } catch(e){} window[IP+'_startupIntSrc'] = null; }
    window[IP+'_startupPlaying'] = false;
  } catch(e){}
}
async function playStartupDual(opts) {
  try {
    if (performance.now() - startTime < B.engine.startupSuppressMs) return;
    const view = (typeof getViewType === "function")
      ? getViewType()
      : (window[IP+'_viewType'] || "exterior");
    const bufExt = await fetchDecode(resolveStartupExt());
    const bufInt = await fetchDecode(B.assets.startupInt);
    const srcExt = geCtx.createBufferSource();
    const srcInt = geCtx.createBufferSource();
    srcExt.buffer = bufExt;
    srcInt.buffer = bufInt;
    srcExt._GE90_TAG = true;
    srcInt._GE90_TAG = true;
    const gExt = geCtx.createGain();
    const gInt = geCtx.createGain();
    gExt._GE90_TAG = true;
    gInt._GE90_TAG = true;
    const lpfExt = geCtx.createBiquadFilter();
    lpfExt.type = "lowpass";
    lpfExt.Q.value = 0.7;
    lpfExt._GE90_TAG = true;
    const lpfInt = geCtx.createBiquadFilter();
    lpfInt.type = "lowpass";
    lpfInt.Q.value = 0.7;
    lpfInt._GE90_TAG = true;
    let extGain = 0.22;
    let intGain = 0.22;
    if (view === "cockpit" || view === "jumpseat") {
      extGain = 0.09;
      intGain = 0.60;
    }
    else if (view === "wingEngine") {
      extGain = 0.10;
      intGain = 0.55;
    }
    else if (view === "wing2") {
      extGain = 0.10;
      intGain = 0.58;
    }
    else {
      extGain = 0.60 * ((B.mix && B.mix.startupExtExteriorMul) || 1);
      intGain = 0.10 * ((B.mix && B.mix.startupIntExteriorMul) || 1);
    }
    { const _sm = (B.mix && B.mix.startupMul) || 1; extGain *= _sm; intGain *= _sm; } { extGain *= (B.mix && B.mix.startupExtMul) || 1; intGain *= (B.mix && B.mix.startupIntMul) || 1; }
    if (view !== "exterior") { intGain *= (B.mix && B.mix.startupIntInteriorMul) || 1; extGain *= (B.mix && B.mix.startupExtInteriorMul) || 1; }
    if (performance.now() - startTime < B.engine.startupSuppressMs) return;
    if (!_engineStateArmed) return;
    const _proxVol0   = window[IP+'_proximityVolMult']   || 1.0;
    const _proxLpf0   = window[IP+'_proximityLpfHz']     || 20000;
    const _proxPitch0 = window[IP+'_proximityPitchMult'] || 1.0;
    gExt.gain.value = extGain * _proxVol0;
    gInt.gain.value = intGain * _proxVol0;
    lpfExt.frequency.value = _proxLpf0;
    lpfInt.frequency.value = _proxLpf0;
    srcExt.playbackRate.value = _proxPitch0;
    srcInt.playbackRate.value = _proxPitch0;
    srcExt.connect(gExt);
    srcInt.connect(gInt);
    gExt.connect(lpfExt);
    gInt.connect(lpfInt);
    const chainTarget = window[IP+'_acousticChainInput'] || master;
    lpfExt.connect(chainTarget);
    lpfInt.connect(chainTarget);
    srcExt.start(0);
    srcInt.start(0);
    if (opts && opts.oneShot) return;
window[IP+'_startupSrc'] = srcExt;
window[IP+'_startupIntSrc'] = srcInt;
window[IP+'_startupBeganAt'] = performance.now();
window[IP+'_startupDurExt']  = startupAudibleEndSec(bufExt) || bufExt.duration;
window[IP+'_startupDurInt']  = startupAudibleEndSec(bufInt) || bufInt.duration;
srcExt.onended = () => {
  if (window[IP+'_startupSrc'] !== srcExt) return;
  const v = (typeof getViewType === "function") ? getViewType() : (window[IP+'_viewType'] || "exterior");
  if (v === "exterior") beginStartupCrossfade();
};
srcInt.onended = () => {
  if (window[IP+'_startupIntSrc'] !== srcInt) return;
  const v = (typeof getViewType === "function") ? getViewType() : (window[IP+'_viewType'] || "exterior");
  if (v !== "exterior") beginStartupCrossfade();
};
window[IP+'_startupViewInterval'] = setInterval(() => {
    try {
    if (!window[IP+'_startupSrc'] && !window[IP+'_startupIntSrc']) {
            clearInterval(window[IP+'_startupViewInterval']);
            window[IP+'_startupViewInterval'] = null;
           window[IP+'_startupPlaying'] = false;
            try {
                const idleLayer = window[NP+'_layers']?.idle;
                if (idleLayer?.gainNode) {
                    idleLayer.gainNode.gain.cancelScheduledValues(geCtx.currentTime);
                    idleLayer.gainNode.gain.setValueAtTime(0.001, geCtx.currentTime);
                    idleLayer.gainNode.gain.setTargetAtTime(0.35, geCtx.currentTime, 0.8);
                }
            } catch(e){}
        }
        const view = (typeof getViewType === "function")
            ? getViewType()
            : (window[IP+'_viewType'] || "exterior");
        const _xp = startupXfadeProgress();
        if (_xp !== null && _xp >= 1) {
            finishStartupCrossfade();
            return;
        }
        if (_xp === null && window[IP+'_startupBeganAt'] != null) {
            const _dE = window[IP+'_startupDurExt'], _dI = window[IP+'_startupDurInt'];
            const _mine  = (view === "exterior") ? _dE : _dI;
            const _other = (view === "exterior") ? _dI : _dE;
            const _dur   = (_mine > 0) ? _mine : ((_other > 0) ? _other : 0);
            const _rate  = window[IP+'_proximityPitchMult'] || 1.0;
            const _elapsed = (performance.now() - window[IP+'_startupBeganAt']) / 1000;
            if (_dur > 0) {
                if (_elapsed >= Math.max(0, (_dur / _rate) - startupXfadeMs() / 1000)) beginStartupCrossfade();
            } else if (_elapsed > 45) {
                beginStartupCrossfade();
            }
        }
        const _xOut = startupXfadeOutMul();
        let extGain = 0.22;
        let intGain = 0.22;
        if (view === "cockpit" || view === "jumpseat") {
            extGain = 0.08;
            intGain = 0.55;
        }
        else if (view === "wingEngine") {
            extGain = 0.10;
            intGain = 0.55;
        }
        else if (view === "wing2") {
            extGain = 0.10;
            intGain = 0.60;
        }
        else {
            extGain = 0.55 * ((B.mix && B.mix.startupExtExteriorMul) || 1);
            intGain = 0.02 * ((B.mix && B.mix.startupIntExteriorMul) || 1);
        }
        { const _sm = (B.mix && B.mix.startupMul) || 1; extGain *= _sm; intGain *= _sm; } { extGain *= (B.mix && B.mix.startupExtMul) || 1; intGain *= (B.mix && B.mix.startupIntMul) || 1; }
        if (view !== "exterior") { intGain *= (B.mix && B.mix.startupIntInteriorMul) || 1; extGain *= (B.mix && B.mix.startupExtInteriorMul) || 1; }
        const _proxVol   = window[IP+'_proximityVolMult']   || 1.0;
        const _proxLpf   = window[IP+'_proximityLpfHz']     || 20000;
        const _proxPitch = window[IP+'_proximityPitchMult'] || 1.0;
        if (gExt) gExt.gain.setTargetAtTime(extGain * _proxVol * _xOut, geCtx.currentTime, 0.05);
        if (gInt) gInt.gain.setTargetAtTime(intGain * _proxVol * _xOut, geCtx.currentTime, 0.05);
        if (lpfExt) lpfExt.frequency.setTargetAtTime(_proxLpf, geCtx.currentTime, 0.15);
        if (lpfInt) lpfInt.frequency.setTargetAtTime(_proxLpf, geCtx.currentTime, 0.15);
        if (srcExt?.playbackRate) srcExt.playbackRate.setTargetAtTime(_proxPitch, geCtx.currentTime, 0.15);
        if (srcInt?.playbackRate) srcInt.playbackRate.setTargetAtTime(_proxPitch, geCtx.currentTime, 0.15);
    } catch(e){}
}, 120);
  } catch (e) {
    console.warn("[GE90] dual startup failed", e);
  }
}
          const _TS = (B.curve && B.curve.transitionSmooth) || {};
          const _EASE = (_TS.ease != null) ? _TS.ease : 0.35;
          const _ZONE_TC = (_TS.tc != null) ? _TS.tc : 0.09;
          function _ease(x){
            x = Math.max(0, Math.min(1, x));
            const sm = x * x * x * (x * (x * 6 - 15) + 10);
            return x + (sm - x) * _EASE;
          }
          function _xfadeZoneTc(t){
            const c = B.curve;
            const inIdleN1 = t <= Math.max(c.idleCut, c.n1Full) + 0.03;
            const inN1Toga = t >= c.togaStart - 0.06 && t <= c.togaStart + 0.25;
            return (inIdleN1 || inN1Toga) ? _ZONE_TC : 0;
          }
          function computeTargets(t){
            const clamp = v => Math.max(0, Math.min(1, v));
            const idleCut = B.curve.idleCut;
            const n1Start = B.curve.n1Start, n1Full = B.curve.n1Full;
            const togaStart = B.curve.togaStart;
            const MID_CENTER = B.curve.midCenter, MID_WIDTH = B.curve.midWidth, MID_GAIN = B.curve.midGain;
            const MIN_LAYER_FLOOR = B.curve.floor;
            const rawIdleLinear = _ease(clamp(1 - (t / idleCut)));
            const idleRaw = Math.pow(rawIdleLinear, B.curve.idlePower);
            let n1Raw = 0;
            if (t > n1Start)
              n1Raw = t <= n1Full ? (t - n1Start) / (n1Full - n1Start) : 1;
            const togaRaw = t <= togaStart ? 0 : Math.pow(_ease((t - togaStart) / (1 - togaStart)), B.curve.togaExp);
            const dx = Math.max(0, 1 - Math.abs((t - MID_CENTER) / (MID_WIDTH/2)));
            const bell = 1 + (MID_GAIN - 1) * Math.pow(dx, B.curve.bellExp);
            const idleBoosted = clamp(idleRaw * (1 + (bell - 1) * B.curve.idleBell));
            const n1Boosted   = clamp(n1Raw * (B.curve.n1BellMode === "bell" ? bell : 1) * B.curve.n1BellMul);
            const togaBoosted = Math.pow(togaRaw, B.curve.togaPow);
            const idleFinalRaw = Math.max(idleBoosted, MIN_LAYER_FLOOR * B.curve.idleFloorMul) * B.curve.idleVolumeBoost;
            const idleFinal    = Math.min(B.curve.maxLayerGain, idleFinalRaw * B.curve.idleFinalMul);
            const TX = B.curve.togaXfade;
            const _txFrac = TX ? clamp(togaRaw) : 0;
            const _txN1Mul = TX ? (TX.n1Floor + (1 - TX.n1Floor) * Math.cos(_txFrac * Math.PI / 2)) : 1;
            const n1Final   = Math.max(n1Boosted * B.curve.n1Scale, MIN_LAYER_FLOOR * B.curve.n1FloorMul) * _txN1Mul;
            const TOGA_BOOST = B.curve.togaBoost;
            const togaFinal = Math.min(1, togaBoosted * TOGA_BOOST);
            const idleRate = 1 + (B.curve.idlePitchIntensity * Math.sqrt(Math.max(0, t * B.curve.idleRateMul))) * B.curve.idleRateTail;
            // n1RateBase = N1 playback rate at idle throttle (default 1); the rate still reaches 1 + n1RateK at full throttle
            const _n1b = (typeof B.curve.n1RateBase === 'number') ? B.curve.n1RateBase : 1;
            const n1Rate   = _n1b + (1 + B.curve.n1RateK - _n1b) * t;
            const _togaRateBase = 1 + B.curve.togaRateK * Math.pow(t, B.curve.togaRateExp);
            const togaRate = (TX ? (n1Rate + (_togaRateBase - n1Rate) * (_txFrac * _txFrac * (3 - 2 * _txFrac))) : _togaRateBase) - (B.curve.togaRateShift || 0);
            let xf = null;
            const SX = B.curve.smoothXfade;
            if (SX) {
              const s = clamp((t - SX.start) / (SX.end - SX.start));
              const p = s * s * s * (s * (s * 6 - 15) + 10);
              const tt = Math.min(t, SX.start);
              const idleHiRaw = Math.pow(_ease(clamp(1 - tt / idleCut)), B.curve.idlePower);
              const idleHi = Math.min(B.curve.maxLayerGain, Math.max(idleHiRaw, MIN_LAYER_FLOOR * B.curve.idleFloorMul) * B.curve.idleVolumeBoost * B.curve.idleFinalMul);
              const idleLo = Math.min(B.curve.maxLayerGain, MIN_LAYER_FLOOR * B.curve.idleFloorMul * B.curve.idleVolumeBoost * B.curve.idleFinalMul);
              xf = {
                idleHi, idleLo, idleW: Math.cos(p * Math.PI / 2),
                n1Hi: (SX.n1Hi != null ? SX.n1Hi : B.curve.n1Scale * B.curve.n1BellMul), n1Lo: MIN_LAYER_FLOOR * B.curve.n1FloorMul, n1W: Math.sin(p * Math.PI / 2),
                tc: SX.tc || 0.04
              };
            }
            return {
              gains: { idle: idleFinal, n1: n1Final, toga: Math.min(1, togaFinal) },
              rates: { idle: idleRate, n1: n1Rate - (B.curve.n1RateShift || 0), toga: togaRate },
              tx: TX ? { tc: TX.tc || 0.1, active: t >= (B.curve.togaStart - 0.05) } : null,
              xf
            };
          }
          function setGainSmooth(param, target, tc){
            const now = geCtx.currentTime;
            param.cancelScheduledValues(now);
            param.setTargetAtTime(target, now, tc || 0.04);
          }
if (B.toga.altVolume) {
  window['applyTogaAltitudeVolume_'+SFX] = function (alt) {
    const f = Math.max(0, Math.min(1, (alt || 0) / B.toga.altVolume.maxFt));
    return 1 - f * (1 - B.toga.altVolume.floor);
  };
}
if (B.toga.altitudeHF) {
  window['applyTogaAltitudeHF_'+SFX] = function (layer, geCtx) {
    const alt = (window.geofs?.animation?.values?.altitude) || 0;
    const maxAlt = 8000;
    const f = 1 - (alt / maxAlt);
    const altFactor = Math.max(0, Math.min(1, f));
    const minHz = 250, maxHz = 20000;
    const hz = minHz + (maxHz - minHz) * Math.pow(altFactor, 1.4);
    if (layer.togaHF) layer.togaHF.frequency.setTargetAtTime(hz, geCtx.currentTime, 0.15);
  };
}
window['buzzsawAltitudeFactor_'+SFX] = function (alt) {
    const maxAlt = B.buzzsaw.altMaxFt;
    const f = 1 - (alt / maxAlt);
    return Math.max(0, Math.min(1, f));
};
window['applyBuzzsawAltitudeAttenuation_'+SFX] = function (buzz, amt, geCtx) {
    const alt = geofs.animation.values.altitude || 0;
    const altFactor = window['buzzsawAltitudeFactor_'+SFX](alt);
    const buzzGain = amt * Math.pow(altFactor, B.buzzsaw.altExp) * B.buzzsaw.altScale;
    buzz.gainNode.gain.setTargetAtTime(buzzGain, geCtx.currentTime, 0.08);
};
          window[NP+'_applyRawThrottle'] = function(raw){
    const t = Math.max(0, Math.min(1, Number(raw) || 0));
    const targets = computeTargets(t);
 const view = window[IP+'_viewType'] || "exterior";
    let wing2Factor = 1.0;
    if      (view === "wing2")      wing2Factor = B.mix.wing2EngineAtten;
    else if (view === "wingEngine") wing2Factor = B.mix.wingEngineAtten;
    ['idle','n1','toga','buzzsaw'].forEach(k=>{
        const layer = window[NP+'_layers']?.[k];
        if (!layer) return;
if (k === "buzzsaw") {
    const buzz = window[NP+'_layers']?.buzzsaw;
    if (!buzz) return;
    const start = B.buzzsaw.throttleStart;
    const end   = B.buzzsaw.throttleEnd;
    let amt = 0;
    if (t > start) {
        amt = (t - start) / (end - start);
        amt = Math.pow(Math.min(1, Math.max(0, amt)), 1.4);
    }
    const pitchAmt = amt;
    if      (view === "wingEngine") amt *= B.buzzsaw.wingEngineBoost;
    else if (view === "wing2")      amt *= B.buzzsaw.wing2Atten * (B.mix.wing2EngineBoost || 1);
    else if (view === "cockpit")    amt *= B.buzzsaw.cockpitAtten * (B.mix.cockpitEngineAtten || 1);
    window['applyBuzzsawAltitudeAttenuation_'+SFX](buzz, amt * B.mix.engineLayerAtten * (B.mix.engineLayerFinalMul || 1) * startupXfadeLayerMul(), geCtx);
    const proximityPitch = window[IP+'_layerProxPitch'] ? window[IP+'_layerProxPitch']('buzz') : (window[IP+'_proximityPitchMult'] || 1.0);
    const rate = (B.buzzsaw.rateBase + pitchAmt * B.buzzsaw.rateSpan) * proximityPitch;
    if (buzz.src?.playbackRate) {
        buzz.src.playbackRate.setTargetAtTime(rate, geCtx.currentTime, 0.05);
    }
    return;
}
    const _calcG = (_base) => {
    let g = _base * (window[IP+'_master_boost'] || B.mix.masterBoost);
    if (k === "toga") {
      g *= B.mix.togaGain;
      if (B.toga.altVolume) {
        const _alt = (window.geofs?.animation?.values?.altitude) || 0;
        g *= window['applyTogaAltitudeVolume_'+SFX](_alt);
      }
      if (view === "cockpit") g *= B.toga.cockpitMult;
    }
    if (k === "idle") g *= (B.mix.idleGain || 1);
    if (k === "n1")   g *= (B.mix.n1Gain || 1);
    if (k === "idle" && view === "wing2") g *= B.mix.idleWing2Boost;
    g *= wing2Factor;
    g *= B.mix.engineLayerAtten;
    const _w2Boost = (view === "wing2") ? (B.mix.wing2EngineBoost || 1) : (view === "wingEngine") ? (B.mix.wingEngineLayerBoost || 1) : 1;
    g *= _w2Boost;
    const _ckBoost = (view === "cockpit" && (k === "n1" || k === "toga")) ? (B.mix.cockpitN1TogaBoost || 1) * (k === "n1" ? (B.mix.cockpitN1Boost || 1) : 1) : 1;
    g *= _ckBoost;
    const _togaCapMul = (k === "toga") ? (B.mix.togaCapMul || 1) : (k === "n1") ? (B.mix.n1CapMul || 1) : 1;
    g = Math.max(0, Math.min(1.3 * _w2Boost * _ckBoost * _togaCapMul, g));
    if (k === "toga") g *= B.mix.togaPeakMul || 1; // per-aircraft TOGA trim, applied after the cap
    g *= (B.mix.engineLayerFinalMul || 1);
    if (view === "cockpit") g *= (B.mix.cockpitEngineAtten || 1);
    g *= startupXfadeLayerMul();
    return g;
    };
    let g, _tc;
    if (targets.xf && k === "idle") {
      const lo = _calcG(targets.xf.idleLo), hi = _calcG(targets.xf.idleHi);
      g = lo + (hi - lo) * targets.xf.idleW; _tc = targets.xf.tc;
    } else if (targets.xf && k === "n1") {
      const lo = _calcG(targets.xf.n1Lo), hi = _calcG(targets.xf.n1Hi);
      g = lo + (hi - lo) * targets.xf.n1W; _tc = targets.xf.tc;
    } else {
      g = _calcG(targets.gains[k]);
      if (targets.tx && targets.tx.active && (k === "n1" || k === "toga")) _tc = targets.tx.tc;
    }
    const _zoneTc = (startupXfadeLayerMul() < 1) ? 0 : _xfadeZoneTc(t);
    if (_zoneTc > 0) _tc = Math.max(_tc || 0.04, _zoneTc);
    if (B.hybrid) g *= _GE_a330xEng.layerMul;
    setGainSmooth(layer.gainNode.gain, g, _tc);
if (layer.src?.playbackRate) {
    const proximityPitch = window[IP+'_layerProxPitch'] ? window[IP+'_layerProxPitch'](k) : (window[IP+'_proximityPitchMult'] || 1.0);
    const _rateTc = Math.max((targets.tx && targets.tx.active && (k === "n1" || k === "toga")) ? targets.tx.tc : 0.04, _zoneTc);
    layer.src.playbackRate.setTargetAtTime(targets.rates[k] * proximityPitch, geCtx.currentTime, _rateTc);
}
});
          };
          // Reverse thrust: per-view roar, rattle, door swell and low-speed chugging
          (function setupReverseRush(){
            const clamp01 = v => Math.max(0, Math.min(1, v));
            // level, high-pass, low-pass, engine duck, rattle, clunk
            const MIX = {
              cockpit:  { level: 0.9, hp: 40,  lp: 420,  duck: 0.35, rattle: 0.9, clunk: 0.25, wobble: 1 },
              wing:     { level: 0.82, hp: 60, lp: 800, duck: 0.35, rattle: 0,   clunk: 0.35, wobble: 0, cut: 650 },
              exterior: { level: 0.65, hp: 160, lp: 3800, duck: 0.3, rattle: 0,  clunk: 0.2, wobble: 0 }
            };
            let fx = null, door = 0, last = performance.now(), lo = Infinity, hi = 0, lastWarn = 0;
            const tag = n => { n._GE90_TAG = true; return n; };
            const gain = v => { const g = tag(geCtx.createGain()); g.gain.value = v; return g; };
            const filt = (type, hz) => { const f = tag(geCtx.createBiquadFilter()); f.type = type; f.frequency.value = hz; return f; };
            function noiseBuf(){
              const buf = geCtx.createBuffer(1, geCtx.sampleRate * 4, geCtx.sampleRate);
              const d = buf.getChannelData(0);
              let b = 0;
              for (let i = 0; i < d.length; i++) {
                const w = Math.random() * 2 - 1;
                b = 0.97 * b + 0.17 * w;            // body
                d[i] = 0.3 * b + 0.22 * w;          // plus edge
              }
              return buf;
            }
            function viewType(){
              const s = String(window.geofs?.camera?.currentModeName || '').toLowerCase();
              const V = B.views || {};
              if ([...(V.cockpit || []), 'pilot'].some(k => s.includes(k))) return 'cockpit';
              if (['wing', 'cabin', 'business', 'passenger', 'economy', 'first class', ...(V.engine || [])].some(k => s.includes(k))) return 'wing';
              return 'exterior';
            }
            // quieter behind the aircraft, loudest abeam, fades with camera distance
            function directivity(){
              try {
                const c = window.geofs.api.viewer.camera.positionCartographic;
                const a = window.geofs.aircraft.instance.llaLocation;
                const n = (c.latitude * 180 / Math.PI - a[0]) * 111320;
                const e = (c.longitude * 180 / Math.PI - a[1]) * 111320 * Math.cos(a[0] * Math.PI / 180);
                const rel = Math.atan2(e, n) - window.geofs.animation.values.heading360 * Math.PI / 180;
                const shape = 0.35 + 0.65 * Math.abs(Math.sin(rel)) + 0.5 * Math.max(0, Math.cos(rel)) ** 2;
                const out = Math.min(1, shape) / (1 + Math.hypot(n, e) / 250);
                return isFinite(out) ? out : 1;
              } catch(e){ return 1; }
            }
            function build(){
              const out = gain(1), cab = filt('lowpass', 20000);
              out.connect(cab); cab.connect(master);
              const srcs = [];
              const loop = (buffer, rate, dest) => {
                const s = tag(geCtx.createBufferSource());
                s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
                s.connect(dest); s.start(0, Math.random() * (buffer.duration || 0));
                srcs.push(s);
                return s;
              };
              const lfo = (hz, depth, target) => {
                const o = tag(geCtx.createOscillator()), amp = gain(depth);
                o.frequency.value = hz; o.connect(amp); amp.connect(target); o.start();
                srcs.push(o);
                return amp;
              };
              const hp = filt('highpass', 120), lp = filt('lowpass', 1000), gust = gain(1), roar = gain(0);
              hp.connect(lp); lp.connect(gust); gust.connect(roar); roar.connect(out);
              const noise = noiseBuf();
              const pitched = [[loop(noise, 1, hp), 1]];
              const layers = window[NP+'_layers'];
              [['toga', 1.2], ['n1', 0.8]].forEach(([k, rate]) => {
                const buffer = layers?.[k]?.src?.buffer;
                if (!buffer) return;
                [1].forEach(detune => {
                  const mix = gain(0.2); mix.connect(hp);
                  pitched.push([loop(buffer, rate * detune, mix), rate * detune]);
                });
              });
              const gusts = [[lfo(2.3, 0, gust.gain), 0.12], [lfo(5.7, 0, gust.gain), 0.08]];
              const chug = lfo(8, 0, gust.gain);
              // airframe rattle: low noise shaken at 17 Hz
              const band = filt('bandpass', 130), shake = gain(0.6), rattle = gain(0);
              loop(noise, 0.6, band); band.connect(shake); shake.connect(rattle); rattle.connect(out);
              lfo(17, 0.6, shake.gain);
              return { out, cab, hp, lp, roar, rattle, chug, gusts, pitched, noise, srcs, quietSince: null };
            }
            // blocker doors locking open
            function clunk(vol){
              const t = geCtx.currentTime;
              const o = tag(geCtx.createOscillator()), g = gain(0);
              o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
              g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
              o.connect(g); g.connect(fx.cab); o.start(t); o.stop(t + 0.32);
              const s = tag(geCtx.createBufferSource()), f = filt('bandpass', 900), ng = gain(0);
              s.buffer = fx.noise;
              ng.gain.setValueAtTime(vol, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
              s.connect(f); f.connect(ng); ng.connect(fx.cab); s.start(t); s.stop(t + 0.1);
            }
            let clunked = false;
            console.log('[GEMOD] reverse effect loaded (view mix v7)');
            setInterval(() => {
              try {
                const t = performance.now(), dt = Math.min((t - last) / 1000, 0.2);
                last = t;
                const inst = window.geofs?.aircraft?.instance;
                const v = window.geofs?.animation?.values;
                if (!v || window.geofs?.isPaused?.()) { if (fx) fx.out.gain.setTargetAtTime(0, geCtx.currentTime, 0.05); return; }
                const live = window[IP+'_active'] && !window[IP+'_engineOff'];
                const rpm = Number(inst?.engine?.rpm ?? v.rpm);
                if (live && rpm > 0) { lo = Math.min(lo, rpm); hi = Math.max(hi, rpm); }
                const on = live && inst?.groundContact && v.throttle < -0.05;
                // reverser doors take about 1.8 s to open and 1.5 s to stow
                door = clamp01(door + (on ? dt / 1.8 : -dt / 1.5));
                if (!fx) { if (door <= 0) return; fx = build(); console.log('[GEMOD] reverse rush started'); }
                const view = viewType(), m = MIX[view], now = geCtx.currentTime;
                if (on && door >= 1 && !clunked) { clunk(m.clunk); clunked = true; }
                if (door <= 0) clunked = false;
                const spool = hi - lo > 200 ? clamp01((rpm - lo) / (hi - lo)) : clamp01(-v.throttle);
                const kts = v.kias || 0;
                const speed = 0.4 + 0.6 * clamp01((kts - 20) / 60); // still audible when stopped
                const amt = door * (0.35 + 0.65 * spool) * speed;
                const dir = view === 'exterior' ? directivity() : 1;
                fx.out.gain.setTargetAtTime(1, now, 0.05);
                // every cabin view gets a fixed low-pass, or the cabin's own cutoff if that is lower
                const cabinHz = window[IP+'_chainLpf']?.frequency.value;
                fx.cab.frequency.setTargetAtTime(m.cut ? Math.min(m.cut, cabinHz || m.cut) : 20000, now, 0.15);
                fx.roar.gain.setTargetAtTime(m.level * amt * dir, now, 0.35);
                fx.rattle.gain.setTargetAtTime(m.rattle * amt, now, 0.12);
                fx.hp.frequency.setTargetAtTime(m.hp, now, 0.15);
                fx.lp.frequency.setTargetAtTime(m.lp * (0.55 + 0.45 * spool), now, 0.15);
                fx.chug.gain.setTargetAtTime(m.wobble * 0.45 * clamp01((60 - kts) / 25), now, 0.3);
                fx.gusts.forEach(([g, depth]) => g.gain.setTargetAtTime(m.wobble * depth, now, 0.2));
                fx.pitched.forEach(([s, base]) => s.playbackRate.setTargetAtTime(base * (0.85 + 0.25 * spool), now, 0.6));
                window[IP+'_reverseDuck']?.gain.setTargetAtTime(1 - m.duck * door * speed, now, 0.3);
                if (door > 0) { fx.quietSince = null; return; }
                if (fx.quietSince === null) fx.quietSince = now;
                else if (now - fx.quietSince > 1) {
                  fx.srcs.forEach(x => { x.stop(); x.disconnect(); });
                  fx.out.disconnect(); fx = null;
                }
              } catch(e){ if (Date.now() - lastWarn > 2000) { lastWarn = Date.now(); console.warn('[GEMOD] reverse rush failed', e); } }
            }, 80);
          })();
          if (B.hybrid) {
            const _E = _GE_a330xEng;
            setTimeout(() => {
              try {
                Promise.all([fetchDecode(resolveStartupExt()), fetchDecode(B.assets.startupInt)]).then(([a, b]) => {
                  const d = Math.max(startupAudibleEndSec(a) || a.duration || 0, startupAudibleEndSec(b) || b.duration || 0);
                  if (d > 3) _E.startMs = Math.min(60000, d * 1000);
                }).catch(() => {});
              } catch(e){}
            }, 3000);
            setInterval(() => {
              try {
                if (!window._GE_hybridActive()) { _E.seeded = false; _E.evq.length = 0; _E.layerMul = 1; return; }
                _GE_a330xEngUpdate();
                while (_E.evq.length) {
                  const ev = _E.evq.shift();
                  if (ev.type === 'start' && ev.others) playStartupDual({ oneShot: true });
                  if (ev.type === 'stop' && ev.others && B.assets.shutdown) {
                    const _sv = window[IP+'_viewType'] || "exterior";
                    let _sm = 1;
                    if (_sv !== "exterior") _sm *= (B.mix.shutdownIntMul || 1); else _sm *= (B.mix.shutdownExtMul || 1);
                    if (_sv === "wing2") _sm *= (B.mix.shutdownWing2Mul || 1);
                    playOneShot(B.assets.shutdown, (B.mix.shutdownVol || 0.20) * _sm, (B.mix.shutdownFadeSec != null) ? B.mix.shutdownFadeSec : 0.5);
                  }
                }
                if (geCtx.state === 'suspended' && !_GE_a330xPausedNow() && window[IP+'_active'] &&
                    !window[IP+'_userPaused'] && !window[IP+'_userMuted']) { try { geCtx.resume(); } catch(e){} }
              } catch(e){}
            }, 100);
          }
          window[NP+'_enableRpmBind'] = function(){
            try {
              let rawEngine = window.geofs?.aircraft?.instance?.engine;
              // aircraft still loading: try again instead of giving up
              if (!rawEngine) { setTimeout(()=>window[NP+'_enableRpmBind'](), 500); return; }
              let engine = _GE_hybridEngine(B, rawEngine);
              if (window['_ge90_hardwire_poll_'+SFX])
                clearInterval(window['_ge90_hardwire_poll_'+SFX]);
     const initialRpm = Number(engine.rpm) || 0;
              window[IP+'_lastRpm'] = initialRpm;
              window[IP+'_lastEngineOn'] = !!engine.on;
              window[IP+'_engineOff'] = !engine.on || initialRpm <= B.engine.rpmShutdown;
              window[IP+'_engineOffPlayed'] = window[IP+'_engineOff'];
              window[IP+'_spawnTime'] = performance.now();
              try { if (B.assets.shutdown) fetchDecodeCached(B.assets.shutdown).catch(()=>{}); } catch(e){}
             _engineStateArmed = false;
              _engineStateArmTicks = 0;
   window[IP+'_stallTicks'] = 0;
              window[IP+'_lastValidRpm'] = 0;
              window[IP+'_rpmHistory'] = [];
              window[IP+'_lastEngineOn'] = !!engine.on;
             window[IP+'_startupPlaying'] = false;
              window[IP+'_startupXfadeAt'] = null;
              window[IP+'_startupBeganAt'] = null;
              window[IP+'_startupKilled'] = false;
              startTime = performance.now();
              window['_ge90_hardwire_poll_'+SFX] = setInterval(()=>{
                try {
               // GeoFS can replace the engine object while the aircraft finishes loading
               const liveEngine = window.geofs?.aircraft?.instance?.engine;
               if (liveEngine && liveEngine !== rawEngine) {
                 rawEngine = liveEngine;
                 engine = _GE_hybridEngine(B, liveEngine);
                 _engineStateArmed = false; _engineStateArmTicks = 0;
               }
               if (B.hybrid && window._GE_a330xFrozen()) return;
               const raw = Number(engine.rpm);
                  if (!isFinite(raw)) return;
                  if (!_engineStateArmed) {
                      _engineStateArmTicks++;
                      if (_engineStateArmTicks >= ENGINE_ARM_TICKS) {
                          _engineStateArmed = true;
                      } else {
                          window[IP+'_lastRpm'] = Math.max(0, raw);
                          window[IP+'_engineOff'] = window[IP+'_lastRpm'] <= B.engine.rpmShutdown;
                          return;
                      }
                  }
                  if (!window[IP+'_stallTicks']) window[IP+'_stallTicks'] = 0;
                  if (!window[IP+'_rpmHistory']) window[IP+'_rpmHistory'] = [];
                  window[IP+'_rpmHistory'].push(raw);
                  if (window[IP+'_rpmHistory'].length > 4) {
                      window[IP+'_rpmHistory'].shift();
                  }
                  if (raw > B.engine.rpmShutdown) {
                      window[IP+'_stallTicks'] = 0;
                  } else if (!window[IP+'_engineOff']) {
                      window[IP+'_stallTicks']++;
                      const history = window[IP+'_rpmHistory'];
                      const prevRpm = history.length >= 2
                          ? history[history.length - 2]
                          : (window[IP+'_lastRpm'] || 0);
                      const wasHealthy = prevRpm > B.engine.rpmShutdown;
                      const isNearZero = raw <= 50;
                      const isSnapDrop = wasHealthy && isNearZero;
                      if (isSnapDrop && window[IP+'_stallTicks'] <= 4) {
                          window[IP+'_lastRpm'] = 0;
                          return;
                      }
                  }
                  const rpm = Math.max(0, raw);
                  const wasOff = window[IP+'_engineOff'];
                  const timeSinceSpawn = performance.now() - window[IP+'_spawnTime'];
                  const spawnProtectionActive = timeSinceSpawn < B.engine.spawnProtectionMs;
                  let altitudeProtectionActive = false;
                  try {
                    let altitude = window.geofs?.animation?.values?.haglFeet;
                    if (typeof altitude !== 'number' || !isFinite(altitude)) altitude = window.geofs?.aircraft?.instance?.altitude || 0;
                    altitudeProtectionActive = altitude > B.engine.altitudeProtectionFt;
                  } catch(e) {
                  }
               const engineOnNow = !!engine.on;
                  const nowOff = !engineOnNow;
                  const nowOn  = engineOnNow;
                  if (wasOff && nowOn && window[IP+'_lastEngineOn'] === false &&
                      window[IP+'_lastRpm'] < _GE_rpmMinNow() && !_GE_apuAllowsEngineStart()) {
                    const _apuInst = window.geofs?.aircraft?.instance;
                    try { if (typeof _apuInst?.stopEngine === 'function') _apuInst.stopEngine(); } catch(e){}
                    try { engine.on = false; } catch(e){}
                    _GE_apuInterlockNotice();
                    window[IP+'_engineOff'] = true;
                    window[IP+'_lastRpm'] = rpm;
                    window[IP+'_lastEngineOn'] = false;
                    return;
                  }
                  if (window[IP+'_startupSrc'] && rpm >= _GE_rpmMinNow()) {
                    beginStartupCrossfade();
                  }
                if (wasOff && nowOn && window[IP+'_lastRpm'] < _GE_rpmMinNow()) {
                    window[IP+'_startupXfadeAt'] = null;
                    window[IP+'_startupBeganAt'] = null;
                    window[IP+'_startupPlaying'] = true;
                    playStartupDual();
                    window[IP+'_engineOffPlayed'] = false;
                    window[IP+'_engineOff'] = false;
                    window[IP+'_lastRpm'] = rpm;
                    ['idle','n1','toga','buzzsaw'].forEach(k=>{
                      const layer = window[NP+'_layers']?.[k];
                      if (!layer) return;
                      try {
                        layer.gainNode.gain.cancelScheduledValues(geCtx.currentTime);
                        layer.gainNode.gain.setValueAtTime(0, geCtx.currentTime);
                        layer.gainNode.gain.setTargetAtTime(0.001, geCtx.currentTime, 0.25);
                      } catch(e){}
                    });
                  }
                else if (!wasOff &&
                           nowOff &&
                           window[IP+'_lastEngineOn'] === true &&
                           !spawnProtectionActive &&
                           !altitudeProtectionActive) {
                    if (!window[IP+'_engineOffPlayed']) {
                      const altitude = window.geofs?.aircraft?.instance?.altitude || 0;
                      { const _sv = (typeof getViewType === "function") ? getViewType() : (window[IP+'_viewType'] || "exterior"); let _sm = 1; if (_sv !== "exterior") _sm *= (B.mix.shutdownIntMul || 1); else _sm *= (B.mix.shutdownExtMul || 1); if (_sv === "wing2") _sm *= (B.mix.shutdownWing2Mul || 1); playOneShot(B.assets.shutdown, (B.mix.shutdownVol || 0.20) * _sm, (B.mix.shutdownFadeSec != null) ? B.mix.shutdownFadeSec : 0.5); }
                      window[IP+'_engineOffPlayed'] = true;
                    }
                    ['idle','n1','toga','buzzsaw'].forEach(k=>{
                      const layer = window[NP+'_layers']?.[k];
                      if (layer)
                        layer.gainNode.gain.setTargetAtTime(0, geCtx.currentTime, 0.25);
                    });
                    window[IP+'_engineOff'] = true;
                    window[IP+'_lastRpm'] = rpm;
                    if (window[IP+'_startupSrc']) {
                      try { window[IP+'_startupSrc'].stop(); } catch(e){}
                      window[IP+'_startupSrc'] = null;
                    }
                    return;
                  }
                  window[IP+'_engineOff'] = nowOff;
                  window[IP+'_lastRpm'] = rpm;
                  window[IP+'_lastEngineOn'] = engineOnNow;
                  if (engineOnNow) window[IP+'_engineOffPlayed'] = false;
                  if (nowOff) {
                    ['idle','n1','toga','buzzsaw'].forEach(k=>{
                      const layer = window[NP+'_layers']?.[k];
                      if (layer)
                        layer.gainNode.gain.setTargetAtTime(0, geCtx.currentTime, 0.25);
                    });
                 } else {
    if (window[IP+'_startupIntSrc'] && rpm >= _GE_rpmMinNow()) {
        beginStartupCrossfade();
    }
    // a skipped or failed startup sound must not hold the engine layers at zero
    if (window[IP+'_startupPlaying'] && !window[IP+'_startupSrc'] && !window[IP+'_startupIntSrc']) {
        window[IP+'_startupStuckAt'] = window[IP+'_startupStuckAt'] || performance.now();
        if (performance.now() - window[IP+'_startupStuckAt'] > 6000) window[IP+'_startupPlaying'] = false;
    } else window[IP+'_startupStuckAt'] = 0;
    if (window[IP+'_startupPlaying']) {
        ['idle','n1','toga','buzzsaw'].forEach(k => {
            const layer = window[NP+'_layers']?.[k];
            if (layer) layer.gainNode.gain.setTargetAtTime(0, geCtx.currentTime, 0.1);
        });
        return;
    }
if (!window[IP+'_startupKilled'] && window[IP+'_startupXfadeAt'] == null) {
    try {
        if (window[IP+'_startupSrc']) {
            try { window[IP+'_startupSrc'].stop(); } catch(e){}
            window[IP+'_startupSrc'] = null;
        }
        if (window[IP+'_startupIntSrc']) {
            try { window[IP+'_startupIntSrc'].stop(); } catch(e){}
            window[IP+'_startupIntSrc'] = null;
        }
    } catch(e){}
    window[IP+'_startupKilled'] = true;
}
                const norm = Math.max(0, Math.min(1, (rpm - _GE_rpmMinNow()) / (9200 - _GE_rpmMinNow())));
                    window[NP+'_applyRawThrottle'](norm);
                  }
                } catch(e){}
              }, 60);
            } catch(e){
              console.warn('[GE90] enableRpmBind failed', e);
            }
          };
          Promise.all([
            createLayer('idle'),
            createLayer('n1'),
            createLayer('toga'),
            createBuzzsawLayer()
          ]).then(()=>{
            window.dispatchEvent(new CustomEvent('GE90:ready'));
            try { window[NP+'_ensureLayerSet'](); } catch(e){}
            setTimeout(()=>window[NP+'_enableRpmBind'](), 1200);
          }).catch(e => {
            console.warn('[GE90] start failed', e);
          });
        } catch(e){
          console.warn('[GE90] start failed', e);
        }
      };
      window._GEPacks = window._GEPacks || {};
      window._GEPacks[CODE] = false;
      function muteNativeAudio(){
        try { window._GE_silenceNative(); } catch(e){}
      }
      function unmuteNativeAudio(){
        try { window._GE_restoreNative(); } catch(e){}
      }
      if (!window._GEArbiterInstalled) {
        window._GEArbiterInstalled = true;
        window._GEArbiterLastActive = null;
        setInterval(() => {
          try {
            const anyActive = _GE_nonHybridActive();
            if (anyActive) {
              window._GE_silenceNative();
              window._GE_syncMuteButton();
              window._GEArbiterLastActive = true;
            } else if (window._GEArbiterLastActive !== false) {
              window._GE_restoreNative();
              window._GEArbiterLastActive = false;
            }
          } catch(e){}
        }, 150);
      }
      function watchAircraftId(){
        let lastId = undefined;
        let lastGate = undefined;
        const evaluate = () => {
          try {
            const inst = window.geofs?.aircraft?.instance;
            const idRaw = inst?.id;
            if (idRaw === undefined || idRaw === null) return;
            const id = String(idRaw);
            const idMatch = B.ids.includes(id);
            const gateOk = (idMatch && typeof B.gate === 'function') ? !!B.gate() : true;
            if (id === lastId && gateOk === lastGate) return;
            lastId = id; lastGate = gateOk;
            const matches = idMatch && gateOk;
            if (matches) {
              window[IP+'_active'] = true;
              window._GEPacks[CODE] = true;
              if (!B.hybrid) muteNativeAudio();
              if (!window[IP+'_started']) {
                window[IP+'_started'] = true;
                if (document.readyState === 'loading') {
                  document.addEventListener('DOMContentLoaded', start);
                } else {
                  start();
                }
              } else {
                if (!window[IP+'_userPaused']) { try { window[IP+'_audioCtx']?.resume(); } catch(e){} }
                try { window[NP+'_ensureLayerSet']?.(); } catch(e){}
              }
            } else {
              window[IP+'_active'] = false;
              window._GEPacks[CODE] = false;
              unmuteNativeAudio();
              try {
                const geCtx = window[IP+'_audioCtx'];
                const m = window[IP+'_master'];
                if (geCtx && m) {
                  m.gain.cancelScheduledValues(geCtx.currentTime);
                  m.gain.setValueAtTime(0, geCtx.currentTime);
                }
              } catch(e){}
              try { window[IP+'_audioCtx']?.suspend(); } catch(e){}
            }
          } catch(e){}
        };
        let ticks = 0;
        const fastPoll = setInterval(() => {
          evaluate();
          ticks++;
          if (ticks > 100) {
            clearInterval(fastPoll);
            setInterval(evaluate, 200);
          }
        }, 100);
      }
      watchAircraftId();
    } catch(e){
      console.warn('[GE90] initGE90 failed', e);
    }
  })();
  (function setupPageContext(){
    function ready(cb){
      if (window[NP+'_layers'] && window[IP+'_audioCtx'] && window[IP+'_master']) return cb();
      const onReady = () => {
        if (!(window[NP+'_layers'] && window[IP+'_audioCtx'] && window[IP+'_master'])) return;
        window.removeEventListener('GE90:ready', onReady); clearInterval(poll); cb();
      };
      window.addEventListener('GE90:ready', onReady);
      const poll = setInterval(()=>{
        if (window[NP+'_layers'] && window[IP+'_audioCtx'] && window[IP+'_master']){
          clearInterval(poll);
          window.removeEventListener('GE90:ready', onReady);
          cb();
        }
      }, 200);
    }
    ready(() => {
      try {
        const ctx = window[IP+'_audioCtx'];
        const master = window[IP+'_master'];
   function getViewType(){
  try {
    const cam = window.geofs?.camera;
    if (!cam) return "exterior";
    let s = cam.currentModeName || cam.currentView || cam.currentDefinition?.name || cam.mode || "";
    s = String(s).toLowerCase();
    if (!s) return "exterior";
    if (String(window.geofs?.aircraft?.instance?.id) === '6098' && /business/.test(s)) return 'wingEngine';
    if (/iae|v2500/.test(s)) return 'wingEngine';
    const V = B.views || {};
    const cockpitAliases = [
      ...(Array.isArray(V.cockpit) ? V.cockpit : []),
      "2d cockpit", "pilot", "interior"
    ];
    if (cockpitAliases.some(k => s.includes(k))) return "cockpit";
    if (V.hasWingEngine &&
        V.side.some(k => s.includes(k)) &&
        V.engine.some(k => s.includes(k))) return "wingEngine";
    if (V.wing2.some(k => s.includes(k))) return "wing2";
    return "exterior";
  } catch(e){
    return "exterior";
  }
}
        if (!window[IP+'_loudness_nodes']){
          try {
            const PRE_GAIN = Math.pow(10, B.mix.preGainDb/20);
            const pre = ctx.createGain();
            pre.gain.setValueAtTime(PRE_GAIN, ctx.currentTime);
            pre._GE90_TAG = true;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.setValueAtTime(B.mix.compThresholdDb, ctx.currentTime);
            comp.ratio.setValueAtTime(B.mix.compRatio, ctx.currentTime);
            comp.attack.setValueAtTime(B.mix.compAttack != null ? B.mix.compAttack : 0.008, ctx.currentTime);
            comp.release.setValueAtTime(B.mix.compRelease != null ? B.mix.compRelease : 0.30, ctx.currentTime);
            comp._GE90_TAG = true;
            master.disconnect();
            window[IP+'_loudness_nodes'] = { pre, comp };
          } catch(e){
            console.warn('[GE90] loudness node insert failed', e);
          }
        }
        const { pre, comp } = window[IP+'_loudness_nodes'];
        if (!window[IP+'_interior_nodes']){
          try {
            const extGain = ctx.createGain();
            extGain.gain.setValueAtTime(1, ctx.currentTime);
            extGain._GE90_TAG = true;
            const intGain = ctx.createGain();
            intGain.gain.setValueAtTime(0, ctx.currentTime);
            intGain._GE90_TAG = true;
            const intLPF = ctx.createBiquadFilter();
            intLPF.type = "lowpass";
            intLPF.frequency.setValueAtTime(4000, ctx.currentTime);
            intLPF._GE90_TAG = true;
            const intEQ = ctx.createBiquadFilter();
            intEQ.type = "peaking";
            intEQ.frequency.setValueAtTime(450, ctx.currentTime);
            intEQ.gain.setValueAtTime(3.0, ctx.currentTime);
            intEQ.Q.setValueAtTime(1.5, ctx.currentTime);
            intEQ._GE90_TAG = true;
            const intLowShelf = ctx.createBiquadFilter();
            intLowShelf.type = "lowshelf";
            intLowShelf.frequency.setValueAtTime(180, ctx.currentTime);
            intLowShelf.gain.setValueAtTime(5.0, ctx.currentTime);
            intLowShelf._GE90_TAG = true;
            const intHighShelf = ctx.createBiquadFilter();
            intHighShelf.type = "highshelf";
            intHighShelf.frequency.setValueAtTime(2500, ctx.currentTime);
            intHighShelf.gain.setValueAtTime(-0.5, ctx.currentTime);
            intHighShelf._GE90_TAG = true;
            const intComp = ctx.createDynamicsCompressor();
              intComp.threshold.setValueAtTime(B.mix.compThresholdDb, ctx.currentTime);
              intComp.ratio.setValueAtTime(B.mix.compRatio, ctx.currentTime);
              intComp.attack.setValueAtTime(B.mix.intCompAttack != null ? B.mix.intCompAttack : 0.003, ctx.currentTime);
              intComp.release.setValueAtTime(B.mix.intCompRelease != null ? B.mix.intCompRelease : 0.12, ctx.currentTime);
            intComp._GE90_TAG = true;
            const intSmooth = ctx.createGain();
            intSmooth.gain.setValueAtTime(1, ctx.currentTime);
            intSmooth._GE90_TAG = true;
            const intVibe = ctx.createGain();
            intVibe.gain.setValueAtTime(1, ctx.currentTime);
            intVibe._GE90_TAG = true;
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.setValueAtTime(B.mix.wing2VibeRate, ctx.currentTime);
            lfoGain.gain.setValueAtTime(B.mix.wing2VibeDepth, ctx.currentTime);
            lfo.connect(lfoGain);
            lfoGain.connect(intVibe.gain);
            lfo.start();
            master.connect(extGain);
            master.connect(intGain);
            intGain.connect(intLPF);
            intLPF.connect(intEQ);
            intEQ.connect(intLowShelf);
            intLowShelf.connect(intHighShelf);
            intHighShelf.connect(intComp);
            intComp.connect(intVibe);
            intVibe.connect(intSmooth);
            intSmooth.connect(pre);
            extGain.connect(pre);
window[IP+'_finalMaster'] = ctx.createGain();
window[IP+'_finalMaster'].gain.value = 1.0;
pre.connect(comp);
comp.connect(window[IP+'_finalMaster']);
const _packLimiter = ctx.createDynamicsCompressor();
_packLimiter.threshold.value = (B.mix.limiterThresholdDb != null) ? B.mix.limiterThresholdDb : -1.0;
_packLimiter.knee.value      = (B.mix.limiterKnee        != null) ? B.mix.limiterKnee        :  0.0;
_packLimiter.ratio.value     = (B.mix.limiterRatio       != null) ? B.mix.limiterRatio       : 20.0;
_packLimiter.attack.value    = (B.mix.limiterAttack      != null) ? B.mix.limiterAttack      : 0.001;
_packLimiter.release.value   = (B.mix.limiterRelease     != null) ? B.mix.limiterRelease     : 0.1;
_packLimiter._GE90_TAG       = true;
window[IP+'_limiter']          = _packLimiter;
window[IP+'_finalMaster'].connect(_packLimiter);
_packLimiter.connect(ctx.destination);
            window[IP+'_interior_nodes'] = {
              extGain, intGain, intLPF, intEQ, intLowShelf, intHighShelf,
              intComp, intSmooth, intVibe, lfo, lfoGain
            };
let _lastGearTarget = null;
setInterval(() => {
    try {
        const target = window.geofs?.animation?.values?.gearTarget;
        if (target == null) return;
        if (_lastGearTarget === null) {
            _lastGearTarget = target;
            return;
        }
        if (target !== _lastGearTarget) {
            _lastGearTarget = target;
            const view = (typeof getViewType === "function")
                ? getViewType()
                : (window[IP+'_viewType'] || "exterior");
if (view === "cockpit" || view === "jumpseat" || view === "wing2") {
    if (window[NP+'_playGearClick']) {
        window[NP+'_playGearClick']();
    }
}
        }
    } catch(e){}
}, 120);
          } catch(e){
            console.warn("[GE90] interior chain failed", e);
          }
        }
        (function setupAirportAmbience(){
          const AIRPORT_AMBIENCE_JSON_URL  = "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/large_airports.json";
          const AIRPORT_AMBIENCE_SOUND_URL = "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/AirportAmbience.wav";
          const AA_DEFAULTS = {
            enabled: true, jsonUrl: AIRPORT_AMBIENCE_JSON_URL, soundUrl: AIRPORT_AMBIENCE_SOUND_URL,
            maxVolume: 1.6,
            verticalFullFt: 1500, verticalZeroFt: 4000,
            gainTc: 0.8, hpfHz: 100, lpfHz: 9000, pollMs: 250, loopFadeSec: 2.0,
            trackCamera: true,
          };
          const AA = Object.assign({}, AA_DEFAULTS, B.airportAmbience || {});
          if (AA.enabled === false || !AA.soundUrl) return;
          if (window._GE_airportAmbienceOn === undefined) {
            let sv = null; try { sv = localStorage.getItem('GE90_airportAmbienceOn'); } catch(e){}
            window._GE_airportAmbienceOn = (sv === null) ? true : (sv === 'true');
          }
          const clamp01 = (x) => Math.max(0, Math.min(1, x));
          function ecefToLla(x, y, z){
            const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), b = a * (1 - f), ep2 = (a * a - b * b) / (b * b);
            const p = Math.hypot(x, y), th = Math.atan2(z * a, p * b);
            const lat = Math.atan2(z + ep2 * b * Math.pow(Math.sin(th), 3), p - e2 * a * Math.pow(Math.cos(th), 3));
            const N = a / Math.sqrt(1 - e2 * Math.sin(lat) * Math.sin(lat));
            return [lat * 180 / Math.PI, Math.atan2(y, x) * 180 / Math.PI, p / Math.cos(lat) - N];
          }
          let aaBuf = null, aaLoadingBuf = false, db = null, dbRetryAt = 0;
          let aaSrc = null, aaGain = null, aaLpf = null, aaHpf = null, aaTarget = null, silentSince = null;
          let lastInfo = { icao: null, distNm: null, horizontal: 0, vertical: 1, target: 0, listener: 'aircraft' };
          window[NP+'_airportAmbienceDebug'] = () => lastInfo;
          function makeSeamlessLoop(srcBuf, fadeSec){
            try {
              const sr = srcBuf.sampleRate, len = srcBuf.length;
              const fade = Math.floor(Math.min(fadeSec, (len / sr) * 0.4) * sr);
              const outLen = len - fade;
              if (fade < 64 || outLen < sr) return srcBuf;
              const out = ctx.createBuffer(srcBuf.numberOfChannels, outLen, sr);
              for (let ch = 0; ch < srcBuf.numberOfChannels; ch++) {
                const d = srcBuf.getChannelData(ch), o = out.getChannelData(ch);
                for (let i = 0; i < outLen; i++) o[i] = d[i];
                for (let i = 0; i < fade; i++) {
                  const x = (i / fade) * Math.PI / 2;
                  o[i] = d[i] * Math.sin(x) + d[outLen + i] * Math.cos(x);
                }
              }
              return out;
            } catch(e){ return srcBuf; }
          }
          async function loadBuf(){
            if (aaBuf || aaLoadingBuf) return;
            aaLoadingBuf = true;
            try {
              const r = await fetch(AA.soundUrl, { mode: "cors" });
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              const decoded = await ctx.decodeAudioData(await r.arrayBuffer());
              aaBuf = makeSeamlessLoop(decoded, AA.loopFadeSec);
            } catch(e){ console.warn("[GE90 AirportAmbience] sound failed to load", e); }
            finally { aaLoadingBuf = false; }
          }
          function loadDb(){
            if (db || performance.now() < dbRetryAt) return;
            if (!window._GE_largeAirportsDB) {
              window._GE_largeAirportsDB = fetch(AA.jsonUrl, { mode: "cors" })
                .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
                .catch(e => { console.warn("[GE90 AirportAmbience] airport list failed to load", e); window._GE_largeAirportsDB = null; dbRetryAt = performance.now() + 30000; return null; });
            }
            window._GE_largeAirportsDB.then(d => { if (d && d.airports) db = d; });
          }
          function startNodes(){
            if (aaSrc || !aaBuf) return;
            const src = ctx.createBufferSource(); src.buffer = aaBuf; src.loop = true; src._GE90_TAG = true;
            const hpf = ctx.createBiquadFilter(); hpf.type = "highpass"; hpf.frequency.value = AA.hpfHz; hpf.Q.value = 0.7; hpf._GE90_TAG = true;
            const lpf = ctx.createBiquadFilter(); lpf.type = "lowpass"; lpf.frequency.value = AA.lpfHz; lpf.Q.value = 0.7; lpf._GE90_TAG = true;
            const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g._GE90_TAG = true;
            src.connect(hpf); hpf.connect(lpf); lpf.connect(g);
            aaTarget = window[IP+'_finalMaster'] || master; g.connect(aaTarget);
            src.start(0);
            aaSrc = src; aaGain = g; aaLpf = lpf; aaHpf = hpf;
          }
          function stopNodes(){
            const s0 = aaSrc, g0 = aaGain, l0 = aaLpf, h0 = aaHpf;
            aaSrc = aaGain = aaLpf = aaHpf = aaTarget = null;
            try { if (s0) { s0.stop(0); s0.disconnect(); } } catch(e){}
            try { if (h0) h0.disconnect(); } catch(e){}
            try { if (l0) l0.disconnect(); } catch(e){}
            try { if (g0) g0.disconnect(); } catch(e){}
          }
          setInterval(() => {
            try {
              const switchedOn = window._GE_airportAmbienceOn !== false;
              const packActive = window[IP+'_active'] === true;
              if (packActive && switchedOn) { loadDb(); loadBuf(); }
              let target = 0;
              if (packActive && switchedOn && db) {
                const lla = window.geofs?.aircraft?.instance?.llaLocation;
                if (lla && isFinite(lla[0]) && isFinite(lla[1])) {
                  let lat = lla[0], lon = lla[1], camAboveAcFt = 0, listener = 'aircraft';
                  const cp = AA.trackCamera ? window.geofs?.camera?.cam?.position : null;
                  if (cp && isFinite(cp.x) && isFinite(cp.y) && isFinite(cp.z)) {
                    const r = Math.hypot(cp.x, cp.y, cp.z);
                    if (r > 6.2e6 && r < 6.7e6) {
                      const c = ecefToLla(cp.x, cp.y, cp.z);
                      if (isFinite(c[0]) && isFinite(c[1]) && isFinite(c[2])) {
                        lat = c[0]; lon = c[1]; listener = 'camera';
                        if (isFinite(lla[2])) camAboveAcFt = (c[2] - lla[2]) * 3.28084;
                      }
                    }
                  }
                  const cosLat = Math.cos(lat * Math.PI / 180);
                  let bestF = 0, best = null, bestD = null;
                  for (const a of db.airports) {
                    const dLatNm = (a[4] - lat) * 60;
                    if (dLatNm > 4.5 || dLatNm < -4.5) continue;
                    const dLonNm = (((a[5] - lon + 540) % 360) - 180) * 60 * cosLat;
                    const d = Math.hypot(dLatNm, dLonNm);
                    const t = (db.tiers && db.tiers[a[8]]) || { startNm: 2.5, maxNm: 0.8 };
                    if (d >= t.startNm) continue;
                    const f = clamp01((t.startNm - d) / (t.startNm - t.maxNm));
                    if (f > bestF) { bestF = f; best = a; bestD = d; }
                  }
                  let vF = 1;
                  const agl = window.geofs?.animation?.values?.haglFeet;
                  if (typeof agl === 'number' && isFinite(agl)) {
                    const listenerAgl = Math.max(0, agl + camAboveAcFt);
                    vF = 1 - clamp01((listenerAgl - AA.verticalFullFt) / (AA.verticalZeroFt - AA.verticalFullFt));
                  }
                  target = AA.maxVolume * bestF * vF;
                  let _aaView = "exterior";
                  try { _aaView = (typeof getViewType === "function") ? getViewType() : (window[IP+'_viewType'] || "exterior"); } catch(e){}
                  if (_aaView !== "exterior") target = 0;
                  if (window[IP+'_muted']) target = 0;
                  lastInfo = { icao: best ? best[1] : null, distNm: bestD, horizontal: bestF, vertical: vF, target: target, listener: listener };
                }
              }
              if (target > 0.0008) { silentSince = null; if (!aaSrc) startNodes(); }
              else if (aaSrc) {
                const now = performance.now();
                if (silentSince == null) silentSince = now;
                else if (now - silentSince > 4000) { stopNodes(); return; }
              }
              if (!aaSrc) return;
              const want = window[IP+'_finalMaster'] || master;
              if (want !== aaTarget) { try { aaGain.disconnect(); } catch(e){} try { aaGain.connect(want); aaTarget = want; } catch(e){} }
              aaGain.gain.setTargetAtTime(target, ctx.currentTime, AA.gainTc);
            } catch(e){}
          }, AA_DEFAULTS.pollMs);
        })();
        (function setupFlapWind(){
          const FW_DEFAULTS = {
            volume: 1.0, volumeMul: 1.15, startKts: 70, fullKts: 240, curvePow: 2, expK: 0, flapThreshold: 0.01, minFlap: 0.4,
            flapSmoothSec: 0.5, gainTc: 0.3, hpfHz: 80,
            viewVol: { exterior: 0.3, cockpit: 2.2, jumpseat: 2.2, wing2: 0.8, wingEngine: 0.99 },
            viewLpf: { exterior: 7000, cockpit: 2400, jumpseat: 2400, wing2: 4000, wingEngine: 5000 }
          };
          const FW = Object.assign({}, FW_DEFAULTS, B.flapWind || {});
          FW.viewVol = Object.assign({}, FW_DEFAULTS.viewVol, (B.flapWind && B.flapWind.viewVol) || {});
          FW.viewLpf = Object.assign({}, FW_DEFAULTS.viewLpf, (B.flapWind && B.flapWind.viewLpf) || {});
          const FW_URL = (B.assets && B.assets.flapWind) || "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/FlapWind.wav";
          if (FW.enabled === false) return;
          let fwBuf = null, fwLoading = false, fwSrc = null, fwGain = null, fwLpf = null, fwHpf = null, fwTarget = null;
          let flapSm = 0, lastT = performance.now(), silentSince = null;
          const clamp01 = (x) => Math.max(0, Math.min(1, x));
          async function loadFlapWind(){
            if (fwBuf || fwLoading) return;
            fwLoading = true;
            try {
              const r = await fetch(FW_URL, { mode: "cors" });
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              const decoded = await ctx.decodeAudioData(await r.arrayBuffer());
              fwBuf = (typeof window._GE_seamlessLoopBuffer === 'function') ? window._GE_seamlessLoopBuffer(ctx, decoded, 0.3) : decoded;
            } catch(e){
              console.warn("[GE90 FlapWind] buffer failed to load", e);
            } finally { fwLoading = false; }
          }
          function speedCurve(kts){
            const t = clamp01((kts - FW.startKts) / (FW.fullKts - FW.startKts));
            const k = Number(FW.expK) || 0;
            return (k > 0.001) ? (Math.exp(k * t) - 1) / (Math.exp(k) - 1) : Math.pow(t, Number(FW.curvePow) || 2);
          }
          function flapFactor(f){
            if (f <= FW.flapThreshold) return 0;
            return FW.minFlap + (1 - FW.minFlap) * clamp01(f);
          }
          window[NP+'_flapWindCurve'] = (kts, flap) => FW.volume * FW.volumeMul * speedCurve(kts) * flapFactor(flap);
          function startNodes(){
            if (fwSrc || !fwBuf) return;
            const src = ctx.createBufferSource();
            src.buffer = fwBuf; src.loop = true; src._GE90_TAG = true;
            const hpf = ctx.createBiquadFilter(); hpf.type = "highpass"; hpf.frequency.value = FW.hpfHz || 80; hpf.Q.value = 0.7; hpf._GE90_TAG = true;
            const lpf = ctx.createBiquadFilter(); lpf.type = "lowpass"; lpf.frequency.value = 9000; lpf.Q.value = 0.7; lpf._GE90_TAG = true;
            const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g._GE90_TAG = true;
            src.connect(hpf); hpf.connect(lpf); lpf.connect(g);
            fwTarget = window[IP+'_acousticChainInput'] || master;
            g.connect(fwTarget);
            src.start(0);
            fwSrc = src; fwGain = g; fwLpf = lpf; fwHpf = hpf;
          }
          function stopNodes(){
            const s0 = fwSrc, g0 = fwGain, l0 = fwLpf, h0 = fwHpf;
            fwSrc = fwGain = fwLpf = fwHpf = fwTarget = null;
            try { if (s0) { s0.stop(0); s0.disconnect(); } } catch(e){}
            try { if (h0) h0.disconnect(); } catch(e){}
            try { if (l0) l0.disconnect(); } catch(e){}
            try { if (g0) g0.disconnect(); } catch(e){}
          }
          setInterval(() => {
            try {
              const anim = window.geofs?.animation?.values;
              const inst = window.geofs?.aircraft?.instance;
              if (!anim) return;
              let fRaw = anim.flapsPosition;
              if (typeof fRaw !== 'number' || !isFinite(fRaw)) fRaw = 0;
              const steps = anim.flapsSteps;
              if (fRaw > 1.001 && typeof steps === 'number' && steps > 0) fRaw = fRaw / steps;
              fRaw = clamp01(fRaw);
              const now = performance.now();
              const dt = Math.min(0.25, Math.max(0, (now - lastT) / 1000)); lastT = now;
              flapSm += (fRaw - flapSm) * (1 - Math.exp(-dt / Math.max(0.05, FW.flapSmoothSec || 0.5)));
              if (fRaw <= FW.flapThreshold && flapSm < FW.flapThreshold * 2) flapSm = 0;
              let kts = anim.kias;
              if (typeof kts !== 'number' || !isFinite(kts)) {
                const tas = inst?.trueAirSpeed;
                kts = (typeof tas === 'number' && isFinite(tas)) ? tas * 1.94384 : 0;
              }
              let view = "exterior";
              try { view = (typeof getViewType === "function") ? getViewType() : (window[IP+'_viewType'] || "exterior"); } catch(e){}
              const viewMul = (FW.viewVol && FW.viewVol[view] != null) ? FW.viewVol[view] : 1;
              const proxVol = window[IP+'_proximityVolMult'] || 1.0;
              const proxLpf = window[IP+'_proximityLpfHz'] || 20000;
              const active = window[IP+'_active'] !== false;
              if (window[IP+'_active'] === true && !fwBuf && !fwLoading) loadFlapWind();
              const target = active ? FW.volume * FW.volumeMul * speedCurve(kts) * flapFactor(flapSm) * viewMul * proxVol : 0;
              if (target > 0.0008) {
                silentSince = null;
                if (!fwSrc) startNodes();
              } else if (fwSrc) {
                if (silentSince == null) silentSince = now;
                else if (now - silentSince > 4000) { stopNodes(); return; }
              }
              if (!fwSrc) return;
              const want = window[IP+'_acousticChainInput'] || master;
              if (want !== fwTarget) { try { fwGain.disconnect(); } catch(e){} try { fwGain.connect(want); fwTarget = want; } catch(e){} }
              const t0 = ctx.currentTime;
              fwGain.gain.setTargetAtTime(target, t0, FW.gainTc || 0.3);
              const lp = (FW.viewLpf && FW.viewLpf[view] != null) ? FW.viewLpf[view] : 9000;
              fwLpf.frequency.setTargetAtTime(Math.min(lp, proxLpf), t0, 0.2);
            } catch(e){}
          }, 50);
        })();
        let _gearHumBuf     = null;
        let _gearHumLoading = false;
        let _gearHumSrc     = null;
        let _gearHumGain    = null;
        let _gearHumActive  = false;
        function _makeSeamlessGearLoop(srcBuffer, fadeSec){
          try {
            const sampleRate  = srcBuffer.sampleRate;
            const fadeSamples = Math.floor(fadeSec * sampleRate);
            const length      = srcBuffer.length;
            if (fadeSamples * 2 >= length) return srcBuffer;
            const out = ctx.createBuffer(srcBuffer.numberOfChannels, length, sampleRate);
            for (let ch = 0; ch < srcBuffer.numberOfChannels; ch++){
              const inData  = srcBuffer.getChannelData(ch);
              const outData = out.getChannelData(ch);
              for (let i = 0; i < length; i++) outData[i] = inData[i];
              for (let i = 0; i < fadeSamples; i++){
                const fadeOut = 1 - (i / fadeSamples);
                const fadeIn  = i / fadeSamples;
                const tailIdx = length - fadeSamples + i;
                outData[tailIdx] = inData[tailIdx] * fadeOut + inData[i] * fadeIn;
              }
            }
            return out;
          } catch(e){ return srcBuffer; }
        }
        async function _loadGearHum(){
          if (B.hybrid) return;
          if (_gearHumBuf || _gearHumLoading) return;
          _gearHumLoading = true;
          try {
            const r = await fetch(B.assets.gearHum, { mode: "cors" });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const ab = await r.arrayBuffer();
            const decoded = await ctx.decodeAudioData(ab);
            _gearHumBuf = _makeSeamlessGearLoop(decoded, 0.02);
          } catch(e){
            console.warn("[GE90 Gear] Hum buffer failed to load", e);
          } finally {
            _gearHumLoading = false;
          }
        }
        _loadGearHum();
        function _gearVolumeForView(view){
          if (view === "cockpit")    return B.gear.volCockpit;
          if (view === "wing2")      return B.gear.volWing2;
          if (view === "wingEngine") return B.gear.volWingEngine;
          return 0;
        }
        async function playGearMovement(view){
          try {
            if (!_gearHumBuf) { await _loadGearHum(); if (!_gearHumBuf) return; }
            const targetVol = _gearVolumeForView(view);
            if (targetVol <= 0) { stopGearSoundSmooth(); return; }
            if (_gearHumActive && _gearHumGain) {
              _gearHumGain.gain.cancelScheduledValues(ctx.currentTime);
              _gearHumGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.15);
              return;
            }
            const src = ctx.createBufferSource();
            src.buffer = _gearHumBuf;
            src.loop = true;
            src._GE90_TAG = true;
            const lpf = ctx.createBiquadFilter();
            lpf.type = "lowpass";
            lpf.frequency.value = B.gear.lpfFreq;
            lpf.Q.value = B.gear.lpfQ;
            lpf._GE90_TAG = true;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0, ctx.currentTime);
            g._GE90_TAG = true;
            src.connect(lpf);
            lpf.connect(g);
            g.connect(master);
            src.start(0);
            g.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + B.gear.fadeIn);
            _gearHumSrc    = src;
            _gearHumGain   = g;
            _gearHumActive = true;
          } catch(e){
            console.warn("[GE90 Gear] playGearMovement failed", e);
          }
        }
        function stopGearSoundSmooth(){
          if (!_gearHumActive) return;
          try {
            const src = _gearHumSrc;
            const g   = _gearHumGain;
            _gearHumActive = false;
            if (g) {
              g.gain.cancelScheduledValues(ctx.currentTime);
              g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
              g.gain.linearRampToValueAtTime(0, ctx.currentTime + B.gear.fadeOut);
            }
            setTimeout(() => {
              try { if (src) { src.stop(0); src.disconnect(); } } catch(e){}
              try { if (g) g.disconnect(); } catch(e){}
            }, (B.gear.fadeOut * 1000) + 60);
            _gearHumSrc  = null;
            _gearHumGain = null;
          } catch(e){
            console.warn("[GE90 Gear] stopGearSoundSmooth failed", e);
          }
        }
        setInterval(() => {
          try {
            const gearPos = window.geofs?.animation?.values?.gearPosition;
            if (typeof gearPos !== "number") return;
            const view    = getViewType();
            const moving  = gearPos > 0.01 && gearPos < 0.99;
            const audible = (view === "cockpit" || view === "wing2" || view === "wingEngine");
            if (moving && audible) {
              playGearMovement(view);
            } else {
              stopGearSoundSmooth();
            }
          } catch(e){}
        }, 120);
        const TIRE_SCREECH_NOSE_ATILT_BAND = 0.5;
        const TIRE_SCREECH_EXT_SCALE       = 0.1;
        const GEAR_TOUCH_REARM_MS          = 500;
        const GEAR_TOUCH_URLS = {
          main: (B.assets && B.assets.mainGearTouch) || "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/MainGearTouch.wav",
          nose: (B.assets && B.assets.noseGearTouch) || "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/FrontGearTouch.wav"
        };
        const GEAR_TOUCH_VOL = {
          main: (B.mix && B.mix.mainGearTouchVol) ?? 0.8,
          nose: (B.mix && B.mix.noseGearTouchVol) ?? 0.8
        };
        let _tireScreechBuf     = null;
        let _tireScreechLoading = false;
        const _gearTouchBuf     = { main: null, nose: null };
        const _gearTouchLoading = { main: false, nose: false };
        async function _loadTireScreech(){
          if (B.hybrid) return;
          if (_tireScreechBuf || _tireScreechLoading) return;
          _tireScreechLoading = true;
          try {
            const r = await fetch(B.assets.tireScreech, { mode: "cors" });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const ab = await r.arrayBuffer();
            _tireScreechBuf = await ctx.decodeAudioData(ab);
          } catch(e){
            console.warn("[GE90 Tire Screech] Buffer failed to load", e);
          } finally {
            _tireScreechLoading = false;
          }
        }
        async function _loadGearTouch(kind){
          if (_gearTouchBuf[kind] || _gearTouchLoading[kind]) return;
          _gearTouchLoading[kind] = true;
          try {
            const r = await fetch(GEAR_TOUCH_URLS[kind], { mode: "cors" });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const ab = await r.arrayBuffer();
            _gearTouchBuf[kind] = await ctx.decodeAudioData(ab);
          } catch(e){
            console.warn(`[GE90 ${kind} gear touch] Buffer failed to load`, e);
          } finally {
            _gearTouchLoading[kind] = false;
          }
        }
        _loadTireScreech();
        _loadGearTouch("main");
        _loadGearTouch("nose");
        const CABIN_GEAR_TOUCH_URLS = {
          main: (B.assets && B.assets.cabinMainGearTouch) || "",
          nose: (B.assets && B.assets.cabinNoseGearTouch) || ""
        };
        const CABIN_GEAR_TOUCH_VOL = {
          main: (B.mix && B.mix.cabinMainGearTouchVol) ?? 0.8,
          nose: (B.mix && B.mix.cabinNoseGearTouchVol) ?? 0.8
        };
        const _cabinGearTouchBuf     = { main: null, nose: null };
        const _cabinGearTouchLoading = { main: false, nose: false };
        async function _loadCabinGearTouch(kind){
          if (!CABIN_GEAR_TOUCH_URLS[kind] || _cabinGearTouchBuf[kind] || _cabinGearTouchLoading[kind]) return;
          _cabinGearTouchLoading[kind] = true;
          try {
            const r = await fetch(CABIN_GEAR_TOUCH_URLS[kind], { mode: "cors" });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const ab = await r.arrayBuffer();
            _cabinGearTouchBuf[kind] = await ctx.decodeAudioData(ab);
          } catch(e){
            console.warn(`[GE90 cabin ${kind} gear touch] Buffer failed to load`, e);
          } finally {
            _cabinGearTouchLoading[kind] = false;
          }
        }
        _loadCabinGearTouch("main");
        _loadCabinGearTouch("nose");
        function _isCabinTouchView(view){
          return view === "wing2" || view === "wingEngine";
        }
        function _isInteriorTouchView(view){
          return view === "cockpit" || view === "jumpseat" || view === "wing2" || view === "wingEngine";
        }
        function _playTouchBuffer(buf, vol){
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src._GE90_TAG = true;
          const g = ctx.createGain();
          g.gain.setValueAtTime(vol, ctx.currentTime);
          g._GE90_TAG = true;
          src.connect(g);
          g.connect(master);
          src.start(0);
          src.onended = () => { try { src.disconnect(); } catch(e){} try { g.disconnect(); } catch(e){} };
        }
        async function _playTireScreech(label){
          try {
            if (!_tireScreechBuf) { await _loadTireScreech(); if (!_tireScreechBuf) return; }
            const vol = (B.mix.tireScreechVol || 0) * TIRE_SCREECH_EXT_SCALE;
            if (vol <= 0) return;
            _playTouchBuffer(_tireScreechBuf, vol);
          } catch(e){
            console.warn("[GE90 Tire Screech] playback failed", e);
          }
        }
        async function _playGearTouch(kind){
          try {
            if (!_gearTouchBuf[kind]) { await _loadGearTouch(kind); if (!_gearTouchBuf[kind]) return; }
            const vol = GEAR_TOUCH_VOL[kind];
            if (vol <= 0) return;
            _playTouchBuffer(_gearTouchBuf[kind], vol);
          } catch(e){
            console.warn(`[GE90 ${kind} gear touch] playback failed`, e);
          }
        }
        async function _playCabinGearTouch(kind){
          try {
            if (!_cabinGearTouchBuf[kind]) { await _loadCabinGearTouch(kind); }
            if (!_cabinGearTouchBuf[kind]) { _playGearTouch(kind); return; }
            const vol = CABIN_GEAR_TOUCH_VOL[kind];
            if (vol <= 0) return;
            _playTouchBuffer(_cabinGearTouchBuf[kind], vol);
          } catch(e){
            console.warn(`[GE90 cabin ${kind} gear touch] playback failed`, e);
          }
        }
        function _onGearTouchdown(kind){
          const view = (typeof getViewType === "function")
              ? getViewType()
              : (window[IP+'_viewType'] || "exterior");
          if (_isCabinTouchView(view) && CABIN_GEAR_TOUCH_URLS[kind]) _playCabinGearTouch(kind);
          else if (_isInteriorTouchView(view)) _playGearTouch(kind);
          else _playTireScreech(kind + " gear touchdown");
        }
        let _tsWasGrounded   = null;
        let _tsMainDone      = false;
        let _tsNoseDone      = false;
        let _tsNoseWaiting   = false;
        let _tsAirborneSince = 0;
        setInterval(() => {
          try {
            const inst = window.geofs?.aircraft?.instance;
            if (!inst) return;
            if (!window[IP+'_active']) {
              _tsWasGrounded = null;
              _tsMainDone = _tsNoseDone = _tsNoseWaiting = false;
              return;
            }
            const grounded = !!inst.groundContact;
            const atilt = window.geofs?.animation?.values?.atilt;
            const now = Date.now();
            if (_tsWasGrounded === null) {
              _tsWasGrounded = grounded;
              _tsMainDone = _tsNoseDone = grounded;
              _tsNoseWaiting = false;
              _tsAirborneSince = grounded ? 0 : now;
              return;
            }
            if (!grounded) {
              if (_tsWasGrounded) _tsAirborneSince = now;
              if (_tsAirborneSince && (now - _tsAirborneSince) >= GEAR_TOUCH_REARM_MS) {
                _tsMainDone = _tsNoseDone = _tsNoseWaiting = false;
              }
            } else if (!_tsWasGrounded && !_tsMainDone) {
              _tsMainDone = true;
              _onGearTouchdown("main");
              _tsNoseWaiting = !_tsNoseDone;
            }
            if (_tsNoseWaiting && grounded && !_tsNoseDone &&
                typeof atilt === "number" && Math.abs(atilt) <= TIRE_SCREECH_NOSE_ATILT_BAND) {
              _tsNoseDone = true;
              _tsNoseWaiting = false;
              _onGearTouchdown("nose");
            }
            _tsWasGrounded = grounded;
          } catch(e){}
        }, 100);
        const {
          extGain, intGain, intLPF, intLowShelf, intHighShelf,
          intSmooth, intVibe, lfoGain
        } = window[IP+'_interior_nodes'];
const USE_DYNAMICS7_RATTLE = true;
(function(){
  const URLS = B.assets.rattle;
  const POLL_MS = 100;
  const SPEED_START_KTS = 25;
  const SPEED_MIN_KTS = 30;
  const SPEED_STOP_KTS = 22;
  const ACCEL_START = 0.20;
  const ACCEL_STOP  = 0.08;
  const ACCEL_HOLD_MS = 120;
  const SPAWN_PROTECT_MS = 3000;
  const LOOP_FADE_LONG = 0.8;
  const LOOP_FADE = 0.28;
  const MAX_RATTLE_BUS_GAIN = 0.9
  const TRANSIENT_INTERVAL_MIN_MS = 300;
  const TRANSIENT_INTERVAL_MAX_MS = 900;
  const TRANSIENT_COOLDOWN_MS = 700;
  const _buf = {};
  let _poll = null;
  let _lastSpeedKts = null;
  let _lastSpeedTs = null;
  let _accelStartTime = 0;
  let _rLoop = null;
  let _transTimer = null;
  const _transCooldown = { transC: 0 };
  window[IP+'_rattle_state'] = window[IP+'_rattle_state'] || {};
  window[IP+'_rattle_state'].active = false;
  window[IP+'_rattle_bufs'] = window[IP+'_rattle_bufs'] || {};
  function _getOutNode(){
    return (window[IP+'_interior_nodes'] && window[IP+'_interior_nodes'].intGain) || window[IP+'_finalMaster'] || master || (ctx && ctx.destination);
  }
  function _readInst(){ return window.geofs && window.geofs.aircraft && window.geofs.aircraft.instance ? window.geofs.aircraft.instance : null; }
  function _readGroundContact(){
    try {
      const inst = _readInst();
      if (!inst) return null;
      if (typeof inst.groundContact !== 'undefined') return !!inst.groundContact;
      if (typeof inst.wheelsOnGround !== 'undefined') return !!inst.wheelsOnGround;
      if (typeof inst.wheelContact !== 'undefined') return !!inst.wheelContact;
      return null;
    } catch(e){ return null; }
  }
  function _readGearPos(){
    try {
      if (typeof window.geofs?.animation?.values?.gearPosition === 'number') return window.geofs.animation.values.gearPosition;
      const inst = _readInst();
      if (inst && typeof inst.gearPosition === 'number') return inst.gearPosition;
    } catch(e){}
    return null;
  }
  function _readAltitude(){
    try {
      const inst = _readInst();
      if (!inst) return 0;
      return Number(inst.altitude || inst.alt || 0) || 0;
    } catch(e){ return 0; }
  }
  function _readGroundspeedKts(){
    try {
      const inst = _readInst();
      if (!inst) return null;
      const candidates = [
        inst.groundspeed, inst.groundSpeed, inst.speed, inst.airspeed,
        inst.groundspeedKts, inst.speedKts, inst.airspeedKts
      ];
      for (const c of candidates) if (typeof c === 'number' && !isNaN(c)) return Number(c);
      const vel = inst.velocity || inst.vel || null;
      if (vel && typeof vel.x === 'number') {
        const vx = vel.x||0, vy = vel.y||0, vz = vel.z||0;
        const mps = Math.sqrt(vx*vx + vy*vy + vz*vz);
        return mps / 0.514444;
      }
      return null;
    } catch(e){ return null; }
  }
  function _isOnGroundFallback(){
    try {
      const inst = _readInst();
      if (!inst) return false;
      const wheelProps = [inst.wheelsOnGround, inst.wheelsOn, inst.wheelContact, window.geofs?.animation?.values?.wheelContact, window.geofs?.animation?.values?.wheelsOnGround];
      for (const p of wheelProps) {
        if (typeof p === 'boolean') return p;
        if (typeof p === 'number') return p > 0;
      }
      const gearPos = _readGearPos();
      if (typeof gearPos === 'number' && gearPos > 0.6) return false;
      const alt = _readAltitude();
      const speed = _readGroundspeedKts() || 0;
      if (!isNaN(alt) && alt < 50 && speed < 40) return true;
    } catch(e){}
    return false;
  }
  async function _loadAll(){
    const keys = Object.keys(URLS);
    await Promise.all(keys.map(async k=>{
      if (_buf[k]) return;
      try {
        const r = await fetch(URLS[k], { mode: 'cors' });
        if (!r.ok) { console.warn(`[GE90 Rattle] HTTP ${r.status} when fetching ${k}`); return; }
        const ab = await r.arrayBuffer();
        try {
          _buf[k] = await ctx.decodeAudioData(ab);
        } catch(decodeErr){
          console.warn(`[GE90 Rattle] decodeAudioData failed for ${k}`, decodeErr);
        }
      } catch(e){
        console.warn('[GE90 Rattle] fetch/load failed', k, e);
      }
    }));
    try { window[IP+'_rattle_bufs'] = Object.keys(_buf).reduce((o,k)=>{ o[k]=!!_buf[k]; return o; }, {}); } catch(e){}
  }
  function _playOneShot(buf, gain=0.22, pitchJitter=0.06, startOffset = 0, baseRate = 1.0, hpFreq = 120){
    try {
      if (!ctx || !buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = false;
      const pr = baseRate * (1 + (Math.random()*2-1) * pitchJitter);
      src.playbackRate.setValueAtTime(pr, ctx.currentTime);
      src._GE90_TAG = true;
      let nodeHead = src;
      let hp = null;
      if (hpFreq && hpFreq > 20) {
        hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(hpFreq, ctx.currentTime);
        hp.Q.setValueAtTime(0.7, ctx.currentTime);
        hp._GE90_TAG = true;
        src.connect(hp);
        nodeHead = hp;
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g._GE90_TAG = true;
      nodeHead.connect(g);
      g.connect(_getOutNode());
      const maxOffset = Math.max(0, Math.min((buf.duration||0)*0.08, startOffset || 0));
      src.start(ctx.currentTime, maxOffset);
      setTimeout(()=>{
        try { src.stop(); } catch(e){}
        try { src.disconnect(); } catch(e){}
        try { if (hp) hp.disconnect(); } catch(e){}
        try { g.disconnect(); } catch(e){}
      }, Math.round((buf.duration || 1.5)*1000 + 300));
    } catch(e){
      console.warn('[GE90 Rattle] one-shot play failed', e);
    }
  }
  function _startLoop(intensity){
    if (!ctx || _rLoop) return;
    if (!_buf.low || !_buf.midL) return;
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = window._GE_seamlessLoopBuffer(ctx, _buf.low, 0.3);
    lowSrc.loop = true;
    lowSrc.playbackRate.setValueAtTime(1 + (Math.random()*0.02-0.01), ctx.currentTime);
    lowSrc._GE90_TAG = true;
    const lowG = ctx.createGain();
    lowG.gain.setValueAtTime(0, ctx.currentTime);
    lowG._GE90_TAG = true;
    lowSrc.connect(lowG);
    lowG.connect(_getOutNode());
    lowSrc.start(ctx.currentTime + Math.random()*0.12);
    const midSrc = ctx.createBufferSource();
    midSrc.buffer = window._GE_seamlessLoopBuffer(ctx, _buf.midL, 0.3);
    midSrc.loop = true;
    midSrc.playbackRate.setValueAtTime(1.22 + (Math.random()*0.04-0.02), ctx.currentTime);
    midSrc._GE90_TAG = true;
    const midHP = ctx.createBiquadFilter();
    midHP.type = 'highpass';
    midHP.frequency.setValueAtTime(140, ctx.currentTime);
    midHP.Q.setValueAtTime(0.7, ctx.currentTime);
    midHP._GE90_TAG = true;
    const midG = ctx.createGain();
    midG.gain.setValueAtTime(0, ctx.currentTime);
    midG._GE90_TAG = true;
    midSrc.connect(midHP);
    midHP.connect(midG);
    midG.connect(_getOutNode());
    midSrc.start(ctx.currentTime + Math.random()*0.12);
    _rLoop = { low:{src:lowSrc,gain:lowG}, mid:{src:midSrc,gain:midG, hp: midHP} };
    window[IP+'_rattle_state'].active = true;
    _updateLoopIntensity(intensity, LOOP_FADE_LONG);
    _scheduleNextTransient();
  }
  function _updateLoopIntensity(intensity, fadeSec){
    if (!_rLoop) return;
    intensity = Math.max(0, Math.min(1, intensity));
    fadeSec = (typeof fadeSec === 'number') ? fadeSec : LOOP_FADE;
    const lowTarget = 0.02 + intensity * 0.28;
    const midTarget = 0.06 + intensity * 0.50;
    const combined = Math.min(MAX_RATTLE_BUS_GAIN, lowTarget + midTarget);
    const scale = combined / (lowTarget + midTarget || 1);
    const now = ctx.currentTime;
    _rLoop.low.gain.gain.cancelScheduledValues(now);
    _rLoop.mid.gain.gain.cancelScheduledValues(now);
    _rLoop.low.gain.gain.setTargetAtTime(lowTarget * scale, now, fadeSec);
    _rLoop.mid.gain.gain.setTargetAtTime(midTarget * scale, now, fadeSec);
  }
  function _stopLoop(){
    if (!_rLoop) return;
    try {
      const now = ctx.currentTime;
      _rLoop.low.gain.gain.setTargetAtTime(0, now, 0.12);
      _rLoop.mid.gain.gain.setTargetAtTime(0, now, 0.12);
      const copy = _rLoop;
      setTimeout(()=>{
        try { copy.low.src.stop(); } catch(e){}
        try { copy.low.src.disconnect(); } catch(e){}
        try { copy.low.gain.disconnect(); } catch(e){}
        try { copy.mid.src.stop(); } catch(e){}
        try { copy.mid.src.disconnect(); } catch(e){}
        try { copy.mid.gain.disconnect(); } catch(e){}
        try { copy.mid.hp.disconnect(); } catch(e){}
      }, 360);
    } catch(e){}
    _rLoop = null;
    window[IP+'_rattle_state'].active = false;
    _clearTransientTimer();
  }
  function _scheduleNextTransient(){
    _clearTransientTimer();
    const interval = TRANSIENT_INTERVAL_MIN_MS + Math.random() * (TRANSIENT_INTERVAL_MAX_MS - TRANSIENT_INTERVAL_MIN_MS);
    _transTimer = setTimeout(()=> {
      _transTimer = null;
      _maybePlayTransient();
      if (_rLoop) _scheduleNextTransient();
    }, Math.round(interval));
  }
  function _clearTransientTimer(){ if (_transTimer) { clearTimeout(_transTimer); _transTimer = null; } }
  function _maybePlayTransient(){
    try {
      if (!_rLoop) return;
      const nowMs = Date.now();
      const key = 'transC';
      if (nowMs - (_transCooldown[key] || 0) < TRANSIENT_COOLDOWN_MS) return;
      _playTransient(key);
    } catch(e){ console.warn('[GE90 Rattle] maybePlayTransient error', e); }
  }
  function _playTransient(key){
    try {
      const buf = _buf[key];
      if (!buf) return;
      _transCooldown[key] = Date.now();
      const maxOffset = Math.max(0, Math.min(0.12, (buf.duration || 0) * 0.08));
      const startOffset = Math.random() * maxOffset;
      const gain = 0.16 + Math.random() * 0.26;
      const pitchJitter = 0.10 + Math.random()*0.06;
      _playOneShot(buf, gain, pitchJitter, startOffset, 1.24, 160);
    } catch(e){ console.warn('[GE90 Rattle] playTransient error', e); }
  }
  function _computeAccel(){
    const now = performance.now();
    const speedKts = _readGroundspeedKts();
    if (speedKts === null) return null;
    if (_lastSpeedKts === null) {
      _lastSpeedKts = speedKts;
      _lastSpeedTs = now;
      return { speedKts, accel: 0 };
    }
    const dt = Math.max(1, now - _lastSpeedTs) / 1000;
    const ds_kts = speedKts - _lastSpeedKts;
    const ds_mps = ds_kts * 0.514444;
    const accel = ds_mps / dt;
    _lastSpeedKts = speedKts;
    _lastSpeedTs = now;
    return { speedKts, accel };
  }
  function _startPoll(){
    if (_poll) return;
    _poll = setInterval(async ()=>{
      try {
        if (typeof window[IP+'_enabled'] !== 'undefined' && window[IP+'_enabled'] === false) return;
        if (USE_DYNAMICS7_RATTLE) { _stopLoop(); return; }
            const view = window[IP+'_viewType'] || 'exterior';
        if (!/cockpit|jump/i.test(view) && view !== 'vc') { _stopLoop(); return; }
        const groundContactRaw = _readGroundContact();
        let isGrounded = false;
        if (groundContactRaw === true || groundContactRaw === false) {
          isGrounded = groundContactRaw;
        } else {
          isGrounded = _isOnGroundFallback();
        }
        if (!isGrounded) {
          _stopLoop();
          return;
        }
        const now = performance.now();
        const sinceSpawn = (window[IP+'_spawnTime']) ? (now - window[IP+'_spawnTime']) : 999999;
        if (sinceSpawn < SPAWN_PROTECT_MS) return;
        const s = _computeAccel();
        if (!s) return;
        const speed = s.speedKts;
        const accel = s.accel;
        if (speed >= SPEED_START_KTS && (accel >= ACCEL_START || speed >= SPEED_MIN_KTS)) {
          if (_accelStartTime === 0) _accelStartTime = now;
          if (now - _accelStartTime >= ACCEL_HOLD_MS) {
            const intensity = _computeIntensity(speed, accel);
            if (!_rLoop) {
              await _loadAll();
              _startLoop(intensity * 0.45 + 0.01);
            } else {
              _updateLoopIntensity(intensity, LOOP_FADE);
            }
            return;
          }
        } else {
          _accelStartTime = 0;
        }
        if (_rLoop && (speed <= SPEED_STOP_KTS && accel <= ACCEL_STOP)) {
          _stopLoop();
        }
      } catch(e){
        console.warn('[GE90 Rattle] poll error', e);
      }
    }, POLL_MS);
  }
  function _computeIntensity(speedKts, accel){
    const SPEED_FULL = 100;
    const speedBaseline = Math.max(0, Math.min(1, (speedKts - SPEED_START_KTS) / (SPEED_FULL - SPEED_START_KTS)));
    const accelIntensity = Math.max(0, Math.min(1, (accel - ACCEL_START) / (2.0 - ACCEL_START)));
    return Math.max(speedBaseline * 0.9, accelIntensity * 1.0);
  }
  (function waitForReady(){
    if (typeof ctx !== 'undefined' && ctx && (_getOutNode())) {
      _startPoll();
    } else {
      setTimeout(waitForReady, 250);
    }
  })();
  window[NP+'_testRattleLoop'] = async function(intensity=1.0){
    await _loadAll();
    _startLoop(Math.max(0, Math.min(1, intensity)));
  };
  window[NP+'_stopRattleLoop'] = function(){ _stopLoop(); };
  window[NP+'_testRattleHit'] = async function(severity=1.0){
    await _loadAll();
    _playOneShot(_buf.low, 0.28 * severity, 0.02);
    setTimeout(()=>{ _playOneShot(_buf.midL, 0.44 * severity, 0.08, 0, 1.26); }, 20);
    setTimeout(()=>{ _playOneShot(_buf.transC, 0.40 * severity, 0.14, 0, 1.24, 160); }, 40);
  };
  window[NP+'_auditionRattleLow'] = async function(g=0.30){ await _loadAll(); _playOneShot(_buf.low, g, 0.01); };
  window[NP+'_auditionRattleMid'] = async function(g=0.48){ await _loadAll(); _playOneShot(_buf.midL, g, 0.10, 0, 1.26, 140); };
  window[NP+'_auditionRattleTransC'] = async function(g=0.44){ await _loadAll(); _playOneShot(_buf.transC, g, 0.14, 0, 1.24, 160); };
  window.addEventListener('beforeunload', ()=>{ try{ clearInterval(_poll); _clearTransientTimer(); }catch(e){} });
})();
(function setupCockpitRattleCreak(){
  if (!USE_DYNAMICS7_RATTLE) return;
  const URL = (B.assets && B.assets.rattleCreak) || "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/Dynamics8.wav";
  const POLL_MS          = 100;
  const START_KTS        = 18;
  const FULL_KTS         = 120;
  const STOP_KTS         = 15;
  const MIN_VOL          = 0.04;
  const CURVE_K          = 0.5;
  let   MAX_GAIN         = (B.mix && B.mix.rattleCreakVol) ?? 2.1;
  const RUMBLE_BOOST     = 1.15;
  const AIR_DEBOUNCE     = 3;
  const SPAWN_PROTECT_MS = 3000;
  const SMOOTH_TC        = 0.25;
  const FADE_IN_TC       = 0.08;
  const FADE_OUT_TC      = 0.12;
  let _buf = null, _loading = false;
  let _src = null, _gain = null, _toneNodes = null, _playing = false;
  let _airTicks = 0, _wasAirborne = false;
  let _lastPollError = "";
  window[NP+'_setRattleCreakGain'] = function(v){ v = Number(v); if (isFinite(v) && v >= 0) MAX_GAIN = v; return MAX_GAIN; };
  async function _load(){
    if (_buf || _loading) return _buf;
    _loading = true;
    try {
      const r = await fetch(URL, { mode: "cors" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const ab = await r.arrayBuffer();
      const dec = await ctx.decodeAudioData(ab);
      _buf = dec;
    } catch(e){
      console.warn("[GE90 Rattle/Creak] Buffer failed to load", e);
    } finally {
      _loading = false;
    }
    return _buf;
  }
  _load();
  function _outNode(){
    return ctx.destination;
  }
  function _curve(kts){
    const t = Math.max(0, Math.min(1, (kts - START_KTS) / (FULL_KTS - START_KTS)));
    const e = (CURVE_K > 0.001) ? (Math.exp(CURVE_K * t) - 1) / (Math.exp(CURVE_K) - 1) : t;
    return MIN_VOL + (1 - MIN_VOL) * e;
  }
  window[NP+'_rattleCreakCurve'] = _curve;
  function _speedKts(inst){
    const groundMps = inst?.groundSpeed;
    if (typeof groundMps === "number" && isFinite(groundMps) && groundMps > 0.1) {
      return groundMps * 1.94384;
    }
    const velocityMps = inst?.velocityScalar;
    if (typeof velocityMps === "number" && isFinite(velocityMps) && velocityMps > 0.1) {
      return velocityMps * 1.94384;
    }
    const kias = window.geofs?.animation?.values?.kias;
    return (typeof kias === "number" && isFinite(kias)) ? kias : null;
  }
  function _start(target, instant){
    if (_playing || !_buf) return;
    const src = ctx.createBufferSource();
    src.buffer = _buf;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = Math.max(0.1, _buf.duration - 0.12);
    src._GE90_TAG = true;
    const g = ctx.createGain();
    g._GE90_TAG = true;
    const now = ctx.currentTime;
    if (instant) {
      g.gain.setValueAtTime(target, now);
    } else {
      g.gain.setValueAtTime(0, now);
      g.gain.setTargetAtTime(target, now, FADE_IN_TC);
    }
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = "lowshelf";
    lowShelf.frequency.setValueAtTime(190, now);
    lowShelf.gain.setValueAtTime(-10, now);
    const midPeak = ctx.createBiquadFilter();
    midPeak.type = "peaking";
    midPeak.frequency.setValueAtTime(850, now);
    midPeak.Q.setValueAtTime(0.8, now);
    midPeak.gain.setValueAtTime(3.5, now);
    const highShelf = ctx.createBiquadFilter();
    highShelf.type = "highshelf";
    highShelf.frequency.setValueAtTime(2600, now);
    highShelf.gain.setValueAtTime(2.5, now);
    lowShelf._GE90_TAG = midPeak._GE90_TAG = highShelf._GE90_TAG = true;
    src.connect(g);
    g.connect(lowShelf);
    lowShelf.connect(midPeak);
    midPeak.connect(highShelf);
    highShelf.connect(_outNode());
    src.start(0);
    _src = src; _gain = g; _toneNodes = [lowShelf, midPeak, highShelf]; _playing = true;
  }
  function _setTarget(target){
    if (!_playing || !_gain) return;
    const now = ctx.currentTime;
    _gain.gain.cancelScheduledValues(now);
    _gain.gain.setTargetAtTime(target, now, SMOOTH_TC);
  }
  function _stop(){
    if (!_playing) return;
    const src = _src, g = _gain, toneNodes = _toneNodes;
    _playing = false; _src = null; _gain = null; _toneNodes = null;
    try {
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, FADE_OUT_TC);
    } catch(e){ console.warn("[GE90 Rattle/Creak] stop fade failed", e); }
    setTimeout(() => {
      try { src.stop(); } catch(e){}
      try { src.disconnect(); } catch(e){}
      try { g.disconnect(); } catch(e){}
      try { toneNodes?.forEach(node => node.disconnect()); } catch(e){}
    }, Math.round(FADE_OUT_TC * 1000 * 6));
  }
  const _legacyStop = window[NP+'_stopRattleLoop'];
  window[NP+'_stopRattleLoop'] = function(){
    try { if (typeof _legacyStop === 'function') _legacyStop(); } catch(e){}
    _stop();
  };
  setInterval(async () => {
    try {
      const inst = window.geofs?.aircraft?.instance;
      const grounded = !!(inst && inst.groundContact);
      if (!grounded) {
        _airTicks++;
        if (_airTicks >= AIR_DEBOUNCE) { _wasAirborne = true; _stop(); }
        return;
      }
      _airTicks = 0;
      const touchdown = _wasAirborne;
      _wasAirborne = false;
      const muted = !!(window[IP+'_persistentlyMuted'] || window[IP+'_userMuted'] || window[IP+'_paused']);
      const view = (typeof getViewType === "function")
          ? getViewType()
          : (window[IP+'_viewType'] || "exterior");
      const inCockpit = /cockpit|jump/i.test(String(view));
      const sinceSpawn = window[IP+'_spawnTime'] ? (performance.now() - window[IP+'_spawnTime']) : 999999;
      if (!window[IP+'_active'] || muted || !inCockpit || sinceSpawn < SPAWN_PROTECT_MS) { _stop(); return; }
      const kts = _speedKts(inst);
      if (kts === null) return;
      if (!_playing) {
        if (kts < START_KTS) return;
        if (!_buf) { await _load(); if (!_buf) return; }
        _start(MAX_GAIN * RUMBLE_BOOST * _curve(kts), touchdown);
      } else if (kts < STOP_KTS) {
        _stop();
      } else {
        _setTarget(MAX_GAIN * RUMBLE_BOOST * _curve(kts));
      }
    } catch(e){
      const message = String(e?.message || e);
      if (message !== _lastPollError) {
        _lastPollError = message;
        console.warn("[GE90 Rattle/Creak] poll failed", e);
      }
    }
  }, POLL_MS);
})();
(function setupTireNoise(){
    if (B.hybrid) return;
    const POLL_MS           = 80;
    const SPEED_MIN_KTS     = 2;
    const SPEED_MAX_KTS     = 100;
    const VOL_MAX           = 0.65 * ((B.mix && B.mix.tireRumbleMul != null) ? B.mix.tireRumbleMul : 1);
    const SMOOTH_ALPHA      = 0.12;
    const XFADE_SEC         = 0.08;
    const GROUND_DEBOUNCE   = 5;
    const EXCLUDED_VIEWS = ['cockpit', 'jumpseat', 'wing2'];
    let tireBuf     = null;
    let tireGain    = null;
    let smoothedGain = 0;
    let isPlaying   = false;
    function createSeamlessTireBuf(srcBuf, fadeSec = 0.03){
        const sr = srcBuf.sampleRate;
        const fadeSamples = Math.floor(fadeSec * sr);
        const length = srcBuf.length;
        if (fadeSamples * 2 >= length) return srcBuf;
        const out = ctx.createBuffer(srcBuf.numberOfChannels, length, sr);
        for (let ch = 0; ch < srcBuf.numberOfChannels; ch++){
            const inData  = srcBuf.getChannelData(ch);
            const outData = out.getChannelData(ch);
            for (let i = 0; i < length; i++) outData[i] = inData[i];
            for (let i = 0; i < fadeSamples; i++){
                const fadeOut = 1 - (i / fadeSamples);
                const fadeIn  = i / fadeSamples;
                const tailIdx = length - fadeSamples + i;
                outData[tailIdx] = inData[tailIdx] * fadeOut + inData[i] * fadeIn;
            }
        }
        return out;
    }
    async function loadTireBuf(){
        if (tireBuf) return tireBuf;
        try {
            const ab  = await fetch(B.assets.tire, { mode: 'cors' }).then(r => r.arrayBuffer());
            const raw = await ctx.decodeAudioData(ab);
            tireBuf   = createSeamlessTireBuf(raw, 0.03);
        } catch(e){
            console.warn('[GE90 Tire] load failed', e);
        }
        return tireBuf;
    }
    function scheduleTireLoop(){
        if (!tireBuf || !tireGain) return;
        const bufDur = tireBuf.duration;
        function scheduleNext(playAt){
            if (!isPlaying || !tireGain) return;
            const src   = ctx.createBufferSource();
            src.buffer  = tireBuf;
            src._GE90_TAG = true;
            const xGain = ctx.createGain();
            xGain._GE90_TAG = true;
            xGain.gain.setValueAtTime(0, playAt);
            xGain.gain.linearRampToValueAtTime(1, playAt + XFADE_SEC);
            xGain.gain.setValueAtTime(1, playAt + bufDur - XFADE_SEC);
            xGain.gain.linearRampToValueAtTime(0, playAt + bufDur);
            src.connect(xGain);
            xGain.connect(tireGain);
            src.start(playAt);
            const nextStartAt  = playAt + bufDur - XFADE_SEC;
            const timeUntilNext = (nextStartAt - ctx.currentTime) * 1000;
            setTimeout(() => scheduleNext(nextStartAt), Math.max(0, timeUntilNext - 50));
        }
        scheduleNext(ctx.currentTime);
    }
    function startTire(){
        if (isPlaying || !tireBuf) return;
        tireGain = ctx.createGain();
        tireGain._GE90_TAG = true;
        tireGain.gain.setValueAtTime(0, ctx.currentTime);
        tireGain.connect(master);
        window[IP+'_tireGain'] = tireGain;
        isPlaying = true;
        scheduleTireLoop();
    }
    function stopTire(){
        if (!isPlaying) return;
        isPlaying    = false;
        smoothedGain = 0;
        try {
            tireGain.gain.cancelAndHoldAtTime(ctx.currentTime);
            tireGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
            setTimeout(() => {
                try { tireGain.disconnect(); } catch(e){}
                tireGain = null;
                window[IP+'_tireGain'] = null;
            }, 600);
        } catch(e){}
    }
    setInterval(async () => {
        try {
            const effectiveMuted = window[IP+'_persistentlyMuted'] ||
                                   window[IP+'_userMuted'] ||
                                   window[IP+'_paused'];
            const camView  = window.geofs?.camera?.currentView || '';
            const viewType = (typeof getViewType === 'function')
                ? getViewType()
                : (window[IP+'_viewType'] || camView || 'exterior');
            const inst       = window.geofs?.aircraft?.instance;
            const isGrounded = !!(inst?.groundContact);
            if (!window[IP+'_tireGroundTicks']) window[IP+'_tireGroundTicks'] = 0;
            if (effectiveMuted || EXCLUDED_VIEWS.includes(viewType)) {
                window[IP+'_tireGroundTicks'] = 0;
                if (isPlaying) stopTire();
                return;
            }
            if (!isGrounded) {
                window[IP+'_tireGroundTicks']++;
                if (window[IP+'_tireGroundTicks'] >= GROUND_DEBOUNCE) {
                    if (isPlaying) stopTire();
                }
                return;
            }
            window[IP+'_tireGroundTicks'] = 0;
            const speedMps = inst?.groundSpeed ?? inst?.velocityScalar ?? 0;
            const speedKts = speedMps * 1.94384;
            const t = Math.max(0, Math.min(1,
                (speedKts - SPEED_MIN_KTS) / (SPEED_MAX_KTS - SPEED_MIN_KTS)
            ));
            const targetGain = t * VOL_MAX;
            if (targetGain < 0.001 && !isPlaying) return;
            if (!tireBuf) { await loadTireBuf(); return; }
            if (!isPlaying) startTire();
            smoothedGain += (targetGain - smoothedGain) * SMOOTH_ALPHA;
            if (tireGain) {
                tireGain.gain.cancelAndHoldAtTime(ctx.currentTime);
                tireGain.gain.setTargetAtTime(smoothedGain, ctx.currentTime, 0.15);
            }
        } catch(e){}
    }, POLL_MS);
})();
        (async function setupAmbiences(){
          try {
            if (!window[IP+'_ambienceCockpitA'] ||
                !window[IP+'_ambienceCockpitB'] ||
                !window[IP+'_ambienceWing2'] ||
                !window[IP+'_ambienceWing2Air'] ||
                !window[IP+'_ambienceWing2AirB'] ||
                !window[IP+'_ambienceExterior']) {
              const createSeamlessBuffer = (srcBuf, fadeSec = 1.2) => {
    const sr = srcBuf.sampleRate;
    const length = srcBuf.length;
    const maxFadeSec = (length / sr) * 0.25;
    const effectiveFadeSec = Math.min(fadeSec, maxFadeSec);
    const fadeSamples = Math.floor(effectiveFadeSec * sr);
    if (fadeSamples < 8) return srcBuf;
    const out = ctx.createBuffer(srcBuf.numberOfChannels, length, sr);
    for (let ch = 0; ch < srcBuf.numberOfChannels; ch++) {
        const inData = srcBuf.getChannelData(ch);
        const outData = out.getChannelData(ch);
        for (let i = 0; i < length; i++) outData[i] = inData[i];
        for (let i = 0; i < fadeSamples; i++) {
            const x = i / fadeSamples;
            const fadeOut = Math.cos(x * Math.PI / 2);
            const fadeIn  = Math.sin(x * Math.PI / 2);
            const tailIdx = length - fadeSamples + i;
            outData[tailIdx] = inData[tailIdx] * fadeOut + inData[i] * fadeIn;
        }
    }
    out._geLoopStart = fadeSamples / sr;
    return out;
};
const loadAmbience = async (url, options = {}) => {
    const { offset = 0, jitter = false, lpfFreq = null, seamless = false, direct = false, battery = false } = options;
    const rawBuf = await fetch(url, { mode: 'cors' })
      .then(r => r.arrayBuffer())
      .then(ab => ctx.decodeAudioData(ab));
    const buf = createSeamlessBuffer(rawBuf, 1.2);
                const ambGain = ctx.createGain();
                ambGain.gain.setValueAtTime(0, ctx.currentTime);
                ambGain._GE90_TAG = true;
                let nodeChainHead = ambGain;
                let lpf = null;
                if (lpfFreq) {
                  lpf = ctx.createBiquadFilter();
                  lpf.type = "lowpass";
                  lpf.frequency.setValueAtTime(lpfFreq, ctx.currentTime);
                  lpf.Q.setValueAtTime(0.7, ctx.currentTime);
                  lpf._GE90_TAG = true;
                  ambGain.connect(lpf);
                  nodeChainHead = lpf;
                }
                const _ambDest = direct ? (window[IP+'_finalMaster'] || master) : master;
                if (B.hybrid && battery) {
                  const bg = ctx.createGain();
                  bg._GE90_TAG = true;
                  bg.gain.setValueAtTime(0, ctx.currentTime);
                  nodeChainHead.connect(bg);
                  bg.connect(_ambDest);
                  (window['_GE90A330X_batGates'] = window['_GE90A330X_batGates'] || []).push(bg);
                } else {
                  nodeChainHead.connect(_ambDest);
                }
                const ambSrc = ctx.createBufferSource();
                ambSrc.buffer = buf;
                ambSrc.loop = true;
                if ((seamless || B.mix.ambSeamlessLoop) && buf._geLoopStart) { ambSrc.loopStart = buf._geLoopStart; ambSrc.loopEnd = buf.duration; }
                ambSrc._GE90_TAG = true;
                ambSrc.connect(ambGain);
                ambSrc.start(ctx.currentTime + offset);
                let jitterTimer = null;
                if (jitter && B.mix.ambJitter !== false) {
                  jitterTimer = setInterval(()=>{
                    try {
                      const base = 1.0;
                      const delta = (Math.random() * 0.006) - 0.003;
                      ambSrc.playbackRate.setValueAtTime(base + delta, ctx.currentTime);
                    } catch(e){}
                  }, 8000 + Math.random()*4000);
                }
                return { ambSrc, ambGain, jitterTimer, lpf };
              };
              if (B.assets.ambUpper && B.mix.upperAmb && !B.hybrid && !window[IP+'_ambienceUpper'] && !window[IP+'_ambienceUpperLoading']) {
                window[IP+'_ambienceUpperLoading'] = true;
                loadAmbience(B.assets.ambUpper, { battery: true, offset: 0.0, jitter: false, seamless: true })
                  .then(h => { window[IP+'_ambienceUpper'] = h; })
                  .catch(e => console.warn("[GE90] upper ambience load failed", e))
                  .finally(() => { window[IP+'_ambienceUpperLoading'] = false; });
              }
              window[IP+'_ambienceCockpitA'] = B.hybrid ? null : await loadAmbience(B.assets.ambCockpit, {
                offset: 0.0,
                jitter: true
              });
              window[IP+'_ambienceCockpitB'] = B.hybrid ? null : await loadAmbience(B.assets.ambCockpit, {
                offset: 1.5 + Math.random()*2.5,
                jitter: true
              });
              window[IP+'_ambienceWing2'] = await loadAmbience(B.assets.ambWing2, { battery: true,
                offset: 0.0,
                jitter: true
              });
window[IP+'_ambienceWing2Air'] = await loadAmbience(B.assets.ambWing2Air, { battery: true,
                offset: 0.0,
                jitter: true
              });
              window[IP+'_ambienceWing2AirB'] = await loadAmbience(B.assets.ambWing2Air, { battery: true,
                offset: 1.5 + Math.random()*2.5,
                jitter: true
              });
              window[IP+'_ambienceExterior'] = await loadAmbience(B.assets.ambExterior, {
                offset: 0.0,
                jitter: true,
                lpfFreq: B.mix.exteriorLpfFreq,
                direct: true
              });
            }
          } catch(e){
            console.warn("[GE90] ambience load failed", e);
          }
        })();
(function setupConfigWarningAlarm(){
    const ctx = window[IP+'_audioCtx'];
    const master = window[IP+'_master'];
    if (!ctx || !master) return;
    const THROTTLE_MAX_THRESHOLD = 0.97;
    const FLAPS_OUT_THRESHOLD    = 0.01;
    const POLL_MS   = 150;
    const FADE_IN   = 0.15;
    const FADE_OUT  = 0.25;
    let alarmBuf     = null;
    let alarmLoading = false;
    let alarmSrc     = null;
    let alarmGain    = null;
    let alarmActive  = false;
    async function loadAlarmBuffer(){
        if (alarmBuf || alarmLoading) return;
        alarmLoading = true;
        try {
            const r = await fetch(B.assets.configAlarm, { mode: "cors" });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const ab = await r.arrayBuffer();
            const decoded = await ctx.decodeAudioData(ab);
            alarmBuf = window._GE_seamlessLoopBuffer(ctx, decoded, 0.05);
        } catch(e){
            console.warn("[GE90 ConfigWarning] buffer load failed", e);
        } finally {
            alarmLoading = false;
        }
    }
    loadAlarmBuffer();
    function startAlarm(){
        if (alarmActive || !alarmBuf) return;
        const src = ctx.createBufferSource();
        src.buffer = alarmBuf;
        src.loop = true;
        src._GE90_TAG = true;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, ctx.currentTime);
        g._GE90_TAG = true;
        src.connect(g);
        let _fxIn = null;
        try { if (typeof window._GE_cockpitFxInput === 'function') _fxIn = window._GE_cockpitFxInput(ctx, master); } catch(e){}
        g.connect(_fxIn || master);
        src.start(0);
        g.gain.linearRampToValueAtTime(1.0, ctx.currentTime + FADE_IN);
        alarmSrc  = src;
        alarmGain = g;
        alarmActive = true;
    }
    function stopAlarm(){
        if (!alarmActive) return;
        try {
            const src = alarmSrc;
            const g   = alarmGain;
            alarmActive = false;
            if (g) {
                g.gain.cancelScheduledValues(ctx.currentTime);
                g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
                g.gain.linearRampToValueAtTime(0, ctx.currentTime + FADE_OUT);
            }
            setTimeout(() => {
                try { if (src) { src.stop(0); src.disconnect(); } } catch(e){}
                try { if (g) g.disconnect(); } catch(e){}
            }, (FADE_OUT * 1000) + 60);
            alarmSrc  = null;
            alarmGain = null;
        } catch(e){
            console.warn("[GE90 ConfigWarning] stopAlarm failed", e);
        }
    }
    setInterval(async () => {
        try {
            if (!window[IP+'_active']) { stopAlarm(); return; }
            const effectiveMuted =
                !!window[IP+'_userMuted'] ||
                !!window[IP+'_siteMuted'] ||
                !!window[IP+'_paused'] ||
                !!window[IP+'_persistentlyMuted'];
            const view = (typeof getViewType === "function")
                ? getViewType()
                : (window[IP+'_viewType'] || "exterior");
            const inst = window.geofs?.aircraft?.instance;
            const grounded = !!(inst?.groundContact);
            const throttle = window.geofs?.animation?.values?.throttle;
            const flapsPosition = window.geofs?.animation?.values?.flapsPosition;
            const maxThrust = (typeof throttle === "number") && throttle >= THROTTLE_MAX_THRESHOLD;
            const noFlapsOut = (typeof flapsPosition === "number") && flapsPosition <= FLAPS_OUT_THRESHOLD;
            // with the A330 Expansion the warning follows its power state: silent when dark/unpowered or while paused
            let powered = true;
            if (B.hybrid) { try { powered = !!(window._GE_hybridActive() && window._GE_a330xCabinPower() && !window._GE_a330xFrozen()); } catch(e){ powered = false; } }
            const shouldPlay = grounded && maxThrust && noFlapsOut && view === "cockpit" && !effectiveMuted && powered;
            if (shouldPlay) {
                if (!alarmBuf) { await loadAlarmBuffer(); return; }
                startAlarm();
            } else {
                stopAlarm();
            }
        } catch(e){
            console.warn("[GE90 ConfigWarning] poll error", e);
        }
    }, POLL_MS);
})();
(function setupRainSound(){
    const ctx = window[IP+'_audioCtx'];
    const finalMaster = window[IP+'_finalMaster'] || window[IP+'_master'];
    if (!ctx || !finalMaster) return;
    let rainBuf = null;
    let rainSrc = null;
    let rainGain = null;
    async function loadRainBuffer(){
        if (rainBuf) return rainBuf;
        try {
            const r = await fetch(B.assets.rain, { mode: "cors" });
            const ab = await r.arrayBuffer();
            rainBuf = await ctx.decodeAudioData(ab);
        } catch(e){
            console.warn("[GE90 Rain] load failed", e);
        }
        return rainBuf;
    }
    function startRain(){
        if (rainSrc || !rainBuf) return;
        rainSrc = ctx.createBufferSource();
        rainSrc.buffer = window._GE_seamlessLoopBuffer(ctx, rainBuf, 1.0);
        rainSrc.loop = true;
        rainSrc._GE90_TAG = true;
        rainGain = ctx.createGain();
        rainGain.gain.value = 0;
        rainGain._GE90_TAG = true;
        rainSrc.connect(rainGain);
        rainGain.connect(finalMaster);
        if (Array.isArray(window[IP+'_interior_nodes'])) {
            window[IP+'_interior_nodes'].push(rainGain);
        }
        rainSrc.start(0);
    }
    function stopRain(){
        if (!rainSrc) return;
        try {
            rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
            setTimeout(() => {
                try { rainSrc.stop(); } catch(e){}
                rainSrc = null;
                rainGain = null;
            }, 400);
        } catch(e){}
    }
    function isRaining(){
        try {
            const p = geofs?.fx?.precipitation;
            if (!p) return false;
            return p.type === "rain";
        } catch(e){
            return false;
        }
    }
    function isCockpitView(){
        try {
            const v = String(geofs.camera.currentView || "").toLowerCase();
            return (
                v.includes("cockpit") ||
                v.includes("pilot") ||
                v.includes("interior")
            );
        } catch(e){
            return false;
        }
    }
    setInterval(async () => {
        try {
            const cockpitView = isCockpitView();
            const muted =
                window[IP+'_persistentlyMuted'] ||
                window[IP+'_userMuted'] ||
                window[IP+'_paused'] ||
                window[IP+'_muted'] ||
                window[IP+'_siteMuted'];
            if (!rainBuf) await loadRainBuffer();
            const raining = isRaining();
            if (cockpitView && !muted && raining) {
                startRain();
                if (rainGain) {
                    const targetGain = 0.35;
                    rainGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.20);
                }
            } else {
                stopRain();
            }
        } catch(e){
            console.warn("[GE90 Rain] controller error", e);
        }
    }, 200);
})();
        function detectSiteMuted(){
          try {
            if (window.Howler && typeof window.Howler._muted !== 'undefined')
              return !!window.Howler._muted;
            const medias = Array.from(document.querySelectorAll('audio,video'));
            const userMutedMedias = medias.filter(m => !m._GE90_FORCED_MUTE_BY_PACK && !m._GE_safetyViewGated && !m._GE_other);
            if (!userMutedMedias.length) return false;
            return userMutedMedias.every(m => m.muted || m.volume === 0);
          } catch(e){
            return false;
          }
        }
(function(){
  const POLL_MS = 120;
  const DEBOUNCE_MS = 500;
  const SPAWN_PROTECT_MS = window.SPAWN_PROTECTION_MS || 5000;
  let _et_buf = null;
  let _et_poll = null;
  let _et_lastState = null;
  let _et_lastToggle = 0;
  async function _et_load(){
    if (B.hybrid) return null;
    if (_et_buf) return _et_buf;
    try {
      const r = await fetch(B.assets.engineToggle, { mode: 'cors' });
      const ab = await r.arrayBuffer();
      _et_buf = await ctx.decodeAudioData(ab);
    } catch (e) {
      console.warn("[GE90 EngineToggle] load failed", e);
    }
    return _et_buf;
  }
  function _et_playOnce(gain = 0.6){
    try {
      if (!ctx || !_et_buf) return;
      const view = (typeof getViewType === 'function') ? getViewType() : (window[IP+'_viewType'] || 'exterior');
      if (view !== 'cockpit' && !/jump/i.test(view) && view !== 'vc') return;
      const src = ctx.createBufferSource();
      src.buffer = _et_buf;
      src.loop = false;
      src.playbackRate.setValueAtTime(1.0, ctx.currentTime);
      src._GE90_TAG = true;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g._GE90_TAG = true;
      src.connect(g);
      const outNode = window[IP+'_finalMaster'] || master || ctx.destination;
      g.connect(outNode);
      src.start(ctx.currentTime);
      const cleanupMs = Math.round((_et_buf.duration || 2) * 1000 + 200);
      setTimeout(()=>{
        try { src.stop(); } catch(e){}
        try { src.disconnect(); } catch(e){}
        try { g.disconnect(); } catch(e){}
      }, cleanupMs);
    } catch (e) {
      console.warn("[GE90 EngineToggle] play error", e);
    }
  }
  function _readEngineState(){
    try {
      const inst = window.geofs?.aircraft?.instance;
      if (!inst) return null;
      const engine = inst.engine || inst.engines?.[0] || null;
      if (!engine) return null;
      const candidates = [
        engine.on,
        engine.running,
        engine.isRunning,
        engine.master,
        engine.starter,
        engine.starterOn,
        engine.runningState,
        engine.state
      ];
      for (const c of candidates) {
        if (typeof c === 'boolean') return c;
        if (typeof c === 'number') return c > 0;
        if (typeof c === 'string' && (c === 'on' || c === 'running' || c === '1')) return true;
      }
      if (typeof engine.rpm === 'number' && !isNaN(engine.rpm)) {
        return engine.rpm > 50;
      }
      return null;
    } catch(e){
      return null;
    }
  }
  function _et_start(){
    if (_et_poll) return;
    _et_poll = setInterval(async ()=>{
      try {
        const now = performance.now();
        const timeSinceSpawn = (window[IP+'_spawnTime']) ? (now - window[IP+'_spawnTime']) : 0;
        const spawnProtected = timeSinceSpawn < SPAWN_PROTECT_MS;
        const state = _readEngineState();
        if (state === null) return;
        if (_et_lastState === null) {
          _et_lastState = state;
          return;
        }
        if (state !== _et_lastState && (now - _et_lastToggle) > DEBOUNCE_MS && !spawnProtected) {
          _et_lastToggle = now;
          await _et_load();
          _et_playOnce(0.4);
        }
        _et_lastState = state;
      } catch(e){
        console.warn("[GE90 EngineToggle] poll error", e);
      }
    }, POLL_MS);
  }
  (function waitForReady(){
    if (typeof ctx !== 'undefined' && ctx && (window[IP+'_finalMaster'] || master)) {
      _et_start();
    } else {
      setTimeout(waitForReady, 250);
    }
  })();
  window[NP+'_testEngineToggleSound'] = async function(){
    await _et_load();
    _et_playOnce(0.6);
  };
})();
        (function setupFlapSounds(){
          const ctx = window[IP+'_audioCtx'];
          const master = window[IP+'_master'];
          if (!ctx || !master) return;
          let lastFlap = null;
          let lastMovementTime = 0;
          let lastFlapActivityTime = 0;
          let lastSeenFlapTarget = null;
          const FLAP_POS_EPS = 0.00001;
          const FLAP_STALL_MS = (B.mix && B.mix.flapStallMs != null) ? B.mix.flapStallMs : 400;
          let clickBuf = null;
          let humBuf = null;
          let humSrc = null;
          let humGain = null;
          let clickDebounceTime = 0;
          const FLAP_CLICK_HOLDOFF_MS = 300;
          const FLAP_TARGET_EPS = 0.0005;
          const FLAP_CLICK_STEAL_FADE = 0.008;
          let clickVoice = null;
          async function loadBuffers(){
            try {
              if (!clickBuf) {
                try {
                  const r = await fetch(B.assets.flapClick, {mode:"cors"});
                  if (!r.ok) throw new Error(`HTTP ${r.status}`);
                  const ab = await r.arrayBuffer();
                  clickBuf = await ctx.decodeAudioData(ab);
                } catch(e) {
                  console.warn("[GE90 Flap] Click buffer failed, creating fallback:", e);
                  clickBuf = createClickFallback();
                }
              }
              if (!humBuf) {
                try {
                  const r = await fetch(B.assets.flapHum, {mode:"cors"});
                  if (!r.ok) throw new Error(`HTTP ${r.status}`);
                  const ab = await r.arrayBuffer();
                  humBuf = await ctx.decodeAudioData(ab);
                } catch(e) {
                  console.warn("[GE90 Flap] Hum buffer failed, creating fallback:", e);
                  humBuf = createHumFallback();
                }
              }
              await loadMotorBuffers();
            } catch(e){
              console.warn("[GE90 Flap] Buffer load failed:", e);
            }
          }
          function createClickFallback(){
            const duration = 0.1;
            const sampleRate = ctx.sampleRate;
            const frames = duration * sampleRate;
            const buffer = ctx.createBuffer(1, frames, sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < frames; i++) {
              if (i < 100) {
                data[i] = (Math.random() - 0.5) * 0.5;
              } else {
                data[i] = 0;
              }
            }
            return buffer;
          }
          function createHumFallback(){
            const duration = 2.0;
            const sampleRate = ctx.sampleRate;
            const frames = duration * sampleRate;
            const buffer = ctx.createBuffer(1, frames, sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < frames; i++) {
              const t = i / sampleRate;
              data[i] = (Math.sin(2 * Math.PI * 60 * t) * 0.1 +
                        Math.sin(2 * Math.PI * 120 * t) * 0.05 +
                        Math.sin(2 * Math.PI * 180 * t) * 0.03 +
                        (Math.random() - 0.5) * 0.02) * 0.3;
            }
            return buffer;
          }
          function playClick(){
            try {
              if (!clickBuf) return;
              if (ctx.state !== 'running') return;
              const t = ctx.currentTime;
              if (clickVoice) {
                fadeOutVoice(clickVoice, t, FLAP_CLICK_STEAL_FADE);
                clickVoice = null;
              }
              const src = ctx.createBufferSource();
              src.buffer = clickBuf;
              src._GE90_TAG = true;
              const g = ctx.createGain();
              g.gain.value = 1.35 * ((B.mix && B.mix.flapVolMul) || 1);
              g._GE90_TAG = true;
              src.connect(g);
              g.connect(master);
              const voice = { src, gain: g };
              src.onended = () => { if (clickVoice === voice) clickVoice = null; };
              clickVoice = voice;
              src.start(t);
            } catch(e){
              console.warn("[GE90 Flap] Click failed", e);
            }
          }
          let motorBufs   = null;
          let motorState  = 'idle';
          let motorVoice_ = null;
          let motorTimer  = null;
          let motorVol    = 0.6;
          let motorFailed = false;
          const MOTOR_XFADE = (B.assets.flapMotor && B.assets.flapMotor.crossfade) || 0.12;
          const MOTOR_END_TRIM = (B.assets.flapMotor && B.assets.flapMotor.endVolume != null) ? Number(B.assets.flapMotor.endVolume) : 1;
          const MOTOR_SPLICE = !!(B.assets.flapMotor && B.assets.flapMotor.transition === 'splice');
          const SPLICE_LOOKAHEAD = 0.025;
          const SPLICE_WINDOW    = 0.05;
          const SPLICE_ATTACK    = 0.004;
          const SPLICE_FADE_IN   = (B.assets.flapMotor && B.assets.flapMotor.fadeIn  != null) ? B.assets.flapMotor.fadeIn  : SPLICE_ATTACK;
          const SPLICE_FADE_OUT  = (B.assets.flapMotor && B.assets.flapMotor.fadeOut != null) ? B.assets.flapMotor.fadeOut : 0;
          const CF_FADE_IN  = (B.assets.flapMotor && B.assets.flapMotor.fadeIn  != null) ? Number(B.assets.flapMotor.fadeIn)  : 0.04;
          const CF_FADE_OUT = (B.assets.flapMotor && B.assets.flapMotor.fadeOut != null) ? Number(B.assets.flapMotor.fadeOut) : 0;
          let motorData        = null;
          let motorPrevVoice_  = null;
          let motorPrevUntil_  = 0;
          let motorEndStartAt_ = 0;
          function motorEnabled(){ return !!(B.assets.flapMotor && motorBufs); }
          async function loadMotorBuffers(){
            const cfg = B.assets.flapMotor;
            if (!cfg || motorBufs || motorFailed) return;
            try {
              const [s, l, e] = await Promise.all(['start','loop','end'].map(async k => {
                const r = await fetch(cfg[k], { mode: 'cors' });
                if (!r.ok) throw new Error(k + ' HTTP ' + r.status);
                return ctx.decodeAudioData(await r.arrayBuffer());
              }));
              motorBufs = {
                start: s,
                loop:  MOTOR_SPLICE ? l : window._GE_seamlessLoopBuffer(ctx, l, 0.2),
                end:   e
              };
              try { console.log('[GEFMOD Flap] clip lengths (s) start/loop/end:', s.duration.toFixed(3), l.duration.toFixed(3), e.duration.toFixed(3),
                                '| fadeIn', CF_FADE_IN, 'fadeOut', CF_FADE_OUT, 'xfade', MOTOR_XFADE); } catch(_){}
              if (MOTOR_SPLICE) motorData = { start: s.getChannelData(0), loop: l.getChannelData(0), end: e.getChannelData(0) };
            } catch(err){
              motorFailed = true;
              console.warn('[GEFMOD Flap] motor clips failed, using single-loop hum', err);
            }
          }
          function newMotorVoice(buf, loop){
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = !!loop;
            src._GE90_TAG = true;
            const env = ctx.createGain();
            env.gain.value = 0;
            env._GE90_TAG = true;
            const trim = (motorBufs && buf === motorBufs.end) ? MOTOR_END_TRIM : 1;
            const lvl = ctx.createGain();
            lvl.gain.value = motorVol * trim;
            lvl._GE90_TAG = true;
            src.connect(env);
            env.connect(lvl);
            lvl.connect(master);
            return { src, gain: env, lvl, trim };
          }
          function fadeOutVoice(v, at, dur){
            if (!v) return;
            try {
              v.gain.gain.cancelScheduledValues(at);
              v.gain.gain.setValueAtTime(v.gain.gain.value, at);
              v.gain.gain.linearRampToValueAtTime(0, at + dur);
              v.src.stop(at + dur + 0.02);
            } catch(e){}
          }
          function envFadeIn(v, at, dur){
            const g = v.gain.gain;
            g.setValueAtTime(0, at);
            g.linearRampToValueAtTime(0.7071, at + dur * 0.5);
            g.linearRampToValueAtTime(1, at + dur);
          }
          function envFadeOutScheduled(v, at, dur){
            const g = v.gain.gain;
            g.setValueAtTime(1, at);
            g.linearRampToValueAtTime(0.7071, at + dur * 0.5);
            g.linearRampToValueAtTime(0, at + dur);
          }
          function clearMotorTimer(){
            if (motorTimer) { clearTimeout(motorTimer); motorTimer = null; }
          }
          let motorLoopVoice_ = null;
          let motorLoopAt_    = 0;
          let motorEndAt_     = 0;
          function motorAllVoices(){
            return [motorVoice_, motorLoopVoice_, motorPrevVoice_].filter(Boolean);
          }
          function motorSettle(){
            if (!motorBufs) return;
            const now = ctx.currentTime;
            if (motorPrevVoice_ && now >= motorPrevUntil_) motorPrevVoice_ = null;
            if (motorState === 'starting' && motorLoopVoice_ && now >= motorLoopAt_) {
              if (!MOTOR_SPLICE && motorVoice_ && motorVoice_ !== motorLoopVoice_) {
                motorPrevVoice_ = motorVoice_;
                motorPrevUntil_ = motorLoopAt_ + MOTOR_XFADE + 0.06;
              }
              motorVoice_ = motorLoopVoice_;
              humSrc = motorLoopVoice_.src;
              motorState = 'looping';
            } else if (motorState === 'ending' && now >= motorEndAt_) {
              motorVoice_ = null;
              motorLoopVoice_ = null;
              motorState = 'idle';
            }
          }
          function motorBeginLoop(at, prev){
            if (!MOTOR_SPLICE && motorPrevVoice_ && motorPrevVoice_ !== prev) { fadeOutVoice(motorPrevVoice_, at, 0.03); motorPrevVoice_ = null; }
            const v = newMotorVoice(motorBufs.loop, true);
            envFadeIn(v, at, MOTOR_XFADE);
            v.src.start(at);
            fadeOutVoice(prev, at, MOTOR_XFADE);
            motorVoice_ = v;
            motorLoopVoice_ = v;
            humSrc = v.src;
            motorState = 'looping';
          }
          function motorStart(volume){
            if (MOTOR_SPLICE) return motorStartSplice(volume);
            motorSettle();
            motorVol = volume;
            if (motorState === 'starting' || motorState === 'looping') {
              motorAllVoices().forEach(v => v.lvl.gain.setTargetAtTime(motorVol * (v.trim || 1), ctx.currentTime, 0.08));
              return;
            }
            if (motorState === 'ending') {
              clearMotorTimer();
              motorBeginLoop(ctx.currentTime, motorVoice_);
              return;
            }
            const t0 = ctx.currentTime;
            const loopAt = t0 + Math.max(0.05, motorBufs.start.duration - MOTOR_XFADE);
            const startV = newMotorVoice(motorBufs.start, false);
            startV.gain.gain.setValueAtTime(0, t0);
            startV.gain.gain.linearRampToValueAtTime(1, t0 + Math.max(0.005, Math.min(CF_FADE_IN, loopAt - t0 - 0.005)));
            envFadeOutScheduled(startV, loopAt, MOTOR_XFADE);
            startV.src.start(t0);
            startV.src.stop(loopAt + MOTOR_XFADE + 0.05);
            const loopV = newMotorVoice(motorBufs.loop, true);
            envFadeIn(loopV, loopAt, MOTOR_XFADE);
            loopV.src.start(loopAt);
            clearMotorTimer();
            motorLoopVoice_ = loopV;
            motorLoopAt_ = loopAt;
            motorVoice_ = startV;
            humSrc = startV.src;
            motorState = 'starting';
          }
          function motorStop(){
            if (MOTOR_SPLICE) return motorStopSplice();
            motorSettle();
            if (motorState === 'idle' || motorState === 'ending') return;
            clearMotorTimer();
            const at = ctx.currentTime;
            let prev = motorVoice_;
            if (!MOTOR_SPLICE && motorPrevVoice_ && motorPrevVoice_ !== prev) { fadeOutVoice(motorPrevVoice_, at, 0.03); motorPrevVoice_ = null; }
            if (motorState === 'starting' && motorLoopVoice_) {
              try { motorLoopVoice_.gain.gain.cancelScheduledValues(0); } catch(e){}
              try { motorLoopVoice_.src.stop(at); } catch(e){}
            }
            const v = newMotorVoice(motorBufs.end, false);
            envFadeIn(v, at, MOTOR_XFADE);
            const _cfOut = Math.max(0, Math.min(CF_FADE_OUT, motorBufs.end.duration - MOTOR_XFADE - 0.01));
            if (_cfOut > 0) {
              const _tEnd = at + motorBufs.end.duration;
              v.gain.gain.setValueAtTime(1, _tEnd - _cfOut);
              v.gain.gain.linearRampToValueAtTime(0, _tEnd);
            }
            v.src.start(at);
            fadeOutVoice(prev, at, MOTOR_XFADE);
            motorVoice_ = v;
            motorLoopVoice_ = null;
            motorState = 'ending';
            motorEndAt_ = at + motorBufs.end.duration + 0.1;
            humSrc = null;
          }
          function spliceCost(a, b, d0, d1){
            return Math.abs(d0 - b) + 0.5 * Math.abs((d1 - d0) - (b - a));
          }
          function spliceFindCut(src, lo, hi, dst, wrap){
            const n = src.length, d0 = dst[0], d1 = dst[1];
            let bestI = -1, bestC = Infinity;
            for (let i = lo; i < hi; i++) {
              let p = i;
              if (wrap) p = ((i % n) + n) % n;
              else if (p < 2 || p >= n) continue;
              const c = spliceCost(src[(p - 2 + n) % n], src[(p - 1 + n) % n], d0, d1);
              if (c < bestC) { bestC = c; bestI = i; }
            }
            return bestI;
          }
          function spliceFindEntry(dst, lo, hi, a, b){
            let bestR = lo, bestC = Infinity;
            for (let r = lo; r < hi - 1; r++) {
              const c = spliceCost(a, b, dst[r], dst[r + 1]);
              if (c < bestC) { bestC = c; bestR = r; }
            }
            return bestR;
          }
          function spliceVoice(buf, data, loop, at, off){
            const v = newMotorVoice(buf, loop);
            v.gain.gain.value = 1;
            v.buf = buf; v.data = data; v.loop = !!loop; v.at = at; v.off = off || 0;
            return v;
          }
          function spliceKill(v){
            if (!v) return;
            try { v.gain.gain.cancelScheduledValues(0); v.gain.gain.value = 0; } catch(e){}
            try { v.src.stop(0); } catch(e){}
          }
          function spliceFadeOutLen(){
            return Math.max(0, Math.min(SPLICE_FADE_OUT, motorBufs.end.duration * 0.5));
          }
          function motorStartSplice(volume){
            motorSettle();
            motorVol = volume;
            if (motorState === 'starting' || motorState === 'looping') {
              motorAllVoices().forEach(v => v.lvl.gain.setTargetAtTime(motorVol * (v.trim || 1), ctx.currentTime, 0.08));
              return;
            }
            if (motorState === 'ending') return spliceResumeFromEnd();
            const rate = ctx.sampleRate;
            const t0 = ctx.currentTime;
            const sBuf = motorBufs.start, lBuf = motorBufs.loop;
            const sData = motorData.start, lData = motorData.loop;
            const loopAt = t0 + sBuf.duration;
            const r = spliceFindEntry(lData, 0, Math.min(lData.length - 1, Math.round(SPLICE_WINDOW * rate)),
                                      sData[sData.length - 2], sData[sData.length - 1]);
            const startV = spliceVoice(sBuf, sData, false, t0, 0);
            const fadeIn = Math.min(SPLICE_FADE_IN, sBuf.duration * 0.5);
            startV.gain.gain.setValueAtTime(0, t0);
            startV.gain.gain.linearRampToValueAtTime(1, t0 + fadeIn);
            startV.src.start(t0);
            const loopV = spliceVoice(lBuf, lData, true, loopAt, r);
            loopV.src.start(loopAt, r / rate);
            clearMotorTimer();
            motorVoice_ = startV;
            motorLoopVoice_ = loopV;
            motorLoopAt_ = loopAt;
            motorPrevVoice_ = null;
            humSrc = startV.src;
            motorState = 'starting';
          }
          function motorStopSplice(){
            motorSettle();
            if (motorState === 'idle' || motorState === 'ending') return;
            clearMotorTimer();
            const rate = ctx.sampleRate;
            const T0 = ctx.currentTime + SPLICE_LOOKAHEAD;
            const W = Math.round(SPLICE_WINDOW * rate);
            const eBuf = motorBufs.end, eData = motorData.end;
            let cur = motorVoice_, queuedLoop = null;
            if (motorState === 'starting' && motorLoopVoice_) {
              if (T0 + SPLICE_WINDOW >= motorLoopAt_) cur = motorLoopVoice_;
              else queuedLoop = motorLoopVoice_;
            }
            const lo = cur.off + Math.max(2, Math.ceil((T0 - cur.at) * rate));
            let hi = lo + W;
            if (!cur.loop) hi = Math.min(hi, cur.data.length);
            let i = (lo < hi) ? spliceFindCut(cur.data, lo, hi, eData, cur.loop) : -1;
            if (i < 0) i = cur.loop ? lo : cur.data.length;
            const tc = cur.at + (i - cur.off) / rate;
            const endV = spliceVoice(eBuf, eData, false, tc, 0);
            endV.src.start(tc);
            const fadeOut = spliceFadeOutLen();
            if (fadeOut > 0) {
              const tEnd = tc + eBuf.duration;
              endV.gain.gain.setValueAtTime(1, tEnd - fadeOut);
              endV.gain.gain.linearRampToValueAtTime(0, tEnd);
            }
            try { cur.src.stop(tc); } catch(e){}
            if (queuedLoop) spliceKill(queuedLoop);
            motorPrevVoice_ = cur;
            motorPrevUntil_ = tc;
            motorVoice_ = endV;
            motorLoopVoice_ = null;
            motorEndStartAt_ = tc;
            motorEndAt_ = tc + eBuf.duration + 0.1;
            motorState = 'ending';
            humSrc = null;
          }
          function spliceResumeFromEnd(){
            const rate = ctx.sampleRate;
            const T = ctx.currentTime + SPLICE_LOOKAHEAD;
            const lBuf = motorBufs.loop, lData = motorData.loop;
            const endV = motorVoice_;
            if (!endV || T >= endV.at + endV.buf.duration - Math.max(0.01, spliceFadeOutLen())) {
              motorPrevVoice_ = null;
              motorVoice_ = null;
              motorLoopVoice_ = null;
              motorState = 'idle';
              return motorStartSplice(motorVol);
            }
            let cur = endV;
            if (T < endV.at + 2 / rate && motorPrevVoice_) cur = motorPrevVoice_;
            const i = cur.off + Math.max(2, Math.ceil((T - cur.at) * rate));
            const n = cur.data.length;
            const a = cur.data[(i - 2 + n * 4) % n], b = cur.data[(i - 1 + n * 4) % n];
            const tcut = cur.at + (i - cur.off) / rate;
            const r = spliceFindEntry(lData, 0, lData.length - 1, a, b);
            const loopV = spliceVoice(lBuf, lData, true, tcut, r);
            loopV.src.start(tcut, r / rate);
            try { cur.src.stop(tcut); } catch(e){}
            if (cur !== endV) spliceKill(endV);
            motorPrevVoice_ = cur;
            motorPrevUntil_ = tcut;
            motorVoice_ = loopV;
            motorLoopVoice_ = loopV;
            motorState = 'looping';
            humSrc = loopV.src;
          }
          function startHum(volume = 0.3){
            volume *= ((B.mix && B.mix.flapVolMul) || 1);
            if (motorEnabled()) return motorStart(volume);
            try {
              if (!humBuf) return;
              stopHum();
              humSrc = ctx.createBufferSource();
              humSrc.buffer = window._GE_seamlessLoopBuffer(ctx, humBuf, 0.2);
              humSrc.loop = true;
              humSrc._GE90_TAG = true;
              humGain = ctx.createGain();
              humGain.gain.value = 0;
              humGain._GE90_TAG = true;
              humSrc.connect(humGain);
              humGain.connect(master);
              humSrc.start(0);
              const now = ctx.currentTime;
              const _fi = (B.mix && B.mix.flapHumFadeIn != null) ? Number(B.mix.flapHumFadeIn) : 0.5;
              humGain.gain.setValueAtTime(0, now);
              humGain.gain.linearRampToValueAtTime(volume, now + Math.max(0.01, _fi));
            } catch(e){
              console.warn("[GE90 Flap] Hum start failed", e);
            }
          }
          function stopHum(){
            if (motorEnabled() && motorState !== 'idle') return motorStop();
            if (humSrc) {
              try {
                const _src = humSrc, _gain = humGain;
                humSrc = null; humGain = null;
                const _fo = (B.mix && B.mix.flapHumFadeOut != null) ? Number(B.mix.flapHumFadeOut) : 0.8;
                const now = ctx.currentTime;
                if (_gain) {
                  _gain.gain.cancelScheduledValues(now);
                  _gain.gain.setValueAtTime(_gain.gain.value, now);
                  _gain.gain.linearRampToValueAtTime(0, now + _fo);
                }
                try { _src.stop(now + _fo + 0.05); } catch(e) {}
              } catch(e) {}
            }
          }
          function getViewType(){
  try {
    const cam = window.geofs?.camera;
    if (!cam) return "exterior";
    let s = cam.currentModeName || cam.currentView || cam.currentDefinition?.name || cam.mode || "";
    s = String(s).toLowerCase();
    if (!s) return "exterior";
    if (String(window.geofs?.aircraft?.instance?.id) === '6098' && /business/.test(s)) return 'wingEngine';
    if (/iae|v2500/.test(s)) return 'wingEngine';
    const V = B.views;
    if (V.cockpit.some(k => s.includes(k))) return "cockpit";
    if (V.hasWingEngine &&
        V.side.some(k => s.includes(k)) &&
        V.engine.some(k => s.includes(k))) return "wingEngine";
    if (V.wing2.some(k => s.includes(k))) return "wing2";
    return "exterior";
  } catch(e){
    return "exterior";
  }
}
          function setupFlapCommandListener(){
            let lastFlapsTarget = null;
            let lastTargetChangeTime = 0;
            setInterval(() => {
              try {
                const currentFlapsTarget = geofs?.animation?.values?.flapsTarget;
                if (currentFlapsTarget === undefined || currentFlapsTarget === null) {
                  return;
                }
                if (lastFlapsTarget === null) {
                  lastFlapsTarget = currentFlapsTarget;
                  return;
                }
                if (Math.abs(currentFlapsTarget - lastFlapsTarget) < FLAP_TARGET_EPS) {
                  return;
                }
                const now = performance.now();
                const wasSettled = (now - lastTargetChangeTime) >= FLAP_CLICK_HOLDOFF_MS;
                lastTargetChangeTime = now;
                lastFlapsTarget = currentFlapsTarget;
                try { flapPoll(); } catch(e){}
                if (wasSettled) handleFlapCommand();
              } catch(e) {
              }
            }, 50);
          }
          async function handleFlapCommand(){
            if (!window[IP+'_active']) return;
            const now = performance.now();
            if (now - clickDebounceTime < FLAP_CLICK_HOLDOFF_MS) {
              return;
            }
            clickDebounceTime = now;
            const view = getViewType();
            if (view === "cockpit") {
              playClick();
            } else {
            }
          }
          setupFlapCommandListener();
          let flapPolling = false;
          async function flapPoll(){
            if (flapPolling) return;
            flapPolling = true;
            try {
              motorSettle();
              const inst = geofs.aircraft.instance;
              if (!inst) return;
              let fl = null;
              const flapProps = {
                flapsPosition: inst.flapsPosition,
                flaps: inst.flaps,
                flapsTarget: inst.flapsTarget,
                'animation.values.flapsPosition': geofs?.animation?.values?.flapsPosition,
                'animation.values.flapsTarget': geofs?.animation?.values?.flapsTarget
              };
              for (const [prop, value] of Object.entries(flapProps)) {
                if (typeof value === "number" && !isNaN(value)) {
                  fl = value;
                  break;
                }
              }
              if (fl === null) return;
              await loadBuffers();
              if (lastFlap === null){
                lastFlap = fl;
                return;
              }
              const changeAmount = Math.abs(fl - lastFlap);
const ac = geofs.aircraft.instance.id;
let flapSensitivity = 0.002;
if (ac === 24) {
    flapSensitivity = 0.012;
}
else if (ac === 2973) {
    flapSensitivity = 0.0005;
}
const flapTargetVal = (typeof inst.flapsTarget === "number" && !isNaN(inst.flapsTarget))
  ? inst.flapsTarget
  : (typeof geofs?.animation?.values?.flapsTarget === "number" && !isNaN(geofs.animation.values.flapsTarget) ? geofs.animation.values.flapsTarget : null);
let isMoving = flapTargetVal !== null
  ? Math.abs(flapTargetVal - fl) > flapSensitivity
  : changeAmount > flapSensitivity;
const now = performance.now();
if (changeAmount > FLAP_POS_EPS ||
    (flapTargetVal !== null && lastSeenFlapTarget !== null && Math.abs(flapTargetVal - lastSeenFlapTarget) > FLAP_TARGET_EPS)) {
  lastFlapActivityTime = now;
}
if (flapTargetVal !== null) lastSeenFlapTarget = flapTargetVal;
if (isMoving && (now - lastFlapActivityTime) > FLAP_STALL_MS) isMoving = false;
if (isMoving) {
    lastMovementTime = now;
    const view = getViewType();
                if (view === "cockpit") {
                  if (!humSrc) {
                    startHum(B.hybrid ? 0.85 : 0.60);
                  }
                }
                if (view === "wing2") {
                  if (!humSrc) {
                    startHum(0.80);
                  }
                }
                if (view === "wingEngine") {
                  if (!humSrc) {
                    startHum(B.mix.flapHumWingEngine || 0.95);
                  }
                }
              } else if (humSrc && (now - lastMovementTime) > 500) {
                stopHum();
              }
              lastFlap = fl;
            } catch(e){
              console.warn("[GE90 Flap] Poll error", e);
            } finally {
              flapPolling = false;
            }
          }
          setInterval(flapPoll, 50);
          window['testFlapBuffers_'+SFX] = async function() {
            await loadBuffers();
            if (clickBuf) playClick();
            if (humBuf) startHum();
            setTimeout(() => stopHum(), 3000);
          };
          window['testGearSound_'+SFX] = async function() {
            const view = getViewType();
            await playGearMovement(view);
          };
(function setupSpoilerClick(){
    const ctx = window[IP+'_audioCtx'];
    const master = window[IP+'_master'];
    if (!ctx || !master) return;
    let spoilerBuf = null;
    let lastState = 0;
    let debounce = 0;
    async function loadSpoilerBuffer(){
        if (spoilerBuf) return spoilerBuf;
        try {
            const r = await fetch(B.assets.spoiler, { mode: "cors" });
            const ab = await r.arrayBuffer();
            spoilerBuf = await ctx.decodeAudioData(ab);
        } catch(e){
            console.warn("[GE90 Spoiler] load failed", e);
        }
        return spoilerBuf;
    }
    function playSpoilerClick(){
        if (!spoilerBuf) return;
        const view = (typeof getViewType === "function")
            ? getViewType()
            : (window[IP+'_viewType'] || "exterior");
        if (view !== "cockpit" && view !== "jumpseat") return;
        const src = ctx.createBufferSource();
        src.buffer = spoilerBuf;
        src._GE90_TAG = true;
        const g = ctx.createGain();
        g.gain.value = 0.75;
        g._GE90_TAG = true;
        src.connect(g);
        g.connect(master);
        src.start();
    }
setInterval(async () => {
    const now = performance.now();
    const val = geofs?.animation?.values?.airbrakesPosition;
    if (typeof val !== "number") return;
    let currentState;
    if (val > 0.05) {
        currentState = 1;
    } else {
        currentState = 0;
    }
    if (currentState !== lastState && (now - debounce) > 200) {
        debounce = now;
        await loadSpoilerBuffer();
        playSpoilerClick();
    }
    lastState = currentState;
}, 80);
})();
(function setupProximityEffect(){
    const ctx = window[IP+'_audioCtx'];
    if (!ctx) return;
    const POLL_MS           = 100;
    const SMOOTH_ALPHA_APPROACH = 0.35;
    const SMOOTH_ALPHA_RECEDE   = 0.75;
    const DEFAULT_DIST      = 64;
    const DIST_NEAR         = 160;
    const DIST_FAR          = 800;
    const DIST_FAR_VOL      = 550;
    const VOL_NEAR          = 1.05;
    const VOL_FAR           = 0.04;
    const LPF_NEAR_HZ       = 20000;
    const LPF_FAR_HZ        = 500;
    const PITCH_NEAR        = 1.00;
    const PITCH_FAR         = 1.00;
    const PAN_MAX       = (B.spatial && typeof B.spatial.maxPan === 'number') ? B.spatial.maxPan : 0.8;
    const PAN_NEAR_M    = 15;
    const PAN_FULL_M    = 60;
    const PAN_TAU       = 0.08;
    const PAN_UPDATE_S  = 0.04;
    const USE_LOG_MAPPING   = true;
    let smoothedDist = DEFAULT_DIST;
    let lastMode = null;
    // Velocity doppler: + radial speed = receding
    const DOPPLER_STRENGTH = 0.80;  // 1.0 = physically accurate
    const DOPPLER_MAX_UP   = 1.30;
    const DOPPLER_MAX_DOWN = 0.72;
    const DOPPLER_SMOOTH   = 0.40;  // lower = smoother
    let _dopLastDist = null, _dopLastT = 0, _dopVr = 0, _dopSamples = [];
    function _dopReset(){ _dopLastDist = null; _dopVr = 0; _dopSamples = []; }
    function _dopplerMult(rawDist){
        const now = performance.now();
        const dt = (now - _dopLastT) / 1000;
        if (_dopLastDist !== null && dt <= 0.02) return 1 / (1 + DOPPLER_STRENGTH * _dopVr / 343);
        if (_dopLastDist !== null && dt < 0.6) {
            _dopSamples.push(Math.max(-400, Math.min(400, (rawDist - _dopLastDist) / dt)));
            if (_dopSamples.length > 5) _dopSamples.shift();
            // median of the last 5 readings throws away one or two glitched ones
            const mid = [..._dopSamples].sort((a,b) => a-b)[Math.floor(_dopSamples.length/2)];
            if (_dopSamples.length >= 3) _dopVr += (mid - _dopVr) * DOPPLER_SMOOTH;
        } else if (dt >= 0.6) _dopReset();
        _dopLastDist = rawDist; _dopLastT = now;
        return Math.max(DOPPLER_MAX_DOWN, Math.min(DOPPLER_MAX_UP, 1 / (1 + DOPPLER_STRENGTH * _dopVr / 343)));
    }
    window[IP+'_proximityVolMult'] = 1.0;
    window[IP+'_proximityLpfHz'] = LPF_NEAR_HZ;
    window[IP+'_proximityPitchMult'] = 1.0;
    function clamp01(v){ return Math.max(0, Math.min(1, v)); }
    function llaToEcef(lat, lon, alt){
        const a = 6378137;
        const e2 = 0.00669437999014;
        const latR = lat * Math.PI/180;
        const lonR = lon * Math.PI/180;
        const N = a / Math.sqrt(1 - e2 * Math.sin(latR)**2);
        const x = (N + alt) * Math.cos(latR) * Math.cos(lonR);
        const y = (N + alt) * Math.cos(latR) * Math.sin(lonR);
        const z = (N * (1-e2) + alt) * Math.sin(latR);
        return { x, y, z };
    }
    function readCameraDistance(){
        try {
            const camPos = window.geofs?.camera?.cam?.position;
            const lla = window.geofs?.aircraft?.instance?.llaLocation;
            if (!camPos || !lla) return null;
            const acEcef = llaToEcef(lla[0], lla[1], lla[2]);
            const dx = camPos.x - acEcef.x;
            const dy = camPos.y - acEcef.y;
            const dz = camPos.z - acEcef.z;
            const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
            return isFinite(dist) ? dist : null;
        } catch(e){
            return null;
        }
    }
    function ensureProximityNodes(){
        if (!window[IP+'_proximityNodes']) window[IP+'_proximityNodes'] = {};
        const nodes = window[IP+'_proximityNodes'];
        ['idle','n1','toga','buzzsaw'].forEach(k => {
            if (nodes[k]) {
                if (!nodes[k].wiredToChain && window[IP+'_acousticChainInput']) {
                    try { nodes[k].lpf.disconnect(); } catch(e){}
                    try {
                        nodes[k].lpf.connect(window[IP+'_acousticChainInput']);
                        nodes[k].wiredToChain = true;
                    } catch(e){
                        try { nodes[k].lpf.connect(window[IP+'_master']); } catch(e2){}
                    }
                }
                return;
            }
            const layer = window[NP+'_layers']?.[k];
            if (!layer || !layer.gainNode || !layer.filter) return;
            try {
                const pGain = ctx.createGain();
                pGain.gain.value = 1.0;
                pGain._GE90_TAG = true;
                const pLpf = ctx.createBiquadFilter();
                pLpf.type = 'lowpass';
                pLpf.frequency.value = LPF_NEAR_HZ;
                pLpf.Q.value = 0.7;
                pLpf._GE90_TAG = true;
               try { layer.filter.disconnect(); } catch(e){}
                layer.filter.connect(pGain);
                pGain.connect(pLpf);
                const chainReady = !!window[IP+'_acousticChainInput'];
                const chainInput = window[IP+'_acousticChainInput'] || window[IP+'_master'];
                pLpf.connect(chainInput);
                nodes[k] = { gain: pGain, lpf: pLpf, wiredToChain: chainReady };
                layer._GE90_proximityOwned = true;
            } catch(e){
                console.warn("[GE90 Proximity] wiring failed for", k, e);
            }
        });
        return nodes;
    }
    function applyProximity(){
        try {
            const nodes = ensureProximityNodes();
            const targetHz = window[IP+'_proximityLpfHz'] || LPF_NEAR_HZ;
            const targetVol = window[IP+'_proximityVolMult'] || 1.0;
            Object.values(nodes).forEach(n => {
                if (n.lpf?.frequency) n.lpf.frequency.setTargetAtTime(targetHz, ctx.currentTime, 0.15);
                if (n.gain?.gain) n.gain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.15);
            });
        } catch(e){}
    }
    setInterval(() => {
        try {
            const mode = window.geofs?.camera?.currentModeName;
            if (mode !== lastMode) {
                lastMode = mode;
                _dopReset();
                smoothedDist = DEFAULT_DIST;
            }
            if (mode !== 'chase' && mode !== 'free') {
                window[IP+'_proximityVolMult'] = 1.0;
                window[IP+'_proximityLpfHz'] = LPF_NEAR_HZ;
                window[IP+'_proximityPitchMult'] = 1.0;
                _dopReset();
                applyProximity();
                return;
            }
            const rawDist = readCameraDistance();
            if (typeof rawDist !== 'number' || !isFinite(rawDist) || rawDist <= 0) {
                applyProximity();
                return;
            }
            const _geProxDelta = rawDist - smoothedDist;
            const _geProxAlpha = (_geProxDelta > 0) ? SMOOTH_ALPHA_RECEDE : SMOOTH_ALPHA_APPROACH;
            smoothedDist += _geProxDelta * _geProxAlpha;
            let t;
            if (USE_LOG_MAPPING) {
                const logNear = Math.log(Math.max(1, DIST_NEAR));
                const logFar = Math.log(Math.max(2, DIST_FAR));
                const logDist = Math.log(Math.max(1, smoothedDist));
                t = clamp01((logDist - logNear) / (logFar - logNear));
            } else {
                t = clamp01((smoothedDist - DIST_NEAR) / (DIST_FAR - DIST_NEAR));
            }
            let tVol;
            if (USE_LOG_MAPPING) {
                const _lvNear = Math.log(Math.max(1, DIST_NEAR));
                const _lvFar  = Math.log(Math.max(2, DIST_FAR_VOL));
                tVol = clamp01((Math.log(Math.max(1, smoothedDist)) - _lvNear) / (_lvFar - _lvNear));
            } else {
                tVol = clamp01((smoothedDist - DIST_NEAR) / (DIST_FAR_VOL - DIST_NEAR));
            }
            const volMult = VOL_NEAR + (VOL_FAR - VOL_NEAR) * tVol;
            const lpfHz = LPF_NEAR_HZ + (LPF_FAR_HZ - LPF_NEAR_HZ) * t;
            const distPitch = PITCH_NEAR + (PITCH_FAR - PITCH_NEAR) * t;
            const pitchMult = distPitch * _dopplerMult(rawDist);
            window[IP+'_proximityVolMult'] = volMult;
            window[IP+'_proximityLpfHz'] = lpfHz;
            window[IP+'_proximityPitchMult'] = pitchMult;
            applyProximity();
        } catch(e){
            applyProximity();
        }
    }, POLL_MS);
    let _panSrc = null, _panS = 0, _panT = null, _panLastSet = 0;
    function _camRight(){
        const c = window.geofs && window.geofs.camera && window.geofs.camera.cam;
        if (!c) return null;
        const r = c.right;
        if (r && isFinite(r.x) && isFinite(r.y) && isFinite(r.z) && (r.x || r.y || r.z)) { _panSrc = _panSrc || 'cam.right'; return r; }
        const p = c.position, d = c.direction;
        if (p && d && isFinite(d.x) && isFinite(p.x)) {
            const pl = Math.hypot(p.x, p.y, p.z) || 1;
            const ux = p.x / pl, uy = p.y / pl, uz = p.z / pl;
            const rx = d.y * uz - d.z * uy, ry = d.z * ux - d.x * uz, rz = d.x * uy - d.y * ux;
            const rl = Math.hypot(rx, ry, rz);
            if (rl > 1e-6) { _panSrc = _panSrc || 'cam.direction'; return { x: rx / rl, y: ry / rl, z: rz / rl }; }
        }
        if (p && typeof c.heading === 'number' && isFinite(c.heading) && isFinite(p.x)) {
            const lon = Math.atan2(p.y, p.x), lat = Math.atan2(p.z, Math.hypot(p.x, p.y));
            const ex = -Math.sin(lon), ey = Math.cos(lon), ez = 0;
            const nx = -Math.sin(lat) * Math.cos(lon), ny = -Math.sin(lat) * Math.sin(lon), nz = Math.cos(lat);
            const ch = Math.cos(c.heading), sh = Math.sin(c.heading);
            _panSrc = _panSrc || 'cam.heading';
            return { x: ex * ch - nx * sh, y: ey * ch - ny * sh, z: ez * ch - nz * sh };
        }
        return null;
    }
    function _panSet(v){
        const sp = window[IP+'_spatialPan'];
        if (!sp) return;
        try { sp.pan.setTargetAtTime(v, ctx.currentTime, PAN_TAU * 0.5); } catch(e){}
    }
    function _panCenter(){
        if (_panS === 0 && _panT === null) return;
        _panS = 0; _panT = null;
        _panSet(0);
    }
    function _panFrame(ac, cam){
        if (!window[IP+'_spatialPan']) return;
        const now = performance.now() / 1000;
        const dt = (_panT === null) ? 0 : Math.min(0.1, Math.max(0, now - _panT));
        _panT = now;
        let target = 0;
        const r = _camRight();
        if (r) {
            const dx = ac.x - cam.x, dy = ac.y - cam.y, dz = ac.z - cam.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist > 1e-3) {
                const lat = Math.max(-1, Math.min(1, (dx * r.x + dy * r.y + dz * r.z) / dist));
                const g = Math.max(0, Math.min(1, (dist - PAN_NEAR_M) / (PAN_FULL_M - PAN_NEAR_M)));
                target = PAN_MAX * lat * (g * g * (3 - 2 * g));
            }
            if (_panSrc && !window[IP+'_panSrcLogged']) { window[IP+'_panSrcLogged'] = true; try { console.log('[GEMOD] spatial panning active (camera orientation via ' + _panSrc + ')'); } catch(e){} }
        }
        _panS += (target - _panS) * (dt > 0 ? (1 - Math.exp(-dt / PAN_TAU)) : 1);
        if (now - _panLastSet >= PAN_UPDATE_S) { _panLastSet = now; _panSet(_panS); }
    }
    function panFrame(){
        requestAnimationFrame(panFrame);
        try {
            const mode = window.geofs?.camera?.currentModeName;
            if (mode !== 'chase' && mode !== 'free') { _panCenter(); return; }
            const camPos = window.geofs?.camera?.cam?.position;
            const lla = window.geofs?.aircraft?.instance?.llaLocation;
            if (!camPos || !lla) return;
            const ac = llaToEcef(lla[0], lla[1], lla[2]);
            if (!isFinite(ac.x) || !isFinite(camPos.x)) return;
            _panFrame(ac, camPos);
        } catch(e){}
    }
    requestAnimationFrame(panFrame);
})();
        })();
        window[IP+'_persistentlyMuted'] = false;
        function forceMuteAllAudio() {
          const audioElements = document.querySelectorAll('audio');
          audioElements.forEach(audio => {
            audio.muted = true;
            audio.volume = 0;
            audio._GE90_FORCED_MUTE_BY_PACK = true;
            if (!audio._geofsMutePatched) {
              const originalPlay = audio.play;
              audio.play = () => {
                if (window[IP+'_persistentlyMuted']) {
                  return Promise.resolve();
                }
                audio.muted = false;
                audio.volume = 1;
                audio._GE90_FORCED_MUTE_BY_PACK = false;
                return originalPlay.call(audio);
              };
              audio._geofsMutePatched = true;
            }
          });
          if (typeof geofs !== 'undefined' && geofs.sound && geofs.sound.sounds) {
            Object.keys(geofs.sound.sounds).forEach(key => {
              if (geofs.sound.sounds[key]) {
                geofs.sound.sounds[key].volume = 0;
                geofs.sound.sounds[key].muted = true;
              }
            });
          }
        }
        function showMuteIndicator() {
          const existing = document.getElementById('geofs-mute-indicator');
          if (existing) existing.remove();
          const indicator = document.createElement('div');
          indicator.id = 'geofs-mute-indicator';
          indicator.textContent = window[IP+'_persistentlyMuted'] ? '🔇 PERSISTENT MUTE' : '🔊 UNMUTED';
          indicator.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${window[IP+'_persistentlyMuted'] ? 'rgba(220, 53, 69, 0.9)' : 'rgba(40, 167, 69, 0.9)'};
            color: white;
            padding: 12px 20px;
            border-radius: 8px;
            font-size: 14px;
            font-weight: bold;
            z-index: 10000;
            transition: opacity 0.3s;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            font-family: Arial, sans-serif;
          `;
          document.body.appendChild(indicator);
          setTimeout(() => {
            if (indicator.parentNode) {
              indicator.style.opacity = '0';
              setTimeout(() => {
                if (indicator.parentNode) {
                  indicator.parentNode.removeChild(indicator);
                }
              }, 300);
            }
          }, 3000);
        }
        function monitorAudioElements() {
          const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
              mutation.addedNodes.forEach((node) => {
                if (node.tagName === 'AUDIO') {
                  if (window[IP+'_persistentlyMuted']) {
                    node.muted = true;
                    node.volume = 0;
                    node._GE90_FORCED_MUTE_BY_PACK = true;
                  }
                }
                if (node.querySelectorAll) {
                  const audioElements = node.querySelectorAll('audio');
                  audioElements.forEach(audio => {
                    if (window[IP+'_persistentlyMuted']) {
                      audio.muted = true;
                      audio.volume = 0;
                      audio._GE90_FORCED_MUTE_BY_PACK = true;
                    }
                  });
                }
              });
            });
          });
          observer.observe(document.body, {
            childList: true,
            subtree: true
          });
        }
        monitorAudioElements();
        let muteMonitoringInterval = null;
        function startContinuousMuteMonitoring() {
          if (muteMonitoringInterval) return;
          muteMonitoringInterval = setInterval(() => {
            if (window[IP+'_persistentlyMuted']) {
              forceMuteAllAudio();
            } else {
              clearInterval(muteMonitoringInterval);
              muteMonitoringInterval = null;
            }
          }, 100);
        }
        function debugSliders() {
            const sliders = document.querySelectorAll(".slider-selection");
            sliders.forEach((s, i) => {
                let parent = s.closest(".geofs-preference") || s.parentElement;
            });
        }
        const _ENGINE_LPF_DEFAULT = B.engineLpf.default;
        const _ENGINE_LPF_INTERIOR = B.engineLpf.interior;
        function setEngineLayerLPF(viewType){
          const layers = window[NP+'_layers'];
          if (!layers) return;
          const interiorMap = _ENGINE_LPF_INTERIOR[viewType] || null;
          Object.keys(_ENGINE_LPF_DEFAULT).forEach((k) => {
            const layer = layers[k];
            if (!layer?.filter?.frequency) return;
            const interiorTarget = interiorMap ? interiorMap[k] : null;
            const target = (interiorTarget != null)
              ? (B.engineLpf.interiorUncapped ? interiorTarget : Math.min(interiorTarget, _ENGINE_LPF_DEFAULT[k]))
              : _ENGINE_LPF_DEFAULT[k];
            layer.filter.frequency.setTargetAtTime(target, ctx.currentTime, 0.15);
          });
        }
        function applyEffectiveMute(){
          try {
            window[IP+'_siteMuted'] = detectSiteMuted();
            const effectiveMuted =
              !!window[IP+'_userMuted'] ||
              !!window[IP+'_siteMuted'] ||
              !!window[IP+'_paused'] ||
              !!window[IP+'_persistentlyMuted'];
            window[IP+'_muted'] = effectiveMuted;
            if (window[IP+'_persistentlyMuted']) {
              forceMuteAllAudio();
            }
            const viewType = getViewType();
            window[IP+'_viewType'] = viewType;
            setEngineLayerLPF(viewType);
            const exteriorBoost = window[IP+'_master_boost'] || B.mix.masterBoost;
         let target;
            if (!window[IP+'_active']) {
              target = 0;
            } else if (effectiveMuted) {
              target = 0;
          } else if (viewType === 'wing2') {
              target = exteriorBoost * B.mix.wing2Atten;
            } else if (viewType === 'wingEngine') {
              target = exteriorBoost * 0.50;
            } else {
              target = exteriorBoost;
            }
            master.gain.cancelScheduledValues(ctx.currentTime);
            master.gain.setTargetAtTime(
              Math.max(0, Math.min(6, target)),
              ctx.currentTime,
              0.02
            );
            let interiorBlend = B.mix.exteriorInteriorBlend;
            if (!effectiveMuted) {
              if (viewType === "cockpit") interiorBlend = B.mix.cockpitInteriorBlend;
              else if (viewType === "wing2") interiorBlend = B.mix.wing2InteriorBlend;
            }
            const exteriorBlend = 1 - interiorBlend;
            extGain.gain.setTargetAtTime(exteriorBlend, ctx.currentTime, 0.15);
            intGain.gain.setTargetAtTime(interiorBlend, ctx.currentTime, 0.15);
            if (viewType === "cockpit") {
  intLPF.frequency.setTargetAtTime(B.mix.cockpitIntLpf || 2400, ctx.currentTime, 0.15);
  intLowShelf.gain.setTargetAtTime((B.mix.cockpitLowShelfDb != null ? B.mix.cockpitLowShelfDb : 6.0), ctx.currentTime, 0.15);
  intHighShelf.gain.setTargetAtTime(-1.0, ctx.currentTime, 0.15);
  if (!effectiveMuted) {
    master.gain.setTargetAtTime(Math.max(0, Math.min(6, (window[IP+'_master_boost'] || B.mix.masterBoost) * B.mix.cockpitAtten * 0.95)), ctx.currentTime, 0.02);
  }
}
else if (viewType === "wing2") {
  intLPF.frequency.setTargetAtTime(B.mix.wing2IntLpf || 2600, ctx.currentTime, 0.15);
  intLowShelf.gain.setTargetAtTime(6.0, ctx.currentTime, 0.15);
  intHighShelf.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
  if (!effectiveMuted) {
    master.gain.setTargetAtTime(Math.max(0, Math.min(6, (window[IP+'_master_boost'] || B.mix.masterBoost) * B.mix.wing2Atten * 0.98)), ctx.currentTime, 0.02);
  }
}
else {
  intLPF.frequency.setTargetAtTime(20000, ctx.currentTime, 0.15);
  intLowShelf.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
  intHighShelf.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
}
            intSmooth.gain.setTargetAtTime(1, ctx.currentTime, B.mix.interiorSmoothTc);
            if (viewType === "wing2" && !effectiveMuted) {
              lfoGain.gain.setTargetAtTime(B.mix.wing2VibeDepth, ctx.currentTime, 0.25);
              intVibe.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
            } else {
              lfoGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
              intVibe.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
            }
            try {
              const ambCA = window[IP+'_ambienceCockpitA'];
              const ambCB = window[IP+'_ambienceCockpitB'];
              const ambW  = window[IP+'_ambienceWing2'];
              const ambE  = window[IP+'_ambienceExterior'];
             const ambWAir = window[IP+'_ambienceWing2Air'];
             const ambWAirB = window[IP+'_ambienceWing2AirB'];
              let cockpitTarget = 0;
              let wing2GroundTarget = 0;
              let wing2AirTarget = 0;
              let exteriorTarget = 0;
              const isGroundedRaw = !!(window.geofs?.aircraft?.instance?.groundContact);
              const _gaNow = Date.now();
              const _ga = window[IP+'_ambGA'] || (window[IP+'_ambGA'] = { state: null, pending: isGroundedRaw, since: _gaNow, swapAt: 0 });
              const _gaDeb = B.mix.ambGroundAirDebounceMs || 0;
              if (_ga.state === null) _ga.state = isGroundedRaw;
              if (isGroundedRaw !== _ga.pending) { _ga.pending = isGroundedRaw; _ga.since = _gaNow; }
              if (_ga.pending !== _ga.state && (_gaDeb <= 0 || _gaNow - _ga.since >= _gaDeb)) { _ga.state = _ga.pending; _ga.swapAt = _gaNow; }
              const isGrounded = _ga.state;
              const _gaTcCfg = B.mix.ambGroundAirTc || 0;
              const _ambGATc = (_gaTcCfg > 0 && _ga.swapAt && (_gaNow - _ga.swapAt) < _gaTcCfg * 5000) ? _gaTcCfg : 0.35;
              if (!effectiveMuted) {
                if (viewType === "cockpit") {
                  const ambBoostCockpit = B.mix.ambBoostCockpit || 1;
                  cockpitTarget = 1.95 * ambBoostCockpit;
               } else if (viewType === "wing2" || viewType === "wingEngine") {
                  const ambBoost = (B.mix.ambBoostWing || 1) * (viewType === "wingEngine" ? (B.mix.wingEngineAmbBoost || 1) : 1);
                  const matchW2 = !!B.mix.wingEngineAmbMatchWing2 && viewType === "wingEngine";
                  const ambComp = matchW2 ? (B.mix.wing2Atten * 0.98 / 0.50) : 1;
                  const ambLvl  = (viewType === "wingEngine" && !matchW2) ? 0.91 : 1.04;
                  if (isGrounded) {
                    wing2GroundTarget = ambLvl * ambBoost * ambComp;
                  } else {
                    const tas = window.geofs?.aircraft?.instance?.trueAirSpeed || 0;
                    const TAS_MIN = 0;
                    const TAS_MAX = 300;
                    const VOL_AIR_MIN = 0.364 * ambBoost * ambComp;
                    const VOL_AIR_MAX = ambLvl * ambBoost * ambComp;
                    const tSpeed = Math.max(0, Math.min(1, (tas - TAS_MIN) / (TAS_MAX - TAS_MIN)));
                    wing2AirTarget = VOL_AIR_MIN + (VOL_AIR_MAX - VOL_AIR_MIN) * tSpeed;
                  }
                }
                if (window[IP+'_active'] && !(B.hybrid && viewType !== "exterior")) exteriorTarget = Math.min(6, B.mix.exteriorAmbLevel * (window[IP+'_master_boost'] || B.mix.masterBoost));
              }
              const ambU = window[IP+'_ambienceUpper'];
              const _UA = B.mix.upperAmb;
              let upperTarget = 0, airFade = 1;
              if (_UA && ambU && !effectiveMuted && !isGrounded && viewType === "cockpit") {
                const _altFt = window.geofs?.animation?.values?.altitude || 0;
                let _ux = (_altFt - _UA.startFt) / Math.max(1, _UA.fullFt - _UA.startFt);
                _ux = Math.max(0, Math.min(1, _ux));
                _ux = _ux * _ux * (3 - 2 * _ux);
                const _up = _ux * (_UA.takeover != null ? _UA.takeover : 1);
                airFade = Math.cos(_up * Math.PI / 2);
                const _uw = Math.sin(_up * Math.PI / 2);
                const _base = cockpitTarget * (_UA.cockpitMatch || 0);
                const _cockpitUpperBoost = (typeof window._GE_upperCockpitBoost === 'number') ? window._GE_upperCockpitBoost
                  : (_UA.cockpitBoost != null ? _UA.cockpitBoost : 2.5);
                upperTarget = _base * _uw * (_UA.level != null ? _UA.level : 1) * _cockpitUpperBoost;
              }
              if (ambU) ambU.ambGain.gain.setTargetAtTime(upperTarget, ctx.currentTime, (_UA && _UA.tc) || 0.5);
              if (ambCA) ambCA.ambGain.gain.setTargetAtTime(cockpitTarget * 0.6 * airFade, ctx.currentTime, 0.35);
              if (ambCB) ambCB.ambGain.gain.setTargetAtTime(cockpitTarget * 0.4 * airFade, ctx.currentTime, 0.35);
              if (ambW)  ambW.ambGain.gain.setTargetAtTime(wing2GroundTarget, ctx.currentTime, _ambGATc);
              if (ambWAir) ambWAir.ambGain.gain.setTargetAtTime(wing2AirTarget * 0.6 * airFade, ctx.currentTime, _ambGATc);
              if (ambWAirB) ambWAirB.ambGain.gain.setTargetAtTime(wing2AirTarget * 0.4 * airFade, ctx.currentTime, _ambGATc);
              if (ambE)  ambE.ambGain.gain.setTargetAtTime(exteriorTarget, ctx.currentTime, 0.35);
            } catch(e){}
            if (viewType === "exterior") {
              stopGearSoundSmooth();
            }
          } catch(e){}
        }
        function toggleMute(){
          window[IP+'_userMuted'] = !window[IP+'_userMuted'];
          window[IP+'_persistentlyMuted'] = window[IP+'_userMuted'];
          applyEffectiveMute();
          showMuteIndicator();
          startContinuousMuteMonitoring();
        }
        function togglePause(){
          window[IP+'_paused'] = !window[IP+'_paused'];
          window[IP+'_userPaused'] = window[IP+'_paused'];
          if (window[IP+'_paused']) {
            try { ctx.suspend(); } catch(e){}
          } else {
            try { ctx.resume(); } catch(e){}
          }
          applyEffectiveMute();
        }
        window[IP+'_toggleMuteFull']  = toggleMute;
        window[IP+'_togglePauseFull'] = togglePause;
        window[IP+'_applyEffectiveMute'] = applyEffectiveMute;
        setInterval(applyEffectiveMute, 250);
        (function watchGeofsPauseState(){
            let lastGeofsPause = null;
            const syncPause = (geofsPaused) => {
                if (geofsPaused) {
                    window[IP+'_paused'] = true;
                    window[IP+'_userPaused'] = true;
                    try { ctx.suspend(); } catch(e){}
                } else {
                    window[IP+'_paused'] = false;
                    window[IP+'_userPaused'] = false;
                    window[IP+'_persistentlyMuted'] = window[IP+'_userMuted'] || false;
                    if (window[IP+'_active']) { try { ctx.resume(); } catch(e){} }
                }
                applyEffectiveMute();
            };
            setInterval(() => {
                try {
                    const geofsPaused = !!window.geofs?.pause;
                    if (lastGeofsPause === null) {
                        lastGeofsPause = geofsPaused;
                        if (geofsPaused) syncPause(true);
                        return;
                    }
                    if (geofsPaused !== lastGeofsPause) {
                        lastGeofsPause = geofsPaused;
                        syncPause(geofsPaused);
                    }
                } catch(e){}
            }, 100);
        })();
        document.addEventListener('contextmenu', () => {
            setTimeout(() => {
                try {
                    if (!window.geofs?.pause && window[IP+'_paused'] && !window[IP+'_userPaused']) {
                        window[IP+'_paused'] = false;
                            window[IP+'_userPaused'] = false;
                        window[IP+'_persistentlyMuted'] = window[IP+'_userMuted'] || false;
                        try { ctx.resume(); } catch(e){}
                        applyEffectiveMute();
                    }
                } catch(e){}
            }, 800);
        });
        window['debugGeoFSSliders_'+SFX] = debugSliders;
        if (B.hybrid) {
          window._GE_a330xAmbDebug = function(){
            const gv = h => { try { return h && h.ambGain ? +h.ambGain.gain.value.toFixed(3) : null; } catch(e){ return null; } };
            const ld = h => { try { return !!(h && h.ambSrc && h.ambSrc.buffer); } catch(e){ return false; } };
            const W = window[IP+'_ambienceWing2'], A = window[IP+'_ambienceWing2Air'], Bb = window[IP+'_ambienceWing2AirB'];
            const X = window[IP+'_ambienceExterior'], U = window[IP+'_ambienceUpper'];
            const out = {
              viewType: getViewType(),
              grounded: !!(window.geofs && geofs.aircraft && geofs.aircraft.instance && geofs.aircraft.instance.groundContact),
              audioContext: ctx.state, packMuted: !!window[IP+'_userMuted'], packPaused: !!window[IP+'_paused'],
              expansionDetected: window._GE_a330xExpansionPresent(),
              batterySwitches: (() => { try { const sw = window._GE_a330xRadar().overhead.sw; return { bat1: sw.ovh_elec_bat1, bat2: sw.ovh_elec_bat2 }; } catch(e){ return 'not readable'; } })(),
              cabinPower: window._GE_a330xCabinPower(),
              cabinGround: { loaded: ld(W), gain: gv(W) },
              cabinAirA: { loaded: ld(A), gain: gv(A) },
              cabinAirB: { loaded: ld(Bb), gain: gv(Bb) },
              exterior: { loaded: ld(X), gain: gv(X) },
              upperAltitude: U ? 'still loaded' : 'off (A330X)',
              powerGates: (window._GE90A330X_batGates || []).map(g => { try { return +g.gain.value.toFixed(2); } catch(e){ return null; } })
            };
            try { console.log('[GE90 A330X] ambience', out); } catch(e){}
            return out;
          };
          window._GE_a330xViewDebug = function(){
            try {
              const cam = window.geofs && window.geofs.camera;
              return {
                currentModeName: cam ? String(cam.currentModeName || '') : '',
                currentView: cam ? String(cam.currentView || '') : '',
                definitionName: cam && cam.currentDefinition ? String(cam.currentDefinition.name || '') : '',
                viewType: getViewType(),
                exteriorAmbienceAllowed: getViewType() === 'exterior'
              };
            } catch(e){ return null; }
          };
        }
        window['emergencyMute_'+SFX] = function() {
          window[IP+'_persistentlyMuted'] = true;
          window[IP+'_userMuted'] = true;
          forceMuteAllAudio();
          showMuteIndicator();
          startContinuousMuteMonitoring();
        };
        window['emergencyUnmute_'+SFX] = function() {
          window[IP+'_persistentlyMuted'] = false;
          window[IP+'_userMuted'] = false;
          showMuteIndicator();
          if (muteMonitoringInterval) {
            clearInterval(muteMonitoringInterval);
            muteMonitoringInterval = null;
          }
        };
      } catch(e){
        console.warn("[GE90] setupPageContext failed", e);
      }
    });
  })();
  })();
  }
  const GEFMOD_BANKS = [
    {
      "code": "a320",
      "suffix": "A320",
      "name": "A320 CEO Family",
      "ids": ["5156", "2879", "3534", "3011", "5086", "2870"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320IAEIDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320IAEN1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320IAETOGA.wav"
      },
      "layersForOtherIds": {
        "_comment": "IAE V2500 aircraft (keepIds) use the A320IAE* layers above; every other aircraft in this pack (CFM56) uses these A320CFM* engine sounds.",
        "keepIds": ["2870", "3011"],
        "layers": {
          "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320CFMIDLE.wav",
          "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320CFMN1.wav",
          "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320CFMTOGA.wav"
        }
      },
      "layerLpf": {
        "idle": 6000,
        "n1": 6000,
        "toga": 1000
      },
      "engineLpf": {
        "default": {
          "idle": 6000,
          "n1": 6000,
          "toga": 1000,
          "buzzsaw": 3200
        },
        "interior": {
          "cockpit": {
            "idle": 1500,
            "n1": 1500,
            "toga": 800,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 4200,
            "n1": 4200,
            "toga": 600,
            "buzzsaw": 1700
          },
          "wingEngine": {
            "idle": 6000,
            "n1": 6000,
            "toga": 1000,
            "buzzsaw": 3200
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.65,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 1000,
          "peakGain": -4,
          "peakQ": 1.3,
          "highShelfFreq": 2000,
          "highShelfGain": -6,
          "lpfFreq": 3800
        },
        "wing2": {
          "gain": 0.55,
          "lowShelfFreq": 300,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -5,
          "peakQ": 0.8,
          "highShelfFreq": 1800,
          "highShelfGain": -8,
          "lpfFreq": 3000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing", "right", "left"],
        "engine": ["cfm", "iaev", "v2500", "engine"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 1.85,
        "shutdownIntMul": 1.5,
        "cockpitAtten": 0.5,
        "wing2Atten": 0.6,
        "preGainDb": 0,
        "compThresholdDb": -15,
        "compRatio": 1,
        "cockpitInteriorBlend": 0.95,
        "upperAmb": { "startFt": 10000, "fullFt": 28000, "cockpitMatch": 0.27, "wing2Match": 1.578 },
        "wing2InteriorBlend": 0.9,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.55,
        "wingEngineAtten": 0.65,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.4,
        "togaGain": 1.15,
        "engineLayerAtten": 1,
        "n1Gain": 1.3,
        "n1CapMul": 1.3,
        "idleWing2Boost": 1
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 990,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.6,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.25,
        "bellExp": 1.6,
        "idleBell": 0.65,
        "n1Bell": "bell",
        "togaPow": 1.1,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 0.95,
        "togaBoost": 1.2,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.2,
        "togaRateExp": 1.15,
        "idlePower": 0.5,
        "idlePitchIntensity": 0.75,
        "idleVolumeBoost": 1.5,
        "n1Scale": 0.42,
        "maxLayerGain": 1.8,
        "n1BellMode": "bell",
        "n1BellMul": 1,
        "smoothXfade": { "start": 0.14, "end": 0.48, "tc": 0.15 }
      },
      "buzzsaw": {
        "lpf": 3200,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.35,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1.5,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/A320ENGINESTART.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/A320%20star2_INN.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/A320%20Engine%20ShutOff.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Master_24.wav",
        "buzzsaw": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Repository/main/A320Buzzsaw.wav",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Dynamics_5.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "a320neo",
      "suffix": "A320NEO",
      "name": "A320neo",
      "ids": ["5847", "2871", "2865", "242", "4646", "33"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/A320NEOIDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/A320NEON1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/A320NEOTOGA.wav"
      },
      "layerLpf": {
        "idle": 10000,
        "n1": 10000,
        "toga": 16000
      },
      "togaLowCut": {
        "hpfFreq": 100,
        "hpfQ": 0.707,
        "shelfFreq": 280,
        "shelfGainDb": -7
      },
      "engineLpf": {
        "default": {
          "idle": 10000,
          "n1": 10000,
          "toga": 16000,
          "buzzsaw": 10000
        },
        "interior": {
          "cockpit": {
            "idle": 1500,
            "n1": 1500,
            "toga": 800,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 4200,
            "n1": 4200,
            "toga": 900,
            "buzzsaw": 1700
          },
          "wingEngine": {
            "idle": 10000,
            "n1": 10000,
            "toga": 16000,
            "buzzsaw": 10000
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.55,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -4.5,
          "peakQ": 1.2,
          "highShelfFreq": 1800,
          "highShelfGain": -7,
          "lpfFreq": 3400
        },
        "wing2": {
          "gain": 0.5,
          "lowShelfFreq": 300,
          "lowShelfGain": 6,
          "peakFreq": 600,
          "peakGain": -5,
          "peakQ": 0.8,
          "highShelfFreq": 1600,
          "highShelfGain": -8,
          "lpfFreq": 3000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing", "right", "left"],
        "engine": ["cfm", "iaev", "v2500", "engine"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 2.2,
        "shutdownIntMul": 1.5,
        "startupIntInteriorMul": 1.5,
        "cockpitAtten": 0.32,
        "wing2Atten": 0.55,
        "preGainDb": -2,
        "compThresholdDb": -8,
        "compRatio": 0.88,
        "cockpitInteriorBlend": 0.95,
        "upperAmb": { "startFt": 10000, "fullFt": 28000, "cockpitMatch": 0.137, "wing2Match": 1.578 },
        "wing2InteriorBlend": 0.9,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.55,
        "wing2EngineBoost": 1.2,
        "wingEngineAtten": 0.85,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.15,
        "engineLayerAtten": 1.4,
        "idleWing2Boost": 1,
        "ambBoostWing": 1.5,
        "ambBoostCockpit": 1.5
      },
      "engine": {
        "rpmMin": 1000,
        "rpmMinById": { "33": 2000 },
        "rpmShutdown": 990,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.42,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.25,
        "bellExp": 1.6,
        "idleBell": 0.65,
        "n1Bell": 0.75,
        "togaPow": 1.1,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 0.95,
        "togaBoost": 1,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.5,
        "togaRateExp": 1.15,
        "idlePower": 0.38,
        "idlePitchIntensity": 0.28,
        "idleVolumeBoost": 0.5,
        "n1Scale": 0.35,
        "maxLayerGain": 0.9,
        "n1BellMode": "const",
        "n1BellMul": 0.75
      },
      "buzzsaw": {
        "lpf": 10000,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/A320NEOSTARTUPSOUND.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/A320NEOINTERIORSTARTUP.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/A320NEOSHUTDOWN.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737CockpitAmbience.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Dynamics_5.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "a330",
      "suffix": "A330",
      "name": "A330",
      "ids": ["244", "2856", "6012"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330-Sound-Repository/main/A330CEOIDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330-Sound-Repository/main/A330CEON1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330-Sound-Repository/main/A330CEOTOGA.wav"
      },
      "layerLpf": {
        "idle": 3500,
        "n1": 3500,
        "toga": 3000
      },
      "engineLpf": {
        "default": {
          "idle": 4000,
          "n1": 4000,
          "toga": 1300,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 2000,
            "n1": 2000,
            "toga": 900,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 3500,
            "n1": 3500,
            "toga": 600,
            "buzzsaw": 1800
          },
          "wingEngine": {
            "idle": 892.5,
            "n1": 1050,
            "toga": 350,
            "buzzsaw": 700
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "wing2": {
          "gain": 0.7875,
          "lowShelfFreq": 300,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -5,
          "peakQ": 0.8,
          "highShelfFreq": 1800,
          "highShelfGain": -10,
          "lpfFreq": 2500
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": -6,
          "lpfFreq": 2400
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wingr2", "wingl2"],
        "side": ["left wing", "right wing", "left", "right", "wingr1", "wingl1", "business class"],
        "engine": ["eng", "trent", "700", "wingr1", "wingl1", "business class"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing", "wingr2", "wingl2"],
        "side": ["wingr1", "wingl1", "business class"],
        "engine": ["wingr1", "wingl1", "business class"],
        "hasWingEngine": true
      },
      "mix": {
        "masterBoost": 1.8,
        "wing2EngineBoost": 1.495,
        "cockpitAtten": 0.42,
        "wing2Atten": 0.6,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.078, "wing2Match": 1.595 },
        "wing2InteriorBlend": 0.7,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.307125,
        "wingEngineAtten": 0.6325,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 0.935,
        "idleGain": 1.44,
        "n1Gain": 1.8975,
        "engineLayerAtten": 1.05,
        "cockpitEngineAtten": 1.2376,
        "idleWing2Boost": 1,
        "ambBoostWing": 1.455
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 950,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.42,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.65,
        "n1Bell": "bell",
        "togaPow": 1.05,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 0.95,
        "togaBoost": 1,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.5,
        "togaRateExp": 1.05,
        "idlePower": 0.7,
        "idlePitchIntensity": 0.4,
        "idleVolumeBoost": 0.5,
        "n1Scale": 0.16,
        "maxLayerGain": 1.8,
        "n1BellMode": "bell",
        "n1BellMul": 1
      },
      "buzzsaw": {
        "lpf": 2800,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 0.65,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": true
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/A330-Sound-Repository/main/A330STARTUPSOUND.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/A330-Sound-Repository/main/A330INTERIORCABINSTARTUP.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/A330-Sound-Repository/main/A330ShutDownSound.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/A350CockpitBackgroundNoise.mp3",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/A330-Sound-Repository/main/A330CEOFLAPSOUND.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "a339",
      "suffix": "A339",
      "name": "A330-900neo",
      "ids": ["4631"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339TOGA.wav"
      },
      "layerLpf": {
        "idle": 4000,
        "n1": 4000,
        "toga": 1300
      },
      "engineLpf": {
        "interiorUncapped": true,
        "default": {
          "idle": 4000,
          "n1": 4000,
          "toga": 1300,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 1500,
            "n1": 1500,
            "toga": 800,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 4810,
            "n1": 4810,
            "toga": 1300,
            "buzzsaw": 2860
          },
          "wingEngine": {
            "idle": 2800,
            "n1": 2800,
            "toga": 950,
            "buzzsaw": 2000
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.65,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 1000,
          "peakGain": -4,
          "peakQ": 1.4,
          "highShelfFreq": 2000,
          "highShelfGain": -9,
          "lpfFreq": 2200
        },
        "wing2": {
          "gain": 0.55,
          "lowShelfFreq": 300,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -5,
          "peakQ": 0.8,
          "highShelfFreq": 1800,
          "highShelfGain": -10,
          "lpfFreq": 2200
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": -6,
          "lpfFreq": 2200
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing", "left", "right"],
        "engine": ["eng", "trent", "700"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": ["left wing", "right wing", "left", "right"],
        "engine": ["eng", "trent", "700"],
        "hasWingEngine": true
      },
      "mix": {
        "masterBoost": 1.8,
        "startupIntInteriorMul": 1.5,
        "cockpitAtten": 0.42,
        "wing2Atten": 0.6,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.175, "wing2Match": 1.595 },
        "wing2InteriorBlend": 0.7,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.45,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.15,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1,
        "cockpitEngineAtten": 1.56,
        "wing2EngineBoost": 1.7825,
        "wingEngineLayerBoost": 1.3
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 950,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.42,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.65,
        "n1Bell": "bell",
        "togaPow": 1.05,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 0.95,
        "togaBoost": 1,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.5,
        "togaRateExp": 1.05,
        "idlePower": 0.7,
        "idlePitchIntensity": 0.4,
        "idleVolumeBoost": 0.5,
        "n1Scale": 0.5,
        "maxLayerGain": 1.8,
        "n1BellMode": "bell",
        "n1BellMul": 1
      },
      "buzzsaw": {
        "lpf": 2800,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": true
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339STARTUP.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339STARTUPINT.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339SHUTDOWN.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339COCKPITAMBIENCE.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330NEO-Sound-Repository/main/A339FLAP.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "a380",
      "suffix": "A380",
      "name": "A380",
      "ids": ["10"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380%20IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380%20TOGA%201.wav"
      },
      "layerLpf": {
        "idle": 20000,
        "n1": 20000,
        "toga": 20000
      },
      "engineLpf": {
        "default": {
          "idle": 4000,
          "n1": 4000,
          "toga": 1300,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 1500,
            "n1": 1500,
            "toga": 800,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 2800,
            "n1": 2800,
            "toga": 600,
            "buzzsaw": 1500
          },
          "wingEngine": {
            "idle": 4000,
            "n1": 4000,
            "toga": 1300,
            "buzzsaw": 2800
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.65,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 1000,
          "peakGain": -4,
          "peakQ": 1.4,
          "highShelfFreq": 2000,
          "highShelfGain": -9,
          "lpfFreq": 2200
        },
        "wing2": {
          "gain": 0.9,
          "lowShelfFreq": 300,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -5,
          "peakQ": 0.8,
          "highShelfFreq": 2000,
          "highShelfGain": -10,
          "lpfFreq": 2400
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": -6,
          "lpfFreq": 2200
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing", "left", "right"],
        "engine": ["eng", "trent", "700"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 2.2,
        "cockpitAtten": 0.6,
        "wing2Atten": 0.9,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.193, "wing2Match": 1.595 },
        "wing2InteriorBlend": 0.7,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.85,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.15,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 950,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.2,
        "n1Full": 0.52,
        "togaStart": 0.6,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.05,
        "n1Bell": 0.35,
        "togaPow": 1.15,
        "idleFloorMul": 1.15,
        "idleFinalMul": 0.6,
        "n1FloorMul": 0.55,
        "togaBoost": 0.75,
        "togaFinalMul": 0.75,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.24,
        "togaRateK": 0.48,
        "togaRateExp": 1.05,
        "idlePower": 0.65,
        "idlePitchIntensity": 0.5,
        "idleVolumeBoost": 0.45,
        "n1Scale": 0.38,
        "maxLayerGain": 1.8,
        "n1BellMode": "const",
        "n1BellMul": 0.35
      },
      "buzzsaw": {
        "lpf": 3200,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": true
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380STARTUP.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380STARTUPINTERIOR.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/A330-Sound-Repository/main/A330ShutDownSound.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380%20Ambience.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": {
          "start": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380FLAPSTART.wav",
          "loop": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380FLAPLOOP.wav",
          "end": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380FLAPSTOP.wav",
          "transition": "splice",
          "fadeIn": 0.3,
          "fadeOut": 0.6
        },
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A380-Sound-Repository/main/A380FLAP.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "a340",
      "suffix": "A340",
      "name": "A340",
      "ids": ["6006", "2153", "5998"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/6%20IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/6%20N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/6%20TOGA.wav"
      },
      "layerLpf": {
        "idle": 8000
      },
      "engineLpf": {
        "default": {
          "idle": 8000,
          "n1": 13200,
          "toga": 20000,
          "buzzsaw": 10000
        },
        "interior": {
          "cockpit": {
            "idle": 3000,
            "n1": 1650,
            "toga": 880,
            "buzzsaw": 750
          },
          "wing2": {
            "idle": 4000,
            "n1": 4620,
            "toga": 770,
            "buzzsaw": 850
          },
          "wingEngine": {
            "idle": 4000,
            "n1": 6600,
            "toga": 11000,
            "buzzsaw": 5000
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.95,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 900,
          "peakGain": -4,
          "peakQ": 1.1,
          "highShelfFreq": 1900,
          "highShelfGain": -6,
          "lpfFreq": 1650
        },
        "wing2": {
          "gain": 0.55,
          "lowShelfFreq": 300,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -5,
          "peakQ": 0.8,
          "highShelfFreq": 1800,
          "highShelfGain": -8,
          "lpfFreq": 1500
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 10000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "copilot", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing", "left", "right"],
        "engine": ["cfm", "iaev", "v2500", "engines"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 1.8,
        "cockpitAtten": 0.35,
        "wing2Atten": 0.65,
        "preGainDb": -2,
        "compThresholdDb": -8,
        "compRatio": 1,
        "cockpitInteriorBlend": 0.95,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.137, "wing2Match": 1.578 },
        "wing2InteriorBlend": 0.9,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.55,
        "wing2EngineBoost": 1.2,
        "cockpitN1TogaBoost": 1.2,
        "wingEngineAtten": 1,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.15,
        "engineLayerAtten": 1.2,
        "idleWing2Boost": 1,
        "startupExtExteriorMul": 1.3
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 990,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": true
      },
      "curve": {
        "idleCut": 0.42,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.5,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.25,
        "bellExp": 1.6,
        "idleBell": 0.3,
        "n1Bell": 5,
        "togaPow": 1,
        "idleFloorMul": 0.3,
        "idleFinalMul": 0.75,
        "n1FloorMul": 0.3,
        "togaBoost": 0.4,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.4,
        "togaRateExp": 1.15,
        "idlePower": 1,
        "idlePitchIntensity": 0.26,
        "idleVolumeBoost": 1,
        "n1Scale": 0.6,
        "maxLayerGain": 0.8,
        "n1BellMode": "const",
        "n1BellMul": 2.2,
        "smoothXfade": { "start": 0.12, "end": 0.46, "tc": 0.15, "n1Hi": 0.6 }
      },
      "buzzsaw": {
        "lpf": 10000,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/A340STARTUP.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/Engine_27.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/A350ShutdownSound.mp3",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737CockpitAmbience.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/A340FlapSound.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "a350",
      "suffix": "A350",
      "name": "A350",
      "ids": ["24", "2973", "239"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350TOGA.wav"
      },
      "layerLpf": {
        "idle": 10000,
        "n1": 10000,
        "toga": 10000
      },
      "engineLpf": {
        "default": {
          "idle": 4000,
          "n1": 5300,
          "toga": 5300,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 1350,
            "n1": 1350,
            "toga": 1350,
            "buzzsaw": 1350
          },
          "wing2": {
            "idle": 1100,
            "n1": 1400,
            "toga": 400,
            "buzzsaw": 700
          },
          "wingEngine": {
            "idle": 4000,
            "n1": 5300,
            "toga": 5300,
            "buzzsaw": 2800
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 2,
        "shutdownIntMul": 0.5,
        "startupIntInteriorMul": 0.8,
        "cockpitAtten": 0.65,
        "wing2Atten": 1.08,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.644, "wing2Match": 1.595 },
        "wing2InteriorBlend": 0.7,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.55,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.15,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1,
        "n1Gain": 0.85,
        "ambBoostCockpit": 0.2465,
        "cockpitEngineAtten": 1.2,
        "ambSeamlessLoop": true,
        "ambJitter": false,
        "ambGroundAirDebounceMs": 1000,
        "ambGroundAirTc": 1.3,
        "intCompAttack": 0.03,
        "intCompRelease": 0.4,
        "compAttack": 0.02,
        "compRelease": 0.4
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 900,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.42,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.55,
        "togaPow": 1.05,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 1.5,
        "togaBoost": 1,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.165,
        "togaRateK": 0.375,
        "togaRateExp": 1.05,
        "idlePower": 0.5,
        "idlePitchIntensity": 0.525,
        "idleVolumeBoost": 0.5,
        "n1Scale": 0.35,
        "maxLayerGain": 1.8,
        "n1BellMode": "bell",
        "n1BellMul": 1.5
      },
      "buzzsaw": {
        "lpf": 2800,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 0.38249999999999995,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.15,
        "wingEngineBoost": 1,
        "wing2Atten": 0.26,
        "cockpitAtten": 0.338
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": function(){ return String(window.geofs?.aircraft?.instance?.id || '') === '2973' ? "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/A350-1000StartupSound.wav" : "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/A350StartUpSound.mp3"; },
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/Engine_27.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/A350ShutdownSound.mp3",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350CockpitAmbience.wav",
        "buzzsaw": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Pack-Official/main/Master_17.wav",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/Cockpit%20Animation%20Sound.mp3",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320NEO-Sound-Repository/main/AirbusFlapSound.wav",
        "flapMotor": {
          "start": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350FLAPSTART.wav",
          "loop": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350FLAPMID.wav",
          "end": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A350-Sound-Repository/main/A350FLAPEND%20(1).wav",
          "endVolume": 0.85,
          "crossfade": 0.12,
          "fadeIn": 0.25,
          "fadeOut": 0.45
        },
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/A350-Sound-Pack-For-GeoFS/main/A350FlapSound.mp3",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20Alarm.wav"
      }
    },
    {
      "code": "b737",
      "suffix": "B737",
      "name": "B737 NG",
      "ids": ["4", "3054", "5203"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737TOGA.wav"
      },
      "layerLpf": {
        "idle": 4000,
        "n1": 4500,
        "toga": 6000
      },
      "engineLpf": {
        "default": {
          "idle": 4000,
          "n1": 4500,
          "toga": 6000,
          "buzzsaw": 3200
        },
        "interior": {
          "cockpit": {
            "idle": 1500,
            "n1": 1500,
            "toga": 800,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 3500,
            "n1": 3500,
            "toga": 600,
            "buzzsaw": 1800
          },
          "wingEngine": {
            "idle": 4000,
            "n1": 4500,
            "toga": 6000,
            "buzzsaw": 3200
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.65,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 1000,
          "peakGain": -4,
          "peakQ": 1.3,
          "highShelfFreq": 2000,
          "highShelfGain": -6,
          "lpfFreq": 3800
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 325,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -3,
          "peakQ": 0.9,
          "highShelfFreq": 1900,
          "highShelfGain": -7,
          "lpfFreq": 2560
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing", "engine"],
        "engine": ["cfm", "iaev", "v2500", "r", "l"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 1.8,
        "wing2EngineBoost": 1.755,
        "cockpitAtten": 0.52,
        "wing2Atten": 0.9775,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.95,
        "upperAmb": { "startFt": 10000, "fullFt": 28000, "cockpitMatch": 0.137, "wing2Match": 1.578 },
        "wing2InteriorBlend": 0.9,
        "wing2IntLpf": 2080,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 1.0626,
        "wingEngineAtten": 0.65,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.15,
        "engineLayerAtten": 0.45,
        "cockpitEngineAtten": 1.35,
        "idleWing2Boost": 1,
        "ambBoostCockpit": 0.75,
        "wingEngineAmbMatchWing2": true
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 990,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.42,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.25,
        "bellExp": 1.6,
        "idleBell": 0.75,
        "n1Bell": "bell",
        "togaPow": 1.1,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 0.95,
        "togaBoost": 0.8,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.5,
        "togaRateExp": 1.15,
        "idlePower": 0.5,
        "idlePitchIntensity": 0.75,
        "idleVolumeBoost": 2,
        "n1Scale": 0.35,
        "maxLayerGain": 1,
        "n1BellMode": "bell",
        "n1BellMul": 1
      },
      "buzzsaw": {
        "lpf": 3200,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Repository/main/B737Startup.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/A320%20star2_INN.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/A320%20Engine%20ShutOff.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737CockpitAmbience.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/FL1.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Dynamics_5.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/B737CONFIG.wav"
      }
    },
    {
      "code": "b737max",
      "suffix": "B737MAX",
      "name": "B737 MAX",
      "ids": ["2772", "2769"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXIDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXN1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXTOGA.wav"
      },
      "layerLpf": {
        "idle": 3200,
        "n1": 3600,
        "toga": 4800
      },
      "engineLpf": {
        "default": {
          "idle": 3200,
          "n1": 3600,
          "toga": 4800,
          "buzzsaw": 2560
        },
        "interior": {
          "cockpit": {
            "idle": 1200,
            "n1": 1200,
            "toga": 640,
            "buzzsaw": 1200
          },
          "wing2": {
            "idle": 2560,
            "n1": 2720,
            "toga": 560,
            "buzzsaw": 1360
          },
          "wingEngine": {
            "idle": 1999.2,
            "n1": 2249.1,
            "toga": 2998.8,
            "buzzsaw": 1599.15
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 0.65,
          "lowShelfFreq": 275,
          "lowShelfGain": 6,
          "peakFreq": 1000,
          "peakGain": -4,
          "peakQ": 1.3,
          "highShelfFreq": 2000,
          "highShelfGain": -6,
          "lpfFreq": 1809
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 325,
          "lowShelfGain": 6,
          "peakFreq": 800,
          "peakGain": -3,
          "peakQ": 0.9,
          "highShelfFreq": 1900,
          "highShelfGain": -7,
          "lpfFreq": 2560
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing"],
        "engine": ["leap 1b", "leap-1b", "leap1b"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 2.3805,
        "wingEngineLayerBoost": 1.35,
        "wingEngineAmbBoost": 0.5,
        "shutdownWing2Mul": 0.8,
        "cockpitAtten": 1.152,
        "wing2Atten": 1.445,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.95,
        "upperAmb": { "startFt": 10000, "fullFt": 28000, "cockpitMatch": 0.137, "wing2Match": 1.578 },
        "wing2InteriorBlend": 0.9,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.89375,
        "wingEngineAtten": 1.11751,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.45,
        "togaGain": 1.035,
        "engineLayerAtten": 0.45,
        "idleWing2Boost": 1,
        "flapHumWingEngine": 1.1875,
        "tireRumbleMul": 0.6,
        "ambBoostCockpit": 0.39,
        "cockpitIntLpf": 1920,
        "wing2IntLpf": 2080,
        "wingEngineAmbMatchWing2": true
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 990,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.45,
        "n1Start": 0.12,
        "n1Full": 0.52,
        "togaStart": 0.42,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.25,
        "bellExp": 1.6,
        "idleBell": 0.75,
        "togaPow": 1.1,
        "idleFloorMul": 1.25,
        "idleFinalMul": 1,
        "n1FloorMul": 0.95,
        "togaBoost": 0.8,
        "togaFinalMul": null,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.22,
        "togaRateK": 0.5,
        "togaRateExp": 1.15,
        "idlePower": 0.5,
        "idlePitchIntensity": 0.4,
        "idleVolumeBoost": 2,
        "n1Scale": 0.385,
        "maxLayerGain": 1.1,
        "n1BellMode": "bell",
        "n1BellMul": 1.2
      },
      "buzzsaw": {
        "lpf": 2560,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1.15,
        "wing2Atten": 1.625,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": null,
        "cockpitMult": 1,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXSTARTUP.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/engine_53.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/engine_28.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737NG-Family-Sound-Pack/main/B737CockpitAmbience.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/FL1.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/FlapsR.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/B737CONFIG.wav"
      }
    },
    {
      "code": "b777",
      "suffix": "B777",
      "name": "B777",
      "ids": ["25", "4402", "240", "1004"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Repository/main/B777IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Repository/main/B777N1(2).wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Repository/main/B777TOGA2.wav"
      },
      "layerLpf": {
        "idle": 20000,
        "n1": 20000,
        "toga": 20000
      },
      "togaLowCut": {
        "hpfFreq": 110,
        "hpfQ": 0.707,
        "shelfFreq": 300,
        "shelfGainDb": -10
      },
      "engineLpf": {
        "default": {
          "idle": 5300,
          "n1": 5300,
          "toga": 3700,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 1350,
            "n1": 1350,
            "toga": 532,
            "buzzsaw": 1350
          },
          "wing2": {
            "idle": 1440,
            "n1": 1224,
            "toga": 461.25,
            "buzzsaw": 560
          },
          "wingEngine": {
            "idle": 5300,
            "n1": 5300,
            "toga": 3700,
            "buzzsaw": 2800
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -4,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -5,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -8,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -1,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 2.2,
        "cockpitAtten": 0.52,
        "wing2Atten": 0.75,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 1,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.121, "wing2Match": 1.594 },
        "wing2InteriorBlend": 0.7,
        "wing2IntLpf": 2080,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.48,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.5175,
        "togaGain": 1.15,
        "cockpitLowShelfDb": 0,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1,
        "rattleCreakVol": 2.415,
        "mainGearTouchVol": 0.92,
        "noseGearTouchVol": 0.92,
        "startupMul": 1.4,
        "shutdownVol": 0.6
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 900,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.48,
        "n1Start": 0.1105,
        "n1Full": 0.48,
        "togaStart": 0.7,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.45,
        "n1Bell": 0.95,
        "togaPow": 1,
        "idleFloorMul": 0.8,
        "idleFinalMul": 0.35,
        "n1FloorMul": 1.25,
        "togaBoost": 0.8,
        "togaFinalMul": 0.8,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.14,
        "n1RateShift": 0.16,
        "togaRateK": 0.17,
        "togaRateShift": 0.14,
        "togaRateExp": 1.05,
        "idlePower": 0.4,
        "idlePitchIntensity": 0.38,
        "idleVolumeBoost": 1.25,
        "n1Scale": 0.58,
        "maxLayerGain": 1.8,
        "n1BellMode": "const",
        "n1BellMul": 0.95,
        "togaXfade": { "n1Floor": 0.65, "tc": 0.13 }
      },
      "buzzsaw": {
        "lpf": 2800,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": {
          "floor": 0.11,
          "maxFt": 12000
        },
        "cockpitMult": 0.72,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/B777-300ER%20GE90%20Start%20Up%20Sound%20(2).mp3",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/GEEngine_12.mp3",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/B777-300ER%20ENGINE%20SHUTOFF%20(1).mp3",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_14.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_13.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Repository/main/B777FLAP.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/B777CONFIG.wav"
      }
    },
    {
      "code": "b748",
      "suffix": "B748",
      "name": "B747-8i",
      "ids": ["5193", "252"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B748IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B748N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B748TOGA.wav"
      },
      "layerLpf": {
        "idle": 20000,
        "n1": 20000,
        "toga": 20000
      },
      "togaLowCut": {
        "hpfFreq": 110,
        "hpfQ": 0.707,
        "shelfFreq": 300,
        "shelfGainDb": -10
      },
      "engineLpf": {
        "default": {
          "idle": 5300,
          "n1": 5300,
          "toga": 3700,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 1350,
            "n1": 1350,
            "toga": 665,
            "buzzsaw": 1350
          },
          "wing2": {
            "idle": 1440,
            "n1": 1440,
            "toga": 615,
            "buzzsaw": 560
          },
          "wingEngine": {
            "idle": 1000,
            "n1": 1000,
            "toga": 650,
            "buzzsaw": 600
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -4,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -5,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -8,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -1,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["engines", "business class"],
        "engine": ["engines", "business class"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": ["engines", "business class"],
        "engine": ["engines", "business class"],
        "hasWingEngine": true
      },
      "mix": {
        "masterBoost": 2.2,
        "cockpitAtten": 0.52,
        "wing2Atten": 0.75,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 1,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.121, "wing2Match": 1.594 },
        "wing2InteriorBlend": 0.7,
        "wing2IntLpf": 2080,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.48,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.5175,
        "togaGain": 1.38,
        "togaCapMul": 1.2,
        "cockpitLowShelfDb": 0,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1,
        "rattleCreakVol": 2.415,
        "mainGearTouchVol": 0.92,
        "noseGearTouchVol": 0.92,
        "startupMul": 1.4,
        "startupExtMul": 1.3,
        "startupIntMul": 1.15,
        "wingEngineLayerBoost": 1.54,
        "wingEngineAmbBoost": 1.4,
        "flapVolMul": 0.8,
        "shutdownVol": 0.75
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 900,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.48,
        "n1Start": 0.1105,
        "n1Full": 0.48,
        "togaStart": 0.7,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.45,
        "n1Bell": 0.95,
        "togaPow": 1,
        "idleFloorMul": 0.8,
        "idleFinalMul": 0.35,
        "n1FloorMul": 1.25,
        "togaBoost": 0.8,
        "togaFinalMul": 0.8,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.18,
        "n1RateShift": 0.14,
        "togaRateK": 0.17,
        "togaRateShift": 0.20,
        "togaRateExp": 1.05,
        "idlePower": 0.4,
        "idlePitchIntensity": 0.38,
        "idleVolumeBoost": 1.25,
        "n1Scale": 0.58,
        "maxLayerGain": 1.8,
        "n1BellMode": "const",
        "n1BellMul": 0.95,
        "togaXfade": { "n1Floor": 0.65, "tc": 0.13 },
        "smoothXfade": { "start": 0.08, "end": 0.48, "tc": 0.15 }
      },
      "buzzsaw": {
        "lpf": 2800,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": {
          "floor": 0.11,
          "maxFt": 12000
        },
        "cockpitMult": 0.72,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B7478StartupExt.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B7478StartupInt.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B747-8ShutDown.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B7478CockpitAmbience.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/2_FL2.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/4_FlapsDM.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/B777CONFIG.wav"
      }
    },
    {
      "code": "b744",
      "suffix": "B744",
      "name": "B747-400",
      "ids": ["5527", "5409", "5516"],
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/B744IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/B744N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/B744TOGA.wav"
      },
      "layerLpf": {
        "idle": 20000,
        "n1": 20000,
        "toga": 20000
      },
      "togaHighCut": 4000,
      "togaLowCut": {
        "hpfFreq": 110,
        "hpfQ": 0.707,
        "shelfFreq": 300,
        "shelfGainDb": -10
      },
      "engineLpf": {
        "default": {
          "idle": 5300,
          "n1": 5300,
          "toga": 3200,
          "buzzsaw": 3200
        },
        "interior": {
          "cockpit": {
            "idle": 1350,
            "n1": 1350,
            "toga": 665,
            "buzzsaw": 1500
          },
          "wing2": {
            "idle": 1440,
            "n1": 1440,
            "toga": 615,
            "buzzsaw": 1700
          },
          "wingEngine": {
            "idle": 1000,
            "n1": 1000,
            "toga": 650,
            "buzzsaw": 3200
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -4,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -6,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": -1.5,
          "lpfFreq": 14000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -9,
          "peakFreq": 1400,
          "peakGain": 1,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 1.5,
          "lpfFreq": 13000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -2,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["engines", "business class"],
        "engine": ["engines", "business class"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": ["engines", "business class"],
        "engine": ["engines", "business class"],
        "hasWingEngine": true
      },
      "mix": {
        "masterBoost": 2.2,
        "cockpitAtten": 0.52,
        "wing2Atten": 0.75,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 1,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.121, "wing2Match": 1.594 },
        "wing2InteriorBlend": 0.7,
        "wing2IntLpf": 2080,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.48,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.5175,
        "togaGain": 1.587,
        "togaCapMul": 1.38,
        "togaPeakMul": 0.85,
        "cockpitLowShelfDb": 0,
        "ambBoostCockpit": 0.9,
        "cockpitEngineAtten": 1.2,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1,
        "rattleCreakVol": 2.415,
        "mainGearTouchVol": 0.92,
        "noseGearTouchVol": 0.92,
        "startupMul": 1.4,
        "startupExtMul": 1.3,
        "startupIntMul": 1.15,
        "wingEngineLayerBoost": 1.54,
        "wingEngineAmbBoost": 1.4,
        "flapVolMul": 0.8,
        "shutdownVol": 0.75,
        "shutdownExtMul": 0.525,
        "startupExtExteriorMul": 0.525,
        "startupIntExteriorMul": 0.75,
        "limiterThresholdDb": -3,
        "limiterKnee": 6,
        "limiterRatio": 12,
        "limiterAttack": 0.004,
        "limiterRelease": 0.15
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 900,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.48,
        "n1Start": 0.1105,
        "n1Full": 0.48,
        "togaStart": 0.7,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.15,
        "bellExp": 1.6,
        "idleBell": 0.45,
        "n1Bell": 0.95,
        "togaPow": 1,
        "idleFloorMul": 0.8,
        "idleFinalMul": 0.35,
        "n1FloorMul": 1.25,
        "togaBoost": 0.8,
        "togaFinalMul": 0.8,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.18,
        "n1RateShift": 0.14,
        "togaRateK": 0.17,
        "togaRateShift": 0.20,
        "togaRateExp": 1.05,
        "idlePower": 0.4,
        "idlePitchIntensity": 0.228,
        "idleVolumeBoost": 1.25,
        "n1Scale": 0.58,
        "maxLayerGain": 1.8,
        "n1BellMode": "const",
        "n1BellMul": 0.95,
        "togaXfade": { "n1Floor": 0.65, "tc": 0.13 },
        "smoothXfade": { "start": 0.08, "end": 0.48, "tc": 0.15 }
      },
      "buzzsaw": {
        "lpf": 3200,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.56,
        "throttleStart": 0.8,
        "throttleEnd": 1,
        "rateBase": 0.8,
        "rateSpan": 0.3,
        "wingEngineBoost": 1.5,
        "wing2Atten": 1.3,
        "cockpitAtten": 1.5
      },
      "flapWind": {
        "volume": 1.0,
        "startKts": 70,
        "fullKts": 240,
        "curvePow": 2,
        "expK": 0,
        "flapThreshold": 0.01,
        "minFlap": 0.4,
        "flapSmoothSec": 0.5,
        "gainTc": 0.3,
        "hpfHz": 80,
        "viewVol": { "exterior": 0.3, "cockpit": 2.2, "jumpseat": 2.2, "wing2": 0.8, "wingEngine": 0.99 },
        "viewLpf": { "exterior": 7000, "cockpit": 2400, "jumpseat": 2400, "wing2": 4000, "wingEngine": 5000 }
      },
      "toga": {
        "altVolume": {
          "floor": 0.11,
          "maxFt": 12000
        },
        "cockpitMult": 0.72,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/B744Startup.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/B744IntStartUp.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/B744Shutdown.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Boeing-747-8-Sound-Repository/main/B7478CockpitAmbience.wav",
        "buzzsaw": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/GrindD.wav",
        "flapWind": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B747-400-Sound-Repository/main/FlapWind.wav",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B737-MAX-Family-Repository/main/B737MAXGEARSOUND.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/2_FL2.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/4_FlapsDM.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/B777CONFIG.wav"
      }
    },
    {
      "code": "b787",
      "suffix": "B787",
      "name": "B787",
      "ids": GE_B787_IDS,
      "layers": {
        "idle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/B787IDLE.wav",
        "n1": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/B787N1.wav",
        "toga": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/B787TOGA.wav"
      },
      "layerLpf": {
        "idle": 20000,
        "n1": 20000,
        "toga": 20000
      },
      "engineLpf": {
        "default": {
          "idle": 20000,
          "n1": 20000,
          "toga": 15000,
          "buzzsaw": 2800
        },
        "interior": {
          "cockpit": {
            "idle": 2600,
            "n1": 1620,
            "toga": 1350,
            "buzzsaw": 1350
          },
          "wing2": {
            "idle": 2720,
            "n1": 1530,
            "toga": 340,
            "buzzsaw": 595
          },
          "wingEngine": {
            "idle": 3200,
            "n1": 1800,
            "toga": 400,
            "buzzsaw": 700
          }
        }
      },
      "profiles": {
        "wingEngine": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "wing2": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "cockpit": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exterior": {
          "gain": 1,
          "lowShelfFreq": 200,
          "lowShelfGain": 0,
          "peakFreq": 1000,
          "peakGain": 0,
          "peakQ": 1,
          "highShelfFreq": 3000,
          "highShelfGain": 0,
          "lpfFreq": 20000
        },
        "exteriorFront": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": -3,
          "peakFreq": 1400,
          "peakGain": 2,
          "peakQ": 1.1,
          "highShelfFreq": 2200,
          "highShelfGain": 3,
          "lpfFreq": 16000
        },
        "exteriorBehind": {
          "gain": 1,
          "lowShelfFreq": 250,
          "lowShelfGain": 4,
          "peakFreq": 900,
          "peakGain": -1.5,
          "peakQ": 0.9,
          "highShelfFreq": 2200,
          "highShelfGain": -6,
          "lpfFreq": 7000
        }
      },
      "views": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing"],
        "side": ["left wing", "right wing"],
        "engine": ["trent"],
        "hasWingEngine": true
      },
      "views2": {
        "cockpit": ["cockpit", "jumpseat", "jump seat", "virtual cockpit", "vc", "2d cockpit"],
        "wing2": ["wing 2", "wing2", "left wing", "right wing", "wing view", "external wing"],
        "side": [],
        "engine": [],
        "hasWingEngine": false
      },
      "mix": {
        "masterBoost": 2.2,
        "shutdownIntMul": 0.5,
        "startupIntInteriorMul": 0.4,
        "startupExtInteriorMul": 0.5,
        "cockpitAtten": 0.52,
        "wing2Atten": 0.75,
        "preGainDb": 0,
        "compThresholdDb": -18,
        "compRatio": 2,
        "cockpitInteriorBlend": 0.75,
        "upperAmb": { "startFt": 12000, "fullFt": 32000, "cockpitMatch": 0.121, "wing2Match": 1.595 },
        "wing2InteriorBlend": 0.7,
        "exteriorInteriorBlend": 0,
        "wing2EngineAtten": 0.48,
        "wingEngineAtten": 0.55,
        "interiorSmoothTc": 0.025,
        "wing2VibeDepth": 0.015,
        "wing2VibeRate": 2.5,
        "exteriorAmbLevel": 0.2,
        "exteriorLpfFreq": 1800,
        "tireScreechVol": 0.5175,
        "togaGain": 1.98375,
        "togaCapMul": 1.725,
        "n1Gain": 1.3225,
        "n1CapMul": 1.3225,
        "cockpitN1Boost": 1.15,
        "engineLayerFinalMul": 0.8,
        "idleGain": 0.9,
        "shutdownVol": 0.3,
        "engineLayerAtten": 1,
        "idleWing2Boost": 1,
        "rattleCreakVol": 2.415,
        "mainGearTouchVol": 0.92,
        "noseGearTouchVol": 0.92,
        "startupMul": 1.4
      },
      "engine": {
        "rpmMin": 1000,
        "rpmShutdown": 900,
        "startupSuppressMs": 2000,
        "spawnProtectionMs": 8000,
        "altitudeProtectionFt": 1000,
        "idleUnfiltered": false
      },
      "curve": {
        "idleCut": 0.3,
        "n1Start": -0.08,
        "n1Full": 0.52,
        "togaStart": 0.64,
        "midCenter": 0.33,
        "midWidth": 0.32,
        "midGain": 2,
        "floor": 0.1,
        "togaExp": 1.4,
        "bellExp": 1.6,
        "idleBell": 0.45,
        "n1Bell": 0.95,
        "togaPow": 1,
        "idleFloorMul": 0.8,
        "idleFinalMul": 0.35,
        "n1FloorMul": 1.25,
        "togaBoost": 0.8,
        "togaFinalMul": 0.8,
        "idleRateMul": 9,
        "idleRateTail": 0.9,
        "n1RateK": 0.292,
        "togaRateK": 0.15,
        "togaRateExp": 2,
        "idlePower": 0.4,
        "idlePitchIntensity": 0.42,
        "idleVolumeBoost": 1.25,
        "n1Scale": 0.59,
        "maxLayerGain": 1.8,
        "n1BellMode": "const",
        "n1BellMul": 0.95,
        "smoothXfade": { "start": 0.06, "end": 0.46, "tc": 0.15 }
      },
      "buzzsaw": {
        "lpf": 2800,
        "altMaxFt": 8000,
        "altExp": 1.6,
        "altScale": 1.5,
        "throttleStart": 0.65,
        "throttleEnd": 1,
        "rateBase": 0.78,
        "rateSpan": 0.2,
        "wingEngineBoost": 1,
        "wing2Atten": 1,
        "cockpitAtten": 1
      },
      "toga": {
        "altVolume": {
          "floor": 0.11,
          "maxFt": 15000
        },
        "cockpitMult": 0.72,
        "altitudeHF": false
      },
      "gear": {
        "lpfFreq": 1120,
        "lpfQ": 0.6,
        "fadeIn": 0.4,
        "fadeOut": 0.4,
        "volCockpit": 0.633,
        "volWing2": 0.437,
        "volWingEngine": 0.518
      },
      "assets": {
        "ambWing2Air": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A320-CEO-Family-Sound-Pack-Official/main/freesound_community-airplane-interior-ambience-59644.mp3",
        "ambUpper": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/UpperAltitudeAmbience.wav",
        "ambWing2": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/freesound_community-plane-interior-52034%20(1).mp3",
        "ambExterior": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Weather_%23.wav",
        "gearClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_9.wav",
        "spoiler": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/Master_10.wav",
        "engineToggle": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_19.wav",
        "rain": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Airbus-A320-Sound-Pack/main/Weather_6.wav",
        "tire": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-Sound-Pack-Official/main/freesound_community-cinematic-deep-rumble-6418.mp3",
        "tireScreech": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Tire%20Screech.wav",
        "cabinMainGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinMainGear.wav",
        "cabinNoseGearTouch": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A340-Sound-Repository/main/CabinFrontGear.wav",
        "rattle": {
          "low": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_20.wav",
          "midL": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_2.wav",
          "transC": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Dynamics_18.wav"
        },
        "startupExt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/21_StarterLX.wav",
        "startupInt": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/46_CombstartL.wav",
        "shutdown": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/37_shutdownRX.wav",
        "ambCockpit": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B777-300ER-Sound-Pack-Official/main/Master_14.wav",
        "buzzsaw": "",
        "gearHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/3_LGearU.wav",
        "tray": "",
        "flapClick": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/2_FL2.wav",
        "flapMotor": null,
        "flapHum": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/4_FlapsDM.wav",
        "configAlarm": "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/B777CONFIG.wav"
      }
    }
  ];
  (function buildA330XHybridBank(){
    try {
      const base = GEFMOD_BANKS.find(b => b.code === 'a330');
      if (!base) return;
      const H = JSON.parse(JSON.stringify(base));
      H.code = 'a330x'; H.suffix = 'A330X'; H.name = 'A330-200 GE CF6 (A330 Expansion hybrid)';
      H.ids = ['6098']; H.hybrid = true;
      // --- fill in your own files here (leave '' to keep the GEMOD A330 CEO defaults) ---
      const A330X_FILES = {
        layers: {
          idle: 'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330-Sound-Repository/main/A330GEIDLE.wav',
          n1:   'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330-Sound-Repository/main/A330GEN1.wav',
          toga: 'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-A330-Sound-Repository/main/A330GETOGA.wav'
        },
        startupExt: '', startupInt: '', shutdown: '',
        flapHum: ''   // <- paste your new flap air rumble URL here (blank = GEMOD A330 default)
      };
      for (const k of ['idle', 'n1', 'toga']) if (A330X_FILES.layers[k]) H.layers[k] = A330X_FILES.layers[k];
      for (const k of ['startupExt', 'startupInt', 'shutdown', 'flapHum']) if (A330X_FILES[k]) H.assets[k] = A330X_FILES[k];
      H.assets.ambCockpit = '';
      H.assets.flapMotor = null;
      const addViews = (arr, extra) => { for (const e of extra) if (!arr.includes(e)) arr.push(e); };
      addViews(H.views.cockpit, ['copilot']);
      const cabin = ['premium economy', 'business'];
      addViews(H.views.side, cabin); addViews(H.views.engine, cabin);
      addViews(H.views.wing2, ['cabin', 'economy', 'first class', 'passenger', 'galley']);
      // external wing / engine cameras count as exterior views (exterior sound, no ambience)
      const _extCams = ['left wing', 'right wing', 'left engines', 'right engines', 'left engine', 'right engine',
                        'wing 2', 'wing2', 'wingr1', 'wingl1', 'wingr2', 'wingl2', 'wing view', 'external wing', 'left', 'right'];
      for (const V of [H.views, H.views2]) {
        if (!V) continue;
        for (const k of ['side', 'engine', 'wing2']) if (Array.isArray(V[k])) V[k] = V[k].filter(x => !_extCams.includes(x));
      }
      // CF6 N1 layer starts lower in pitch (1 = original, lower = deeper start); same top-end pitch
      const A330X_N1_START_PITCH = 0.9;
      H.curve.n1RateBase = A330X_N1_START_PITCH;
      // A330-200 cabin views: engine layers +20%
      H.mix.wing2EngineBoost = (H.mix.wing2EngineBoost || 1) * 1.2;
      H.mix.wingEngineLayerBoost = (H.mix.wingEngineLayerBoost || 1) * 1.2;
      H.gate = () => window._GE_a330xExpansionPresent();
      GEFMOD_BANKS.push(H);
      // --- standalone A330-200 (no A330 Expansion): full GEMOD A330 CEO behaviour with the CF6 files above ---
      const S = JSON.parse(JSON.stringify(base));
      S.code = 'a330c'; S.suffix = 'A330C'; S.name = 'A330-200 GE CF6 (standalone)';
      S.ids = ['6098']; S.hybrid = false;
      for (const k of ['idle', 'n1', 'toga']) if (A330X_FILES.layers[k]) S.layers[k] = A330X_FILES.layers[k];
      for (const k of ['startupExt', 'startupInt', 'shutdown', 'flapHum']) if (A330X_FILES[k]) S.assets[k] = A330X_FILES[k];
      // cabin cameras count as wingEngine without the Expansion too
      for (const V of [S.views, S.views2]) {
        if (!V) continue;
        for (const k of ['side', 'engine']) for (const e of ['premium economy', 'business class']) if (!V[k].includes(e)) V[k].push(e);
      }
      S.curve.n1RateBase = A330X_N1_START_PITCH;
      // A330-200 cabin views: engine layers +20%
      S.mix.wing2EngineBoost = (S.mix.wing2EngineBoost || 1) * 1.2;
      S.mix.wingEngineLayerBoost = (S.mix.wingEngineLayerBoost || 1) * 1.2;
      S.gate = () => window._GE_a330xStandaloneGate();
      GEFMOD_BANKS.push(S);
    } catch(e){ console.warn('[GEMOD A330X] hybrid bank failed', e); }
  })();
  GEFMOD_BANKS.forEach(B => { try { createPack(B); } catch(e){ console.warn('[GEFMOD] bank failed', B.code, e); } });
  window.emergencyMute = function(){
    const suffixes = ['A320NEO','A320','A330','A330X','A330C','A339','A380','A340','A350','B737','B737MAX','B777','B748','B744','B787'];
    for (const s of suffixes) {
      const fn = window['emergencyMute_' + s];
      if (window._GEPacks && window._GEPacks[s.toLowerCase()] && typeof fn === 'function') {
        return fn();
      }
    }
  };
  window.emergencyUnmute = function(){
    const suffixes = ['A320NEO','A320','A330','A330X','A330C','A339','A380','A340','A350','B737','B737MAX','B777','B748','B744','B787'];
    for (const s of suffixes) {
      const fn = window['emergencyUnmute_' + s];
      if (window._GEPacks && window._GEPacks[s.toLowerCase()] && typeof fn === 'function') {
        return fn();
      }
    }
  };
  (function(){
    const PACK_INFO = [
      { code: 'a320neo', prefix: 'GE90A320NEO', label: 'A320neo LEAP 1A/PW 1100G Volume' },
      { code: 'a320', prefix: 'GE90A320', label: 'A320 CFM56/IAEV2500 Volume' },
      { code: 'a330', prefix: 'GE90A330', label: 'A330 Trent 700/CF6 Volume'  },
      { code: 'a330x', prefix: 'GE90A330X', label: 'A330-200 (A330 Expansion) Volume' },
      { code: 'a330c', prefix: 'GE90A330C', label: 'A330-200 CF6 Volume' },
      { code: 'a339', prefix: 'GE90A339', label: 'A330-900neo Trent 7000 Volume' },
      { code: 'a380', prefix: 'GE90A380', label: 'A380 Trent 900/GP7200 Volume' },
      { code: 'a340', prefix: 'GE90A340', label: 'A340 CFM56-5C/Trent 500 Volume' },
      { code: 'a350', prefix: 'GE90A350', label: 'A350 Trent XWB Volume'     },
      { code: 'b737', prefix: 'GE90B737', label: 'B737 CFM56 Volume'},
      { code: 'b737max', prefix: 'GE90B737MAX', label: 'B737 MAX CFM LEAP-1B Volume' },
      { code: 'b777', prefix: 'GE90B777', label: 'B777 GE90 Volume'          },
      { code: 'b748', prefix: 'GE90B748', label: 'B747-8i GEnx-2B Volume'    },
      { code: 'b744', prefix: 'GE90B744', label: 'B747-400 Volume'           },
      { code: 'b787', prefix: 'GE90B787', label: 'B787 GEnx/Trent 1000 Volume' },
    ];
    function activePackInfo(){
      for (const p of PACK_INFO) {
        if (window._GEPacks && window._GEPacks[p.code]) return p;
      }
      return null;
    }
    window._GE_customVolume = window._GE_customVolume ?? 1.0;
    window._GE_sliderVisible = window._GE_sliderVisible ?? true;
    function loadHideKey(){
      try {
        const saved = localStorage.getItem('GE90_hideKey');
        if (saved) return saved;
      } catch(e){}
      return 'Period';
    }
    window._GE_hideKey = window._GE_hideKey ?? loadHideKey();
    window._GE_listeningForHideKey = false;
    function prettyKeyLabel(code){
      if (!code) return '(none)';
      if (code.startsWith('Key')) return code.slice(3);
      if (code.startsWith('Digit')) return code.slice(5);
      const specialNames = {
        'Period': '.', 'Comma': ',', 'Slash': '/', 'Backquote': '`',
        'Semicolon': ';', 'Quote': "'", 'BracketLeft': '[', 'BracketRight': ']',
        'Backslash': '\\', 'Minus': '-', 'Equal': '=', 'Space': 'Space',
        'Escape': 'Esc', 'Backspace': 'Backspace', 'Tab': 'Tab', 'Enter': 'Enter'
      };
      return specialNames[code] || code;
    }
    function loadGpwsOn(){
      try {
        const saved = localStorage.getItem('GE90_gpwsOn');
        if (saved !== null) return saved === 'true';
      } catch(e){}
      return true;
    }
    window._GE_gpwsOn = window._GE_gpwsOn ?? loadGpwsOn();
    function loadGpwsSpatialOn(){
      try {
        const saved = localStorage.getItem('GE90_gpwsSpatialOn');
        if (saved !== null) return saved === 'true';
      } catch(e){}
      return true;
    }
    window._GE_gpwsSpatialOn = window._GE_gpwsSpatialOn ?? loadGpwsSpatialOn();
    setInterval(function(){ _GE_syncGlobalMuteToPack(); window.soundsOn = !!window._GE_gpwsOn && !window._GE_gpwsSKeyMuted && !window._GE_expansionOwnsGpws(); }, 250);
    function loadSeatbeltOn(){
      try {
        const saved = localStorage.getItem('GE90_seatbeltOn');
        if (saved !== null) return saved === 'true';
      } catch(e){}
      return false;
    }
    window._GE_seatbeltOn = window._GE_seatbeltOn ?? loadSeatbeltOn();
    const SEATBELT_SOUND_URL =
      'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Seatbelt-Sign-Sound/main/670297__kinoton__airplane-seatbelt-sign-beep.mp3';
    if (!window._GE_seatbeltChime) {
      const _sbEl = new Audio();
      try { _sbEl.crossOrigin = 'anonymous'; } catch(e){}
      _sbEl.preload = 'auto';
      _sbEl.src = SEATBELT_SOUND_URL;
      window._GE_seatbeltChime = _sbEl;
    }
    window._GE_seatbeltChime.dataset.ge90Allow = 'true';
    window._GE_seatbeltChime.preload = 'auto';
    window._GE_seatbeltChime.volume = 0.85;
    function playSeatbeltChime(){
      try {
        if (window._GE_gpwsSKeyMuted) return;
        if (window.geofs && typeof window.geofs.isPaused === 'function' && window.geofs.isPaused()) return;
        const chime = window._GE_seatbeltChime;
        try { if (typeof window._GE_spatialAttach === 'function') window._GE_spatialAttach(chime); } catch(e){}
        chime.pause();
        chime.currentTime = 0;
        const p = chime.play();
        if (p && typeof p.catch === 'function') {
          p.catch(err => console.warn('[GE90 Ultimate] seatbelt chime blocked by browser', err));
        }
      } catch(err) {
        console.warn('[GE90 Ultimate] seatbelt chime error', err);
      }
    }
    function loadAcOn(){
      try {
        const saved = localStorage.getItem('GE90_acOn');
        if (saved !== null) return saved === 'true';
      } catch(e){}
      return false;
    }
    window._GE_acOn = window._GE_acOn ?? loadAcOn();
    const AC_SOUND_URL =
      'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/AirConditionerSound.wav';
    const AC_TARGET_VOLUME = 0.7;
    const AC_TARGET_VOLUME_BY_PACK = {
      a340: 0.5,
      a320neo: 0.5
    };
    function _GE_acTargetVolume(){
      const info = activePackInfo();
      let base = (info && Object.prototype.hasOwnProperty.call(AC_TARGET_VOLUME_BY_PACK, info.code))
        ? AC_TARGET_VOLUME_BY_PACK[info.code]
        : AC_TARGET_VOLUME;
      if (info && info.code === 'a330') {
        const v = _GE_acGetViewType();
        if (v === 'wing2' || v === 'wingEngine') base *= 0.7;
      }
      return base;
    }
    const AC_VIEWS = ['cockpit', 'wing2', 'wingEngine'];
    const AC_LOOP_FADE_SEC = 1.5;
    const AC_FADE_TC = 0.25;
    const AC_HARD_FADE_TC = 0.03;
    const AC_VIEW_GRACE_MS = 250;
    const AC_IDLE_STOP_MS = 8000;
    const AC_TICK_MS = 100;
    const AC_RETRY_MS = 15000;
    window._GE_acCtx = window._GE_acCtx || null;
    window._GE_acGain = window._GE_acGain || null;
    window._GE_acSrc = window._GE_acSrc || null;
    window._GE_acBuf = window._GE_acBuf || null;
    window._GE_acLoopStart = window._GE_acLoopStart || 0;
    window._GE_acLastTarget = window._GE_acLastTarget || 0;
    window._GE_acIdleSince = 0;
    window._GE_acLastInViewAt = -1e9;
    function _GE_acEnsureGraph(){
      const old = window._GE_acCtx;
      if (old && old.state === 'closed') {
        window._GE_acCtx = null; window._GE_acGain = null; window._GE_acSrc = null;
      }
      if (window._GE_acCtx && window._GE_acGain) return true;
      try {
        const ACtor = _ORIG.AudioContext || window.AudioContext || window.webkitAudioContext;
        if (!ACtor) return false;
        let ctx;
        try { ctx = new ACtor({ latencyHint: 'playback' }); } catch(e){ ctx = new ACtor(); }
        ctx._GE90_owned = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain._GE90_TAG = true;
        gain.connect(ctx.destination);
        window._GE_acCtx = ctx;
        window._GE_acGain = gain;
        window._GE_acLastTarget = 0;
        return true;
      } catch(err){
        console.warn('[GE90 Ultimate] AC audio setup failed', err);
        return false;
      }
    }
    function _GE_acLoadBuffer(){
      const ctx = window._GE_acCtx;
      if (!ctx || window._GE_acBuf || window._GE_acLoading) return;
      if (performance.now() - (window._GE_acLoadFailedAt || -1e9) < AC_RETRY_MS) return;
      window._GE_acLoading = true;
      (async () => {
        try {
          const r = await fetch(AC_SOUND_URL, { mode: 'cors' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const raw = await ctx.decodeAudioData(await r.arrayBuffer());
          const fade = Math.min(AC_LOOP_FADE_SEC, raw.duration * 0.25);
          const loopBuf = window._GE_seamlessLoopBuffer(ctx, raw, AC_LOOP_FADE_SEC);
          window._GE_acLoopStart = (loopBuf !== raw) ? fade : 0;
          window._GE_acBuf = loopBuf;
        } catch(err){
          window._GE_acLoadFailedAt = performance.now();
          console.warn('[GE90 Ultimate] AC sound load failed', err);
        } finally {
          window._GE_acLoading = false;
        }
      })();
    }
    function _GE_acStartSource(){
      const ctx = window._GE_acCtx, gain = window._GE_acGain, buf = window._GE_acBuf;
      if (!ctx || !gain || !buf || window._GE_acSrc) return;
      try {
        const src = ctx.createBufferSource();
        src._GE90_TAG = true;
        src.buffer = buf;
        src.loop = true;
        const ls = window._GE_acLoopStart || 0;
        if (ls > 0) { src.loopStart = ls; src.loopEnd = buf.duration; }
        src.connect(gain);
        src.start(0, ls);
        window._GE_acSrc = src;
      } catch(err){
        console.warn('[GE90 Ultimate] AC sound start failed', err);
      }
    }
    function _GE_acStopSource(){
      const src = window._GE_acSrc;
      if (!src) return;
      window._GE_acSrc = null;
      try { src.stop(); } catch(e){}
      try { src.disconnect(); } catch(e){}
    }
    function _GE_acResume(){
      try {
        const c = window._GE_acCtx;
        if (c && (c.state === 'suspended' || c.state === 'interrupted')) {
          const p = c.resume();
          if (p && typeof p.catch === 'function') p.catch(()=>{});
        }
      } catch(e){}
    }
    function _GE_acGetViewType(){
      try {
        const cam = window.geofs?.camera;
        if (!cam) return "exterior";
        let s = cam.currentModeName || cam.currentView || cam.currentDefinition?.name || "";
        s = String(s).toLowerCase();
        if (!s) return "exterior";
        if (String(window.geofs?.aircraft?.instance?.id) === '6098' && /business/.test(s)) return 'wingEngine';
        if (/iae|v2500/.test(s)) return 'wingEngine';
        if (s.includes("cockpit") || s.includes("jumpseat") || s.includes("jump seat") ||
            s.includes("virtual cockpit") || s.includes("vc")) return "cockpit";
        if (s.includes("wingr1") || s.includes("wingl1") || s.includes("business class")) return "wingEngine";
        if (s.includes("engines") && ['5193','252','5527','5409','5516'].indexOf(String(window.geofs?.aircraft?.instance?.id ?? '')) !== -1) return "wingEngine";
        if (s.includes("wingr2") || s.includes("wingl2")) return "wing2";
        if ((s.includes("left wing") || s.includes("right wing") || s.includes("right") || s.includes("left")) &&
            (s.includes("cfm") || s.includes("iae") || s.includes("v2500") || s.includes("leap 1b") || s.includes("engine"))) return "wingEngine";
        if (s.includes("wing 2") || s.includes("wing2") || s.includes("left wing") || s.includes("right wing")) return "wing2";
        return "exterior";
      } catch(e){
        return "exterior";
      }
    }
    function _GE_acShouldPlay(){
      try {
        window._GE_acHardOff = true;
        if (!window._GE_acOn) return false;
        if (window._GE_gpwsSKeyMuted) return false;
        if (window.geofs && typeof window.geofs.isPaused === 'function' && window.geofs.isPaused()) return false;
        window._GE_acHardOff = false;
        const now = performance.now();
        if (activePackInfo() && AC_VIEWS.includes(_GE_acGetViewType())) {
          window._GE_acLastInViewAt = now;
          return true;
        }
        return (now - window._GE_acLastInViewAt) < AC_VIEW_GRACE_MS;
      } catch(e){
        return false;
      }
    }
    function _GE_acTick(){
      try {
        if (window._GE_acOn && _GE_acEnsureGraph()) _GE_acLoadBuffer();
        const ctx = window._GE_acCtx, gain = window._GE_acGain;
        if (!ctx || !gain) return;
        const want = _GE_acShouldPlay();
        const now = performance.now();
        const target = want ? _GE_acTargetVolume() : 0;
        if (want) {
          window._GE_acIdleSince = 0;
          if (window._GE_acUnlocked) _GE_acResume();
          if (!window._GE_acSrc) _GE_acStartSource();
        } else {
          if (!window._GE_acIdleSince) window._GE_acIdleSince = now;
          if (window._GE_acSrc && now - window._GE_acIdleSince > AC_IDLE_STOP_MS) _GE_acStopSource();
        }
        if (Math.abs(target - window._GE_acLastTarget) > 0.001) {
          window._GE_acLastTarget = target;
          gain.gain.setTargetAtTime(target, ctx.currentTime, window._GE_acHardOff ? AC_HARD_FADE_TC : AC_FADE_TC);
        }
      } catch(e){}
    }
    function _GE_acKick(){
      window._GE_acUnlocked = true;
      if (_GE_acEnsureGraph()) {
        _GE_acLoadBuffer();
        _GE_acResume();
      }
      _GE_acTick();
    }
    if (!window._GE_acUnlockInstalled) {
      window._GE_acUnlockInstalled = true;
      const unlock = () => { window._GE_acUnlocked = true; _GE_acResume(); };
      ['pointerdown', 'keydown', 'touchend'].forEach(ev =>
        window.addEventListener(ev, unlock, { capture: true, passive: true, once: true }));
    }
    window._GE_acTickFn = _GE_acTick;
    if (!window._GE_acTickInstalled) {
      window._GE_acTickInstalled = true;
      setInterval(() => { try { window._GE_acTickFn(); } catch(e){} }, AC_TICK_MS);
    }
    function createVolumeSlider(){
      if (document.getElementById('ge90-volume-wrap')) return;
      const wrap = document.createElement('div');
      wrap.id = 'ge90-volume-wrap';
      wrap.style.position = 'fixed';
      wrap.style.top = '110px';
      wrap.style.left = '10px';
      wrap.style.padding = '12px 16px';
      wrap.style.background = 'rgba(0,0,0,0.55)';
      wrap.style.borderRadius = '10px';
      wrap.style.backdropFilter = 'blur(6px)';
      wrap.style.boxShadow = '0 4px 12px rgba(0,0,0,0.35)';
      wrap.style.zIndex = '999999';
      wrap.style.opacity = '0.9';
      wrap.style.minWidth = '180px';
      const label = document.createElement('div');
      label.id = 'ge90-volume-label';
      label.textContent = 'Engine Volume';
      label.style.color = 'white';
      label.style.fontSize = '13px';
      label.style.fontFamily = 'Arial, sans-serif';
      label.style.marginBottom = '6px';
      label.style.textAlign = 'center';
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      slider.value = String(Math.round(window._GE_customVolume * 100));
      slider.id = 'ge90-volume-slider';
      slider.style.width = '100%';
      slider.style.boxSizing = 'border-box';
      slider.style.margin = '0';
      slider.style.display = 'block';
      slider.style.cursor = 'pointer';
      slider.style.accentColor = '#4da3ff';
      slider.addEventListener('input', () => {
        window._GE_customVolume = Number(slider.value) / 100;
      });
      wrap.appendChild(label);
      wrap.appendChild(slider);
      const divider1 = document.createElement('div');
      divider1.id = 'ge90-volume-divider';
      divider1.style.borderTop = '1px solid rgba(255,255,255,0.2)';
      divider1.style.margin = '10px 0 8px 0';
      wrap.appendChild(divider1);
      const hideKeyRow = document.createElement('div');
      hideKeyRow.style.display = 'flex';
      hideKeyRow.style.alignItems = 'center';
      hideKeyRow.style.justifyContent = 'space-between';
      hideKeyRow.style.marginBottom = '8px';
      hideKeyRow.style.gap = '10px';
      const hideKeyLabel = document.createElement('div');
      hideKeyLabel.textContent = 'Hide Panel Key:';
      hideKeyLabel.style.color = 'white';
      hideKeyLabel.style.fontSize = '12px';
      hideKeyLabel.style.fontFamily = 'Arial, sans-serif';
      const hideKeyBtn = document.createElement('button');
      hideKeyBtn.id = 'ge90-hidekey-btn';
      hideKeyBtn.type = 'button';
      hideKeyBtn.textContent = prettyKeyLabel(window._GE_hideKey);
      hideKeyBtn.title = 'Click, then press any key to change the hide-panel shortcut';
      hideKeyBtn.style.fontSize = '12px';
      hideKeyBtn.style.fontFamily = 'Arial, sans-serif';
      hideKeyBtn.style.padding = '3px 10px';
      hideKeyBtn.style.borderRadius = '6px';
      hideKeyBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      hideKeyBtn.style.background = 'rgba(255,255,255,0.12)';
      hideKeyBtn.style.color = 'white';
      hideKeyBtn.style.cursor = 'pointer';
      hideKeyBtn.style.minWidth = '64px';
      hideKeyBtn.addEventListener('click', () => {
        if (window._GE_listeningForHideKey) return;
        window._GE_listeningForHideKey = true;
        hideKeyBtn.textContent = 'Press a key…';
        hideKeyBtn.style.background = 'rgba(77,163,255,0.35)';
      });
      hideKeyRow.appendChild(hideKeyLabel);
      hideKeyRow.appendChild(hideKeyBtn);
      wrap.appendChild(hideKeyRow);
      const gpwsRow = document.createElement('div');
      gpwsRow.style.display = 'flex';
      gpwsRow.style.alignItems = 'center';
      gpwsRow.style.justifyContent = 'space-between';
      gpwsRow.style.gap = '10px';
      const gpwsLabel = document.createElement('div');
      gpwsLabel.textContent = 'GPWS Callouts:';
      gpwsLabel.style.color = 'white';
      gpwsLabel.style.fontSize = '12px';
      gpwsLabel.style.fontFamily = 'Arial, sans-serif';
      const gpwsBtn = document.createElement('button');
      gpwsBtn.id = 'ge90-gpws-toggle';
      gpwsBtn.type = 'button';
      gpwsBtn.style.fontSize = '12px';
      gpwsBtn.style.fontFamily = 'Arial, sans-serif';
      gpwsBtn.style.fontWeight = 'bold';
      gpwsBtn.style.padding = '3px 10px';
      gpwsBtn.style.borderRadius = '6px';
      gpwsBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      gpwsBtn.style.cursor = 'pointer';
      gpwsBtn.style.minWidth = '64px';
      function refreshGpwsBtn(){
        if (window._GE_gpwsOn) {
          gpwsBtn.textContent = 'ON';
          gpwsBtn.style.background = 'rgba(70,200,120,0.35)';
          gpwsBtn.style.color = '#8fffb0';
        } else {
          gpwsBtn.textContent = 'OFF';
          gpwsBtn.style.background = 'rgba(220,70,70,0.35)';
          gpwsBtn.style.color = '#ff9d9d';
        }
      }
      refreshGpwsBtn();
   gpwsBtn.addEventListener('click', () => {
    window._GE_gpwsOn = !window._GE_gpwsOn;
    window.soundsOn = window._GE_gpwsOn && !window._GE_gpwsSKeyMuted && !window._GE_expansionOwnsGpws();
    if (!window._GE_gpwsOn) {
        if (typeof window._GE_forceStopGpwsAudio === 'function') {
            window._GE_forceStopGpwsAudio();
        } else {
            const gpwsAudios = [
                window.a2500, window.a2000, window.a1000, window.a500, window.a400,
                window.a300, window.a200, window.a100, window.a50, window.a40,
                window.a30, window.a20, window.a10, window.aRetard, window.a5,
                window.stall, window.glideSlope, window.tooLowFlaps, window.tooLowGear,
                window.apDisconnect, window.minimumBaro, window.dontSink,
                window.masterA, window.bankAngle, window.overspeed, window.v1Callout
            ];
            gpwsAudios.forEach(a => {
                if (a) {
                    a.pause();
                    a.currentTime = 0;
                }
            });
        }
    }
    try { localStorage.setItem('GE90_gpwsOn', String(window._GE_gpwsOn)); } catch(e){}
    refreshGpwsBtn();
});
      gpwsRow.appendChild(gpwsLabel);
      gpwsRow.appendChild(gpwsBtn);
      wrap.appendChild(gpwsRow);
      const gpwsSpatialRow = document.createElement('div');
      gpwsSpatialRow.style.display = 'flex';
      gpwsSpatialRow.style.alignItems = 'center';
      gpwsSpatialRow.style.justifyContent = 'space-between';
      gpwsSpatialRow.style.gap = '10px';
      gpwsSpatialRow.style.margin = '10px 0 0 0';
      const gpwsSpatialLabel = document.createElement('div');
      gpwsSpatialLabel.textContent = 'GPWS/Alarm Spatial Audio:';
      gpwsSpatialLabel.title = 'Cockpit-view only: positions GPWS callouts and cockpit alarms in 3D and adds a small flight-deck echo';
      gpwsSpatialLabel.style.color = 'white';
      gpwsSpatialLabel.style.fontSize = '12px';
      gpwsSpatialLabel.style.fontFamily = 'Arial, sans-serif';
      const gpwsSpatialBtn = document.createElement('button');
      gpwsSpatialBtn.id = 'ge90-gpws-spatial-toggle';
      gpwsSpatialBtn.type = 'button';
      gpwsSpatialBtn.style.fontSize = '12px';
      gpwsSpatialBtn.style.fontFamily = 'Arial, sans-serif';
      gpwsSpatialBtn.style.fontWeight = 'bold';
      gpwsSpatialBtn.style.padding = '3px 10px';
      gpwsSpatialBtn.style.borderRadius = '6px';
      gpwsSpatialBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      gpwsSpatialBtn.style.cursor = 'pointer';
      gpwsSpatialBtn.style.minWidth = '64px';
      function refreshGpwsSpatialBtn(){
        if (window._GE_gpwsSpatialOn) {
          gpwsSpatialBtn.textContent = 'ON';
          gpwsSpatialBtn.style.background = 'rgba(70,200,120,0.35)';
          gpwsSpatialBtn.style.color = '#8fffb0';
        } else {
          gpwsSpatialBtn.textContent = 'OFF';
          gpwsSpatialBtn.style.background = 'rgba(220,70,70,0.35)';
          gpwsSpatialBtn.style.color = '#ff9d9d';
        }
      }
      refreshGpwsSpatialBtn();
      gpwsSpatialBtn.addEventListener('click', () => {
        window._GE_gpwsSpatialOn = !window._GE_gpwsSpatialOn;
        try { localStorage.setItem('GE90_gpwsSpatialOn', String(window._GE_gpwsSpatialOn)); } catch(e){}
        refreshGpwsSpatialBtn();
        try { if (typeof window._GE_gpwsSpatialTick === 'function') window._GE_gpwsSpatialTick(); } catch(e){}
      });
      gpwsSpatialRow.appendChild(gpwsSpatialLabel);
      gpwsSpatialRow.appendChild(gpwsSpatialBtn);
      wrap.appendChild(gpwsSpatialRow);
      // the A330 Expansion (Full or Standard) has its own GPWS, so hide these two rows while it is detected
      let _geExpOwned = false;
      function syncExpansionRows(){
        const owned = !!(window._GE_expansionOwnsGpws && window._GE_expansionOwnsGpws());
        gpwsRow.style.display = owned ? 'none' : 'flex';
        gpwsSpatialRow.style.display = owned ? 'none' : 'flex';
        if (owned && !_geExpOwned) { try { if (typeof window._GE_forceStopGpwsAudio === 'function') window._GE_forceStopGpwsAudio(); } catch(e){} }
        _geExpOwned = owned;
      }
      syncExpansionRows();
      setInterval(syncExpansionRows, 500);
      const seatbeltRow = document.createElement('div');
      seatbeltRow.style.display = 'flex';
      seatbeltRow.style.alignItems = 'center';
      seatbeltRow.style.justifyContent = 'space-between';
      seatbeltRow.style.gap = '10px';
      seatbeltRow.style.margin = '10px 0 0 0';
      const seatbeltLabel = document.createElement('div');
      seatbeltLabel.textContent = 'Fasten Seatbelt:';
      seatbeltLabel.style.color = 'white';
      seatbeltLabel.style.fontSize = '12px';
      seatbeltLabel.style.fontFamily = 'Arial, sans-serif';
      const seatbeltBtn = document.createElement('button');
      seatbeltBtn.id = 'ge90-seatbelt-toggle';
      seatbeltBtn.type = 'button';
      seatbeltBtn.style.fontSize = '12px';
      seatbeltBtn.style.fontFamily = 'Arial, sans-serif';
      seatbeltBtn.style.fontWeight = 'bold';
      seatbeltBtn.style.padding = '3px 10px';
      seatbeltBtn.style.borderRadius = '6px';
      seatbeltBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      seatbeltBtn.style.cursor = 'pointer';
      seatbeltBtn.style.minWidth = '64px';
      function refreshSeatbeltBtn(){
        if (window._GE_seatbeltOn) {
          seatbeltBtn.textContent = 'ON';
          seatbeltBtn.style.background = 'rgba(70,200,120,0.35)';
          seatbeltBtn.style.color = '#8fffb0';
        } else {
          seatbeltBtn.textContent = 'OFF';
          seatbeltBtn.style.background = 'rgba(220,70,70,0.35)';
          seatbeltBtn.style.color = '#ff9d9d';
        }
      }
      refreshSeatbeltBtn();
      seatbeltBtn.addEventListener('click', () => {
        window._GE_seatbeltOn = !window._GE_seatbeltOn;
        try { localStorage.setItem('GE90_seatbeltOn', String(window._GE_seatbeltOn)); } catch(e){}
        refreshSeatbeltBtn();
        playSeatbeltChime();
      });
      seatbeltRow.appendChild(seatbeltLabel);
      seatbeltRow.appendChild(seatbeltBtn);
      wrap.appendChild(seatbeltRow);
      const acRow = document.createElement('div');
      acRow.id = 'ge90-ac-row';
      acRow.style.display = 'flex';
      acRow.style.alignItems = 'center';
      acRow.style.justifyContent = 'space-between';
      acRow.style.gap = '10px';
      acRow.style.margin = '10px 0 0 0';
      const acLabel = document.createElement('div');
      acLabel.textContent = 'Air Conditioning:';
      acLabel.style.color = 'white';
      acLabel.style.fontSize = '12px';
      acLabel.style.fontFamily = 'Arial, sans-serif';
      const acBtn = document.createElement('button');
      acBtn.id = 'ge90-ac-toggle';
      acBtn.type = 'button';
      acBtn.style.fontSize = '12px';
      acBtn.style.fontFamily = 'Arial, sans-serif';
      acBtn.style.fontWeight = 'bold';
      acBtn.style.padding = '3px 10px';
      acBtn.style.borderRadius = '6px';
      acBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      acBtn.style.cursor = 'pointer';
      acBtn.style.minWidth = '64px';
      function refreshAcBtn(){
        if (window._GE_acOn) {
          acBtn.textContent = 'ON';
          acBtn.style.background = 'rgba(70,200,120,0.35)';
          acBtn.style.color = '#8fffb0';
        } else {
          acBtn.textContent = 'OFF';
          acBtn.style.background = 'rgba(220,70,70,0.35)';
          acBtn.style.color = '#ff9d9d';
        }
      }
      refreshAcBtn();
      acBtn.addEventListener('click', () => {
        window._GE_acOn = !window._GE_acOn;
        try { localStorage.setItem('GE90_acOn', String(window._GE_acOn)); } catch(e){}
        refreshAcBtn();
        if (window._GE_acOn) _GE_acKick();
      });
      acRow.appendChild(acLabel);
      acRow.appendChild(acBtn);
      wrap.appendChild(acRow);
      const apAmbRow = document.createElement('div');
      apAmbRow.id = 'ge90-airport-ambience-row';
      apAmbRow.style.display = 'flex';
      apAmbRow.style.alignItems = 'center';
      apAmbRow.style.justifyContent = 'space-between';
      apAmbRow.style.gap = '10px';
      apAmbRow.style.margin = '10px 0 0 0';
      const apAmbLabel = document.createElement('div');
      apAmbLabel.textContent = 'Airport Ambience:';
      apAmbLabel.style.color = 'white';
      apAmbLabel.style.fontSize = '12px';
      apAmbLabel.style.fontFamily = 'Arial, sans-serif';
      const apAmbBtn = document.createElement('button');
      apAmbBtn.id = 'ge90-airport-ambience-toggle';
      apAmbBtn.type = 'button';
      apAmbBtn.style.fontSize = '12px';
      apAmbBtn.style.fontFamily = 'Arial, sans-serif';
      apAmbBtn.style.fontWeight = 'bold';
      apAmbBtn.style.padding = '3px 10px';
      apAmbBtn.style.borderRadius = '6px';
      apAmbBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      apAmbBtn.style.cursor = 'pointer';
      apAmbBtn.style.minWidth = '64px';
      if (window._GE_airportAmbienceOn === undefined) {
        let _sv = null; try { _sv = localStorage.getItem('GE90_airportAmbienceOn'); } catch(e){}
        window._GE_airportAmbienceOn = (_sv === null) ? true : (_sv === 'true');
      }
      function refreshApAmbBtn(){
        if (window._GE_airportAmbienceOn !== false) {
          apAmbBtn.textContent = 'ON';
          apAmbBtn.style.background = 'rgba(70,200,120,0.35)';
          apAmbBtn.style.color = '#8fffb0';
        } else {
          apAmbBtn.textContent = 'OFF';
          apAmbBtn.style.background = 'rgba(220,70,70,0.35)';
          apAmbBtn.style.color = '#ff9d9d';
        }
      }
      refreshApAmbBtn();
      apAmbBtn.addEventListener('click', () => {
        window._GE_airportAmbienceOn = !(window._GE_airportAmbienceOn !== false);
        try { localStorage.setItem('GE90_airportAmbienceOn', String(window._GE_airportAmbienceOn)); } catch(e){}
        refreshApAmbBtn();
      });
      apAmbRow.appendChild(apAmbLabel);
      apAmbRow.appendChild(apAmbBtn);
      wrap.appendChild(apAmbRow);
      function loadApuOn(){
        try {
          const saved = localStorage.getItem('GE90_apuOn');
          if (saved !== null) return saved === 'true';
        } catch(e){}
        return false;
      }
      window._GE_apuOn = window._GE_apuOn ?? loadApuOn();
      window._GE_apuState = window._GE_apuState || (window._GE_apuOn ? 'on' : 'off');
      const APU_STARTUP_URL =
        'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/APUStartup.wav';
      const APU_LOOP_URL =
        'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/APU.wav';
      const APU_SHUTDOWN_URL =
        'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/APUShutdown.wav';
      function loadApuAudio(){
        if (window._GE_apuAudioReady || window._GE_apuAudioLoading) return;
        window._GE_apuAudioLoading = true;
        try {
          const AC = _ORIG.AudioContext || window.AudioContext || window.webkitAudioContext;
          if (!AC) { window._GE_apuAudioLoading = false; return; }
          const actx = window._GE_apuCtx || (window._GE_apuCtx = new AC());
          actx._GE90_owned = true;
          const master = actx.createGain();
          master.gain.setValueAtTime(1, actx.currentTime);
          master._GE90_TAG = true;
          master.connect(actx.destination);
          const interiorLpf = actx.createBiquadFilter();
          interiorLpf.type = 'lowpass';
          interiorLpf.frequency.value = 20000;
          interiorLpf.Q.value = 0.7;
          interiorLpf._GE90_TAG = true;
          interiorLpf.connect(master);
          const lpf = actx.createBiquadFilter();
          lpf.type = 'lowpass';
          lpf.frequency.value = 20000;
          lpf.Q.value = 0.7;
          lpf._GE90_TAG = true;
          lpf.connect(interiorLpf);
          const gain = actx.createGain();
          gain.gain.setValueAtTime(0, actx.currentTime);
          gain._GE90_TAG = true;
          gain.connect(lpf);
          window._GE_apuMaster = master;
          window._GE_apuLpf = lpf;
          window._GE_apuInteriorLpf = interiorLpf;
          window._GE_apuGain = gain;
          async function fetchDecode(url){
            const r = await fetch(url, { mode: 'cors' });
            const ab = await r.arrayBuffer();
            return await actx.decodeAudioData(ab);
          }
          Promise.all([
            fetchDecode(APU_STARTUP_URL),
            fetchDecode(APU_LOOP_URL),
            fetchDecode(APU_SHUTDOWN_URL)
          ]).then(([startupBuf, loopBuf, shutdownBuf]) => {
            window._GE_apuBuffers = {
              startup: startupBuf,
              loop: window._GE_seamlessLoopBuffer(actx, loopBuf, 0.6),
              shutdown: shutdownBuf
            };
            window._GE_apuAudioReady = true;
            window._GE_apuAudioLoading = false;
            if (typeof window._GE_apuOnBuffersReady === 'function') {
              const cb = window._GE_apuOnBuffersReady;
              window._GE_apuOnBuffersReady = null;
              cb();
            }
          }).catch(err => {
            window._GE_apuAudioLoading = false;
            console.warn('[GE90 Ultimate] APU audio load failed', err);
          });
        } catch(err) {
          window._GE_apuAudioLoading = false;
          console.warn('[GE90 Ultimate] APU audio setup failed', err);
        }
      }
      loadApuAudio();
      function _GE_apuPlayBuffer(buf, loop, onEnded){
        try {
          const actx = window._GE_apuCtx;
          const gain = window._GE_apuGain;
          if (!actx || !gain || !buf) return null;
          const src = actx.createBufferSource();
          src.buffer = buf;
          src.loop = !!loop;
          src._GE90_TAG = true;
          src.connect(gain);
          src.onended = onEnded || null;
          src.start(0);
          window._GE_apuActiveSrc = src;
          return src;
        } catch(err) {
          console.warn('[GE90 Ultimate] APU sound error', err);
          return null;
        }
      }
      const APU_VOLUME_QUIET_VIEWS = ['cockpit', 'wing2', 'wingEngine'];
      const APU_VOLUME_QUIET = 0.243;
      const APU_VOLUME_OUTSIDE = 0.2907;
      const APU_INTERIOR_LPF_HZ = 1000;
      const APU_WING2_LPF_HZ = 700;
      const APU_WINGL1R1_LPF_HZ = 500;
      const APU_EXTERIOR_LPF_HZ = 20000;
      const APU_DIST_NEAR = 3;
      const APU_DIST_FAR  = 400;
      const APU_LPF_NEAR_HZ = 20000;
      const APU_LPF_FAR_HZ  = 1200;
      const APU_FALLOFF_FAR_MULT = 0.15;
      const APU_TAIL_OFFSET_M = 15;
      const APU_A330_IDS = ['244', '2856', '6012', '6098'];
      const APU_A330_STARTUP_MULT  = 0.9;
      const APU_A330_LOOP_MULT     = 0.9;
      const APU_A330_SHUTDOWN_MULT = 0.8;
      const APU_EXTERIOR_ATTEN_GROUPS = [
        { mult: 0.90,  ids: ['25','4402','240','1004'] },
        { mult: 0.90,  ids: ['5193','252'] },
        { mult: 0.90,  ids: ['5527','5409','5516'] },
        { mult: 0.90,  ids: ['24','2973','239'] },
        { mult: 0.80,  ids: ['10'] },
        { mult: 0.75,  ids: ['5847','2871','2865','242','4646','33'] },
        { mult: 0.80,  ids: ['5156','2879','3534','3011','5086','2870'] },
        { mult: 0.80,  ids: ['244','2856','6012','6098'] },
        { mult: 0.85,  ids: ['4631'] },
        { mult: 0.775, ids: ['6006','2153','5998'] },
        { mult: 0.70,  ids: ['4','3054','5203','1001'] },
        { mult: 0.70,  ids: ['2772','2769'] }
      ];
      const APU_ALL_VIEW_ATTEN_GROUPS = [
        { mult: 0.80, ids: ['4','3054','5203','1001'] },
        { mult: 0.80, ids: ['2772','2769'] },
        { mult: 0.75, ids: ['6006','2153','5998'] },
        { mult: 0.80, ids: ['5193','252'] },
        { mult: 0.80, ids: ['5527','5409','5516'] }
      ];
      function _GE_apuAllViewAttenMult(acId){
        for (const g of APU_ALL_VIEW_ATTEN_GROUPS) {
          if (g.ids.indexOf(acId) !== -1) return g.mult;
        }
        return 1;
      }
      function _GE_apuExteriorAttenMult(acId){
        for (const g of APU_EXTERIOR_ATTEN_GROUPS) {
          if (g.ids.indexOf(acId) !== -1) return g.mult;
        }
        return 1;
      }
      function _GE_apuLlaToEcef(lat, lon, alt){
        const a = 6378137;
        const e2 = 0.00669437999014;
        const latR = lat * Math.PI/180;
        const lonR = lon * Math.PI/180;
        const N = a / Math.sqrt(1 - e2 * Math.sin(latR)**2);
        const x = (N + alt) * Math.cos(latR) * Math.cos(lonR);
        const y = (N + alt) * Math.cos(latR) * Math.sin(lonR);
        const z = (N * (1-e2) + alt) * Math.sin(latR);
        return { x, y, z };
      }
      function _GE_apuSpatialTick(){
        try {
          const actx = window._GE_apuCtx;
          const gain = window._GE_apuGain;
          const lpf = window._GE_apuLpf;
          const interiorLpf = window._GE_apuInteriorLpf;
          if (!actx || !gain || !lpf) return;
          const now = actx.currentTime;
          const view = _GE_acGetViewType();
          const isQuietView = APU_VOLUME_QUIET_VIEWS.includes(view);
          const baseVol = isQuietView ? APU_VOLUME_QUIET : APU_VOLUME_OUTSIDE;
          const interiorTargetHz = (view === 'wingEngine') ? APU_WINGL1R1_LPF_HZ
                                 : (view === 'wing2')      ? APU_WING2_LPF_HZ
                                 : isQuietView             ? APU_INTERIOR_LPF_HZ
                                 :                           APU_EXTERIOR_LPF_HZ;
          let distMult = 1, lpfHz = APU_LPF_NEAR_HZ;
          const camPos = window.geofs?.camera?.cam?.position;
          const lla = window.geofs?.aircraft?.instance?.llaLocation;
          const heading = window.geofs?.animation?.values?.heading360;
          if (camPos && lla) {
            const latR = lla[0] * Math.PI/180;
            const lonR = lla[1] * Math.PI/180;
            const acEcef = _GE_apuLlaToEcef(lla[0], lla[1], lla[2]);
            const eastX = -Math.sin(lonR), eastY = Math.cos(lonR), eastZ = 0;
            const northX = -Math.sin(latR)*Math.cos(lonR), northY = -Math.sin(latR)*Math.sin(lonR), northZ = Math.cos(latR);
            let srcX = acEcef.x, srcY = acEcef.y, srcZ = acEcef.z;
            if (typeof heading === 'number') {
              const headingR = heading * Math.PI/180;
              const tailEast  = -Math.sin(headingR) * APU_TAIL_OFFSET_M;
              const tailNorth = -Math.cos(headingR) * APU_TAIL_OFFSET_M;
              srcX += eastX*tailEast + northX*tailNorth;
              srcY += eastY*tailEast + northY*tailNorth;
              srcZ += eastZ*tailEast + northZ*tailNorth;
            }
            const dx = camPos.x - srcX;
            const dy = camPos.y - srcY;
            const dz = camPos.z - srcZ;
            const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
            const t = Math.max(0, Math.min(1, (dist - APU_DIST_NEAR) / (APU_DIST_FAR - APU_DIST_NEAR)));
            distMult = 1 - t * (1 - APU_FALLOFF_FAR_MULT);
            lpfHz = APU_LPF_NEAR_HZ + (APU_LPF_FAR_HZ - APU_LPF_NEAR_HZ) * t;
          }
                let apuFinal = baseVol * distMult;
          try {
            const acId = String(window.geofs?.aircraft?.instance?.id ?? '');
            if (APU_A330_IDS.indexOf(acId) !== -1) {
              if (window._GE_apuState === 'starting')      apuFinal *= APU_A330_STARTUP_MULT;
              else if (window._GE_apuState === 'on')       apuFinal *= APU_A330_LOOP_MULT;
              else if (window._GE_apuState === 'shutting') apuFinal *= APU_A330_SHUTDOWN_MULT;
            }
            apuFinal *= _GE_apuAllViewAttenMult(acId);
            if (view === 'exterior') {
              apuFinal *= _GE_apuExteriorAttenMult(acId);
            }
          } catch(e){}
          const apuSliderVol = (typeof window._GE_customVolume === 'number' && !isNaN(window._GE_customVolume)) ? window._GE_customVolume : 1.0;
          apuFinal *= apuSliderVol;
          gain.gain.setTargetAtTime(apuFinal, now, 0.2);
          lpf.frequency.setTargetAtTime(lpfHz, now, 0.2);
          if (interiorLpf) interiorLpf.frequency.setTargetAtTime(interiorTargetHz, now, 0.2);
        } catch(e){}
      }
      setInterval(_GE_apuSpatialTick, 100);
      const APU_MUTE_FADE_TC = 0.02;
      const APU_PAUSE_SUSPEND_DELAY_MS = 150;
      function _GE_apuIsMuted(){
        return !!window._GE_gpwsSKeyMuted;
      }
      function _GE_apuIsPaused(){
        try {
          return !!(window.geofs && typeof window.geofs.isPaused === 'function' && window.geofs.isPaused());
        } catch(e){
          return false;
        }
      }
      function _GE_apuApplyMutePause(){
        try {
          const _a330x = !!(window._GE_hybridActive && window._GE_hybridActive());
          const _apuRow = document.getElementById('ge90-apu-row');
          if (_apuRow) { const want = _a330x ? 'none' : 'flex'; if (_apuRow.style.display !== want) _apuRow.style.display = want; }
          const actx = window._GE_apuCtx;
          const master = window._GE_apuMaster;
          if (!actx || !master) return;
          const muted = _GE_apuIsMuted() || _a330x;
          const paused = _GE_apuIsPaused();
          const target = (muted || paused) ? 0 : 1;
          if (window._GE_apuMasterTarget !== target || window._GE_apuMasterTargetNode !== master) {
            window._GE_apuMasterTarget = target;
            window._GE_apuMasterTargetNode = master;
            master.gain.setTargetAtTime(target, actx.currentTime, APU_MUTE_FADE_TC);
          }
          if (paused && !window._GE_apuPauseApplied) {
            window._GE_apuPauseApplied = true;
            clearTimeout(window._GE_apuSuspendTimer);
            window._GE_apuSuspendTimer = setTimeout(() => {
              if (window._GE_apuPauseApplied) { try { actx.suspend(); } catch(e){} }
            }, APU_PAUSE_SUSPEND_DELAY_MS);
          } else if (!paused && window._GE_apuPauseApplied) {
            window._GE_apuPauseApplied = false;
            clearTimeout(window._GE_apuSuspendTimer);
            try { actx.resume(); } catch(e){}
          }
        } catch(e){}
      }
      window._GE_apuApplyMutePause = _GE_apuApplyMutePause;
      if (!window._GE_apuMuteTickInstalled) {
        window._GE_apuMuteTickInstalled = true;
        setInterval(() => { try { window._GE_apuApplyMutePause(); } catch(e){} }, 50);
      }
      const apuRow = document.createElement('div');
      apuRow.id = 'ge90-apu-row';
      apuRow.style.display = 'flex';
      apuRow.style.alignItems = 'center';
      apuRow.style.justifyContent = 'space-between';
      apuRow.style.gap = '10px';
      apuRow.style.margin = '10px 0 0 0';
      const apuLabel = document.createElement('div');
      apuLabel.textContent = 'APU:';
      apuLabel.style.color = 'white';
      apuLabel.style.fontSize = '12px';
      apuLabel.style.fontFamily = 'Arial, sans-serif';
      const apuBtn = document.createElement('button');
      apuBtn.id = 'ge90-apu-toggle';
      apuBtn.type = 'button';
      apuBtn.style.fontSize = '12px';
      apuBtn.style.fontFamily = 'Arial, sans-serif';
      apuBtn.style.fontWeight = 'bold';
      apuBtn.style.padding = '3px 10px';
      apuBtn.style.borderRadius = '6px';
      apuBtn.style.border = '1px solid rgba(255,255,255,0.3)';
      apuBtn.style.cursor = 'pointer';
      apuBtn.style.minWidth = '92px';
      apuBtn.style.textAlign = 'center';
      const APU_STATE_STYLES = {
        off:      { text: 'OFF',          background: 'rgba(220,70,70,0.35)',  color: '#ff9d9d' },
        starting: { text: 'STARTING',     background: 'rgba(230,160,40,0.35)', color: '#ffd27f' },
        on:       { text: 'ON',           background: 'rgba(70,200,120,0.35)', color: '#8fffb0' },
        shutting: { text: 'SHUTTING OFF', background: 'rgba(230,160,40,0.35)', color: '#ffd27f' }
      };
      function refreshApuBtn(){
        const s = APU_STATE_STYLES[window._GE_apuState] || APU_STATE_STYLES.off;
        apuBtn.textContent = s.text;
        apuBtn.style.background = s.background;
        apuBtn.style.color = s.color;
      }
      function setApuState(state){
        window._GE_apuState = state;
        window._GE_apuOn = (state === 'on');
        try { localStorage.setItem('GE90_apuOn', String(window._GE_apuOn)); } catch(e){}
        refreshApuBtn();
      }
      function _GE_apuActuallyStart(){
        const buffers = window._GE_apuBuffers;
        if (!buffers) return;
        _GE_apuPlayBuffer(buffers.startup, false, () => {
          if (window._GE_apuState !== 'starting') return;
          setApuState('on');
          _GE_apuPlayBuffer(buffers.loop, true);
        });
      }
      function startApu(){
        if (window._GE_hybridActive && window._GE_hybridActive()) return;
        if (window._GE_apuState !== 'off') return;
        setApuState('starting');
        if (window._GE_apuAudioReady) {
          _GE_apuActuallyStart();
        } else {
          window._GE_apuOnBuffersReady = _GE_apuActuallyStart;
          loadApuAudio();
        }
      }
      function stopApu(){
        if (window._GE_apuState !== 'on') return;
        try {
          const src = window._GE_apuActiveSrc;
          if (src) { src.onended = null; src.stop(); }
        } catch(e){}
        setApuState('shutting');
        const buffers = window._GE_apuBuffers;
        if (buffers) {
          _GE_apuPlayBuffer(buffers.shutdown, false, () => {
            if (window._GE_apuState !== 'shutting') return;
            setApuState('off');
          });
        } else {
          setApuState('off');
        }
      }
      refreshApuBtn();
      apuBtn.addEventListener('click', () => {
        try { if (window._GE_apuCtx && window._GE_apuCtx.state === 'suspended' && !_GE_apuIsPaused()) window._GE_apuCtx.resume(); } catch(e){}
        if (window._GE_apuState === 'off') {
          startApu();
        } else if (window._GE_apuState === 'on') {
          stopApu();
        }
      });
      apuRow.appendChild(apuLabel);
      apuRow.appendChild(apuBtn);
      wrap.appendChild(apuRow);
      if (window._GE_apuState === 'on' && !window._GE_apuActiveSrc) {
        if (window._GE_apuAudioReady) {
          _GE_apuPlayBuffer(window._GE_apuBuffers.loop, true);
        } else {
          window._GE_apuOnBuffersReady = () => _GE_apuPlayBuffer(window._GE_apuBuffers.loop, true);
        }
      }
      const safetyDivider = document.createElement('div');
      safetyDivider.style.borderTop = '1px solid rgba(255,255,255,0.2)';
      safetyDivider.style.margin = '10px 0 8px 0';
      wrap.appendChild(safetyDivider);
      function GE90_makeDropdown(titleText, storeKey){
        const container = document.createElement('div');
        container.className = 'ge90-dropdown';
        const header = document.createElement('button');
        header.type = 'button';
        header.style.display = 'flex';
        header.style.alignItems = 'center';
        header.style.justifyContent = 'space-between';
        header.style.width = '100%';
        header.style.boxSizing = 'border-box';
        header.style.padding = '5px 10px';
        header.style.borderRadius = '6px';
        header.style.border = '1px solid rgba(255,255,255,0.3)';
        header.style.color = 'white';
        header.style.fontSize = '12px';
        header.style.fontFamily = 'Arial, sans-serif';
        header.style.fontWeight = 'bold';
        header.style.textAlign = 'left';
        header.style.cursor = 'pointer';
        const titleSpan = document.createElement('span');
        titleSpan.textContent = titleText;
        const arrow = document.createElement('span');
        arrow.style.fontSize = '10px';
        arrow.style.marginLeft = '8px';
        header.appendChild(titleSpan);
        header.appendChild(arrow);
        const body = document.createElement('div');
        body.style.display = 'none';
        body.style.flexDirection = 'column';
        body.style.marginTop = '6px';
        let open = false;
        try { open = localStorage.getItem(storeKey) === '1'; } catch(e){}
        function paint(){
          body.style.display = open ? 'flex' : 'none';
          arrow.textContent = open ? '\u25BE' : '\u25B8';
          header.setAttribute('aria-expanded', open ? 'true' : 'false');
          header.style.background = open ? 'rgba(77,163,255,0.28)' : 'rgba(255,255,255,0.12)';
        }
        header.addEventListener('click', () => {
          open = !open;
          paint();
          try { localStorage.setItem(storeKey, open ? '1' : '0'); } catch(e){}
        });
        header.addEventListener('mouseenter', () => { if (!open) header.style.background = 'rgba(255,255,255,0.2)'; });
        header.addEventListener('mouseleave', () => { header.style.background = open ? 'rgba(77,163,255,0.28)' : 'rgba(255,255,255,0.12)'; });
        paint();
        container.appendChild(header);
        container.appendChild(body);
        return { container: container, header: header, body: body };
      }
      function GE90_enablePanelDrag(panel){
        const POS_KEY = 'GE90_panelPos';
        const NO_DRAG = 'input,button,select,textarea,a,label,option,.ge90-safety-item,#ge90-safety-list';
        const grip = document.createElement('div');
        grip.id = 'ge90-drag-grip';
        grip.title = 'Drag to move this panel';
        grip.style.display = 'flex';
        grip.style.alignItems = 'center';
        grip.style.justifyContent = 'center';
        grip.style.height = '14px';
        grip.style.margin = '-8px -16px 2px -16px';
        grip.style.cursor = 'grab';
        grip.style.touchAction = 'none';
        grip.style.userSelect = 'none';
        grip.style.webkitUserSelect = 'none';
        const pill = document.createElement('div');
        pill.style.width = '38px';
        pill.style.height = '4px';
        pill.style.borderRadius = '2px';
        pill.style.background = 'rgba(255,255,255,0.4)';
        grip.appendChild(pill);
        grip.addEventListener('mouseenter', () => { pill.style.background = 'rgba(255,255,255,0.75)'; });
        grip.addEventListener('mouseleave', () => { pill.style.background = 'rgba(255,255,255,0.4)'; });
        panel.insertBefore(grip, panel.firstChild);
        panel.style.maxHeight = 'calc(100vh - 20px)';
        panel.style.overflowY = 'auto';
        function clampPos(left, top, w){
          const maxL = Math.max(0, window.innerWidth - w);
          const maxT = Math.max(0, window.innerHeight - 30);
          return { left: Math.min(Math.max(0, left), maxL), top: Math.min(Math.max(0, top), maxT) };
        }
        function applyPos(left, top){
          panel.style.left = left + 'px';
          panel.style.top = top + 'px';
        }
        try {
          const saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
          if (saved && isFinite(saved.left) && isFinite(saved.top)) {
            const p = clampPos(saved.left, saved.top, panel.offsetWidth || 180);
            applyPos(p.left, p.top);
          }
        } catch(e){}
        let drag = null;
        panel.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (e.target && e.target.closest && e.target.closest(NO_DRAG)) return;
          const r = panel.getBoundingClientRect();
          drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width };
          try { panel.setPointerCapture(e.pointerId); } catch(err){}
          try { if (document.activeElement && panel.contains(document.activeElement)) document.activeElement.blur(); } catch(err){}
          grip.style.cursor = 'grabbing';
          e.preventDefault();
        });
        panel.addEventListener('pointermove', (e) => {
          if (!drag || e.pointerId !== drag.id) return;
          const p = clampPos(e.clientX - drag.dx, e.clientY - drag.dy, drag.w);
          applyPos(p.left, p.top);
        });
        function endDrag(e){
          if (!drag || (e && e.pointerId !== drag.id)) return;
          try { panel.releasePointerCapture(drag.id); } catch(err){}
          drag = null;
          grip.style.cursor = 'grab';
          try {
            localStorage.setItem(POS_KEY, JSON.stringify({ left: parseFloat(panel.style.left), top: parseFloat(panel.style.top) }));
          } catch(err){}
        }
        panel.addEventListener('pointerup', endDrag);
        panel.addEventListener('pointercancel', endDrag);
        window.addEventListener('resize', () => {
          const r = panel.getBoundingClientRect();
          if (!r.width) return;
          const p = clampPos(r.left, r.top, r.width);
          applyPos(p.left, p.top);
        });
      }
      const safetyDD = GE90_makeDropdown('Cabin Safety Audio', 'GE90_ddSafetyOpen');
      wrap.appendChild(safetyDD.container);
      const safetySearchInput = document.createElement('input');
      safetySearchInput.type = 'text';
      safetySearchInput.id = 'ge90-safety-search';
      safetySearchInput.placeholder = 'Search airline...';
      safetySearchInput.autocomplete = 'off';
      safetySearchInput.style.width = '100%';
      safetySearchInput.style.boxSizing = 'border-box';
      safetySearchInput.style.padding = '5px 8px';
      safetySearchInput.style.borderRadius = '6px';
      safetySearchInput.style.border = '1px solid rgba(255,255,255,0.3)';
      safetySearchInput.style.background = 'rgba(255,255,255,0.12)';
      safetySearchInput.style.color = 'white';
      safetySearchInput.style.fontSize = '12px';
      safetySearchInput.style.fontFamily = 'Arial, sans-serif';
      safetySearchInput.style.marginBottom = '6px';
      safetyDD.body.appendChild(safetySearchInput);
      const safetyListEl = document.createElement('div');
      safetyListEl.id = 'ge90-safety-list';
      safetyListEl.style.display = 'flex';
      safetyListEl.style.flexDirection = 'column';
      safetyListEl.style.gap = '4px';
      safetyListEl.style.maxHeight = '170px';
      safetyListEl.style.overflowY = 'auto';
      safetyDD.body.appendChild(safetyListEl);
      const GE90_safetyAudios = [
        { airline: "Air Canada", url: "https://od.lk/s/NTRfNDAyMDM3ODlf/Air%20Canada_%20New%20Safety%20Video%20_%20Nouvelle%20vide%CC%81o%20de%20se%CC%81curite%CC%81.mp3" },
        { airline: "Air China", url: "https://od.lk/s/NTRfNDAyMDM3OTBf/Air%20China%20Safety%20Video%20%E5%9B%BD%E8%88%AA%20%E5%AE%89%E5%85%A8%E9%A1%BB%E7%9F%A5%20%E4%B8%AD%E5%9B%BD%E5%9B%BD%E9%9A%9B%E8%88%AA%E7%A9%BA%20%E6%A9%9F%E5%86%85%E5%AE%89%E5%85%A8%E3%83%92%E3%82%99%E3%83%86%E3%82%99%E3%82%AA%202023.mp3" },
        { airline: "Air India", url: "https://od.lk/s/NTRfNDAyMDM3Nzhf/Safety%20Mudras%20-%20Air%20India%27s%20Inflight%20Safety%20Video.mp3" },
        { airline: "Air New Zealand", url: "https://od.lk/s/NTRfNDAyMDM4MDFf/It%E2%80%99s%20Game%20on%20for%20Safety%20%23AirNZSafetyVideo.mp3" },
        { airline: "American Airlines", url: "https://od.lk/s/NTRfNDAyMDM3OTFf/American%20Airlines%20Safety%20Video.mp3" },
        { airline: "ANA", url: "https://od.lk/s/NTRfNDAyMDM3OTJf/ANA%20Safety%20Video%20featuring%20Poke%CC%81mon.mp3" },
        { airline: "British Airways", url: "https://od.lk/s/NTRfNDAyMDM3OTNf/British%20Airways%20_%20Safety%20Video%202024%20_%20May%20We%20Haveth%20One%E2%80%99s%20Attention.mp3" },
        { airline: "Cathay Pacific", url: "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/CXoverheadcompartmentd.mp3" },
        { airline: "Delta", url: "https://od.lk/s/NTRfNDAyMDM3ODdf/A%20Hundred%20Years%20of%20Safety%20-%20Delta%27s%202025%20Centennial%20Safety%20Video.mp3" },
        { airline: "Emirates", url: "https://od.lk/s/NTRfNDAyMDM4MTJf/Our%20New%20No-Nonsense%20Safety%20Video%20_%20Emirates.mp3" },
        { airline: "Etihad", url: "https://od.lk/s/NTRfNDAyMDM4MTBf/New%20Safety%20Video%20_%20Etihad.mp3" },
        { airline: "EVA Air", url: "https://od.lk/s/NTRfNDAyMDM3ODZf/2026%20EVA%20Air%20Safety%20Video%20%E3%80%8AFlying%20with%20EVA%20AIR%E3%80%8B.mp3" },
        { airline: "Hainan Airlines", url: "https://od.lk/s/NTRfNDAyMDM4MDBf/Hainan%20Airlines%20Safety%20Video%20%282024%29.mp3" },
        { airline: "ITA Airways", url: "https://od.lk/s/NTRfNDAyMDM4MDNf/ITA%20Airways%20_%20Istruzioni%20di%20sicurezza%20a%20bordo%20_%20Safety%20video.mp3" },
        { airline: "Japan Airlines", url: "https://od.lk/s/NTRfNDAyMDM4MDRf/JAL%20%28Japan%20Airlines%29%20in-flight%20safety%20video%2C%20New%20Version.mp3" },
        { airline: "Jetstar", url: "https://od.lk/s/NTRfNDAyMDM4MDVf/Jetstar%20A320%20Safety%20demo.mp3" },
        { airline: "KLM", url: "https://od.lk/s/NTRfNDAyMDM4MDZf/KLM%20Flight%20Safety.mp3" },
        { airline: "Korean Air", url: "https://od.lk/s/NTRfNDAyMDM4MDdf/Korean%20Air%2C%20in-flight%20safety%20video.mp3" },
        { airline: "LATAM", url: "https://od.lk/s/NTRfNDAyMDM3OTdf/Experience%20South%20America%20with%20our%20safety%20video%21.mp3" },
        { airline: "LOT Polish Airlines", url: "https://od.lk/s/NTRfNDAyMDM4MDhf/New%20LOT%20Polish%20Airlines%20Safety%20Video.mp3" },
        { airline: "Lufthansa", url: "https://od.lk/s/NTRfNDAyMDM4MTRf/Our%20new%20Safety%20Video%20_%20Lufthansa.mp3" },
        { airline: "Malaysian Airlines", url: "https://od.lk/s/NTRfNDAyMDM3ODRf/Where%20Culture%20Takes%20Flight%20_%20Malaysia%20Airlines%20In-flight%20Safety%20Video%202025.mp3" },
        { airline: "Philippines Airlines", url: "https://od.lk/s/NTRfNDAyMDM4MTZf/Philippine%20Airlines%20Inflight%20Safety%20Video%20%23PALSafetynovela%20_%20Care%20That%20Comes%20From%20The%20Heart.mp3" },
        { airline: "Qantas", url: "https://od.lk/s/NTRfNDAyMDM3Nzdf/Qantas%20Safety%20Video%202024.mp3" },
        { airline: "Qatar Airways", url: "https://od.lk/s/NTRfNDAyMDM3ODhf/A%20safety%20video%20coming%20from%20the%20Hart%20_%20Qatar%20Airways.mp3" },
        { airline: "Singapore Airlines", url: "https://od.lk/s/NTRfNDAyMDM4MThf/Welcome%20on%20board%C2%A0_%20Introducing%20Singapore%20Airlines%E2%80%99%20New%20In-flight%20Safety%20Video_.mp3" },
        { airline: "Sri Lanka Airlines", url: "https://od.lk/s/NTRfNDAyMDM3Nzlf/SriLankan%20Airlines%20_%20Onboard%20Safety%20Video%202024.mp3" },
        { airline: "STARLUX", url: "https://od.lk/s/NTRfNDAyMDM3ODVf/%E6%98%9F%E5%AE%87%E8%88%AA%E7%A9%BA%E6%A9%9F%E4%B8%8A%E5%AE%89%E5%85%A8%E5%BD%B1%E7%89%87%20%EF%BC%8D%20STARWONDERERS%20%E6%98%9F%E6%8E%A2%E8%80%85%20_%20Safety%20Film%EF%BD%9CSTARLUX%20Airlines.mp3" },
        { airline: "SWSS", url: "https://od.lk/s/NTRfNDAyMDM3ODBf/SWISS%20Safety%20Video%202025%20_%20SWISS.mp3" },
        { airline: "THAI Airways", url: "https://od.lk/s/NTRfNDAyMDM3ODJf/Thai%20Airways%20New%20B787-9%20Safety%20Video.mp3" },
        { airline: "Turkish Airlines", url: "https://od.lk/s/NTRfNDAyMDM4MTFf/NEW%20Turkish%20Airlines%20LEGO%20Safety%20Video.mp3" },
        { airline: "United", url: "https://od.lk/s/NTRfNDAyMDM3ODNf/United%20%E2%80%94%20Safety%20in%20Motion.mp3" },
        { airline: "Vietnam Airlines", url: "https://od.lk/s/NTRfNDAyMDM3NzVf/Phim%20Hu%CC%9Bo%CC%9B%CC%81ng%20Da%CC%82%CC%83n%20An%20Toa%CC%80n%20Bay%202025_%20Chuye%CC%82%CC%81n%20Bay%20No%CC%9B%CC%89%20Hoa%20%28The%20Blossoming%29%20-%20Vietnam%20Airlines.mp3" },
        { airline: "Virgin Atlantic", url: "https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Virgin%20Atlantic%20Safety%20Video%20(1).wav" }
      ];
      window.cabinSafetySpatial = window.cabinSafetySpatial || {
        enabled: true,
        hrtf: true,
        position:  { x: 0.25, y: 1.1, z: -0.9 },
        position2: { x: -0.35, y: 1.0, z: 3.2 },
        echoMs: 48,
        echoGain: 0.42,
        rt60: 0.62,
        roomScale: 1.0,
        width: 0.85,
        preDelayMs: 14,
        wet: 0.55,
        dry: 1.0,
        hpHz: 220,
        presenceHz: 2200, presenceDb: 3,
        lpHz: 5200,
        fadeTime: 0.15,
        views: {
          wing2:      { lp: 5200, wet: 0.55, dry: 1.0 },
          wingEngine: { lp: 3800, wet: 0.45, dry: 0.9 }
        }
      };
      let GE90_cabinFx = null;
      const GE90_cabinPlainUrls = new Set();
      function GE90_buildCabinIR(ctx, cfg) {
        const sr = ctx.sampleRate;
        const rt60 = Math.max(0.2, Math.min(1.8, Number(cfg.rt60) || 0.6));
        const scale = Math.max(0.5, Math.min(2.5, Number(cfg.roomScale) || 1));
        const width = Math.max(0, Math.min(1, (cfg.width === undefined) ? 0.8 : Number(cfg.width)));
        const len = Math.max(Math.floor(sr * Math.min(2.4, rt60 * 1.35 + 0.1)), 2048);
        const buf = ctx.createBuffer(2, len, sr);
        const L = buf.getChannelData(0), R = buf.getChannelData(1);
        let seed = 0x2b7e1516;
        function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
        function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) * 1.7; }
        const taps = [
          { t: 3.1,  g: 0.70, p: -0.5 }, { t: 4.9,  g: 0.62, p:  0.6 },
          { t: 7.4,  g: 0.55, p: -0.8 }, { t: 10.2, g: 0.48, p:  0.8 },
          { t: 14.0, g: 0.42, p: -0.4 }, { t: 19.5, g: 0.36, p:  0.5 },
          { t: 27.0, g: 0.30, p: -0.7 }, { t: 38.0, g: 0.25, p:  0.7 },
          { t: 52.0, g: 0.20, p: -0.3 }, { t: 71.0, g: 0.16, p:  0.4 },
          { t: 96.0, g: 0.12, p: -0.6 }
        ];
        for (let k = 0; k < taps.length; k++) {
          const tp = taps[k];
          const sign = (k % 2 === 0) ? 1 : -1;
          const ang = (tp.p * width + 1) * Math.PI / 4;
          const gL = Math.cos(ang) * tp.g * sign, gR = Math.sin(ang) * tp.g * sign;
          const iL = Math.round(tp.t * scale / 1000 * sr);
          const iR = iL + Math.round(tp.p * 0.0004 * sr);
          const kern = [0.5, 1, 0.5];
          for (let j = 0; j < 3; j++) {
            if (iL + j < len) L[iL + j] += gL * kern[j];
            if (iR + j >= 0 && iR + j < len) R[iR + j] += gR * kern[j];
          }
        }
        const t0 = 0.018 * scale;
        let yL = 0, yR = 0;
        for (let i = Math.floor(t0 * sr); i < len; i++) {
          const t = (i / sr) - t0;
          const env = Math.exp(-6.9078 * t / rt60) * Math.min(1, t / 0.008);
          const damp = Math.min(1, t / rt60);
          const a = 0.55 + (0.10 - 0.55) * damp;
          yL += a * (gauss() - yL);
          yR += a * (gauss() - yR);
          const yRm = (width * yR + (1 - width) * yL) / Math.sqrt(width * width + (1 - width) * (1 - width));
          L[i] += yL * env * 0.35;
          R[i] += yRm * env * 0.35;
        }
        return buf;
      }
      function GE90_setPannerPos(pn, pos) {
        try {
          if (pn.positionX) { pn.positionX.value = pos.x; pn.positionY.value = pos.y; pn.positionZ.value = pos.z; }
          else pn.setPosition(pos.x, pos.y, pos.z);
        } catch (e) {}
      }
      function GE90_getCabinFx() {
        try {
          const cfg = window.cabinSafetySpatial;
          if (!cfg || cfg.enabled === false) return null;
          if (GE90_cabinFx && GE90_cabinFx.ctx.state !== 'closed') return GE90_cabinFx;
          const AC = _ORIG.AudioContext || window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          let ctx;
          try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { ctx = new AC(); }
          ctx._GE90_owned = true;
          const tag = n => { n._GE90_TAG = true; return n; };
          const fx = { ctx: ctx, last: {} };
          fx.input = tag(ctx.createGain());
          fx.level = tag(ctx.createGain());
          fx.level.gain.value = 0;
          fx.level.connect(ctx.destination);
          fx.out = tag(ctx.createGain());
          fx.out.connect(fx.level);
          fx.hp = tag(ctx.createBiquadFilter()); fx.hp.type = 'highpass'; fx.hp.Q.value = 0.7;
          fx.pk = tag(ctx.createBiquadFilter()); fx.pk.type = 'peaking'; fx.pk.Q.value = 0.9;
          fx.lp = tag(ctx.createBiquadFilter()); fx.lp.type = 'lowpass'; fx.lp.Q.value = 0.7;
          fx.input.connect(fx.hp); fx.hp.connect(fx.pk); fx.pk.connect(fx.lp);
          fx.panner = tag(ctx.createPanner());
          fx.panner.panningModel = cfg.hrtf === false ? 'equalpower' : 'HRTF';
          fx.panner.distanceModel = 'inverse';
          fx.panner.refDistance = 1; fx.panner.maxDistance = 100;
          fx.panner.rolloffFactor = 0;
          fx.dry = tag(ctx.createGain());
          fx.lp.connect(fx.panner); fx.panner.connect(fx.dry); fx.dry.connect(fx.out);
          fx.echoDelay = tag(ctx.createDelay(0.25));
          fx.echoGain = tag(ctx.createGain());
          fx.panner2 = tag(ctx.createPanner());
          fx.panner2.panningModel = fx.panner.panningModel;
          fx.panner2.distanceModel = 'inverse';
          fx.panner2.refDistance = 1; fx.panner2.maxDistance = 100;
          fx.panner2.rolloffFactor = 0;
          fx.lp.connect(fx.echoDelay); fx.echoDelay.connect(fx.echoGain);
          fx.echoGain.connect(fx.panner2); fx.panner2.connect(fx.out);
          fx.monoSend = tag(ctx.createGain());
          fx.monoSend.channelCount = 1;
          fx.monoSend.channelCountMode = 'explicit';
          fx.monoSend.channelInterpretation = 'speakers';
          fx.preDelay = tag(ctx.createDelay(0.25));
          fx.convolver = tag(ctx.createConvolver());
          fx.convolver.normalize = true;
          fx.convolver.buffer = GE90_buildCabinIR(ctx, cfg);
          fx.irSig = [cfg.rt60, cfg.roomScale, cfg.width].join('|');
          fx.wet = tag(ctx.createGain());
          fx.lp.connect(fx.monoSend); fx.monoSend.connect(fx.preDelay);
          fx.preDelay.connect(fx.convolver); fx.convolver.connect(fx.wet); fx.wet.connect(fx.out);
          GE90_cabinFx = fx;
          return fx;
        } catch (e) {
          console.warn('[GE90 Ultimate] Cabin Safety 3D audio unavailable', e);
          return null;
        }
      }
      function GE90_setCabinLevel(fx, v) {
        try { fx.level.gain.setTargetAtTime(v, fx.ctx.currentTime, 0.08); } catch (e) {}
      }
      function GE90_applyCabinView(fx, view) {
        try {
          const cfg = window.cabinSafetySpatial;
          if (!cfg) return;
          const v = (cfg.views && cfg.views[view]) || (cfg.views && cfg.views.wing2) || {};
          const dry = (v.dry != null) ? v.dry : cfg.dry;
          const wet = (v.wet != null) ? v.wet : cfg.wet;
          const lp  = (v.lp  != null) ? v.lp  : cfg.lpHz;
          const p = cfg.position || {}, p2 = cfg.position2 || {};
          const key = [dry, wet, lp, cfg.hpHz, cfg.presenceHz, cfg.presenceDb, cfg.echoMs, cfg.echoGain, cfg.preDelayMs,
                       p.x, p.y, p.z, p2.x, p2.y, p2.z].join('|');
          const sig = [cfg.rt60, cfg.roomScale, cfg.width].join('|');
          if (sig !== fx.irSig) {
            fx.convolver.buffer = GE90_buildCabinIR(fx.ctx, cfg);
            fx.irSig = sig;
          }
          if (fx.last.key === key) return;
          fx.last.key = key;
          const now = fx.ctx.currentTime;
          const tc = Math.max(0.01, Number(cfg.fadeTime) || 0.15);
          fx.dry.gain.setTargetAtTime(Number(dry), now, tc);
          fx.wet.gain.setTargetAtTime(Number(wet), now, tc);
          fx.lp.frequency.setTargetAtTime(Math.min(20000, Number(lp) || 5200), now, tc);
          fx.hp.frequency.setTargetAtTime(Number(cfg.hpHz) || 10, now, tc);
          fx.pk.frequency.setTargetAtTime(Number(cfg.presenceHz) || 2200, now, tc);
          fx.pk.gain.setTargetAtTime(Number(cfg.presenceDb) || 0, now, tc);
          fx.echoDelay.delayTime.setTargetAtTime(Math.max(0, Math.min(0.2, (Number(cfg.echoMs) || 0) / 1000)), now, 0.05);
          fx.echoGain.gain.setTargetAtTime(Number(cfg.echoGain) || 0, now, tc);
          fx.preDelay.delayTime.setTargetAtTime(Math.max(0, Math.min(0.2, (Number(cfg.preDelayMs) || 0) / 1000)), now, 0.05);
          GE90_setPannerPos(fx.panner, p);
          GE90_setPannerPos(fx.panner2, p2);
        } catch (e) {}
      }
      function GE90_newSafetyEl(spatial) {
        const el = new Audio();
        el._GE90_TAG = true;
        el.dataset.geofsAllow = 'true';
        el._GE_safetyViewGated = true;
        el.style.display = 'none';
        el.preload = 'auto';
        if (spatial) {
          try { el.crossOrigin = 'anonymous'; } catch (e) {}
          const fx = GE90_getCabinFx();
          let wired = false;
          if (fx) {
            try {
              const node = fx.ctx.createMediaElementSource(el);
              node._GE90_TAG = true;
              node.connect(fx.input);
              el._GE_srcNode = node;
              wired = true;
            } catch (e) {}
          }
          if (wired) el._GE_cabinSpatial = true; else el.removeAttribute('crossorigin');
        }
        document.body.appendChild(el);
        el.addEventListener('ended', () => {
          if (el !== safetyAudioPlayer) return;
          GE90_resetSafetyState();
        });
        el.addEventListener('error', () => {
          if (el !== safetyAudioPlayer || !GE90_currentSafetyUrl) return;
          if (el._GE_cabinSpatial) {
            if (el._GE_fellBack) return;
            el._GE_fellBack = true;
            GE90_cabinPlainUrls.add(GE90_currentSafetyUrl);
            GE90_runSafetyClip(GE90_currentSafetyUrl, GE90_safetyReq);
            return;
          }
          console.warn('[GE90 Ultimate] Cabin Safety Audio failed to load:', GE90_currentSafetyUrl);
          GE90_resetSafetyState();
        });
        return el;
      }
      function GE90_disposeSafetyEl(el) {
        if (!el) return;
        try { el.pause(); } catch (e) {}
        try { el.removeAttribute('src'); el.load(); } catch (e) {}
        try { if (el._GE_srcNode) el._GE_srcNode.disconnect(); } catch (e) {}
        try { if (el.parentNode) el.parentNode.removeChild(el); } catch (e) {}
      }
      let GE90_currentSafetyUrl = '';
      let safetyAudioPlayer = GE90_newSafetyEl(false);
      function GE90_getSafetyCameraView() {
        try {
          const cam = window.geofs?.camera;
          if (!cam) return 'exterior';
          let s = cam.currentModeName || cam.currentView || cam.currentDefinition?.name || '';
          s = String(s).toLowerCase();
          if (!s) return 'exterior';
          if (String(window.geofs?.aircraft?.instance?.id) === '6098' && /business/.test(s)) return 'wingEngine';
          if (/iae|v2500/.test(s)) return 'wingEngine';
          if (
            s.includes('cockpit') ||
            s.includes('jumpseat') ||
            s.includes('jump seat') ||
            s.includes('virtual cockpit') ||
            s.includes('vc')
          ) return 'cockpit';
          if (
            (s.includes('left wing') || s.includes('right wing') || s.includes('right') || s.includes('left')) &&
            (s.includes('cfm') || s.includes('iae') || s.includes('v2500') || s.includes('leap 1b') || s.includes('engine'))
          ) return 'wingEngine';
          if (s.includes('wingr1') || s.includes('wingl1') || s.includes('business class')) return 'wingEngine';
          if (s.includes('engines') && ['5193','252','5527','5409','5516'].indexOf(String(window.geofs?.aircraft?.instance?.id ?? '')) !== -1) return 'wingEngine';
          if (
            s.includes('wing 2') ||
            s.includes('wing2') ||
            s.includes('left wing') ||
            s.includes('right wing') ||
            s.includes('wingr2') ||
            s.includes('wingl2')
          ) return 'wing2';
          return 'exterior';
        } catch (e) {
          return 'exterior';
        }
      }
      function GE90_isSafetyAudibleView() {
        const v = GE90_getSafetyCameraView();
        return v === 'wing2' || v === 'wingEngine';
      }
      const GE90_SAFETY_PLAY_VOL = 0.75;
      let GE90_safetyBaseVolume = 0.2625;
      function GE90_setSafetyBaseVolume(v) {
        GE90_safetyBaseVolume = v;
        GE90_applySafetyVolume();
      }
     function GE90_applySafetyVolume() {
  try {
    const el = safetyAudioPlayer;
    const fx = GE90_cabinFx;
    const globallyMuted = !!window._GE_gpwsSKeyMuted;
    const globallyPaused = !!(window.geofs && typeof window.geofs.isPaused === 'function' && window.geofs.isPaused());
    if (globallyMuted || globallyPaused) {
      if (!el.paused) { try { el.pause(); } catch(e){} }
      el.volume = 0;
      if (fx && el._GE_cabinSpatial) GE90_setCabinLevel(fx, 0);
      return;
    }
    if (GE90_currentSafetyUrl && el.paused && el.src) {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(()=>{});
    }
    const audible = GE90_isSafetyAudibleView();
    if (el._GE_cabinSpatial && fx) {
      el.volume = 1;
      GE90_setCabinLevel(fx, audible ? GE90_safetyBaseVolume : 0);
      if (audible) GE90_applyCabinView(fx, GE90_getSafetyCameraView());
    } else {
      el.volume = audible ? GE90_safetyBaseVolume : 0;
    }
  } catch(e){}
}
      let GE90_safetyViewPollTimer = null;
      function GE90_startSafetyViewPolling() {
        if (GE90_safetyViewPollTimer) return;
        GE90_safetyViewPollTimer = setInterval(GE90_applySafetyVolume, 200);
      }
      function GE90_stopSafetyViewPolling() {
        if (!GE90_safetyViewPollTimer) return;
        clearInterval(GE90_safetyViewPollTimer);
        GE90_safetyViewPollTimer = null;
      }
      function GE90_renderSafetyAudios(filter) {
        safetyListEl.innerHTML = '';
        const q = String(filter || '').toLowerCase();
        const filtered = GE90_safetyAudios.filter(v => v.airline.toLowerCase().includes(q));
        if (filtered.length === 0) {
          const empty = document.createElement('div');
          empty.textContent = 'No matching airline';
          empty.style.color = 'rgba(255,255,255,0.6)';
          empty.style.fontSize = '12px';
          empty.style.fontFamily = 'Arial, sans-serif';
          empty.style.padding = '4px 2px';
          safetyListEl.appendChild(empty);
          return;
        }
        filtered.forEach(v => {
          const isPlaying = (v.url === GE90_currentSafetyUrl && !safetyAudioPlayer.paused);
          const item = document.createElement('div');
          item.className = 'ge90-safety-item';
          item.setAttribute('data-url', v.url);
          item.style.display = 'flex';
          item.style.alignItems = 'center';
          item.style.justifyContent = 'space-between';
          item.style.gap = '8px';
          item.style.padding = '5px 10px';
          item.style.borderRadius = '6px';
          item.style.border = '1px solid rgba(255,255,255,0.15)';
          item.style.cursor = 'pointer';
          item.style.background = isPlaying ? 'rgba(70,200,120,0.35)' : 'rgba(255,255,255,0.08)';
          item.addEventListener('mouseenter', () => {
            if (!(v.url === GE90_currentSafetyUrl && !safetyAudioPlayer.paused)) {
              item.style.background = 'rgba(255,255,255,0.18)';
            }
          });
          item.addEventListener('mouseleave', () => {
            item.style.background = (v.url === GE90_currentSafetyUrl && !safetyAudioPlayer.paused)
              ? 'rgba(70,200,120,0.35)' : 'rgba(255,255,255,0.08)';
          });
          const nameSpan = document.createElement('div');
          nameSpan.textContent = v.airline;
          nameSpan.style.color = 'white';
          nameSpan.style.fontSize = '12px';
          nameSpan.style.fontFamily = 'Arial, sans-serif';
          const dot = document.createElement('div');
          dot.style.width = '7px';
          dot.style.height = '7px';
          dot.style.borderRadius = '50%';
          dot.style.background = '#8fffb0';
          dot.style.flexShrink = '0';
          dot.style.display = isPlaying ? 'block' : 'none';
          item.appendChild(nameSpan);
          item.appendChild(dot);
          item.addEventListener('click', () => GE90_playSafetySequence(v.url));
          safetyListEl.appendChild(item);
        });
      }
      function GE90_updateSafetyUI() {
        GE90_renderSafetyAudios(safetySearchInput.value);
      }
      function GE90_resetSafetyState() {
        GE90_currentSafetyUrl = '';
        GE90_stopSafetyViewPolling();
        GE90_updateSafetyUI();
      }
      let GE90_safetyReq = 0;
      function GE90_startSafetyClip(url) {
        const old = safetyAudioPlayer;
        const cfg = window.cabinSafetySpatial;
        const wantSpatial = !GE90_cabinPlainUrls.has(url) && !!cfg && cfg.enabled !== false;
        const el = GE90_newSafetyEl(wantSpatial);
        safetyAudioPlayer = el;
        GE90_disposeSafetyEl(old);
        el.src = url;
        const promise = Promise.resolve(el.play());
        try {
          const fx = GE90_cabinFx;
          if (el._GE_cabinSpatial && fx && fx.ctx.state === 'suspended') fx.ctx.resume();
        } catch (e) {}
        return { el: el, promise: promise };
      }
      async function GE90_runSafetyClip(url, req) {
        let started;
        try {
          started = GE90_startSafetyClip(url);
        } catch (err) {
          console.error('[GE90 Ultimate] Cabin Safety Audio playback error:', err);
          if (req === GE90_safetyReq) GE90_resetSafetyState();
          return;
        }
        const el = started.el;
        GE90_startSafetyViewPolling();
        GE90_applySafetyVolume();
        GE90_updateSafetyUI();
        try {
          await started.promise;
          GE90_updateSafetyUI();
        } catch (err) {
          if (req !== GE90_safetyReq || el !== safetyAudioPlayer) return;
          if (err && err.name === 'AbortError') return;
          if (el._GE_cabinSpatial && !el._GE_fellBack) {
            el._GE_fellBack = true;
            GE90_cabinPlainUrls.add(url);
            return GE90_runSafetyClip(url, req);
          }
          console.error('[GE90 Ultimate] Cabin Safety Audio playback error:', err);
          GE90_resetSafetyState();
        }
      }
      const GE90_playSafetySequence = async (targetUrl) => {
        if (GE90_currentSafetyUrl === targetUrl && !safetyAudioPlayer.paused) {
          safetyAudioPlayer.pause();
          GE90_stopSafetyViewPolling();
          GE90_updateSafetyUI();
          return;
        }
        const req = ++GE90_safetyReq;
        GE90_currentSafetyUrl = targetUrl;
        GE90_safetyBaseVolume = GE90_SAFETY_PLAY_VOL;
        await GE90_runSafetyClip(targetUrl, req);
      };
      safetySearchInput.addEventListener('input', () => {
        GE90_renderSafetyAudios(safetySearchInput.value);
      });
      GE90_renderSafetyAudios('');
const liveAtcDB = {
    kjfk: {
        freqs: {
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=kjfk_del&icao=kjfk",
                "https://www.liveatc.net/hlisten.php?mount=kjfk_del2&icao=kjfk",
                "https://www.liveatc.net/hlisten.php?mount=kjfk_del3&icao=kjfk"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kjfk_gnd&icao=kjfk",
                "https://www.liveatc.net/hlisten.php?mount=kjfk_gnd2&icao=kjfk"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kjfk_twr&icao=kjfk",
                "https://www.liveatc.net/hlisten.php?mount=kjfk_twr2&icao=kjfk"
            ]
        }
    },
    klax: {
        freqs: {
            "ATIS": [
                "https://www.liveatc.net/hlisten.php?mount=klax4n_atis_dep&icao=klax"
            ],
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=klax3n_del&icao=klax"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=klax1&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax_gnd&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax5&icao=klax"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=klax3&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=khhr1_klax_twr_n&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax_twr&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax4&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=khhr1_klax_twr_s&icao=klax"
             ],
             "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=klax7&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax3n_dep_125200&icao=klax"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=klax3n_nw_feeder&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=khhr1_app_124500&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax6&icao=klax",
                "https://www.liveatc.net/hlisten.php?mount=klax3n_app_fin_s&icao=klax"
            ]
        }
    },
    ksfo: {
        freqs: {
            "ATIS": [
                "https://www.liveatc.net/hlisten.php?mount=ksfo_atis&icao=ksfo"
            ],
            "Clearance Delivery/Ground/Tower": [
                "https://www.liveatc.net/hlisten.php?mount=ksfo_gnd2&icao=ksfo"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=ksfo_gnd&icao=ksfo",
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=ksfo_twr&icao=ksfo",
             ],
             "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=ksfo_dep1&icao=ksfo",
                "https://www.liveatc.net/hlisten.php?mount=ksfo_dep2&icao=ksfo"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=ksfo_app2_l&icao=ksfo",
                "https://www.liveatc.net/hlisten.php?mount=ksfo_app2&icao=ksfo",
                "https://www.liveatc.net/hlisten.php?mount=ksfo_app2_r&icao=ksfo",
            ],
        }
    },
    wsss: {
        freqs: {
            "Ground/Tower/Approach/Radar": [
                "https://www.liveatc.net/hlisten.php?mount=wsss2&icao=wsss"
            ],
            "Delivery/Ground/Approach/Radar": [
                "https://www.liveatc.net/hlisten.php?mount=wsss3&icao=wsss"
            ]
        }
    },
    rjtt: {
        freqs: {
            "Clearance Delivery/Ground": [
                "https://www.liveatc.net/hlisten.php?mount=rjtt_gnd&icao=rjtt"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=rjtt_twr&icao=rjtt"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=rjtt_app&icao=rjtt"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=rjtt_dep&icao=rjtt"
            ]
        }
    },
    vhhh: {
        freqs: {
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=vhhh_twr&icao=vhhh"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=vhhh_gnd&icao=vhhh"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=vhhh_app_1191&icao=vhhh"
            ],
            "Approach/Departure/Director/Zone": [
                "https://www.liveatc.net/hlisten.php?mount=vhhh5&icao=vhhh"
            ]
        }
    },
    rjaa: {
        freqs: {
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=rjaa_del1&icao=rjaa"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=rjaa_gnd1&icao=rjaa"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=rjaa_twr&icao=rjaa"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=rjaa_app_s&icao=rjaa"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=rjaa_dep1&icao=rjaa"
            ]
        }
    },
    eham: {
        freqs: {
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=eham01_twr_main2&icao=eham"
            ],
            "Approach/Departure": [
                "https://www.liveatc.net/hlisten.php?mount=eham4&icao=eham"
            ],
            "Startup/Outbound Planner": [
                "https://www.liveatc.net/hlisten.php?mount=eham01_startup&icao=eham"
            ]
        }
    },
    katl: {
        freqs: {
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=katl_twr&icao=katl"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=katl_gnd&icao=katl"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kcco1_atl_app&icao=katl"
            ]
        }
    },
    kord: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?icao=kord&mount=kord1"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kord7&icao=kord"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kord_app&icao=kord"
            ]
        }
    },
    kdfw: {
        freqs: {
            "Tower (East)": [
                "https://www.liveatc.net/hlisten.php?mount=kdfw1_twr1_e&icao=kdfw"
            ],
            "Tower (West)": [
                "https://www.liveatc.net/hlisten.php?mount=kdfw1_twr1_w&icao=kdfw"
            ],
            "Ground (East)": [
                "https://www.liveatc.net/hlisten.php?mount=kdfw1_gnd_e_12165&icao=kdfw"
            ],
            "Ground (West)": [
                "https://www.liveatc.net/hlisten.php?mount=kdfw1_gnd_w&icao=kdfw"
            ]
        }
    },
    kden: {
        freqs: {
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=kden1_9&icao=kden"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kden1_3&icao=kden"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?icao=kden&mount=kden1_1"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=kden1_2&icao=kden"
            ]
        }
    },
    cyyz: {
        freqs: {
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=cyyz4&icao=cyyz"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=cyyz5&icao=cyyz"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?icao=cyyz&mount=cyyz7"
            ],
            "Arrival": [
                "https://www.liveatc.net/hlisten.php?mount=cyyz6&icao=cyyz"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?icao=cyyz&mount=cyyz8"
            ]
        }
    },
    cyvr: {
        freqs: {
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=cyvr1_twr&icao=cyvr"
            ],
            "Approach/Departure": [
                "https://www.liveatc.net/hlisten.php?mount=cyvr1_app&icao=cyvr"
            ],
            "Delivery/Ground/Tower/Approach": [
                "https://www.liveatc.net/hlisten.php?mount=cyvr_s&icao=cyvr"
            ]
        }
    },
    yssy: {
        freqs: {
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=yssy_twr&icao=yssy"
            ],
            "Approach (North/East)": [
                "https://www.liveatc.net/hlisten.php?mount=yssy1_app_n&icao=yssy"
            ],
            "Departure (North/East)": [
                "https://www.liveatc.net/hlisten.php?mount=yssy1_dep_ne&icao=yssy"
            ],
            "Departure (South/West)": [
                "https://www.liveatc.net/hlisten.php?mount=yssy1_dep_s&icao=yssy"
            ]
        }
    },
    engm: {
        freqs: {
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=engm4&icao=engm"
            ],
            "Approach/Polaris ACC": [
                "https://www.liveatc.net/hlisten.php?mount=eneg2&icao=engm"
            ]
        }
    },
    essa: {
        freqs: {
            "Approach/Departure": [
                "https://www.liveatc.net/hlisten.php?icao=essa&mount=essa_app"
            ],
            "Sweden Control": [
                "https://www.liveatc.net/hlisten.php?icao=essa&mount=essa_sweden_control"
            ]
        }
    },
    eidw: {
        freqs: {
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=eidw_del"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=eidw_gnd_121800"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=eidw_twr_118600&icao=eidw"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=eidw_app_121100&icao=eidw"
            ],
            "Combined (Del/Gnd/Twr/App/Centre)": [
                "https://www.liveatc.net/hlisten.php?mount=eidw8&icao=eidw",
                "https://www.liveatc.net/hlisten.php?mount=eidw3"
            ]
        }
    },
    ebbr: {
        freqs: {
            "Arrival": [
                "https://www.liveatc.net/hlisten.php?icao=ebbr&mount=ebbr_arr"
            ],
            "Tower (East/Rwy 25L)": [
                "https://www.liveatc.net/hlisten.php?icao=ebbr&mount=ebbr_twr_e"
            ],
            "Brussels Control": [
                "https://www.liveatc.net/hlisten.php?mount=ebbr_ebbu"
            ]
        }
    },
    lppt: {
        freqs: {
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=lppt_app"
            ]
        }
    },
    lgav: {
        freqs: {
            "Approach/Radar": [
                "https://www.liveatc.net/hlisten.php?icao=lgav&mount=lgav2"
            ]
        }
    },
    kmia: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kmia3_gnd&icao=kmia"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?icao=KMIA&mount=kmia_twr",
                "https://www.liveatc.net/hlisten.php?mount=kmia3_twr&icao=kmia"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kmia_app&icao=kmia",
                "https://www.liveatc.net/hlisten.php?icao=kmia&mount=kmia_app2"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=kmia_dep&icao=kmia"
            ]
        }
    },
    ksea: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=ksea_gnd"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=ksea_twr&icao=ksea"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=ksea_app"
            ]
        }
    },
    kmco: {
        freqs: {
            "Tower (East)": [
                "https://www.liveatc.net/hlisten.php?mount=korl_kmco_twr_118450&icao=kmco"
            ],
            "Tower (West)": [
                "https://www.liveatc.net/hlisten.php?icao=kmco&mount=kmco2"
            ],
            "Approach (Final)": [
                "https://www.liveatc.net/hlisten.php?mount=kmco6"
            ],
            "Approach (Disney Sector)": [
                "https://www.liveatc.net/hlisten.php?mount=kmco_app_disney&icao=kmco"
            ]
        }
    },
    klas: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?icao=klas&mount=klas_gnd1",
                "https://www.liveatc.net/hlisten.php?icao=klas&mount=klas_gnd2"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=klas_twr1",
                "https://www.liveatc.net/hlisten.php?icao=klas&mount=klas3_twr",
                "https://www.liveatc.net/hlisten.php?mount=klas4_twr&icao=klas"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=klas4_app_vfr",
                "https://www.liveatc.net/hlisten.php?mount=klas5_app_final",
                "https://www.liveatc.net/hlisten.php?mount=klas4_app_se"
            ]
        }
    },
    kbos: {
        freqs: {
            "Clearance/Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kbos_gnd&icao=kbos"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kbos_twr&icao=kbos"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kbos_app_north&icao=kbos",
                "https://www.liveatc.net/hlisten.php?mount=kbos_app_south",
                "https://www.liveatc.net/hlisten.php?mount=kbos_final&icao=kbos"
            ]
        }
    },
    kewr: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kewr_gnd_pri&icao=kewr"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kewr_twr&icao=kewr",
                "https://www.liveatc.net/hlisten.php?icao=kewr&mount=kewr2_twr"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kewr_app_n&icao=kewr",
                "https://www.liveatc.net/hlisten.php?icao=kewr&mount=kewr2_app_n_arr",
                "https://www.liveatc.net/hlisten.php?mount=kewr_app_rbv"
            ]
        }
    },
    kphx: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kphx_gnd_n1&icao=kphx",
                "https://www.liveatc.net/hlisten.php?mount=kphx_gnd_s&icao=kphx"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kphx_twr_n",
                "https://www.liveatc.net/hlisten.php?mount=kphx_twr_s"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kphx_app_nf&icao=kphx",
                "https://www.liveatc.net/hlisten.php?mount=kphx_app_s&icao=kphx"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=kphx_dep"
            ]
        }
    },
    kiad: {
        freqs: {
            "Clearance/Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kiad1_1&icao=kiad"
            ],
            "Tower/Approach/Departure": [
                "https://www.liveatc.net/hlisten.php?icao=kiad&mount=kiad3"
            ],
            "Approach (North Arrival)": [
                "https://www.liveatc.net/hlisten.php?mount=kiad2_1"
            ],
            "Approach (West Arrival)": [
                "https://www.liveatc.net/hlisten.php?mount=kiad1_5&icao=kiad"
            ],
            "Approach (Final East)": [
                "https://www.liveatc.net/hlisten.php?mount=kiad2_3&icao=kiad"
            ]
        }
    },
    kiah: {
        freqs: {
            "Clearance Delivery": [
                "https://www.liveatc.net/hlisten.php?mount=kiah3_del&icao=kiah"
            ],
            "Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kiah2_gnd_w&icao=kiah"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kiah1_1"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?icao=kiah&mount=kiah1_2"
            ]
        }
    },
    kclt: {
        freqs: {
            "Clearance/Ground": [
                "https://www.liveatc.net/hlisten.php?mount=kclt_gnd&icao=kclt"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?icao=kclt&mount=kclt_twr"
            ],
            "Approach/Departure": [
                "https://www.liveatc.net/hlisten.php?mount=kclt2&icao=kclt"
            ],
            "Approach (Arrival)": [
                "https://www.liveatc.net/hlisten.php?mount=kclt4_arr&icao=kclt"
            ]
        }
    },
    kmsp: {
        freqs: {
            "Ground (West)": [
                "https://www.liveatc.net/hlisten.php?mount=kmsp3_gnd_w&icao=kmsp"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kmsp3_twr_12r&icao=kmsp",
                "https://www.liveatc.net/hlisten.php?mount=kmsp3_twr_12l&icao=kmsp",
                "https://www.liveatc.net/hlisten.php?mount=kmsp3_twr_1735&icao=kmsp"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kmsp3_app_ne&icao=kmsp",
                "https://www.liveatc.net/hlisten.php?mount=kmsp3_app_121200&icao=kmsp"
            ]
        }
    },
    kdtw: {
        freqs: {
            "Ground": [
                "https://www.liveatc.net/hlisten.php?icao=kdtw&mount=kdtw_gnd"
            ],
            "Tower": [
                "https://www.liveatc.net/hlisten.php?mount=kdtw_twr"
            ],
            "Approach": [
                "https://www.liveatc.net/hlisten.php?mount=kdtw_app"
            ],
            "Departure": [
                "https://www.liveatc.net/hlisten.php?mount=kdtw_dep&icao=kdtw"
            ]
        }
    }
};
const atcDD = GE90_makeDropdown('Live ATC', 'GE90_ddLiveAtcOpen');
atcDD.container.style.marginTop = '10px';
const atcContainer = atcDD.body;
atcContainer.style.gap = '6px';
const icaoInput = document.createElement('input');
icaoInput.placeholder = 'Airport ICAO (e.g. KJFK)';
icaoInput.title = "Type in the ICAO of your desired airport here";
icaoInput.style.width = '160px';
icaoInput.style.padding = '3px 6px';
icaoInput.style.borderRadius = '6px';
icaoInput.style.border = '1px solid rgba(255,255,255,0.3)';
icaoInput.style.background = 'rgba(255,255,255,0.12)';
icaoInput.style.color = 'white';
icaoInput.style.fontSize = '12px';
icaoInput.style.fontFamily = 'Arial, sans-serif';
atcContainer.appendChild(icaoInput);
const freqSelect = document.createElement('select');
freqSelect.style.width = '160px';
freqSelect.style.padding = '3px 6px';
freqSelect.style.borderRadius = '6px';
freqSelect.style.border = '1px solid rgba(255,255,255,0.3)';
freqSelect.style.background = 'rgba(255,255,255,0.12)';
freqSelect.style.color = 'white';
freqSelect.style.fontSize = '12px';
freqSelect.style.fontFamily = 'Arial, sans-serif';
atcContainer.appendChild(freqSelect);
icaoInput.addEventListener('input', () => {
    const icao = icaoInput.value.trim().toLowerCase();
    freqSelect.innerHTML = "";
    if (liveAtcDB[icao]) {
        Object.keys(liveAtcDB[icao].freqs).forEach(freq => {
            const opt = document.createElement('option');
            opt.value = freq;
            opt.textContent = freq;
            freqSelect.appendChild(opt);
        });
    } else {
        const opt = document.createElement('option');
        opt.value = "none";
        opt.textContent = "ATC not available";
        freqSelect.appendChild(opt);
    }
});
if (typeof window.liveATCPopup === 'undefined') window.liveATCPopup = null;
function notifyATCCloseBlocked(){
    const el = document.getElementById('ge90-atc-status');
    if (!el) return;
    el.textContent = 'Feed is still open — the browser blocked auto-close. Click its window/tab and close it manually.';
    el.style.display = 'block';
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => { el.style.display = 'none'; }, 8000);
}
function closeATCPopup(){
    const trackedRef = window.liveATCPopup;
    try {
        if (trackedRef && !trackedRef.closed) {
            trackedRef.close();
        }
    } catch(e){}
    let reacquired = null;
    try {
        const handle = window.open('', 'liveatc');
        reacquired = handle;
        if (handle && !handle.closed) handle.close();
    } catch(e){}
    window.liveATCPopup = null;
    setTimeout(() => {
        let stillOpen = false;
        try { stillOpen = !!(trackedRef && !trackedRef.closed); } catch(e){ stillOpen = true; }
        if (!stillOpen) {
            try { stillOpen = !!(reacquired && !reacquired.closed); } catch(e){ stillOpen = true; }
        }
        if (stillOpen) {
            try { trackedRef.focus(); } catch(e){}
            notifyATCCloseBlocked();
        }
    }, 300);
}
function openATCPopup(url) {
    const statusEl = document.getElementById('ge90-atc-status');
    if (statusEl) { clearTimeout(statusEl._hideTimer); statusEl.style.display = 'none'; }
    closeATCPopup();
    window.liveATCPopup = window.open(
        url,
        "liveatc",
        "width=420,height=360,menubar=no,toolbar=no"
    );
    if (!window.liveATCPopup || window.liveATCPopup.closed) {
        alert("Popup blocked! Please allow popups for GeoFS.");
    }
}
const loadBtn = document.createElement('button');
loadBtn.textContent = 'Open ATC';
loadBtn.style.fontSize = '12px';
loadBtn.style.fontFamily = 'Arial, sans-serif';
loadBtn.style.padding = '3px 10px';
loadBtn.style.borderRadius = '6px';
loadBtn.style.border = '1px solid rgba(255,255,255,0.3)';
loadBtn.style.background = 'rgba(77,163,255,0.35)';
loadBtn.style.color = '#bfe3ff';
loadBtn.style.cursor = 'pointer';
loadBtn.addEventListener('click', () => {
    const icao = icaoInput.value.trim().toLowerCase();
    const freq = freqSelect.value;
    if (!liveAtcDB[icao]) {
        alert("ATC not available");
        return;
    }
    const feeds = liveAtcDB[icao].freqs[freq];
    if (feeds.length > 1) {
        let msg = "Multiple feeds available:\n\n";
        feeds.forEach((f, i) => {
            msg += `${i+1}) ${freq} Frequency ${i+1}\n`;
        });
        msg += "\nEnter the number you want:";
        const choice = prompt(msg);
        if (choice === null || choice.trim() === "") return;
        const index = Number(choice) - 1;
        if (isNaN(index) || index < 0 || index >= feeds.length) return;
        openATCPopup(feeds[index]);
        return;
    }
    openATCPopup(feeds[0]);
});
atcContainer.appendChild(loadBtn);
const closeBtn = document.createElement('button');
closeBtn.textContent = 'Close ATC';
closeBtn.style.fontSize = '12px';
closeBtn.style.fontFamily = 'Arial, sans-serif';
closeBtn.style.padding = '3px 10px';
closeBtn.style.borderRadius = '6px';
closeBtn.style.border = '1px solid rgba(255,255,255,0.3)';
closeBtn.style.background = 'rgba(255,255,255,0.25)';
closeBtn.style.color = '#ffffff';
closeBtn.style.cursor = 'pointer';
closeBtn.addEventListener('click', () => {
    closeATCPopup();
});
atcContainer.appendChild(closeBtn);
const atcStatus = document.createElement('div');
atcStatus.id = 'ge90-atc-status';
atcStatus.style.display = 'none';
atcStatus.style.fontSize = '11px';
atcStatus.style.fontFamily = 'Arial, sans-serif';
atcStatus.style.color = '#ffcf6b';
atcStatus.style.marginTop = '2px';
atcStatus.style.lineHeight = '1.3';
atcContainer.appendChild(atcStatus);
wrap.appendChild(atcDD.container);
const v1Container = document.createElement('div');
v1Container.style.display = 'flex';
v1Container.style.flexDirection = 'column';
v1Container.style.gap = '6px';
v1Container.style.marginTop = '10px';
const v1Title = document.createElement('div');
v1Title.textContent = 'V1 Speed';
v1Title.style.color = 'white';
v1Title.style.fontSize = '12px';
v1Title.style.fontFamily = 'Arial, sans-serif';
v1Title.style.fontWeight = 'bold';
v1Container.appendChild(v1Title);
const v1Input = document.createElement('input');
v1Input.id = 'v1speed';
v1Input.placeholder = 'V1 Speed (kts)';
v1Input.title = "Type in your calculated V1 speed here";
v1Input.style.width = '160px';
v1Input.style.padding = '3px 6px';
v1Input.style.borderRadius = '6px';
v1Input.style.border = '1px solid rgba(255,255,255,0.3)';
v1Input.style.background = 'rgba(255,255,255,0.12)';
v1Input.style.color = 'white';
v1Input.style.fontSize = '12px';
v1Input.style.fontFamily = 'Arial, sans-serif';
v1Container.appendChild(v1Input);
wrap.appendChild(v1Container);
      // Boarding Music row (styled like the Air Conditioning row)
      const bmRow = acRow.cloneNode(false);
      bmRow.id = 'ge90-boarding-row';
      const bmLabel = acLabel.cloneNode(false);
      bmLabel.textContent = 'Boarding Music:';
      const bmBtn = acBtn.cloneNode(false);
      bmBtn.id = 'ge90-boarding-toggle';
      function refreshBmBtn(){
        const on = !!window._GE_boarding?.isOn();
        bmBtn.textContent = on ? 'ON' : 'OFF';
        bmBtn.style.background = on ? 'rgba(70,200,120,0.35)' : 'rgba(220,70,70,0.35)';
        bmBtn.style.color = on ? '#8fffb0' : '#ff9d9d';
      }
      refreshBmBtn();
      bmBtn.addEventListener('click', () => { window._GE_boarding?.toggle(); refreshBmBtn(); });
      bmRow.appendChild(bmLabel);
      bmRow.appendChild(bmBtn);
      // Toggle rows in alphabetical order (Hide Panel Key stays on top)
      [acRow, apAmbRow, bmRow, seatbeltRow, gpwsRow, gpwsSpatialRow, apuRow].forEach((r, n) => {
        r.style.marginTop = n ? '10px' : '0';
        wrap.insertBefore(r, safetyDivider);
      });
      document.body.appendChild(wrap);
      GE90_enablePanelDrag(wrap);
    }
    function updateSliderVisibilityAndLabel(){
      const wrap = document.getElementById('ge90-volume-wrap');
      const label = document.getElementById('ge90-volume-label');
      const slider = document.getElementById('ge90-volume-slider');
      const divider = document.getElementById('ge90-volume-divider');
      const acRow = document.getElementById('ge90-ac-row');
      const info = activePackInfo();
      if (!wrap || !label || !slider) return;
      wrap.style.display = window._GE_sliderVisible ? 'block' : 'none';
      if (info) {
        label.textContent = info.label;
        label.style.display = '';
        slider.style.display = 'block';
        if (divider) divider.style.display = '';
        if (acRow) acRow.style.display = 'flex';
      } else {
        label.style.display = 'none';
        slider.style.display = 'none';
        if (divider) divider.style.display = 'none';
        if (acRow) acRow.style.display = 'none';
      }
    }
    let lastUpdate = performance.now();
    function smoothFinalVolume(){
      const now = performance.now();
      const dt = (now - lastUpdate) / 1000;
      lastUpdate = now;
      const smoothing = 1 - Math.exp(-2.0 * dt);
      const info = activePackInfo();
      if (!info) return;
      const finalMaster = window['_' + info.prefix + '_finalMaster'];
      if (!finalMaster) return;
      const target = (typeof window._GE_customVolume === 'number' && isFinite(window._GE_customVolume)) ? window._GE_customVolume : 1.0;
      const g = finalMaster.gain;
      g.value += (target - g.value) * smoothing;
    }
    setInterval(smoothFinalVolume, 50);
    setInterval(updateSliderVisibilityAndLabel, 250);
    setTimeout(createVolumeSlider, 1500);
    function bindToggle(){
      if (window._GE_toggleBound) return;
      window._GE_toggleBound = true;
      window.addEventListener('keydown', function(e){
        try {
          const t = e.target;
          if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
          if (window._GE_listeningForHideKey) {
            e.preventDefault();
            e.stopPropagation();
            window._GE_listeningForHideKey = false;
            const btn = document.getElementById('ge90-hidekey-btn');
            if (e.code !== 'Escape') {
              window._GE_hideKey = e.code;
              try { localStorage.setItem('GE90_hideKey', e.code); } catch(err){}
            }
            if (btn) {
              btn.textContent = prettyKeyLabel(window._GE_hideKey);
              btn.style.background = 'rgba(255,255,255,0.12)';
            }
            return;
          }
          if (e.code !== window._GE_hideKey) return;
          if (!document.getElementById('ge90-volume-wrap')) createVolumeSlider();
          window._GE_sliderVisible = !window._GE_sliderVisible;
          updateSliderVisibilityAndLabel();
        } catch(err){
          console.warn('[GE90 Ultimate] toggle error', err);
        }
      }, { capture: true });
    }
    bindToggle();
  })();
})();
setTimeout((function() {
    'use strict';
    window.soundsToggleKey = "";
    window.soundsOn = true;
    function geTagAudio(a) {
        try { a.dataset.geofsAllow = 'true'; a.dataset.gpwsAllow = 'true'; } catch (e) {}
        try { geSpatialAttach(a); } catch (e) {}
        return a;
    }
    function audioBufferToWavBlob(buffer) {
        var numCh = buffer.numberOfChannels;
        var sr = buffer.sampleRate;
        var len = buffer.length;
        var blockAlign = numCh * 2;
        var dataSize = len * blockAlign;
        var ab = new ArrayBuffer(44 + dataSize);
        var view = new DataView(ab);
        function writeStr(offset, str) {
            for (var i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
        }
        writeStr(0, 'RIFF');
        view.setUint32(4, 36 + dataSize, true);
        writeStr(8, 'WAVE');
        writeStr(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, numCh, true);
        view.setUint32(24, sr, true);
        view.setUint32(28, sr * blockAlign, true);
        view.setUint16(32, blockAlign, true);
        view.setUint16(34, 16, true);
        writeStr(36, 'data');
        view.setUint32(40, dataSize, true);
        var channels = [];
        for (var ch = 0; ch < numCh; ch++) channels.push(buffer.getChannelData(ch));
        var offset = 44;
        for (var i2 = 0; i2 < len; i2++) {
            for (var ch2 = 0; ch2 < numCh; ch2++) {
                var s = Math.max(-1, Math.min(1, channels[ch2][i2]));
                s = s < 0 ? s * 0x8000 : s * 0x7FFF;
                view.setInt16(offset, s, true);
                offset += 2;
            }
        }
        return new Blob([ab], { type: 'audio/wav' });
    }
    var _gpwsSmoothCtx = null;
    async function smoothAlarmLoop(audioEl, url, fadeSec) {
        try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            if (!_gpwsSmoothCtx) _gpwsSmoothCtx = new AC();
            var r = await fetch(url, { mode: 'cors' });
            var ab = await r.arrayBuffer();
            var decoded = await _gpwsSmoothCtx.decodeAudioData(ab);
            var smoothed = (typeof window._GE_seamlessLoopBuffer === 'function')
                ? window._GE_seamlessLoopBuffer(_gpwsSmoothCtx, decoded, fadeSec)
                : decoded;
            var blob = audioBufferToWavBlob(smoothed);
            var blobUrl = URL.createObjectURL(blob);
            var applySwap = function(){ try { audioEl.src = blobUrl; } catch(e){} };
            if (audioEl.paused) {
                applySwap();
            } else {
                audioEl.addEventListener('pause', applySwap, { once: true });
            }
        } catch (e) {
        }
    }
    window.gpwsSpatial = window.gpwsSpatial || {
        enabled: true,
        wet: 1.8975,
        dry: 1.45,
        rt60: 0.34,
        roomScale: 0.9,
        width: 0.65,
        preDelayMs: 8,
        hrtf: true,
        position: { x: 0.0, y: 0.35, z: -0.55 },
        speakerEQ: true,
        fadeTime: 0.08,
        alarmGain: 1.4
    };
    var _gpwsFx = null;
    var _gpwsFxPending = [];
    var _gpwsFxExtra = [];
    var _gpwsMixClips = [];
    var _gpwsFxWired = (typeof WeakSet !== 'undefined') ? new WeakSet() : null;
    function gpwsSpatialCtx() {
        try {
            if (_gpwsSmoothCtx) return _gpwsSmoothCtx;
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            _gpwsSmoothCtx = new AC();
            return _gpwsSmoothCtx;
        } catch (e) { return null; }
    }
    function gpwsBuildCockpitIR(ctx, cfg) {
        var sr = ctx.sampleRate;
        var rt60 = Math.max(0.15, Math.min(1.5, Number(cfg.rt60) || 0.42));
        var scale = Math.max(0.5, Math.min(2.5, Number(cfg.roomScale) || 1));
        var width = Math.max(0, Math.min(1, (cfg.width === undefined) ? 0.5 : Number(cfg.width)));
        var len = Math.max(Math.floor(sr * Math.min(2.0, rt60 * 1.35 + 0.08)), 2048);
        var buf = ctx.createBuffer(2, len, sr);
        var L = buf.getChannelData(0), R = buf.getChannelData(1);
        var seed = 0x1234abcd;
        function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
        function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) * 1.7; }
        var taps = [
            { t: 2.9,  g: 0.80, p: -0.4 }, { t: 4.6,  g: 0.70, p:  0.5 },
            { t: 6.8,  g: 0.62, p: -0.7 }, { t: 9.1,  g: 0.55, p:  0.8 },
            { t: 12.4, g: 0.48, p: -0.3 }, { t: 16.0, g: 0.40, p:  0.6 },
            { t: 21.5, g: 0.33, p: -0.8 }, { t: 28.0, g: 0.27, p:  0.2 },
            { t: 36.0, g: 0.22, p:  0.7 }, { t: 47.0, g: 0.16, p: -0.5 },
            { t: 61.0, g: 0.12, p:  0.4 }
        ];
        for (var k = 0; k < taps.length; k++) {
            var tp = taps[k];
            var sign = (k % 2 === 0) ? 1 : -1;
            var ang = (tp.p * width + 1) * Math.PI / 4;
            var gL = Math.cos(ang) * tp.g * sign, gR = Math.sin(ang) * tp.g * sign;
            var iL = Math.round(tp.t * scale / 1000 * sr);
            var iR = iL + Math.round(tp.p * 0.0004 * sr);
            var kern = [0.5, 1, 0.5];
            for (var j = 0; j < 3; j++) {
                if (iL + j < len) L[iL + j] += gL * kern[j];
                if (iR + j >= 0 && iR + j < len) R[iR + j] += gR * kern[j];
            }
        }
        var t0 = 0.012 * scale;
        var yL = 0, yR = 0;
        var start = Math.floor(t0 * sr);
        for (var i = start; i < len; i++) {
            var t = (i / sr) - t0;
            var env = Math.exp(-6.9078 * t / rt60) * Math.min(1, t / 0.006);
            var damp = Math.min(1, t / rt60);
            var a = 0.62 + (0.14 - 0.62) * damp;
            yL += a * (gauss() - yL);
            yR += a * (gauss() - yR);
            var yRm = (width * yR + (1 - width) * yL) / Math.sqrt(width * width + (1 - width) * (1 - width));
            L[i] += yL * env * 0.35;
            R[i] += yRm * env * 0.35;
        }
        return buf;
    }
    function gpwsApplyPannerPos(p, pos) {
        try {
            if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
            else p.setPosition(pos.x, pos.y, pos.z);
        } catch (e) {}
    }
    window._GE_gpwsSafetyNodes = null;
    function gpwsBuildSafetyOut(ctx) {
        try {
            var sf = window.gpwsSafety || {};
            if (sf.enabled === false) return ctx.destination;
            var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 0.707;
            var lp = ctx.createBiquadFilter(); lp.type = 'lowpass';  lp.Q.value = 0.707;
            var lim = ctx.createDynamicsCompressor();
            lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
            var trim = ctx.createGain();
            var shaper = ctx.createWaveShaper();
            var N = 2048, curve = new Float32Array(N);
            var lin = 0.85, w = 0.14;
            for (var i = 0; i < N; i++) {
                var x = (i / (N - 1)) * 2 - 1, ax = Math.abs(x);
                var y = (sf.softClip === false || ax <= lin) ? x : Math.sign(x) * (lin + w * Math.tanh((ax - lin) / w));
                curve[i] = y;
            }
            shaper.curve = curve;
            try { shaper.oversample = '4x'; } catch (e) {}
            hp.connect(lp); lp.connect(lim); lim.connect(trim); trim.connect(shaper); shaper.connect(ctx.destination);
            window._GE_gpwsSafetyNodes = { hp: hp, lp: lp, lim: lim, trim: trim, ctx: ctx };
            window._GE_gpwsSafetyApply();
            return hp;
        } catch (e) {
            console.warn('[GEMOD] GPWS speaker protection unavailable', e);
            return ctx.destination;
        }
    }
    window._GE_gpwsSafetyApply = function () {
        try {
            var n = window._GE_gpwsSafetyNodes; if (!n) return;
            var sf = window.gpwsSafety || {};
            n.hp.frequency.value = Math.max(10, Number(sf.highpassHz) || 60);
            n.lp.frequency.value = Math.min(n.ctx.sampleRate / 2 - 100, Math.max(1000, Number(sf.lowpassHz) || 14000));
            n.lim.threshold.value = (typeof sf.limiterDb === 'number') ? sf.limiterDb : -2;
            n.trim.gain.value = (Number(sf.outTrim) > 0) ? Number(sf.outTrim) : 1;
        } catch (e) {}
    };
    function gpwsBuildFx(ctx, dest, kind) {
        try {
            var cfg = window.gpwsSpatial;
            var fx = { ctx: ctx, last: {}, kind: kind || 'gpws' };
            fx.bus = ctx.createGain();
            fx.master = ctx.createGain();
            fx.master.connect(dest || ((fx.kind === 'gpws') ? gpwsBuildSafetyOut(ctx) : ctx.destination));
            fx.bypass = ctx.createGain();
            fx.bus.connect(fx.bypass);
            fx.bypass.connect(fx.master);
            fx.fxIn = ctx.createGain();
            fx.fxOut = ctx.createGain();
            fx.fxOut.gain.value = 0;
            fx.bus.connect(fx.fxIn);
            fx.hp = ctx.createBiquadFilter(); fx.hp.type = 'highpass'; fx.hp.Q.value = 0.7;
            fx.pk = ctx.createBiquadFilter(); fx.pk.type = 'peaking'; fx.pk.frequency.value = 2400; fx.pk.Q.value = 0.9;
            fx.lp = ctx.createBiquadFilter(); fx.lp.type = 'lowpass'; fx.lp.Q.value = 0.7;
            fx.fxIn.connect(fx.hp); fx.hp.connect(fx.pk); fx.pk.connect(fx.lp);
            fx.panner = ctx.createPanner();
            fx.panner.panningModel = cfg.hrtf ? 'HRTF' : 'equalpower';
            fx.panner.distanceModel = 'inverse';
            fx.panner.refDistance = 1;
            fx.panner.maxDistance = 100;
            fx.panner.rolloffFactor = 0;
            gpwsApplyPannerPos(fx.panner, cfg.position);
            fx.direct = ctx.createGain();
            fx.lp.connect(fx.panner); fx.panner.connect(fx.direct); fx.direct.connect(fx.fxOut);
            fx.monoSend = ctx.createGain();
            fx.monoSend.channelCount = 1;
            fx.monoSend.channelCountMode = 'explicit';
            fx.monoSend.channelInterpretation = 'speakers';
            fx.preDelay = ctx.createDelay(0.25);
            fx.convolver = ctx.createConvolver();
            fx.convolver.normalize = true;
            fx.convolver.buffer = gpwsBuildCockpitIR(ctx, cfg);
            fx.irSig = [cfg.rt60, cfg.roomScale, cfg.width].join('|');
            fx.wet = ctx.createGain();
            fx.wet.gain.value = 0;
            fx.lp.connect(fx.monoSend); fx.monoSend.connect(fx.preDelay);
            fx.preDelay.connect(fx.convolver); fx.convolver.connect(fx.wet); fx.wet.connect(fx.fxOut);
            fx.plainIn = ctx.createGain();
            fx.hp2 = ctx.createBiquadFilter(); fx.hp2.type = 'highpass'; fx.hp2.Q.value = 0.7;
            fx.pk2 = ctx.createBiquadFilter(); fx.pk2.type = 'peaking'; fx.pk2.frequency.value = 2400; fx.pk2.Q.value = 0.9;
            fx.lp2 = ctx.createBiquadFilter(); fx.lp2.type = 'lowpass'; fx.lp2.Q.value = 0.7;
            fx.plain = ctx.createGain();
            fx.plainIn.connect(fx.hp2); fx.hp2.connect(fx.pk2); fx.pk2.connect(fx.lp2); fx.lp2.connect(fx.plain); fx.plain.connect(fx.fxOut);
            fx.fxOut.connect(fx.master);
            return fx;
        } catch (e) {
            console.warn('[GEMOD] GPWS 3D audio unavailable', e);
            return null;
        }
    }
    window._GE_gpwsSpatialRebuildIR = function () {
        try {
            var cfg = window.gpwsSpatial;
            var all = _gpwsFx ? [_gpwsFx].concat(_gpwsFxExtra) : _gpwsFxExtra.slice();
            for (var i = 0; i < all.length; i++) {
                all[i].convolver.buffer = gpwsBuildCockpitIR(all[i].ctx, cfg);
                all[i].irSig = [cfg.rt60, cfg.roomScale, cfg.width].join('|');
            }
        } catch (e) {}
    };
    function gpwsSpatialWire(el) {
        try {
            if (!_gpwsFx || !_gpwsFxWired || !el) return true;
            if (_gpwsFxWired.has(el) || el._gpwsFxFailed) return true;
            if (el.error) return true;
            if (el.readyState < 1) return false;
            var src = _gpwsFx.ctx.createMediaElementSource(el);
            var head = src;
            {
                var gn = _gpwsFx.ctx.createGain();
                gn.gain.value = (typeof el._gemodGain === 'number' && el._gemodGain > 0) ? el._gemodGain : 1;
                el._gemodGainNode = gn;
                src.connect(gn);
                head = gn;
            }
            if (el._gemodSpatialAmount !== undefined && el._gemodSpatialAmount !== null && _gpwsFx.plainIn) {
                var sf = _gpwsFx.ctx.createGain(), pf = _gpwsFx.ctx.createGain();
                head.connect(sf); sf.connect(_gpwsFx.bus);
                head.connect(pf); pf.connect(_gpwsFx.plainIn);
                el._gemodSpatialFeed = sf; el._gemodPlainFeed = pf;
                _gpwsMixClips.push(el);
                head = sf;
            } else {
                head.connect(_gpwsFx.bus);
            }
            if (typeof el._gemodWetSend === 'number' && el._gemodWetSend >= 0 && _gpwsFx.monoSend) {
                var ws = _gpwsFx.ctx.createGain();
                ws.gain.value = el._gemodWetSend;
                var wl = _gpwsFx.ctx.createBiquadFilter();
                wl.type = 'lowpass'; wl.frequency.value = 7500; wl.Q.value = 0.7;
                head.connect(ws); ws.connect(wl); wl.connect(_gpwsFx.monoSend);
                el._gemodWetNode = ws;
            }
            _gpwsFxWired.add(el);
            if (el._gemodSpatialFeed) { var st0 = gpwsSpatialState('gpws'); gpwsMixApply(el, st0.cockpit, true); }
            return true;
        } catch (e) {
            try { el._gpwsFxFailed = true; } catch (e2) {}
            return true;
        }
    }
    function gpwsMixAmount(el) {
        var v = el._gemodSpatialAmount;
        if (typeof v === 'function') { try { v = v(); } catch (e) { v = 1; } }
        v = Number(v);
        return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
    }
    function gpwsMixApply(el, cockpit, immediate) {
        try {
            var sf = el._gemodSpatialFeed, pf = el._gemodPlainFeed;
            if (!sf || !pf || !_gpwsFx) return;
            var amt = gpwsMixAmount(el);
            var sv = cockpit ? amt : 1, pv = cockpit ? 1 - amt : 0;
            var key = sv + '|' + pv;
            if (el._gemodMixKey === key) return;
            el._gemodMixKey = key;
            var now = _gpwsFx.ctx.currentTime;
            var tc = Math.max(0.01, Number(window.gpwsSpatial.fadeTime) || 0.08);
            if (immediate) { sf.gain.setValueAtTime(sv, now); pf.gain.setValueAtTime(pv, now); }
            else { sf.gain.setTargetAtTime(sv, now, tc); pf.gain.setTargetAtTime(pv, now, tc); }
        } catch (e) {}
    }
    function geSpatialAttach(a) {
        try {
            if (!a || a._gpwsFxQueued) return;
            a._gpwsFxQueued = true;
            a.addEventListener('error', function () {
                try {
                    if (_gpwsFxWired && _gpwsFxWired.has(a)) return;
                    if (a.hasAttribute('crossorigin')) {
                        a._gpwsFxFailed = true;
                        a.removeAttribute('crossorigin');
                        a.load();
                    }
                } catch (e) {}
            });
            _gpwsFxPending.push(a);
        } catch (e) {}
    }
    function gpwsSpatialState(kind) {
        var cfg = window.gpwsSpatial;
        var enabled = (window._GE_gpwsSpatialOn !== false) && cfg.enabled !== false && !window._GE_expansionOwnsGpws();
        var cockpit = enabled && (kind === 'pack' || getGEViewType() === 'cockpit');
        var muted = !!window._GE_gpwsSKeyMuted || (kind !== 'pack' && window._GE_gpwsOn === false);
        return { cockpit: cockpit, muted: muted };
    }
    function gpwsSpatialApply(fx, cockpit, muted, immediate) {
        var cfg = window.gpwsSpatial;
        var ctx = fx.ctx;
        var eq = cfg.speakerEQ !== false;
        var p = cfg.position || {};
        var trim = (fx.kind === 'pack') ? (Number(cfg.alarmGain) || 1) : 1;
        var key = [cockpit, muted, cfg.wet, cfg.dry, cfg.preDelayMs, eq, p.x, p.y, p.z, trim].join('|');
        if (fx.last.key === key) return;
        fx.last.key = key;
        var now = ctx.currentTime;
        var tc = Math.max(0.01, Number(cfg.fadeTime) || 0.08);
        function set(param, v, t) {
            if (immediate) param.setValueAtTime(v, now); else param.setTargetAtTime(v, now, t);
        }
        set(fx.bypass.gain, cockpit ? 0 : 1, tc);
        set(fx.fxOut.gain, cockpit ? 1 : 0, tc);
        set(fx.direct.gain, Number(cfg.dry) * trim, 0.05);
        set(fx.wet.gain, muted ? 0 : Number(cfg.wet) * trim, muted ? 0.02 : 0.05);
        set(fx.preDelay.delayTime, Math.max(0, Math.min(0.2, (Number(cfg.preDelayMs) || 0) / 1000)), 0.05);
        set(fx.hp.frequency, eq ? 150 : 10, 0.05);
        set(fx.pk.gain, eq ? 1.5 : 0, 0.05);
        set(fx.lp.frequency, eq ? 9500 : Math.min(20000, ctx.sampleRate / 2 - 100), 0.05);
        if (fx.plain) {
            set(fx.plain.gain, Number(cfg.dry) * trim, 0.05);
            set(fx.hp2.frequency, eq ? 150 : 10, 0.05);
            set(fx.pk2.gain, eq ? 1.5 : 0, 0.05);
            set(fx.lp2.frequency, eq ? 9500 : Math.min(20000, ctx.sampleRate / 2 - 100), 0.05);
        }
        gpwsApplyPannerPos(fx.panner, p);
    }
    window._GE_cockpitFxInput = function (ctx, dest) {
        try {
            if (!ctx || !dest) return null;
            if (ctx._gemodCockpitFx) return ctx._gemodCockpitFx.bus;
            var fx = gpwsBuildFx(ctx, dest, 'pack');
            if (!fx) return null;
            ctx._gemodCockpitFx = fx;
            _gpwsFxExtra.push(fx);
            var st = gpwsSpatialState('pack');
            gpwsSpatialApply(fx, st.cockpit, st.muted, true);
            return fx.bus;
        } catch (e) { return null; }
    };
    function geSpatialTick() {
        try {
            for (var x = 0; x < _gpwsFxExtra.length; x++) {
                var sx = gpwsSpatialState('pack');
                gpwsSpatialApply(_gpwsFxExtra[x], sx.cockpit, sx.muted, false);
            }
            var ctx = gpwsSpatialCtx();
            if (!ctx) return;
            if (ctx.state !== 'running') {
                if (window._gpwsUserGesture) { try { ctx.resume(); } catch (e) {} }
                return;
            }
            if (!_gpwsFx) { _gpwsFx = gpwsBuildFx(ctx, null, 'gpws'); if (!_gpwsFx) { _gpwsFxPending.length = 0; return; } }
            var fx = _gpwsFx;
            if (_gpwsFxPending.length) {
                var still = [];
                for (var i = 0; i < _gpwsFxPending.length; i++) {
                    if (!gpwsSpatialWire(_gpwsFxPending[i])) still.push(_gpwsFxPending[i]);
                }
                _gpwsFxPending = still;
            }
            var st = gpwsSpatialState('gpws');
            gpwsSpatialApply(fx, st.cockpit, st.muted, false);
            for (var m = 0; m < _gpwsMixClips.length; m++) gpwsMixApply(_gpwsMixClips[m], st.cockpit, false);
        } catch (e) {}
    }
    window._GE_gpwsSpatialTick = geSpatialTick;
    window._GE_spatialAttach = geSpatialAttach;
    try { if (window._GE_seatbeltChime) geSpatialAttach(window._GE_seatbeltChime); } catch (e) {}
    (function installGpwsSpatialGestureResume() {
        function onGesture() {
            window._gpwsUserGesture = true;
            try {
                var ctx = gpwsSpatialCtx();
                if (ctx && ctx.state !== 'running') {
                    ctx.resume().then(function () { geSpatialTick(); }).catch(function () {});
                }
            } catch (e) {}
        }
        ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'click'].forEach(function (ev) {
            window.addEventListener(ev, onGesture, { capture: true, passive: true });
        });
    })();
    function geNewAudio(url) {
        var a = new Audio();
        try { a.crossOrigin = 'anonymous'; a.preload = 'auto'; } catch (e) {}
        a.src = url;
        return a;
    }
    function getGEViewType() {
        try {
            var cam = window.geofs && window.geofs.camera;
            if (!cam) return "exterior";
            var s = cam.currentModeName || cam.currentView || (cam.currentDefinition && cam.currentDefinition.name) || cam.mode || "";
            s = String(s).toLowerCase();
            if (!s) return "exterior";
            if (String(window.geofs?.aircraft?.instance?.id) === '6098' && /business/.test(s)) return 'wingEngine';
            if (/iae|v2500/.test(s)) return 'wingEngine';
            if (
                s.includes("cockpit") ||
                s.includes("jumpseat") ||
                s.includes("jump seat") ||
                s.includes("virtual cockpit") ||
                s.includes("2d cockpit") ||
                s.includes("pilot") ||
                s.includes("interior") ||
                s.includes("vc")
            ) return "cockpit";
            if (
                (s.includes("left wing") || s.includes("right wing") || s.includes("left") || s.includes("right")) &&
                (s.includes("cfm") || s.includes("iae") || s.includes("v2500") || s.includes("leap 1b") || s.includes("engine"))
            ) return "wingEngine";
            if (
                s.includes("wing 2") ||
                s.includes("wing2") ||
                s.includes("wing view") ||
                s.includes("external wing") ||
                s.includes("left wing") ||
                s.includes("right wing")
            ) return "wing2";
            return "exterior";
        } catch (e) {
            return "exterior";
        }
    }
    function geInCockpitView() {
        try { return getGEViewType() === "cockpit"; } catch (e) { return false; }
    }
    window.gpwsQuietViews = ["cockpit", "wing2", "wingEngine"];
    window.gpwsQuietVolume = 0.40;
    window.gpwsNormalVolume =1.0;
    window.gpwsVolumeBoost = 2.4;
    window.gpwsCockpitVolumeBoost = 4.6;
    window.gpwsRetard5Boost = 2.4 / 3;
    window.gpwsRetard5CockpitBoost = 2.9 / 3;
    window.gpwsBoeingBigThreeExtra = 0.5;
    window.gpwsBoeing2000Mul = 0.7;
    window.gpwsBigThreeCockpitBoost = 1.3;
    window.gpwsCockpitBoostClips = ['a2500','a1000','a500','a400','a300','a200','a100','a50','a40','a30','a20','a10'];
    window.gpwsSafety = window.gpwsSafety || {
        enabled: true,
        highpassHz: 60,
        lowpassHz: 14000,
        limiterDb: -2,
        outTrim: 0.9,
        softClip: true
    };
    window.gpwsCalloutTrim = 0.6;
    window.gpwsClipTrim = window.gpwsClipTrim || { a300: 0.8, a200: 0.8 };
    window.gpwsLevelMatch = window.gpwsLevelMatch || { enabled: true, targetDb: -18, maxGainDb: 15, onlyRaise: true };
    var _gpwsLevelCache = {};
    function geMeasureActiveRms(buf) {
        var sr = buf.sampleRate, block = Math.max(64, Math.floor(sr * 0.02));
        var ch = buf.numberOfChannels, datas = [];
        for (var c = 0; c < ch; c++) datas.push(buf.getChannelData(c));
        var len = buf.length, sum = 0, n = 0;
        for (var i = 0; i < len; i += block) {
            var end = Math.min(len, i + block), p = 0;
            for (var c2 = 0; c2 < ch; c2++) { var d = datas[c2]; for (var j = i; j < end; j++) p += d[j] * d[j]; }
            p /= (end - i) * ch;
            if (p > 3.2e-5) { sum += p; n++; }
        }
        return n ? Math.sqrt(sum / n) : 0;
    }
    function geRequestClipNorm(a) {
        try {
            var url = a.src;
            if (!url || url.indexOf('blob:') === 0 || _gpwsLevelCache[url] !== undefined) return;
            var ctx = gpwsSpatialCtx();
            if (!ctx || typeof fetch !== 'function') return;
            _gpwsLevelCache[url] = 'pending';
            fetch(url).then(function (r) { return r.arrayBuffer(); })
                .then(function (ab) { return ctx.decodeAudioData(ab); })
                .then(function (buf) { _gpwsLevelCache[url] = { rms: geMeasureActiveRms(buf) }; })
                .catch(function () { _gpwsLevelCache[url] = 'failed'; });
        } catch (e) {}
    }
    function geClipNorm(a) {
        try {
            var cfg = window.gpwsLevelMatch;
            if (!cfg || cfg.enabled === false) return 1;
            var c = _gpwsLevelCache[a.src];
            if (c && typeof c === 'object' && c.rms > 0) {
                var db = Number(cfg.targetDb) - 20 * Math.log10(c.rms);
                if (cfg.onlyRaise !== false && db < 0) db = 0;
                db = Math.min(db, Number(cfg.maxGainDb) || 0);
                return Math.pow(10, db / 20);
            }
        } catch (e) {}
        return 1;
    }
    window._GE_gpwsDiag = function () {
        try {
            var names = ['a2500','a2000','a1000','a500','a400','a300','a200','a100','a50','a40','a30','a20','a10','aRetard','a5','stall','glideSlope','tooLowFlaps','tooLowGear','apDisconnect','minimumBaro','dontSink','masterA','bankAngle','overspeed','v1Callout','v1CalloutAirbus'];
            var ctx = gpwsSpatialCtx();
            console.log('[GEMOD GPWS] view=' + getGEViewType() + ' audioContext=' + (ctx ? ctx.state : 'none') + ' boost=' + window.gpwsVolumeBoost + ' cockpitBoost=' + window.gpwsCockpitVolumeBoost + ' boeing=' + window.willTheDoorFallOff);
            console.table(names.map(function (n) {
                var a = window[n];
                if (!a) return { clip: n, loaded: false };
                var w = false; try { w = !!(_gpwsFxWired && _gpwsFxWired.has(a)); } catch (e) {}
                return { clip: n, loaded: a.readyState >= 1, onChain: w, gainNode: a._gemodGainNode ? +a._gemodGainNode.gain.value.toFixed(2) : null, requestedGain: a._gemodGain || null, levelMatch: a._gemodNormApplied ? +a._gemodNormApplied.toFixed(2) : null, elementVolume: +a.volume.toFixed(2), src: String(a.src).split('/').pop() };
            }));
        } catch (e) { console.warn('[GEMOD GPWS] diag failed', e); }
    };
    function applyGPWSCalloutVolume() {
        var viewType = getGEViewType();
        var vol = (window.gpwsQuietViews.indexOf(viewType) !== -1) ? window.gpwsQuietVolume : window.gpwsNormalVolume;
        var packActive = false;
        try {
            packActive = !!(window._GEPacks && Object.values(window._GEPacks).some(function(v){ return v === true; }));
        } catch (e) {}
        if (packActive) {
            var sliderVol = (typeof window._GE_customVolume === 'number' && !isNaN(window._GE_customVolume)) ? window._GE_customVolume : 1.0;
            vol = vol * sliderVol;
        }
        var audios = [
            window.a2500, window.a2000, window.a1000, window.a500, window.a400,
            window.a300, window.a200, window.a100, window.a50, window.a40,
            window.a30, window.a20, window.a10, window.aRetard, window.a5,
            window.stall, window.glideSlope, window.tooLowFlaps, window.tooLowGear,
            window.apDisconnect, window.minimumBaro, window.dontSink,
            window.masterA, window.bankAngle, window.overspeed, window.v1Callout, window.v1CalloutAirbus
        ];
        for (var idx = 0; idx < audios.length; idx++) {
            if (!audios[idx]) continue;
            var _au = audios[idx];
            var _isExempt = (_au === window.masterA || _au === window.bankAngle || _au === window.overspeed || _au === window.v1CalloutAirbus);
            var _isR5 = (_au === window.aRetard || _au === window.a5);
            var _gb = Number(_isR5
                ? (viewType === 'cockpit' ? window.gpwsRetard5CockpitBoost : window.gpwsRetard5Boost)
                : (viewType === 'cockpit' ? window.gpwsCockpitVolumeBoost : window.gpwsVolumeBoost));
            if (!(_gb > 0)) _gb = 1;
            if (window.willTheDoorFallOff && (_au === window.a2500 || _au === window.a1000 || _au === window.a500)) _gb += (Number(window.gpwsBoeingBigThreeExtra) || 0);
            var _norm = 1;
            if (!_isExempt && !_isR5) {
                geRequestClipNorm(_au); _norm = geClipNorm(_au);
                var _trim = Number(window.gpwsCalloutTrim); if (!(_trim > 0)) _trim = 1;
                var _ct = 1, _ctMap = window.gpwsClipTrim;
                if (_ctMap) { for (var _ck in _ctMap) { if (window[_ck] === _au && _ctMap[_ck] > 0) { _ct = Number(_ctMap[_ck]); break; } } }
                _gb *= _norm * _trim * _ct;
                if (window.willTheDoorFallOff && _au === window.a2000) _gb *= (Number(window.gpwsBoeing2000Mul) || 1);
                if (viewType === 'cockpit') {
                    var _bl = window.gpwsCockpitBoostClips || [];
                    for (var _bi = 0; _bi < _bl.length; _bi++) {
                        if (window[_bl[_bi]] === _au) { var _bt = Number(window.gpwsBigThreeCockpitBoost); if (_bt > 0) _gb *= _bt; break; }
                    }
                }
            }
            _au._gemodNormApplied = _norm;
            if (_isExempt) _gb = 1;
            var _gWired = false;
            try { _gWired = !!(_gpwsFxWired && _gpwsFxWired.has(audios[idx]) && audios[idx]._gemodGainNode); } catch (e) {}
            audios[idx]._gemodGain = _gb;
            if (_gWired) audios[idx]._gemodGainNode.gain.value = _gb;
            var _fb = _gWired ? 1 : _gb;
            if (audios[idx] === window.v1CalloutAirbus) {
                audios[idx].volume = Math.min(1, vol * 1.15 * 1.10 * _fb);
            } else if (audios[idx] === window.v1Callout) {
                audios[idx].volume = Math.min(1, vol * 1.15 * _fb);
            } else {
                audios[idx].volume = Math.min(1, vol * _fb);
            }
        }
        geSpatialTick();
    }
    window._GE_aglDiag = function () { try { console.table([window._geAglDbg || {}]); } catch (e) {} return window._geAglDbg; };
    window._GE_aglResetBias = function () {
        try {
            var del = [];
            for (var k = 0; k < localStorage.length; k++) { var key = localStorage.key(k); if (key && key.indexOf('GEMOD_aglBias_') === 0) del.push(key); }
            del.forEach(function (key) { localStorage.removeItem(key); });
            window._geAglAcId = undefined;
        } catch (e) {}
    };
    window.a2500 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/2500.wav'));
    window.a2000 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/2000.wav'));
    window.a1000 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/1000.wav'));
    window.a500 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/500.wav'));
    window.a400 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/400.wav'));
    window.a300 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/300.wav'));
    window.a200 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/200.wav'));
    window.a100 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/100.wav'));
    window.a50 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/50.wav'));
    window.a40 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/40.wav'));
    window.a30 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/30.wav'));
    window.a20 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/20.wav'));
    window.a10 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/10.wav'));
    window.aRetard = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/retard.wav'));
    window.a5 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/5.wav'));
    window.stall = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/stall.wav'));
    window.glideSlope = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/glideslope.wav'));
    window.tooLowFlaps = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/too-low_flaps.wav'));
    window.tooLowGear = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/too-low_gear.wav'));
    window.apDisconnect = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/ap-disconnect.wav'));
    window.minimumBaro = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/minimum.wav'));
    window.dontSink = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/dont-sink.wav'));
    window.masterA = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/masterAlarm.wav'));
    window.bankAngle = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bank-angle.wav'));
    window.overspeed = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/overspeed.wav'));
    smoothAlarmLoop(window.masterA, 'https://tylerbmusic.github.io/GPWS-files_geofs/masterAlarm.wav', 0.12);
    smoothAlarmLoop(window.bankAngle, 'https://tylerbmusic.github.io/GPWS-files_geofs/bank-angle.wav', 0.12);
    smoothAlarmLoop(window.overspeed, 'https://tylerbmusic.github.io/GPWS-files_geofs/overspeed.wav', 0.12);
    window.v1Callout = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/11_V1.wav'));
    window.v1CalloutAirbus = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Sound-Pack-Ultimate-/main/Airbus%20V1.wav'));
    (function _GE_installA330xGpwsGuard(){
        try {
            (window._GE_GPWS_AUDIO_VARS || []).forEach(function(n){
                if (n === 'v1Callout' || n === 'v1CalloutAirbus') return;
                var a = window[n];
                if (!a || a._GE_a330xGuard) return;
                var origPlay = a.play;
                a.play = function(){
                    try { if (window._GE_hybridActive && window._GE_hybridActive()) return Promise.resolve(); } catch(e){}
                    return origPlay.apply(this, arguments);
                };
                a._GE_a330xGuard = true;
            });
            var wasHy = false;
            setInterval(function(){
                try {
                    var hy = !!(window._GE_hybridActive && window._GE_hybridActive());
                    if (hy && !wasHy && typeof window._GE_forceStopGpwsAudio === 'function') window._GE_forceStopGpwsAudio(true);
                    wasHy = hy;
                } catch(e){}
            }, 250);
        } catch(e){}
    })();
    window._GE_AIRBUS_V1_IDS = [
        '5847','2871','2865','242','4646','33',
        '5156','2879','3534','3011','5086','2870',
        '244','2856','6012','6098',
        '4631',
        '6006','2153','5998',
        '24','2973','239',
        '10'
    ];
    window._GE_getV1CalloutAudio = window._GE_getV1CalloutAudio || function(){
        try {
            var id = String((window.geofs && window.geofs.aircraft && window.geofs.aircraft.instance && window.geofs.aircraft.instance.id) ?? '');
            if (id && window._GE_AIRBUS_V1_IDS.indexOf(id) !== -1) {
                return window.v1CalloutAirbus;
            }
        } catch(e){}
        return window.v1Callout;
    };
    window.justPaused = false;
    window.masterA.loop = true;
    window.bankAngle.loop = true;
    window.overspeed.loop = true;
    window.iminimums = false;
    window.iv1 = false;
    window.i2500 = false;
    window.i2000 = false;
    window.i1000 = false;
    window.i500 = false;
    window.i400 = false;
    window.i300 = false;
    window.i200 = false;
    window.i100 = false;
    window.i50 = false;
    window.i40 = false;
    window.i30 = false;
    window.i20 = false;
    window.i10 = false;
    window.i7 = false;
    window.i5 = false;
    window.gpwsRefreshRate = 100;
    window.willTheDoorFallOff = false;
    window.didAWheelFall = false;
    function isInRange(i, a, vs) {
        if (i >= 100) {
            if ((i <= a+10) && (i >= a-10)) {
                return true;
            }
        } else if (i >= 10) {
            if ((i < a+4) && (i > a-4)) {
                return true;
            }
        } else {
            if (i <= a+1 && i >= a-1) {
                return true;
            }
        }
        return false;
    }
    window.wasAPOn = false;
    var flightDataElement = document.getElementById('flightDataDisplay1');
    if (!flightDataElement) {
        var bottomDiv = document.getElementsByClassName('geofs-ui-bottom')[0];
        flightDataElement = document.createElement('div');
        flightDataElement.id = 'flightDataDisplay1';
        flightDataElement.classList = 'mdl-button';
        bottomDiv.appendChild(flightDataElement);
    }
    flightDataElement.innerHTML = `
                <input style="background: 0 0; border: none; border-radius: 2px; color: #000; display: inline-block; padding: 0 8px;" placeholder="Minimums (Baro)" id="minimums">
            `;
    function updateGPWS() {
        if (typeof geofs.animation.values != 'undefined' && !geofs.isPaused()) {
            if (window.justPaused) {
                window.justPaused = false;
            }
            window.willTheDoorFallOff = geofs.aircraft.instance.aircraftRecord.name.includes("Boeing");
            if (window.willTheDoorFallOff && !window.didAWheelFall) {
                window.a2500 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/27_2500.wav'));
                window.a2000 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/b2000.wav'));
                window.a1000 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/22_1000.wav'));
                window.a500 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/26_500.wav'));
                window.a400 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/25_400.wav'));
                window.a300 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/5_300.wav'));
                window.a200 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/14_200.wav'));
                window.a100 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/18_100.wav'));
                window.a50 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/13_50.wav'));
                window.a40 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/24_40.wav'));
                window.a30 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/4_30.wav'));
                window.a20 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/17_20.wav'));
                window.a10 = geTagAudio(geNewAudio('https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-B787-Family-Sound-Pack/main/2_10.wav'));
                window.a5 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/b5.wav'));
                window.stall = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bstall.wav'));
                window.glideSlope = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bglideslope.wav'));
                window.tooLowFlaps = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/btoo-low_flaps.wav'));
                window.tooLowGear = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/btoo-low_gear.wav'));
                window.apDisconnect = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bap-disconnect.wav'));
                window.minimumBaro = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bminimums.wav'));
                window.dontSink = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bdont-sink.wav'));
                window.masterA = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bmasterAlarm.wav'));
                window.bankAngle = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bbank-angle.wav'));
                window.overspeed = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/boverspeed.wav'));
                smoothAlarmLoop(window.masterA, 'https://tylerbmusic.github.io/GPWS-files_geofs/bmasterAlarm.wav', 0.12);
                smoothAlarmLoop(window.bankAngle, 'https://tylerbmusic.github.io/GPWS-files_geofs/bbank-angle.wav', 0.12);
                smoothAlarmLoop(window.overspeed, 'https://tylerbmusic.github.io/GPWS-files_geofs/boverspeed.wav', 0.12);
                window.masterA.loop = true;
                window.bankAngle.loop = true;
                window.overspeed.loop = true;
            } else if (!window.willTheDoorFallOff && window.didAWheelFall) {
                window.a2500 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/2500.wav'));
                window.a2000 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/2000.wav'));
                window.a1000 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/1000.wav'));
                window.a500 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/500.wav'));
                window.a400 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/400.wav'));
                window.a300 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/300.wav'));
                window.a200 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/200.wav'));
                window.a100 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/100.wav'));
                window.a50 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/50.wav'));
                window.a40 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/40.wav'));
                window.a30 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/30.wav'));
                window.a20 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/20.wav'));
                window.a10 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/10.wav'));
                window.a5 = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/5.wav'));
                window.stall = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/stall.wav'));
                window.glideSlope = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/glideslope.wav'));
                window.tooLowFlaps = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/too-low_flaps.wav'));
                window.tooLowGear = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/too-low_gear.wav'));
                window.apDisconnect = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/ap-disconnect.wav'));
                window.minimumBaro = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/minimum.wav'));
                window.dontSink = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/dont-sink.wav'));
                window.masterA = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/masterAlarm.wav'));
                window.bankAngle = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/bank-angle.wav'));
                window.overspeed = geTagAudio(geNewAudio('https://tylerbmusic.github.io/GPWS-files_geofs/overspeed.wav'));
                smoothAlarmLoop(window.masterA, 'https://tylerbmusic.github.io/GPWS-files_geofs/masterAlarm.wav', 0.12);
                smoothAlarmLoop(window.bankAngle, 'https://tylerbmusic.github.io/GPWS-files_geofs/bank-angle.wav', 0.12);
                smoothAlarmLoop(window.overspeed, 'https://tylerbmusic.github.io/GPWS-files_geofs/overspeed.wav', 0.12);
                window.masterA.loop = true;
                window.bankAngle.loop = true;
                window.overspeed.loop = true;
            }
            applyGPWSCalloutVolume();
            var minimum = ((document.getElementById("minimums") !== null) && document.getElementById("minimums").value !== undefined) ? Number(document.getElementById("minimums").value) : undefined;
            var v1Target = ((document.getElementById("v1speed") !== null) && document.getElementById("v1speed").value !== "") ? Number(document.getElementById("v1speed").value) : undefined;
            var groundElevFt;
            try {
                var _geGroundHit = geofs.getGroundAltitude(geofs.aircraft.instance.llaLocation[0], geofs.aircraft.instance.llaLocation[1]);
                var _geGroundAltM = (_geGroundHit && _geGroundHit.location) ? _geGroundHit.location[2] : undefined;
                groundElevFt = (_geGroundAltM !== undefined && !Number.isNaN(_geGroundAltM)) ? (_geGroundAltM * 3.2808399) : undefined;
            } catch (_geGroundErr) {
                groundElevFt = undefined;
            }
            if (groundElevFt === undefined) {
                var rawGroundElevFt = geofs.animation.values.groundElevationFeet;
                if (rawGroundElevFt === undefined || rawGroundElevFt === null || Number.isNaN(rawGroundElevFt)) {
                    groundElevFt = window._geLastGoodGroundElevFt;
                } else if (window._geLastGoodGroundElevFt === undefined) {
                    groundElevFt = rawGroundElevFt;
                } else {
                    var _geElevJumpFt = rawGroundElevFt - window._geLastGoodGroundElevFt;
                    var _geMaxStepFt = 75;
                    groundElevFt = (Math.abs(_geElevJumpFt) > _geMaxStepFt)
                        ? window._geLastGoodGroundElevFt + Math.sign(_geElevJumpFt) * _geMaxStepFt
                        : rawGroundElevFt;
                }
            }
            if (groundElevFt !== undefined && !Number.isNaN(groundElevFt)) window._geLastGoodGroundElevFt = groundElevFt;
            var _geHagl = geofs.animation.values.haglFeet;
            var _geAglSrc = (typeof _geHagl === 'number' && isFinite(_geHagl)) ? 'hagl' : 'legacy';
            if (window.gpwsAglDefaultBiasFt === undefined) window.gpwsAglDefaultBiasFt = 15;
            var _geAcId = '';
            try { _geAcId = String((geofs.aircraft.instance && geofs.aircraft.instance.id) ?? ''); } catch (_geIdErr) {}
            if (window._geAglSrc !== _geAglSrc || window._geAglAcId !== _geAcId) {
                window._geAglSrc = _geAglSrc; window._geAglAcId = _geAcId;
                window._geAglLearned = false; window._geAglStoredVal = undefined;
                var _geStoredBias = NaN;
                try { _geStoredBias = parseFloat(localStorage.getItem('GEMOD_aglBias_' + _geAglSrc + '_' + _geAcId)); } catch (_geLsErr) {}
                if (isFinite(_geStoredBias) && _geStoredBias > -40 && _geStoredBias < 40) {
                    window._geAglGroundBiasFt = _geStoredBias; window._geAglLearned = true; window._geAglStoredVal = _geStoredBias;
                } else {
                    window._geAglGroundBiasFt = (_geAglSrc === 'hagl') ? (Number(window.gpwsAglDefaultBiasFt) || 0) : 0;
                }
            }
            var rawAgl = (_geAglSrc === 'hagl') ? _geHagl : ((geofs.animation.values.altitude !== undefined && groundElevFt !== undefined) ? ((geofs.animation.values.altitude - groundElevFt) + (geofs.aircraft.instance.collisionPoints[geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]*3.2808399)) : undefined);
            if (rawAgl !== undefined && geofs.aircraft.instance.groundContact) {
                var _gePitchNow = geofs.animation.values.pitch, _geGsNow = geofs.animation.values.groundSpeedKnt, _geVsNow = geofs.animation.values.verticalSpeed;
                var _geCleanGround = (typeof _gePitchNow !== 'number' || Math.abs(_gePitchNow) < 1.5) &&
                                     (typeof _geGsNow !== 'number' || _geGsNow < 50) &&
                                     (typeof _geVsNow !== 'number' || Math.abs(_geVsNow) < 150);
                if (_geCleanGround) {
                    if (!window._geAglLearned) {
                        window._geAglGroundBiasFt = Math.max(-40, Math.min(40, rawAgl));
                        window._geAglLearned = true;
                    } else {
                        var _geBiasErr = rawAgl - window._geAglGroundBiasFt;
                        var _geBiasStep = Math.max(-2, Math.min(2, _geBiasErr * 0.1));
                        window._geAglGroundBiasFt = Math.max(-40, Math.min(40, window._geAglGroundBiasFt + _geBiasStep));
                    }
                    if (Math.abs(rawAgl - window._geAglGroundBiasFt) < 0.5) {
                        var _geSave = Math.round(window._geAglGroundBiasFt * 2) / 2;
                        if (_geSave !== window._geAglStoredVal) {
                            window._geAglStoredVal = _geSave;
                            try { localStorage.setItem('GEMOD_aglBias_' + _geAglSrc + '_' + _geAcId, String(_geSave)); } catch (_geLsErr2) {}
                        }
                    }
                }
            }
            var agl = (rawAgl !== undefined) ? Math.round(rawAgl - (window._geAglGroundBiasFt || 0)) : 'N/A';
            window._geAglDbg = { aircraft: _geAcId, source: _geAglSrc, rawAglFt: rawAgl, biasFt: window._geAglGroundBiasFt, learned: !!window._geAglLearned, agl: agl, pitch: geofs.animation.values.pitch, groundContact: !!geofs.aircraft.instance.groundContact };
            var verticalSpeed = geofs.animation.values.verticalSpeed !== undefined ? Math.round(geofs.animation.values.verticalSpeed) : 'N/A';
            var glideslope;
            if (geofs.animation.getValue("NAV1Direction") && (geofs.animation.getValue("NAV1Distance") !== geofs.runways.getNearestRunway([geofs.nav.units.NAV1.navaid.lat,geofs.nav.units.NAV1.navaid.lon,0]).lengthMeters*0.185)) {
                glideslope = (geofs.animation.getValue("NAV1Direction") === "to") ? Number((Math.atan(((geofs.animation.values.altitude/3.2808399+(geofs.aircraft.instance.collisionPoints[geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]+0.1))-geofs.nav.units.NAV1.navaid.elevation) / (geofs.animation.getValue("NAV1Distance")+geofs.runways.getNearestRunway([geofs.nav.units.NAV1.navaid.lat,geofs.nav.units.NAV1.navaid.lon,0]).lengthMeters*0.185))*RAD_TO_DEGREES).toFixed(1)) : Number((Math.atan(((geofs.animation.values.altitude/3.2808399+(geofs.aircraft.instance.collisionPoints[geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]+0.1))-geofs.nav.units.NAV1.navaid.elevation) / Math.abs(geofs.animation.getValue("NAV1Distance")-geofs.runways.getNearestRunway([geofs.nav.units.NAV1.navaid.lat,geofs.nav.units.NAV1.navaid.lon,0]).lengthMeters*0.185))*RAD_TO_DEGREES).toFixed(1));
            } else {
                glideslope = undefined;
            }
            if (window.soundsOn) {
                if (((geofs.aircraft.instance.stalling && !geofs.aircraft.instance.groundContact) || (geofs.nav.units.NAV1.navaid !== null && (agl > 100 && (glideslope < (geofs.nav.units.NAV1.navaid.slope - 1.5) || (glideslope > geofs.nav.units.NAV1.navaid.slope + 2)))) || (!geofs.aircraft.instance.groundContact && agl < 300 && (geofs.aircraft.instance.definition.gearTravelTime !== undefined) && (geofs.animation.values.gearPosition >= 0.5)) || (!geofs.aircraft.instance.groundContact && agl < 500 && (geofs.animation.values.flapsSteps !== undefined) && (geofs.animation.values.flapsPosition == 0) && window.tooLowGear.paused) || (!geofs.aircraft.instance.groundContact && agl < 300 && geofs.animation.values.throttle > 0.95 && verticalSpeed <= 0) || (Math.abs(geofs.aircraft.instance.animationValue.aroll) > 45)) && window.masterA.paused) {
                    window.masterA.play();
                } else if (!((geofs.aircraft.instance.stalling && !geofs.aircraft.instance.groundContact) || (geofs.nav.units.NAV1.navaid !== null && (agl > 100 && (glideslope < (geofs.nav.units.NAV1.navaid.slope - 1.5) || (glideslope > geofs.nav.units.NAV1.navaid.slope + 2)))) || (!geofs.aircraft.instance.groundContact && agl < 300 && (geofs.aircraft.instance.definition.gearTravelTime !== undefined) && (geofs.animation.values.gearPosition >= 0.5)) || (!geofs.aircraft.instance.groundContact && agl < 500 && (geofs.animation.values.flapsSteps !== undefined) && (geofs.animation.values.flapsPosition == 0) && window.tooLowGear.paused) || (!geofs.aircraft.instance.groundContact && agl < 300 && geofs.animation.values.throttle > 0.95 && verticalSpeed <= 0) || (Math.abs(geofs.aircraft.instance.animationValue.aroll) > 45)) && !window.masterA.paused) {
                    window.masterA.pause();
                }
                if (Math.abs(geofs.aircraft.instance.animationValue.aroll) > 45 && window.bankAngle.paused) {
                    window.bankAngle.play();
                } else if (!(Math.abs(geofs.aircraft.instance.animationValue.aroll) > 45) && !window.bankAngle.paused) {
                    window.bankAngle.pause();
                }
                var _geOverspeedLimit = (typeof geofs.animation.values.VNO === 'number' && geofs.animation.values.VNO > 0) ? geofs.animation.values.VNO : 350;
                if (geofs.animation.values.kias > _geOverspeedLimit && window.overspeed.paused) {
                    window.overspeed.play();
                } else if (!window.overspeed.paused && geofs.animation.values.kias <= _geOverspeedLimit) {
                    window.overspeed.pause();
                }
                if (geofs.aircraft.instance.stalling && !geofs.aircraft.instance.groundContact && window.stall.paused) {
                    window.stall.play();
                } else if (!window.stall.paused && !geofs.aircraft.instance.stalling) {
                    window.stall.pause();
                }
                if (geofs.nav.units.NAV1.navaid !== null && (agl > 100 && (glideslope < (geofs.nav.units.NAV1.navaid.slope - 1.5) || (glideslope > geofs.nav.units.NAV1.navaid.slope + 2)) && window.glideSlope.paused)) {
                    window.glideSlope.play();
                }
                if (!geofs.aircraft.instance.groundContact && agl < 300 && (geofs.aircraft.instance.definition.gearTravelTime !== undefined) && (geofs.animation.values.gearPosition >= 0.5) && window.tooLowGear.paused) {
                    window.tooLowGear.play();
                }
                if (!geofs.aircraft.instance.groundContact && agl < 500 && (geofs.animation.values.flapsSteps !== undefined) && (geofs.animation.values.flapsPosition == 0) && window.tooLowGear.paused && window.tooLowFlaps.paused) {
                    window.tooLowFlaps.play();
                }
                if (!geofs.autopilot.on && window.wasAPOn) {
                    window.apDisconnect.play();
                }
                if (!geInCockpitView()) {
                    try {
                        [window.v1Callout, window.v1CalloutAirbus].forEach(function (_geV1A) {
                            if (_geV1A && !_geV1A.paused) { _geV1A.pause(); _geV1A.currentTime = 0; }
                        });
                    } catch (_geV1CutErr) {}
                }
                if (v1Target !== undefined && !isNaN(v1Target) && v1Target > 0) {
                    var _geKiasNow = geofs.animation.values.kias;
                    var _geNowTsV1 = performance.now();
                    var _geHasFlapsOut = (typeof geofs.animation.values.flapsPosition === 'number') && (geofs.animation.values.flapsPosition > 0.01);
                    var _geV1Accel = 0;
                    if (typeof window._geLastKiasForV1Accel === 'number' && typeof window._geLastTimeForV1Accel === 'number') {
                        var _geDtV1 = (_geNowTsV1 - window._geLastTimeForV1Accel) / 1000;
                        if (_geDtV1 > 0 && typeof _geKiasNow === 'number') {
                            _geV1Accel = (_geKiasNow - window._geLastKiasForV1Accel) / _geDtV1;
                        }
                    }
                    window._geLastKiasForV1Accel = _geKiasNow;
                    window._geLastTimeForV1Accel = _geNowTsV1;
                    var V1_MIN_ACCEL_KTS_PER_SEC = 0.15;
                                        if (geofs.aircraft.instance.groundContact &&
                        typeof _geKiasNow === 'number' && _geKiasNow >= v1Target && _geHasFlapsOut &&
                        _geV1Accel >= V1_MIN_ACCEL_KTS_PER_SEC && !window.iv1 &&
                        performance.now() >= (window._geV1LockoutUntil || 0)) {
                        if (geInCockpitView()) {
                            var _geV1AudioToPlay = window._GE_getV1CalloutAudio();
                            var _geV1AudioOther = (_geV1AudioToPlay === window.v1Callout) ? window.v1CalloutAirbus : window.v1Callout;
                            try { if (_geV1AudioOther && !_geV1AudioOther.paused) { _geV1AudioOther.pause(); _geV1AudioOther.currentTime = 0; } } catch(e){}
                            try { geSpatialTick(); applyGPWSCalloutVolume(); } catch(e){}
                            _geV1AudioToPlay.play();
                        }
                        window.iv1 = true;
                        window._geV1LockoutUntil = performance.now() + 500;
                    }
                    if (!geofs.aircraft.instance.groundContact || (typeof _geKiasNow === 'number' && _geKiasNow < v1Target - 5)) {
                        window.iv1 = false;
                        window._geV1LockoutUntil = 0;
                    }
                }
                if (geofs.aircraft.instance.groundContact) {
                    if (window.i2500 || window.i2000 || window.i1000 || window.i500 || window.i400 ||
                        window.i300 || window.i200 || window.i100 || window.i50 || window.i40 ||
                        window.i30 || window.i20 || window.i10 || window.i7 || window.i5 || window.iminimums) {
                        window._GE_forceStopGpwsAudio(true);
                    }
                    window.i2500 = window.i2000 = window.i1000 = window.i500 = window.i400 =
                    window.i300 = window.i200 = window.i100 = window.i50 = window.i40 =
                    window.i30 = window.i20 = window.i10 = window.i7 = window.i5 = window.iminimums = false;
                    window.gpwsRefreshRate = 100;
                } else if (verticalSpeed <= 0) {
                    if (!geofs.aircraft.instance.groundContact && agl < 300 && geofs.animation.values.throttle > 0.95 && window.dontSink.paused) {
                        window.dontSink.play();
                    }
                    if ((minimum !== undefined) && (geofs.animation.values.altitude+2 > minimum && minimum > geofs.animation.values.altitude-2) && !window.iminimums) {
                        window.minimumBaro.play();
                        window.iminimums = true;
                    }
                    if (isInRange(2500, agl) && !window.i2500) {
                        window.a2500.play();
                        window.i2500 = true;
                    }
                    if (isInRange(2000, agl) && !window.i2000) {
                        window.a2000.play();
                        window.i2000 = true;
                    }
                    if (isInRange(1000, agl) && !window.i1000) {
                        window.a1000.play();
                        window.i1000 = true;
                    }
                    if (isInRange(500, agl) && !window.i500) {
                        window.a500.play();
                        window.i500 = true;
                    }
                    if (isInRange(400, agl) && !window.i400) {
                        window.a400.play();
                        window.i400 = true;
                    }
                    if (isInRange(300, agl) && !window.i300) {
                        window.a300.play();
                        window.i300 = true;
                    }
                    if (isInRange(200, agl) && !window.i200) {
                        window.a200.play();
                        window.i200 = true;
                    }
                    if (isInRange(100, agl) && !window.i100) {
                        window.a100.play();
                        window.i100 = true;
                    }
                    if (isInRange(50, agl) && !window.i50) {
                        window.a50.play();
                        window.i50 = true;
                    }
                    if (isInRange(40, agl) && !window.i40) {
                        window.a40.play();
                        window.i40 = true;
                    }
                    if (isInRange(30, agl) && !window.i30) {
                        window.a30.play();
                        window.i30 = true;
                    }
                    if (isInRange(20, agl) && !window.i20) {
                        window.a20.play();
                        window.i20 = true;
                    }
                    if (isInRange(10, agl) && !window.i10) {
                        window.a10.play();
                        window.i10 = true;
                    }
                    if (!window.willTheDoorFallOff && !geofs.aircraft.instance.groundContact && ((agl+(geofs.animation.values.verticalSpeed/60)*2) <= 1.0) && !window.i7) {
                        window.aRetard.play();
                        window.i7 = true;
                    }
                    if (isInRange(5, agl) && !window.i5) {
                        window.a5.play();
                        window.i5 = true;
                    }
                    window.gpwsRefreshRate = 30;
                } else if (verticalSpeed > 0) {
                    if (window.iminimums) {
                        window.iminimums = false;
                    }
                    if (window.i2500) {
                        window.i2500 = false;
                    }
                    if (window.i2000) {
                        window.i2000 = false;
                    }
                    if (window.i1000) {
                        window.i1000 = false;
                    }
                    if (window.i500) {
                        window.i500 = false;
                    }
                    if (window.i400) {
                        window.i400 = false;
                    }
                    if (window.i300) {
                        window.i300 = false;
                    }
                    if (window.i200) {
                        window.i200 = false;
                    }
                    if (window.i100) {
                        window.i100 = false;
                    }
                    if (window.i50) {
                        window.i50 = false;
                    }
                    if (window.i40) {
                        window.i40 = false;
                    }
                    if (window.i30) {
                        window.i30 = false;
                    }
                    if (window.i20) {
                        window.i20 = false;
                    }
                    if (window.i10) {
                        window.i10 = false;
                    }
                    if (window.i7) {
                        window.i7 = false;
                    }
                    if (window.i5) {
                        window.i5 = false;
                    }
                    window.gpwsRefreshRate = 100;
                }
            }
        } else if (geofs.isPaused() && !window.justPaused) {
            window.a2500.pause();
            window.a2000.pause();
            window.a1000.pause();
            window.a500.pause();
            window.a400.pause();
            window.a300.pause();
            window.a200.pause();
            window.a100.pause();
            window.a50.pause();
            window.a40.pause();
            window.a30.pause();
            window.a20.pause();
            window.a10.pause();
            window.aRetard.pause();
            window.a5.pause();
            window.stall.pause();
            window.glideSlope.pause();
            window.tooLowFlaps.pause();
            window.tooLowGear.pause();
            window.apDisconnect.pause();
            window.minimumBaro.pause();
            window.dontSink.pause();
            window.masterA.pause();
            window.bankAngle.pause();
            window.overspeed.pause();
            window.v1Callout.pause();
            window.v1CalloutAirbus.pause();
            window.justPaused = true;
        }
        window.wasAPOn = geofs.autopilot.on;
        window.didAWheelFall = window.willTheDoorFallOff;
    }
    (function scheduleGPWS(){
        try {
            updateGPWS();
        } catch (_geGpwsTickErr) {
            if (!window._geGpwsErrLogged) { window._geGpwsErrLogged = true; console.warn('[GEMOD GPWS] tick error (loop kept alive)', _geGpwsTickErr); }
        }
        window._geGpwsTimer = setTimeout(scheduleGPWS, window.gpwsRefreshRate);
    })();
    (function () {
        var BASE = 'https://raw.githubusercontent.com/ChristianPilotAlex003/GEMOD-RAAS-Sounds/main/';
        var FILES = {
            '0': '0RAAS.wav', '1': '1RAAS.wav', '2': '2RAAS.wav', '3': '3RAAS.wav', '4': '4RAAS.wav',
            '5': '5RAAS.wav', '6': '6RAAS.wav', '7': '7RAAS.wav', '8': '8RAAS.wav', '9': '9RAAS.wav',
            approaching: 'ApproachingRAAS.wav', L: 'LeftRAAS.wav', R: 'RightRAAS.wav', C: 'CNTRRAAS.wav',
            onRunway: 'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/OnRunwayRAAS.wav'
        };
        var cfg = window.raasConfig = Object.assign({
            enabled: true,
            approachMeters: 60,
            maxTaxiKts: 35,
            minMoveKts: 1,
            headingTolDeg: 45,
            pathMarginM: 25,
            minClosingMps: 0.3,
            groundHoldMs: 3000,
            groundLossMs: 1000,
            cooldownMs: 4000,
            gapMs: 0,
            speakLeadingZero: true,
            allowHeadingFallback: true,
            headingIsTrue: true,
            magVarDeg: null,
            magVarEpochYear: 2015,
            nameHeadingTolDeg: 30,
            parallelTolDeg: 8,
            siblingRangeM: 2500,
            volumeBoost: 1.2,
            spatialAmount: 0.4,
            spatialWet: 0,
            endLockDeg: 60,
            onRunwayEnabled: true,
            onRunwayWindowMs: 8000,
            onRunwayMaxKts: 20,
            onRunwayAlignDeg: 20,
            onRunwayRearmM: 40,
            debug: false
        }, window.raasConfig || {});
        var clips = {};
        Object.keys(FILES).forEach(function (k) {
            var el = geNewAudio((/^https?:/i.test(FILES[k]) ? '' : BASE) + FILES[k]);
            el._gemodGain = cfg.volumeBoost;
            el._gemodWetSend = cfg.spatialWet;
            el._gemodSpatialAmount = function () { return cfg.spatialAmount; };
            clips[k] = geTagAudio(el);
        });
        function num(x) { x = Number(x); return isFinite(x) ? x : null; }
        function pad2(n) { return (n < 10 ? '0' : '') + n; }
        function norm360(a) { return ((a % 360) + 360) % 360; }
        function angDiff(a, b) { return ((a - b + 540) % 360) - 180; }
        function metersBetween(a, b) {
            var dLon = ((b[1] - a[1] + 540) % 360) - 180;
            var n = (b[0] - a[0]) * 111320;
            var e = dLon * 111320 * Math.cos(a[0] * Math.PI / 180);
            return Math.sqrt(n * n + e * e);
        }
        function bearing(a, b) {
            var dLon = ((b[1] - a[1] + 540) % 360) - 180;
            var n = b[0] - a[0];
            var e = dLon * Math.cos(a[0] * Math.PI / 180);
            return norm360(Math.atan2(e, n) * 180 / Math.PI);
        }
        function toLL(p) {
            if (!p) return null;
            if (Array.isArray(p) && p.length >= 2) {
                var a = num(p[0]), b = num(p[1]);
                if (a === null || b === null) return null;
                if (Math.abs(a) > 90 && Math.abs(b) <= 90) return [b, a];
                return [a, b];
            }
            if (typeof p === 'object') {
                var la = num(p.lat !== undefined ? p.lat : p.latitude);
                var lo = num(p.lon !== undefined ? p.lon : (p.lng !== undefined ? p.lng : p.longitude));
                if (la !== null && lo !== null) return [la, lo];
            }
            return null;
        }
        function offsetEN(a, b) {
            var dLon = ((b[1] - a[1] + 540) % 360) - 180;
            return { e: dLon * 111320 * Math.cos(a[0] * Math.PI / 180), n: (b[0] - a[0]) * 111320 };
        }
        var WMM = {
            g: [[0],[-29351.8,-1410.8],[-2556.6,2951.1,1649.3],[1361.0,-2404.1,1243.8,453.6],[895.0,799.5,55.7,-281.1,12.1],
                [-233.2,368.9,187.2,-138.7,-142.0,20.9],[64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7],
                [79.5,-77.0,-8.8,59.3,15.8,2.5,-11.1,14.2],[23.2,10.8,-17.5,2.0,-21.7,16.9,15.0,-16.8,0.9],
                [4.6,7.8,3.0,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9],[-1.3,-6.4,0.2,2.0,-1.0,-0.6,-0.9,1.5,0.9,-2.7,-3.9],
                [2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1.0,-0.2,2.6],[-2.0,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7]],
            h: [[0],[0,4545.4],[0,-3133.6,-815.1],[0,-56.6,237.5,-549.5],[0,278.6,-133.9,212.0,-375.6],
                [0,45.4,220.2,-122.9,43.0,106.1],[0,-18.4,16.8,48.8,-59.8,10.9,72.7],
                [0,-48.9,-14.4,-1.0,23.4,-7.4,-25.1,-2.3],[0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9],
                [0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10.0],[0,3.3,0.0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1],
                [0,0.0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3],[0,-1.3,0.7,1.0,-1.4,0.0,0.6,-0.1,0.8,0.1,-1.0,0.1,0.2]],
            gd: [[0],[12.0,9.7],[-11.6,-5.2,-8.0],[-1.3,-4.2,0.4,-15.6],[-1.6,-2.4,-6.0,5.6,-7.0],
                [0.6,1.4,0.0,0.6,2.2,0.9],[-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9],[0.0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8],
                [-0.1,0.2,0.0,0.5,-0.1,0.3,0.2,0.0,0.2],[0.0,-0.1,0.1,0.3,-0.3,0.0,0.3,-0.1,0.1,-0.1],
                [0.1,0.0,0.1,0.1,0.0,-0.3,0.0,-0.1,-0.1,0.0,0.0],[0.0,0.0,0.0,0.0,0.0,-0.1,0.0,0.0,-0.1,-0.1,-0.1,-0.1],
                [0.0,0.0,0.0,0.0,0.0,0.0,0.1,0.0,0.0,0.0,-0.1,0.0,-0.1]],
            hd: [[0],[0,-21.5],[0,-27.7,-12.1],[0,4.0,-0.3,-4.1],[0,-1.1,4.1,1.6,-4.4],[0,-0.5,2.2,0.4,1.7,1.9],
                [0,0.3,-1.6,-0.4,0.9,0.7,0.9],[0,0.6,0.5,-0.8,0.0,-1.0,0.6,-0.2],[0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2],
                [0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1],[0,0.0,0.0,-0.2,0.1,-0.1,0.1,0.0,-0.1,0.2,0.0],
                [0,0.0,0.1,0.0,0.1,0.0,0.0,0.1,0.0,0.0,0.0,0.0],[0,0.0,0.0,-0.1,0.1,0.0,0.0,0.0,0.0,0.0,0.0,0.0,-0.1]]
        };
        var FACT = [1];
        for (var fi = 1; fi <= 26; fi++) FACT[fi] = FACT[fi - 1] * fi;
        function wmmDeclination(latDeg, lonDeg, hKm, year) {
            var N = 12, a = 6378.137, f = 1 / 298.257223563, e2 = f * (2 - f), R = 6371.2, rad = Math.PI / 180;
            var lat = latDeg * rad, lon = lonDeg * rad, sl = Math.sin(lat), cl = Math.cos(lat);
            var rc = a / Math.sqrt(1 - e2 * sl * sl);
            var px = (rc + hKm) * cl, pz = (rc * (1 - e2) + hKm) * sl;
            var r = Math.sqrt(px * px + pz * pz), latc = Math.asin(pz / r);
            var th = Math.PI / 2 - latc, ct = Math.cos(th), st = Math.sin(th);
            var dt = year - 2025.0, P = [], dP = [], n, m;
            for (n = 0; n <= N; n++) { P[n] = []; dP[n] = []; }
            P[0][0] = 1; dP[0][0] = 0;
            for (n = 1; n <= N; n++) {
                for (m = 0; m <= n; m++) {
                    if (n === m) {
                        P[n][n] = (2 * n - 1) * st * P[n - 1][n - 1];
                        dP[n][n] = (2 * n - 1) * (st * dP[n - 1][n - 1] + ct * P[n - 1][n - 1]);
                    } else {
                        var p2 = (n - 2 >= m) ? P[n - 2][m] : 0, d2 = (n - 2 >= m) ? dP[n - 2][m] : 0;
                        P[n][m] = ((2 * n - 1) * ct * P[n - 1][m] - (n + m - 1) * p2) / (n - m);
                        dP[n][m] = ((2 * n - 1) * (ct * dP[n - 1][m] - st * P[n - 1][m]) - (n + m - 1) * d2) / (n - m);
                    }
                }
            }
            var X = 0, Y = 0, Z = 0, ar = R / r;
            for (n = 1; n <= N; n++) {
                var arn = Math.pow(ar, n + 2);
                for (m = 0; m <= n; m++) {
                    var S = (m === 0) ? 1 : Math.sqrt(2 * FACT[n - m] / FACT[n + m]);
                    var gg = WMM.g[n][m] + dt * WMM.gd[n][m], hh = WMM.h[n][m] + dt * WMM.hd[n][m];
                    var cm = Math.cos(m * lon), sm = Math.sin(m * lon), t = gg * cm + hh * sm;
                    X += arn * t * S * dP[n][m];
                    Z += -(n + 1) * arn * t * S * P[n][m];
                    Y += arn * m * (gg * sm - hh * cm) * S * P[n][m];
                }
            }
            Y /= st;
            var dphi = latc - lat;
            return Math.atan2(Y, X * Math.cos(dphi) - Z * Math.sin(dphi)) / rad;
        }
        function decimalYear() {
            var n = new Date(), y = n.getUTCFullYear(), t0 = Date.UTC(y, 0, 1), t1 = Date.UTC(y + 1, 0, 1);
            return y + (n.getTime() - t0) / (t1 - t0);
        }
        function varYear() { return (typeof cfg.magVarEpochYear === 'number' && isFinite(cfg.magVarEpochYear)) ? cfg.magVarEpochYear : decimalYear(); }
        var decCache = {};
        function variationAt(c) {
            if (cfg.headingIsTrue === false) return 0;
            if (typeof cfg.magVarDeg === 'number') return cfg.magVarDeg;
            var key = c[0].toFixed(1) + ',' + c[1].toFixed(1);
            if (decCache[key] === undefined) {
                try { decCache[key] = wmmDeclination(c[0], c[1], 0, varYear()); } catch (e) { decCache[key] = 0; }
                if (!isFinite(decCache[key])) decCache[key] = 0;
            }
            return decCache[key];
        }
        function numberFromHeading(trueHdg, c) {
            return pad2(Math.round(norm360(trueHdg - variationAt(c)) / 10) || 36);
        }
        function geometry(rwy) {
            var c = toLL(rwy.location), t1 = toLL(rwy.threshold1), t2 = toLL(rwy.threshold2);
            var h = num(rwy.heading);
            if (h === null && num(rwy.headingRad) !== null) h = rwy.headingRad * 180 / Math.PI;
            var len = num(rwy.lengthMeters);
            if (len === null && num(rwy.lengthFeet) !== null) len = rwy.lengthFeet * 0.3048;
            var wid = num(rwy.widthMeters);
            if (wid === null && num(rwy.widthFeet) !== null) wid = rwy.widthFeet * 0.3048;
            if (t1 && t2) {
                var mid = [(t1[0] + t2[0]) / 2, (t1[1] + t2[1]) / 2];
                if (len === null) len = metersBetween(t1, t2);
                if (!c || metersBetween(c, mid) > 0.25 * len) c = mid;
                if (h === null) h = bearing(t1, t2);
            }
            if (!c || h === null || len === null) return null;
            return { c: c, h: norm360(h), len: len, wid: wid || 45 };
        }
        function parseDesignators(rwy, g) {
            var cands = [];
            if (typeof rwy.id === 'string') cands.push(rwy.id);
            Object.keys(rwy).forEach(function (k) {
                if (k !== 'id' && typeof rwy[k] === 'string') cands.push(rwy[k]);
            });
            var re = /(\d{1,2})\s*([LRC])?\s*[^0-9A-Za-z]{0,3}\s*(\d{1,2})\s*([LRC])?/gi;
            var hMag = g ? norm360(g.h - variationAt(g.c)) : 0;
            for (var i = 0; i < cands.length; i++) {
                var m;
                re.lastIndex = 0;
                while ((m = re.exec(cands[i]))) {
                    var n1 = parseInt(m[1], 10), n2 = parseInt(m[3], 10);
                    if (n1 >= 1 && n1 <= 36 && n2 >= 1 && n2 <= 36 && Math.abs(n1 - n2) === 18) {
                        var okHeading = !g || Math.min(
                            Math.abs(angDiff(g.h, n1 * 10)), Math.abs(angDiff(g.h, n2 * 10)),
                            Math.abs(angDiff(hMag, n1 * 10)), Math.abs(angDiff(hMag, n2 * 10))
                        ) <= cfg.nameHeadingTolDeg;
                        if (okHeading) {
                            return {
                                a: { n: n1, num: pad2(n1), suf: (m[2] || '').toUpperCase() },
                                b: { n: n2, num: pad2(n2), suf: (m[4] || '').toUpperCase() }
                            };
                        }
                    }
                    re.lastIndex = m.index + 1;
                }
            }
            return null;
        }
        var AIRPORT_RUNWAYS = {
            KLAX: [
                { hdg: 250, order: ['25L', '25R', '24L', '24R'] },
                { hdg: 70,  order: ['6L', '6R', '7L', '7R'] }
            ]
        };
        function icaoOf(rwy) {
            var v = rwy && rwy.icao;
            if (typeof v === 'string' && v) return v.toUpperCase();
            if (rwy) {
                var keys = Object.keys(rwy);
                for (var i = 0; i < keys.length; i++) {
                    var x = rwy[keys[i]];
                    if (typeof x === 'string' && AIRPORT_RUNWAYS[x.toUpperCase()]) return x.toUpperCase();
                }
            }
            return '';
        }
        function groupInfo(rwy, g, target, all) {
            var T = target * Math.PI / 180, grp = [{ lat: 0, hdg: target, self: true }];
            (all || []).forEach(function (o) {
                if (o === rwy) return;
                var go = geometry(o);
                if (!go) return;
                if (o.icao && rwy.icao && o.icao !== rwy.icao) return;
                var oh = Math.abs(angDiff(go.h, target)) <= 90 ? go.h : norm360(go.h + 180);
                if (Math.abs(angDiff(oh, target)) > cfg.parallelTolDeg) return;
                var d = offsetEN(g.c, go.c);
                var lat = d.e * Math.cos(T) - d.n * Math.sin(T);
                if (Math.abs(lat) > cfg.siblingRangeM) return;
                if (Math.abs(lat) < 40) return;
                grp.push({ lat: lat, hdg: oh, self: false });
            });
            var sum = 0;
            grp.forEach(function (x) { sum += angDiff(x.hdg, target); });
            var info = { size: grp.length, suffix: '', meanHeading: norm360(target + sum / grp.length) };
            if (grp.length === 2 || grp.length === 3) {
                grp.sort(function (x, y) { return x.lat - y.lat; });
                var idx = 0;
                grp.forEach(function (x, i) { if (x.self) idx = i; });
                info.suffix = grp.length === 2 ? (idx === 0 ? 'L' : 'R') : ['L', 'C', 'R'][idx];
            }
            var tbl = AIRPORT_RUNWAYS[icaoOf(rwy)];
            if (tbl) {
                var magT = norm360(target - variationAt(g.c)), ent = null;
                tbl.forEach(function (e) { if (Math.abs(angDiff(e.hdg, magT)) <= 25) ent = e; });
                if (ent) {
                    info.table = true;
                    info.suffix = '';
                    if (ent.order.length === grp.length) {
                        grp.sort(function (x, y) { return x.lat - y.lat; });
                        var si = 0;
                        grp.forEach(function (x, i) { if (x.self) si = i; });
                        var dm = /^(\d{1,2})([LRC]?)$/i.exec(ent.order[si]);
                        if (dm) info.override = { num: pad2(parseInt(dm[1], 10)), suf: dm[2].toUpperCase() };
                    }
                }
            }
            return info;
        }
        function pathHitsRunway(along, cross, g, track, marginM, rangeM) {
            var d = (track - g.h) * Math.PI / 180;
            var dx = Math.cos(d), dy = Math.sin(d);
            var hx = g.len / 2 + marginM, hy = g.wid / 2 + marginM;
            var t0 = 0, t1 = rangeM;
            var axes = [[along, dx, hx], [cross, dy, hy]];
            for (var i = 0; i < 2; i++) {
                var p = axes[i][0], v = axes[i][1], h = axes[i][2];
                if (Math.abs(v) < 1e-9) { if (Math.abs(p) > h) return false; continue; }
                var ta = (-h - p) / v, tb = (h - p) / v;
                if (ta > tb) { var tmp = ta; ta = tb; tb = tmp; }
                t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
                if (t0 > t1) return false;
            }
            return true;
        }
        function pickEnd(g, along, track, prevT) {
            var hA = g.h, hB = norm360(g.h + 180);
            if (track !== null) {
                var c = Math.cos((track - g.h) * Math.PI / 180);
                if (Math.abs(c) >= Math.cos(cfg.endLockDeg * Math.PI / 180)) return c > 0 ? hA : hB;
                if (prevT !== null && prevT !== undefined) return prevT;
            }
            return along < 0 ? hA : hB;
        }
        var warned = {};
        function evaluate(rwy, lla, track, all, prevT) {
            var g = geometry(rwy);
            if (!g) return { ok: false, reason: 'no usable geometry (need location+heading+length, or threshold1+threshold2)' };
            var o = offsetEN(g.c, lla);
            var hr = g.h * Math.PI / 180;
            var along = o.e * Math.sin(hr) + o.n * Math.cos(hr);
            var cross = o.e * Math.cos(hr) - o.n * Math.sin(hr);
            var ca = Math.max(-g.len / 2, Math.min(g.len / 2, along));
            var cc = Math.max(-g.wid / 2, Math.min(g.wid / 2, cross));
            var dx = Math.abs(along - ca), dy = Math.abs(cross - cc);
            var dist = Math.sqrt(dx * dx + dy * dy);
            var res = { ok: false, dist: dist, along: along, cross: cross, geom: g };
            if (dist <= 0) res.on = true;
            var da = ca - along, dc = cc - cross;
            res.brg = norm360(Math.atan2(da * Math.sin(hr) + dc * Math.cos(hr), da * Math.cos(hr) - dc * Math.sin(hr)) * 180 / Math.PI);
            if (dist > cfg.approachMeters) { res.reason = 'too far (' + Math.round(dist) + ' m from the edge)'; return res; }
            res.pathHit = (track !== null) &&
                pathHitsRunway(along, cross, g, track, cfg.pathMarginM, cfg.approachMeters * 2);
            var target = pickEnd(g, along, track, prevT);
            var d = parseDesignators(rwy, g);
            var gi = null;
            if (d) {
                var end = Math.abs(angDiff(target, d.a.n * 10)) <= Math.abs(angDiff(target, d.b.n * 10)) ? d.a : d.b;
                res.num = end.num; res.suf = end.suf; res.src = 'name';
            } else if (cfg.allowHeadingFallback) {
                gi = groupInfo(rwy, g, target, all);
                res.num = numberFromHeading(gi.meanHeading, g.c);
                res.suf = ''; res.src = 'heading';
            } else {
                res.reason = 'no runway name found on the runway object';
                if (!warned[rwy.id]) {
                    warned[rwy.id] = true;
                    console.warn('[GEMOD RAAS] no runway name on this runway object (set raasConfig.allowHeadingFallback = true to derive it from the heading):', rwy);
                }
                return res;
            }
            if (!res.suf || AIRPORT_RUNWAYS[icaoOf(rwy)]) {
                gi = gi || groupInfo(rwy, g, target, all);
                if (gi.override) { res.num = gi.override.num; res.suf = gi.override.suf; res.src += '+airport-table'; }
                else if (gi.table) { res.src += '+airport-table(no match: ' + gi.size + ' parallels found)'; }
                else if (!res.suf && gi.suffix) { res.suf = gi.suffix; res.src += '+parallel'; }
            }
            res.group = gi ? gi.size : 1;
            res.variation = variationAt(g.c);
            res.target = target;
            res.ok = true;
            return res;
        }
        function candidates(lla) {
            var out = [], seen = {};
            var R = window.geofs && window.geofs.runways;
            if (!R) return out;
            function add(r, k) {
                var id = (r && r.id != null) ? r.id : k;
                if (!r || seen[id]) return;
                seen[id] = true; out.push(r);
            }
            try { if (R.nearRunways) Object.keys(R.nearRunways).forEach(function (k) { add(R.nearRunways[k], k); }); } catch (e) {}
            try { if (R.getNearestRunway) add(R.getNearestRunway(lla), 'nearest'); } catch (e) {}
            return out;
        }
        function withSiblings(all) {
            var pool = all.slice();
            try {
                var BY = window.geofs && window.geofs.runwaysByICAO;
                if (!BY) return pool;
                var icaos = {};
                all.forEach(function (r) { if (r && r.icao) icaos[r.icao] = true; });
                Object.keys(icaos).forEach(function (ic) {
                    var arr = BY[ic];
                    if (!arr) return;
                    var list = Array.isArray(arr) ? arr : Object.keys(arr).map(function (k) { return arr[k]; });
                    list.forEach(function (r) { if (r && typeof r === 'object' && pool.indexOf(r) === -1) pool.push(r); });
                });
            } catch (e) {}
            return pool;
        }
        function raasVolume() {
            var quiet = window.gpwsQuietViews.indexOf(getGEViewType()) !== -1;
            var vol = quiet ? window.gpwsQuietVolume : window.gpwsNormalVolume;
            try {
                var packActive = !!(window._GEPacks && Object.values(window._GEPacks).some(function (x) { return x === true; }));
                if (packActive) {
                    vol *= (typeof window._GE_customVolume === 'number' && !isNaN(window._GE_customVolume)) ? window._GE_customVolume : 1.0;
                }
            } catch (e) {}
            return Math.max(0, Math.min(1, vol));
        }
        function isWired(a) { try { return !!(_gpwsFxWired && _gpwsFxWired.has(a)); } catch (e) { return false; } }
        function ensureOnChain(a) {
            try {
                if (!isWired(a) && typeof window._GE_gpwsSpatialTick === 'function') window._GE_gpwsSpatialTick();
            } catch (e) {}
            return isWired(a);
        }
        var token = 0, playing = false, current = null;
        function stopSeq() {
            token++;
            playing = false;
            if (current) { try { current.pause(); } catch (e) {} current = null; }
        }
        function playSeq(keys) {
            if (!geInCockpitView()) { if (cfg.debug) console.log('[GEMOD RAAS] suppressed: not in cockpit view'); return; }
            stopSeq();
            var my = token, i = 0;
            playing = true;
            function next() {
                if (my !== token) return;
                if (!geInCockpitView()) { stopSeq(); return; }
                if (i >= keys.length) { playing = false; current = null; return; }
                var a = clips[keys[i++]];
                if (!a) { next(); return; }
                var finished = false, safety;
                function adv() {
                    if (finished) return;
                    finished = true;
                    clearTimeout(safety);
                    a.removeEventListener('ended', adv);
                    a.removeEventListener('error', adv);
                    if (cfg.gapMs > 0) setTimeout(next, cfg.gapMs); else next();
                }
                a.addEventListener('ended', adv);
                a.addEventListener('error', adv);
                safety = setTimeout(adv, 5000);
                current = a;
                try { a.currentTime = 0; } catch (e) {}
                var wired = ensureOnChain(a);
                try { if (typeof window._GE_gpwsSpatialTick === 'function') window._GE_gpwsSpatialTick(); } catch (e) {}
                if (wired && a._gemodGainNode) a._gemodGainNode.gain.value = cfg.volumeBoost;
                if (wired && a._gemodWetNode) a._gemodWetNode.gain.value = Math.max(0, Number(cfg.spatialWet) || 0);
                a.volume = Math.min(1, raasVolume() * (wired && a._gemodGainNode ? 1 : cfg.volumeBoost));
                var p = a.play();
                if (p && p.catch) p.catch(function (err) { console.warn('[GEMOD RAAS] clip blocked/failed:', keys[i - 1], err && err.message); adv(); });
            }
            next();
        }
        function say(number, suffix, onRunway) {
            var digits = pad2(parseInt(number, 10));
            if (!cfg.speakLeadingZero && digits.charAt(0) === '0') digits = digits.slice(1);
            var seq = [onRunway ? 'onRunway' : 'approaching'].concat(digits.split(''));
            var s = String(suffix || '').toUpperCase();
            if (s && clips[s]) seq.push(s);
            playSeq(seq);
        }
        var CALLOUTS = [
            'a2500', 'a2000', 'a1000', 'a500', 'a400', 'a300', 'a200', 'a100', 'a50', 'a40', 'a30', 'a20', 'a10',
            'a5', 'aRetard', 'minimumBaro', 'stall', 'glideSlope', 'tooLowFlaps', 'tooLowGear', 'apDisconnect',
            'dontSink', 'masterA', 'bankAngle', 'overspeed', 'v1Callout', 'v1CalloutAirbus'
        ];
        function otherCalloutPlaying() {
            for (var i = 0; i < CALLOUTS.length; i++) {
                var a = window[CALLOUTS[i]];
                if (a && a.paused === false && !a.ended) return true;
            }
            return false;
        }
        var hist = [];
        var groundSince = null, lastGroundT = 0;
        var announced = {}, prev = {}, endPick = {}, lastCallT = 0;
        var wasOn = {}, offSeen = {}, pendingOn = {}, announcedOn = {};
        var last = { grounded: false, armed: false, speedKts: null, track: null };
        function motion(now) {
            var ref = null;
            for (var i = hist.length - 1; i >= 0; i--) { if (now - hist[i].t >= 800) { ref = hist[i]; break; } }
            if (!ref) return { speedKts: null, track: null };
            var cur = hist[hist.length - 1];
            var dist = metersBetween([ref.lat, ref.lon], [cur.lat, cur.lon]);
            return {
                speedKts: dist / ((cur.t - ref.t) / 1000) / 0.514444,
                track: dist >= 1.0 ? bearing([ref.lat, ref.lon], [cur.lat, cur.lon]) : null
            };
        }
        function tick() {
            try {
                if (!cfg.enabled || !window.geofs || !geofs.aircraft || !geofs.aircraft.instance ||
                    !geofs.animation || !geofs.animation.values) return;
                if (geofs.isPaused() || !window.soundsOn || (window._GE_hybridActive && window._GE_hybridActive())) { if (playing) stopSeq(); return; }
                if (playing && !geInCockpitView()) stopSeq();
                var inst = geofs.aircraft.instance, now = Date.now();
                var lla = inst.llaLocation;
                if (!lla) return;
                hist.push({ t: now, lat: lla[0], lon: lla[1] });
                while (hist.length > 2 && now - hist[0].t > 3000) hist.shift();
                var mo = motion(now);
                var grounded = !!inst.groundContact;
                if (grounded) {
                    lastGroundT = now;
                    if (groundSince === null) groundSince = now;
                } else if (groundSince !== null && now - lastGroundT > cfg.groundLossMs) {
                    groundSince = null;
                }
                var armed = grounded && groundSince !== null && (now - groundSince) >= cfg.groundHoldMs;
                last = { grounded: grounded, armed: armed, speedKts: mo.speedKts, track: mo.track };
                if (!grounded && groundSince === null && playing) stopSeq();
                if (!armed) return;
                var moving = mo.speedKts !== null && mo.speedKts >= cfg.minMoveKts && mo.speedKts <= cfg.maxTaxiKts;
                var movingOn = mo.speedKts !== null && mo.speedKts >= cfg.minMoveKts && mo.speedKts <= Math.min(cfg.maxTaxiKts, cfg.onRunwayMaxKts);
                var acHdg = (geofs.animation.values && typeof geofs.animation.values.heading360 === 'number') ? geofs.animation.values.heading360 : null;
                var all = candidates(lla);
                var pool = withSiblings(all);
                var best = null, bestOn = null;
                all.forEach(function (rwy) {
                    var id = rwy.id;
                    var pk = endPick[id];
                    var r = evaluate(rwy, lla, mo.track, pool, (pk && now - pk.t < 8000) ? pk.target : null);
                    if (r.ok) endPick[id] = { target: r.target, t: now };
                    var p = prev[id], closing = false;
                    if (typeof r.dist === 'number') {
                        if (!p || now - p.t > 4000) {
                            prev[id] = { d: r.dist, t: now, closing: false };
                        } else if (now - p.t >= 750) {
                            closing = ((p.d - r.dist) / ((now - p.t) / 1000)) >= cfg.minClosingMps;
                            prev[id] = { d: r.dist, t: now, closing: closing };
                        } else {
                            closing = p.closing;
                        }
                        if (r.dist > cfg.approachMeters * 2) { delete announced[id]; delete endPick[id]; }
                    }
                    if (typeof r.dist === 'number') {
                        if (r.on) {
                            if (!wasOn[id]) {
                                wasOn[id] = true;
                                if (offSeen[id] && now - offSeen[id] <= 2000 && !announcedOn[id]) pendingOn[id] = now;
                            }
                        } else {
                            wasOn[id] = false;
                            offSeen[id] = now;
                            delete pendingOn[id];
                            if (r.dist > cfg.onRunwayRearmM) delete announcedOn[id];
                        }
                        if (pendingOn[id] && now - pendingOn[id] > cfg.onRunwayWindowMs) delete pendingOn[id];
                    }
                    var aligned = false;
                    if (r.on && r.geom && acHdg !== null) {
                        aligned = Math.min(Math.abs(angDiff(acHdg, r.geom.h)), Math.abs(angDiff(acHdg, r.geom.h + 180))) <= cfg.onRunwayAlignDeg;
                    }
                    if (cfg.onRunwayEnabled && r.on && r.ok && pendingOn[id] && !announcedOn[id] && movingOn && aligned) {
                        r.rid = id;
                        if (!bestOn) bestOn = r;
                    }
                    var toward = !r.on && mo.track !== null && typeof r.brg === 'number' && r.pathHit === true &&
                        Math.abs(angDiff(mo.track, r.brg)) <= cfg.headingTolDeg;
                    if (cfg.debug && r.ok) console.log('[GEMOD RAAS]', id, r, { speedKts: mo.speedKts, track: mo.track, closing: closing, toward: toward });
                    if (r.ok && closing && toward && moving && !announced[id]) {
                        r.rid = id;
                        if (!best || r.dist < best.dist) best = r;
                    }
                });
                var canSpeak = !playing && geInCockpitView() && !otherCalloutPlaying() && now - lastCallT >= cfg.cooldownMs;
                if (bestOn && canSpeak) {
                    announcedOn[bestOn.rid] = true;
                    announced[bestOn.rid] = true;
                    delete pendingOn[bestOn.rid];
                    lastCallT = now;
                    say(bestOn.num, bestOn.suf, true);
                } else if (best && canSpeak) {
                    announced[best.rid] = true;
                    lastCallT = now;
                    say(best.num, best.suf);
                }
            } catch (err) {
                if (cfg.debug) console.warn('[GEMOD RAAS] tick error', err);
            }
        }
        setInterval(tick, 250);
        function dump() {
            var inst = window.geofs && geofs.aircraft && geofs.aircraft.instance;
            if (!inst || !inst.llaLocation) { console.log('[GEMOD RAAS] no aircraft yet'); return; }
            var all = candidates(inst.llaLocation);
            var pool = withSiblings(all);
            var rows = all.map(function (rwy) {
                var r = evaluate(rwy, inst.llaLocation, last.track, pool);
                var strs = {};
                Object.keys(rwy).forEach(function (k) { if (typeof rwy[k] === 'string') strs[k] = rwy[k]; });
                var g = geometry(rwy);
                return { id: rwy.id, icao: rwy.icao, strings: JSON.stringify(strs), headingTrue: rwy.heading,
                         variation: g ? Math.round(variationAt(g.c) * 10) / 10 : '-',
                         distEdgeM: r.dist && Math.round(r.dist),
                         name: r.ok ? (r.num + (r.suf || '')) : '-', source: r.src || '-', parallels: r.group || '-', note: r.reason || '' };
            });
            console.table(rows);
            return rows;
        }
        function spatial() {
            var st = null, n = 0, total = 0;
            try { st = gpwsSpatialState('gpws'); } catch (e) {}
            Object.keys(clips).forEach(function (k) { total++; if (isWired(clips[k])) n++; });
            return {
                view: getGEViewType(),
                cockpitEffectActive: st ? st.cockpit : null,
                chainBuilt: !!_gpwsFx,
                audioContext: (function () { try { var c = gpwsSpatialCtx(); return c ? c.state : 'none'; } catch (e) { return 'none'; } })(),
                clipsOnChain: n + '/' + total,
                spatialSwitch: window._GE_gpwsSpatialOn !== false,
                volumeBoost: cfg.volumeBoost,
                spatialAmount: cfg.spatialAmount,
                spatialWet: cfg.spatialWet
            };
        }
        window._GE_RAAS = {
            spatial: spatial,
            cfg: cfg, tick: tick, say: say, dump: dump, state: function () { return Object.assign({}, last, { playing: playing }); },
            evaluate: evaluate, geometry: geometry, parseDesignators: parseDesignators,
            groupInfo: groupInfo, declination: function (lat, lon) { return wmmDeclination(lat, lon, 0, varYear()); },
            candidates: candidates, withSiblings: withSiblings, airports: AIRPORT_RUNWAYS, clips: clips
        };
    })();
    document.addEventListener('keydown', function(event) {
                if (event.key === window.soundsToggleKey) {
                    window.soundsOn = !window.soundsOn;
                }
        });
}), 8000);

// --- Boarding Music on/off switch (interior views only) -----------------
;(function GEMOD_boardingMusic(){
    if (window._GE_boardingMusic) return;
    window._GE_boardingMusic = true;
    const URL_MP3 = 'https://raw.githubusercontent.com/ChristianPilotAlex003/GeoFS-Multimedia-Sound-System-GEMOD-/main/the_mountain-simple-upbeat-158080.mp3';
    const VOLUME = 0.35;
    const audio = new Audio(URL_MP3);
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = VOLUME;
    audio._GE90_TAG = true;           // lets the pack's media blocker allow it
    audio.dataset.ge90Allow = 'true';
    let on = false;

    function isInterior(){
        const s = String(window.geofs?.camera?.currentModeName || '').toLowerCase();
        if (/iae|v2500/.test(s)) return true;
        if (/cockpit|jump ?seat|\bvc\b|pilot/.test(s)) return false;
        if (s.includes('engines') && ['5193','252','5527','5409','5516'].includes(String(window.geofs?.aircraft?.instance?.id ?? ''))) return true;
        if (/business|premium[ _-]?economy|interior|cabin|passenger|wing ?2|left wing|right wing|wing view|external wing/.test(s)) return true;
        return /left|right/.test(s) && /cfm|iae|v2500|engine/.test(s);   // wingEngine views
    }

    function update(){
        let paused = false;
        try { paused = !!window.geofs?.isPaused?.(); } catch(e){}
        const play = on && isInterior() && !paused && !window._GE_gpwsSKeyMuted;
        if (play && audio.paused) audio.play().catch(e => console.warn('[GEMOD] boarding music failed', e));
        else if (!play && !audio.paused) audio.pause();
    }
    window._GE_boarding = {
        isOn: () => on,
        toggle: () => { on = !on; update(); }
    };
    setInterval(update, 250);
})();