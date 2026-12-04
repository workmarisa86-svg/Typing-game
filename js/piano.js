/* Piano Challenge — falling piano tiles played with the keyboard (real Salamander Grand Piano samples) */
'use strict';

// ---------- piano & orchestra sound (Salamander Grand Piano + FluidR3 orchestra samples) ----------
const PianoAudio = (() => {
  const SAMPLE_NAMES = ['C', 'Ds', 'Fs', 'A'];
  // each instrument has a sample every three semitones between lo and hi
  const INSTR = {
    piano: { dir: 'audio/piano/', lo: 36, hi: 96, sus: false, vol: 1 },
    strings: { dir: 'audio/orch/strings/', lo: 36, hi: 96, sus: true, vol: 0.9 },
    choir: { dir: 'audio/orch/choir/', lo: 48, hi: 84, sus: true, vol: 1 },
    oboe: { dir: 'audio/orch/oboe/', lo: 57, hi: 93, sus: true, vol: 0.8 },
    trumpet: { dir: 'audio/orch/trumpet/', lo: 54, hi: 84, sus: true, vol: 0.75 },
    timpani: { dir: 'audio/orch/timpani/', lo: 36, hi: 60, sus: false, vol: 0.9 },
    bassoon: { dir: 'audio/orch/bassoon/', lo: 33, hi: 72, sus: true, vol: 0.8 }
  };
  let ac = null, master = null, bus = null;
  const buffers = {}, loading = {};
  function ctx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      master = ac.createGain();
      master.connect(ac.destination);
      newBus();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  // the accompaniment goes through its own bus so it can be silenced at once
  function newBus() { bus = ac.createGain(); bus.gain.value = 0.55; bus.connect(master); }
  function stopAcc() {
    if (!ac || !bus) return;
    const old = bus, t = ac.currentTime;
    old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0, t + 0.08);
    setTimeout(() => old.disconnect(), 200);
    newBus();
  }
  function setVolume(v) { ctx(); if (master) master.gain.value = Math.max(0, Math.min(1, v)) * 0.9; }
  // nearest recorded sample of that instrument
  function sampleFor(midi, inst = 'piano') {
    const I = INSTR[inst] || INSTR.piano;
    const first = Math.ceil((I.lo - 1) / 3) * 3, last = Math.floor((I.hi + 1) / 3) * 3;
    const sm = Math.max(first, Math.min(last, Math.round(midi / 3) * 3));
    const name = SAMPLE_NAMES[(sm % 12) / 3] + (Math.floor(sm / 12) - 1);
    return { name: I.dir + name, rate: Math.pow(2, (midi - sm) / 12) };
  }
  function load(name) {
    if (buffers[name]) return Promise.resolve(buffers[name]);
    if (!loading[name]) {
      const a = ctx();
      loading[name] = fetch(name + '.mp3')
        .then(r => { if (!r.ok) throw new Error('sample'); return r.arrayBuffer(); })
        .then(b => new Promise((res, rej) => a.decodeAudioData(b, res, rej)))
        .then(buf => { buffers[name] = buf; return buf; })
        .catch(() => { loading[name] = null; return null; });
    }
    return loading[name];
  }
  // load only the samples a song needs: { instrument: Set(pitches) }
  function preload(parts) {
    const names = new Set([sampleFor(48).name, sampleFor(51).name]);
    Object.entries(parts).forEach(([inst, ps]) => ps.forEach(p => names.add(sampleFor(p, inst).name)));
    return Promise.all([...names].map(load));
  }
  function play(midi, dur = 0.6, vel = 0.8, inst = 'piano', when = 0, out = null) {
    const a = ctx(); if (!a) return;
    const I = INSTR[inst] || INSTR.piano;
    const { name, rate } = sampleFor(midi, inst);
    const t = Math.max(a.currentTime, when || 0);
    const g = a.createGain();
    g.connect(out || master);
    const buf = buffers[name];
    const v = vel * I.vol;
    if (buf) {
      const src = a.createBufferSource();
      src.buffer = buf; src.playbackRate.value = rate;
      src.connect(g);
      const len = Math.max(I.sus ? 0.12 : 0.25, Math.min(I.sus ? 2.3 : 2.6, dur));
      const rel = I.sus ? 0.18 : 0.35;
      g.gain.setValueAtTime(I.sus ? 0.0001 : v, t);
      if (I.sus) g.gain.exponentialRampToValueAtTime(v, t + 0.03);
      g.gain.setValueAtTime(v, t + len);
      g.gain.exponentialRampToValueAtTime(0.001, t + len + rel);
      src.start(t); src.stop(t + len + rel + 0.05);
    } else if (!out) {
      // fallback when samples cannot load (e.g. opened as a local file)
      const o = a.createOscillator();
      o.type = 'triangle'; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      o.connect(g);
      g.gain.setValueAtTime(v * 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + Math.min(1.5, dur + 0.3));
      o.start(t); o.stop(t + 1.6);
    }
  }
  function chord(pitches, dur, inst = 'piano') {
    const v = pitches.length > 3 ? 0.55 : 0.75;
    pitches.forEach((p, i) => play(p, dur, i === 0 ? v + 0.1 : v * 0.8, inst));
  }
  // accompaniment note at an exact time from now (seconds)
  function accNote(midi, dur, inst, inSec, vel = 0.7) { const a = ctx(); if (!a) return; play(midi, dur, vel, inst, a.currentTime + inSec, bus); }
  function wrong() { play(40, 0.18, 0.7); play(41, 0.18, 0.7); play(46, 0.18, 0.5); }
  // the "record scratch" when a Play-mode song is lost: filtered noise swept back and forth, then a tape stop
  function scratch() {
    const a = ctx(); if (!a) return;
    const t = a.currentTime, len = 0.75;
    const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(); src.buffer = buf;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(380, t + 0.16);
    bp.frequency.exponentialRampToValueAtTime(2200, t + 0.3); bp.frequency.exponentialRampToValueAtTime(220, t + 0.6);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.1, t + 0.02);
    g.gain.setValueAtTime(1.1, t + 0.14); g.gain.exponentialRampToValueAtTime(0.25, t + 0.18);
    g.gain.exponentialRampToValueAtTime(1.0, t + 0.24); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp); bp.connect(g); g.connect(master); src.start(t); src.stop(t + len);
    // the record slowing down
    const o = a.createOscillator(), og = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t + 0.05); o.frequency.exponentialRampToValueAtTime(45, t + 0.7);
    og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.18, t + 0.06); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    o.connect(lp); lp.connect(og); og.connect(master); o.start(t); o.stop(t + 0.75);
  }
  return { ctx, setVolume, preload, play, chord, accNote, stopAcc, wrong, scratch, sampleFor };
})();

// ---------- the mode ----------

// ---------- Piano Xpert: Play mode (tap the tiles) and Learn mode (letter keys) ----------
const Piano = (() => {
  const $ = id => document.getElementById(id);
  const DIFFS = ['beginner', 'easy', 'medium', 'hard', 'expert'];
  // Learn mode lanes: 4 / 6 / 8 keys from the keyboard row the player chose (Play mode always uses 4 tap lanes)
  const ROWS = {
    home: ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'],
    top: ['q', 'w', 'e', 'r', 'u', 'i', 'o', 'p'],
    bottom: ['z', 'x', 'c', 'v', 'm', ',', '.', '/'],
    numbers: ['1', '2', '3', '4', '7', '8', '9', '0']
  };
  const ROW_NAMES = Object.keys(ROWS);
  const LANES = { beginner: 4, easy: 4, medium: 6, hard: 8, expert: 8 };
  const rowKeys = (row, n) => { const r = ROWS[row] || ROWS.home; return n === 8 ? r.slice() : n === 6 ? r.slice(1, 7) : r.slice(2, 6); };
  const PHONE_KEYS = ['d', 'f', 'j', 'k'];
  const PLAY_LANES = 4;
  const PER_LEVEL = 3;          // Play mode: three songs per level
  const STARS_PER_LEVEL = 5;    // stars needed to open each next level
  const LAP_SPEEDUP = 1.15;     // Play mode: every completed round is 15% faster
  const DIFF_HUE = { beginner: 198, easy: 204, medium: 210, hard: 216, expert: 222 };   // blues only
  const CONFETTI = ['#ffffff', '#8fd3ff', '#4aa3ff', '#1565c0'];
  let U = null, P = null, raf = 0, canvas, cx, mode = 'play';

  function songs() { return window.PIANO_SONGS || []; }
  const title = s => U.lang() === 'es' ? s.titleEs : s.title;
  // each mode keeps its own progress
  function data(profile) {
    const pd = profile.piano = profile.piano || {};
    if (pd.songs && !pd.learn) { pd.learn = { songs: pd.songs }; delete pd.songs; }   // older saves = Learn mode
    pd.learn = pd.learn || { songs: {} };
    pd.play = pd.play || { songs: {} };
    pd.plays = pd.plays || 0; pd.notes = pd.notes || 0; pd.best = pd.best || 0;
    return pd;
  }
  const modeData = (profile, m) => data(profile)[m || mode];
  const keyRow = () => { const r = U.profile() && U.profile().settings.pianoRow; return ROWS[r] ? r : 'home'; };
  function keysFor(diff, phone) { return rowKeys(keyRow(), phone ? 4 : LANES[diff]); }
  const diffName = d => t('pd_' + d);

  // ---------- Learn mode unlocks: in order, finished songs stay open ----------
  function learnOpen() { return true; }   // Learn mode: every piece is open
  // ---------- Play mode: levels of three songs, opened with stars ----------
  function playStars(profile) {
    return Object.values(modeData(profile, 'play').songs).reduce((a, r) => a + Math.min(3, r.stars || 0), 0);
  }
  const levelNeed = k => k * STARS_PER_LEVEL;

  // ---------- Piano sheets: the original scores with fingerings, always open, for a real piano ----------
  function openSheets() {
    const list = window.PIANO_SHEETS || [];
    const box = U.openModal(
      U.h('h2', {}, '🎼 ' + t('pianoSheets').replace('🎼 ', '')),
      U.h('p', { class: 'center small' }, t('sheetsNote')),
      U.h('div', { class: 'sheet-list' }, ...list.map(sh => U.h('button', { class: 'pm-song sheet-item', style: '--h:210', onclick: () => { U.closeModal(); viewSheet(sh); } },
        U.h('span', { class: 'pm-note' }, '🎼'),
        U.h('span', { class: 'pm-text' }, U.h('b', {}, U.lang() === 'es' ? sh.titleEs : sh.title), U.h('small', {}, sh.composer)),
        U.h('span', { class: 'pm-right' }, U.h('small', {}, t('sheetPages', sh.pages)))))),
      U.h('div', { class: 'row-btns', style: 'justify-content:center' }, U.h('button', { class: 'btn btn-ghost', onclick: U.closeModal }, t('back'))));
    box.classList.add('wide');
  }
  function viewSheet(sh) {
    let zoom = 1;
    const pages = U.h('div', { class: 'sv-pages' });
    for (let n = 1; n <= sh.pages; n++) pages.append(U.h('img', { src: `sheets/${sh.id}/${n}.svg`, alt: `${sh.title} — ${n}`, loading: n > 1 ? 'lazy' : 'eager' }));
    const setZoom = z => { zoom = Math.max(0.6, Math.min(2.5, z)); pages.style.setProperty('--z', zoom); };
    const close = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); view.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const view = U.h('div', { class: 'sheet-view' },
      U.h('div', { class: 'sv-bar' },
        U.h('button', { class: 'btn btn-small', onclick: close }, '✕'),
        U.h('b', {}, U.lang() === 'es' ? sh.titleEs : sh.title),
        U.h('span', { class: 'sv-fing' }, sh.fingering === 'mixed' ? t('fingMixed') : t('fingAuto')),
        U.h('span', { class: 'tb-spacer' }),
        U.h('button', { class: 'btn btn-small', onclick: () => setZoom(zoom - 0.2) }, '−'),
        U.h('button', { class: 'btn btn-small', onclick: () => setZoom(zoom + 0.2) }, '+'),
        U.h('button', { class: 'btn btn-small', onclick: () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (view.requestFullscreen) view.requestFullscreen().catch(() => {}); } }, '⛶')),
      pages);
    document.body.append(view);
    document.addEventListener('keydown', onKey);
    if (view.requestFullscreen) view.requestFullscreen().catch(() => {});
    setZoom(1);
  }

  // ---------- Piano Xpert home: choose Play or Learn ----------
  function openHome() {
    stopPreview();
    const profile = U.profile(); if (!profile) return;
    data(profile);
    U.show('scr-piano-home'); U.applyStatic();
    $('ph-coins').textContent = profile.coins;
    $('btn-ph-play').classList.toggle('hidden', !U.isPhone());   // Play mode (tapping tiles) is for phones; laptops use Learn mode
  }
  function openMenu(m) {
    if (m) mode = m;
    const profile = U.profile(); if (!profile) return;
    U.show('scr-piano-menu'); U.applyStatic();
    $('pm-title').textContent = mode === 'play' ? '▶ ' + t('playMode') : '⌨ ' + t('learnMode');
    $('pm-coins').textContent = profile.coins;
    const body = $('pm-body'); body.innerHTML = '';
    body.classList.toggle('play-list', mode === 'play');
    if (mode === 'play') playList(profile, body); else learnList(profile, body);
    const next = body.querySelector('.pm-song.last') || body.querySelector('.pm-song.next');
    if (next) requestAnimationFrame(() => next.scrollIntoView({ block: 'center' }));
  }
  function songCard(s, i, r, locked, extraCls, hue, onclick) {
    const stars = Math.min(3, r.stars || 0), crowns = Math.max(0, (r.stars || 0) - 3);
    const card = U.h('button', { class: 'pm-song' + (locked ? ' locked' : '') + (r.done || stars ? ' done' : '') + (extraCls || ''),
      style: locked ? '' : `--h:${hue}` },
      U.h('span', { class: 'pm-note' }, locked ? '🔒' : '♪'),
      U.h('span', { class: 'pm-text' }, U.h('b', {}, title(s)), U.h('small', {}, s.composer)),
      U.h('span', { class: 'pm-right' },
        U.h('span', { class: 'pm-stars' }, '★'.repeat(stars) + '☆'.repeat(3 - stars) + (crowns ? ' 👑' + crowns : '')),
        r.top ? U.h('small', { class: 'pm-best' }, t('bestScore') + ' ' + r.top) : ''),
      U.h('span', { class: 'pm-preview', role: 'button', title: t('preview'), onclick: e => { e.stopPropagation(); preview(s, e.currentTarget); } }, '▶'));
    card.addEventListener('click', e => { stopPreview(); onclick(e); });
    return card;
  }
  // ---------- preview: the first 15 seconds of a piece (the real recording when there is one) ----------
  let pv = null;
  function stopPreview() {
    if (!pv) return;
    clearTimeout(pv.timer);
    if (pv.audio) pv.audio.pause();
    PianoAudio.stopAcc();
    if (pv.btn) { pv.btn.textContent = '▶'; pv.btn.classList.remove('on'); }
    pv = null;
  }
  function preview(s, btn) {
    const same = pv && pv.id === s.id;
    stopPreview();
    if (same) return;
    pv = { id: s.id, btn };
    btn.textContent = '■'; btn.classList.add('on');
    const R = !allPiano() && window.PIANO_RECORDINGS && window.PIANO_RECORDINGS[s.id];
    const vol = (U.profile().settings.volume == null ? 80 : U.profile().settings.volume) / 100;
    Sound.pauseMusic(true);
    if (R) {
      const a = new Audio(R.src); a.volume = vol; a.currentTime = Math.max(0, R.t[0] - 1);
      a.play().catch(() => {}); pv.audio = a;
    } else {
      PianoAudio.setVolume(vol);
      const inst = n => allPiano() ? 'piano' : n || 'piano';
      const spb = 60 / s.bpm, t0 = s.ev[0][0], parts = { [inst(s.part)]: new Set() };
      const evs = s.ev.filter(e => (e[0] - t0) * spb < 15), acc = (s.acc || []).filter(a => (a[0] - t0) * spb < 15 && a[0] >= t0);
      evs.forEach(e => e.slice(2).forEach(p => parts[inst(s.part)].add(p)));
      acc.forEach(a => { const n = inst(s.accInst[a[3]]); (parts[n] = parts[n] || new Set()).add(a[2]); });
      PianoAudio.preload(parts).then(() => {
        if (!pv || pv.id !== s.id) return;
        evs.forEach(e => e.slice(2).forEach((p, j) => PianoAudio.accNote(p, e[1] * spb, inst(s.part), (e[0] - t0) * spb + 0.05, j ? 0.6 : 1)));
        acc.forEach(a => PianoAudio.accNote(a[2], a[1] * spb, inst(s.accInst[a[3]]), (a[0] - t0) * spb + 0.05));
      });
    }
    pv.timer = setTimeout(stopPreview, 15000);
  }
  // orchestra (strings, choir, trumpets…) or every part on the piano
  const allPiano = () => (U.profile() && U.profile().settings.pianoSound) === 'piano';
  function soundPicker(profile) {
    const cur = allPiano() ? 'piano' : 'orchestra';
    return U.h('div', { class: 'pm-rows' }, U.h('b', {}, t('soundPick')),
      ...['orchestra', 'piano'].map(v => U.h('button', { class: 'pm-row' + (v === cur ? ' on' : ''), onclick: () => {
        profile.settings.pianoSound = v; Store.save(); Sound.play('click'); openMenu();
      } }, U.h('span', {}, (v === 'piano' ? '🎹 ' : '🎻 ') + t('sound_' + v)), U.h('small', { class: 'hint' }, t('soundHint_' + v)))));
  }
  function playList(profile, body) {
    const list = songs(), d = modeData(profile, 'play').songs, have = playStars(profile), last = modeData(profile, 'play').last;
    body.append(U.h('div', { class: 'pm-banner' }, U.h('b', {}, '★ ' + have), U.h('span', {}, t('playIntro'))));
    body.append(soundPicker(profile));
    let nextMarked = false;
    for (let k = 0; k * PER_LEVEL < list.length; k++) {
      const open = have >= levelNeed(k);
      const hue = 198 + (k % 5) * 6;
      body.append(U.h('div', { class: 'pm-level' + (open ? '' : ' locked'), style: `--h:${hue}` },
        U.h('b', {}, t('levelN', k + 1)),
        open ? '' : U.h('span', {}, '🔒 ' + t('needStars', levelNeed(k)))));
      list.slice(k * PER_LEVEL, (k + 1) * PER_LEVEL).forEach((s, j) => {
        const i = k * PER_LEVEL + j, r = d[s.id] || {};
        let cls = s.id === last ? ' last' : '';
        if (open && !r.stars && !nextMarked && !last) { cls = ' next'; nextMarked = true; }
        body.append(songCard(s, i, r, !open, cls, hue + j * 2, () => {
          if (!open) { Sound.play('nope'); U.toast(t('needStarsToast', levelNeed(k) - have)); return; }
          songIntro(i);
        }));
      });
    }
  }
  function learnList(profile, body) {
    const list = songs(), d = modeData(profile, 'learn').songs, phone = U.isPhone(), last = modeData(profile, 'learn').last;
    body.append(U.h('div', { class: 'pm-banner' }, U.h('span', {}, t('learnIntro'))));
    body.append(soundPicker(profile));
    // which keyboard row to train: home, top, bottom or numbers
    const cur = keyRow();
    body.append(U.h('div', { class: 'pm-rows' }, U.h('b', {}, t('keyRow')),
      ...ROW_NAMES.map(r => U.h('button', { class: 'pm-row' + (r === cur ? ' on' : ''), onclick: () => {
        profile.settings.pianoRow = r; Store.save(); Sound.play('click'); openMenu();
      } }, U.h('span', {}, t('row_' + r)), U.h('small', {}, rowKeys(r, 4).join(' ').toUpperCase())))));
    let nextMarked = false;
    DIFFS.forEach(diff => {
      const group = list.map((s, i) => ({ s, i })).filter(x => x.s.diff === diff);
      if (!group.length) return;
      body.append(U.h('div', { class: 'pm-level', style: `--h:${DIFF_HUE[diff]}` },
        U.h('b', {}, diffName(diff)),
        U.h('span', { class: 'pm-keys' }, keysFor(diff, phone).map(k => U.h('span', { class: 'pm-key' }, k.toUpperCase())))));
      group.forEach(({ s, i }, j) => {
        const r = d[s.id] || {};
        const locked = !learnOpen(profile, i);
        let cls = s.id === last ? ' last' : '';
        if (!locked && !r.done && !nextMarked && !last) { cls = ' next'; nextMarked = true; }
        body.append(songCard(s, i, r, locked, cls, DIFF_HUE[diff] + (j % 3) * 2, () => {
          if (locked) { Sound.play('nope'); U.toast(t('pianoLocked')); return; }
          songIntro(i);
        }));
      });
    });
  }
  function songIntro(i) {
    const s = songs()[i], profile = U.profile();
    const play = mode === 'play';
    const keys = keysFor(s.diff, U.isPhone());
    const practice = !play && profile.settings.mode === 'practice';
    const sheetBox = U.h('div', { class: 'sheet-box hidden' });
    const sheetBtn = U.h('button', { class: 'btn btn-ghost sheet-btn', onclick: () => {
      if (!sheetBox.firstChild) sheetBox.append(sheetMusic(s));
      sheetBox.classList.toggle('hidden');
      sheetBtn.textContent = '🎼 ' + (sheetBox.classList.contains('hidden') ? t('showSheet') : t('hideSheet'));
    } }, '🎼 ' + t('showSheet'));
    const box = U.openModal(
      U.h('h2', {}, '🎹 ' + title(s)),
      U.h('p', { class: 'center' }, s.composer),
      U.h('p', { class: 'center small' }, diffName(s.diff)),
      !allPiano() && window.PIANO_RECORDINGS && window.PIANO_RECORDINGS[s.id] ? U.h('p', { class: 'center' }, '🎧 ' + t('realRecording')) : '',
      U.h('p', { class: 'center' }, '🎻 ' + t('yourPart', t('inst_' + (allPiano() ? 'piano' : s.part || 'piano'))) + ((s.acc || []).length ? ' · ' + t('restPlays', allPiano() ? t('inst_piano') : (s.accInst || []).map(n => t('inst_' + n)).join(', ')) : '')),
      play ? U.h('p', { class: 'center' }, '👆 ' + t('playHow'))
        : U.h('div', { class: 'intro-keys' }, keys.map(k => U.h('div', { class: 'kcap', style: 'background:#fff' }, k.toUpperCase()))),
      U.h('p', { class: 'center small' }, t('pianoHow')),
      U.h('p', { class: 'center' }, U.h('b', {}, play ? t('playRule') : practice ? t('pianoPracticeRule') : t('pianoChallengeRule'))),
      U.h('div', { class: 'row-btns' },
        U.h('button', { class: 'btn btn-ghost', onclick: U.closeModal }, t('back')),
        U.h('button', { class: 'btn btn-gold', onclick: () => { U.closeModal(); stopPreview(); start(i); } }, t('start') + ' ▶')),
      U.h('div', { class: 'center' }, sheetBtn),
      sheetBox);
    box.classList.add('wide');
  }

  // ---------- sheet music (simplified score drawn from the song's notes) ----------
  const SHARP_SP = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
  const FLAT_SP = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
  function sheetMusic(s) {
    const ks = s.ks || 0, ts = s.ts || [4, 4], bar = ts[0] * 4 / ts[1], bar0 = s.bar0 || 0;
    const keyAcc = [0, 0, 0, 0, 0, 0, 0];
    [3, 0, 4, 1, 5, 2, 6].slice(0, Math.max(0, ks)).forEach(l => { keyAcc[l] = 1; });
    [6, 2, 5, 1, 4, 0, 3].slice(0, Math.max(0, -ks)).forEach(l => { keyAcc[l] = -1; });
    const spell = m => { const [l, a] = (ks >= 0 ? SHARP_SP : FLAT_SP)[((m % 12) + 12) % 12]; return { d: (Math.floor(m / 12) - 1) * 7 + l, l, a }; };
    const gaps = []; for (let k = 1; k < s.ev.length; k++) { const g = s.ev[k][0] - s.ev[k - 1][0]; if (g > 0) gaps.push(g); }
    gaps.sort((a, b) => a - b);
    const med = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 1;
    const W = 760, x0 = 58 + Math.abs(ks) * 9 + 22;
    let ppb = Math.max(20, Math.min(64, 22 / med));
    let mw = bar * ppb + 14;
    if (mw > W - x0 - 10) { ppb = (W - x0 - 24) / bar; mw = bar * ppb + 14; }
    const perSys = Math.max(1, Math.floor((W - x0 - 10) / mw));
    const lastM = Math.floor((s.ev[s.ev.length - 1][0] + bar0) / bar);
    const systems = Math.ceil((lastM + 1) / perSys), SH = 190;
    const out = [];
    const sym = (x, y, ch, size, anchor) => out.push(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor || 'middle'}" class="sm">${ch}</text>`);
    const line = (x1, y1, x2, y2, w) => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w || 1.2}"/>`);
    for (let sy = 0; sy < systems; sy++) {
      const top = 26 + sy * SH, tT = top + 10, bT = top + 90;   // treble & bass top lines
      for (let k = 0; k < 5; k++) { line(10, tT + k * 8, W - 10, tT + k * 8); line(10, bT + k * 8, W - 10, bT + k * 8); }
      line(10, tT, 10, bT + 32, 1.6); line(W - 10, tT, W - 10, bT + 32, 1.4);
      sym(26, tT + 30, '𝄞', 40); sym(25, bT + 25, '𝄢', 30);
      // key signature
      const tPos = { 1: [38, 35, 39, 36, 33, 37, 34], '-1': [34, 37, 33, 36, 32, 35, 31] };
      const bPos = { 1: [24, 21, 25, 22, 19, 23, 20], '-1': [20, 23, 19, 22, 18, 21, 17] };
      for (let k = 0; k < Math.abs(ks); k++) {
        const g = ks > 0 ? '♯' : '♭', sg = ks > 0 ? 1 : -1;
        sym(48 + k * 9, tT + (38 - tPos[sg][k]) * 4 + 4, g, 15); sym(48 + k * 9, bT + (26 - bPos[sg][k]) * 4 + 4, g, 15);
      }
      if (sy === 0) { [tT, bT].forEach(y => { sym(x0 - 12, y + 14, ts[0], 17); sym(x0 - 12, y + 30, ts[1], 17); }); }
      for (let m = 1; m <= perSys; m++) { const x = x0 + m * mw - 4; if (sy * perSys + m <= lastM + 1) line(x, tT, x, bT + 32, 1.2); }
      sym(12, top + 4, sy * perSys + 1, 10, 'start');
    }
    const shown = {};
    s.ev.forEach(e => {
      const pos = e[0] + bar0, m = Math.floor(pos / bar), sy = Math.floor(m / perSys);
      const x = x0 + (m - sy * perSys) * mw + (pos - m * bar) * ppb + 8;
      const top = 26 + sy * SH, tT = top + 10, bT = top + 90;
      const q = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25, 0.125].reduce((a, b) => Math.abs(b - e[1]) < Math.abs(a - e[1]) ? b : a);
      const hollow = q >= 2, dotted = q === 3 || q === 1.5 || q === 0.75, flags = q <= 0.125 ? 3 : q <= 0.25 ? 2 : q <= 0.75 ? 1 : 0;
      const groups = { t: [], b: [] };
      [...new Set(e.slice(2))].forEach(p => groups[p >= 60 ? 't' : 'b'].push(p));
      ['t', 'b'].forEach(st => {
        const ps = groups[st]; if (!ps.length) return;
        const T = st === 't' ? tT : bT, topD = st === 't' ? 38 : 26, botD = topD - 8, mid = topD - 4;
        const ys = [];
        ps.forEach(p => {
          const sp = spell(p), y = T + (topD - sp.d) * 4;
          ys.push(y);
          for (let L = botD - 2; L >= sp.d; L -= 2) if (L % 2 === botD % 2) line(x - 7, T + (topD - L) * 4, x + 7, T + (topD - L) * 4);
          for (let L = topD + 2; L <= sp.d; L += 2) line(x - 7, T + (topD - L) * 4, x + 7, T + (topD - L) * 4);
          const key = m + ':' + sp.d, want = sp.a;
          const cur = key in shown ? shown[key] : keyAcc[sp.l];
          if (want !== cur) { sym(x - 11, y + 4, want === 1 ? '♯' : want === -1 ? '♭' : '♮', 13); shown[key] = want; }
          out.push(`<ellipse cx="${x}" cy="${y}" rx="5" ry="3.8" transform="rotate(-20 ${x} ${y})" class="${hollow ? 'nh hollow' : 'nh'}"/>`);
          if (dotted) out.push(`<circle cx="${x + 9}" cy="${y - 1}" r="1.6" class="nh"/>`);
        });
        if (q < 4) {
          const up = (Math.min(...ys) + Math.max(...ys)) / 2 > T + (topD - mid) * 4;
          const sx = up ? x + 4.6 : x - 4.6, y1 = up ? Math.max(...ys) : Math.min(...ys), y2 = up ? Math.min(...ys) - 28 : Math.max(...ys) + 28;
          line(sx, y1, sx, y2, 1.3);
          for (let f = 0; f < flags; f++) { const fy = y2 + (up ? 1 : -1) * f * 6; out.push(`<path d="M${sx} ${fy} q 8 ${up ? 6 : -6} 6 ${up ? 14 : -14}" class="flag"/>`); }
        }
      });
    });
    const H = systems * SH + 20;
    const wrap = U.h('div', { class: 'sheet' });
    wrap.innerHTML = `<p class="sheet-note">${t('sheetNote')}</p><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${t('showSheet')}"><g stroke="#1e2536" fill="#1e2536">${out.join('')}</g></svg>`;
    return wrap;
  }

  // ---------- columns follow the melody's shape ----------
  function assignColumns(ev, n) {
    const cols = [];
    let prevP = null, prevC = Math.floor((n - 1) / 2);
    for (let i = 0; i < ev.length; i++) {
      const p = ev[i][2];
      let lo = Infinity, hi = -Infinity;
      for (let j = Math.max(0, i - 6); j <= Math.min(ev.length - 1, i + 6); j++) { lo = Math.min(lo, ev[j][2]); hi = Math.max(hi, ev[j][2]); }
      let c = hi > lo ? Math.round((p - lo) / (hi - lo) * (n - 1)) : prevC;
      if (prevP !== null) {
        if (p > prevP && c <= prevC) c = Math.min(n - 1, prevC + 1);
        else if (p < prevP && c >= prevC) c = Math.max(0, prevC - 1);
        else if (p === prevP) c = prevC;
      }
      cols.push(c); prevP = p; prevC = c;
    }
    return cols;
  }

  // ---------- play ----------
  function start(i) {
    const profile = U.profile();
    const s = songs()[i];
    const play = mode === 'play';
    const phone = U.isPhone();
    const keys = play ? PHONE_KEYS.slice(0, PLAY_LANES) : keysFor(s.diff, phone);
    const gaps = [];
    for (let k = 1; k < s.ev.length; k++) { const g = s.ev[k][0] - s.ev[k - 1][0]; if (g > 0) gaps.push(g); }
    gaps.sort((a, b) => a - b);
    const medGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 1;
    const last = s.ev[s.ev.length - 1];
    modeData(profile, mode).last = s.id; Store.save();   // the song list highlights the last piece played
    P = {
      song: s, index: i, keys, cols: assignColumns(s.ev, keys.length), play,
      practice: !play && profile.settings.mode === 'practice', phone,
      beat: s.ev[0][0], next: 0, hits: 0, misses: 0, wrongs: 0, combo: 0, bestCombo: 0, score: 0,
      started: false, over: false, paused: false, flashes: [], pops: [], pressed: {},
      medGap, t: 0, loaded: false, lap: 0, lapLen: last[0] + Math.max(last[1], medGap) + 2, banner: null,
      notes: Array.from({ length: 22 }, (_, k) => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), c: k % 3 }))
    };
    if (play) setupRows(); else setupLearnRec();
    document.body.classList.toggle('phone', phone);
    U.show('scr-piano'); U.applyStatic();
    $('scr-piano').classList.toggle('tap', play);
    $('pp-title').textContent = title(s);
    buildKeyRow();
    Sound.pauseMusic(true);   // no background music while a piece plays
    PianoAudio.setVolume((profile.settings.volume == null ? 80 : profile.settings.volume) / 100);
    // you play one part (s.part); every other part of the piece plays by itself (s.acc)
    P.allPiano = allPiano();
    P.part = P.allPiano ? 'piano' : s.part || 'piano';
    const parts = { [P.part]: new Set() };
    s.ev.forEach(e => e.slice(2).forEach(p => parts[P.part].add(p)));
    const acc = s.acc || [], accInst = s.accInst || [];
    acc.forEach(a => { const n = P.allPiano ? 'piano' : accInst[a[3]] || 'piano'; (parts[n] = parts[n] || new Set()).add(a[2]); });
    P.accSeg = s.ev.map((e, k) => {
      const lo = e[0] - 1e-6, hi = k + 1 < s.ev.length ? s.ev[k + 1][0] - 1e-6 : Infinity;
      let a = 0; while (a < acc.length && acc[a][0] < lo) a++;
      let b = a; while (b < acc.length && acc[b][0] < hi) b++;
      return [a, b];
    });
    $('pp-loading').classList.remove('hidden');
    PianoAudio.stopAcc();
    Promise.all([PianoAudio.preload(parts), P.rec ? P.rec.ready : null]).then(() => { if (P && P.song === s) { P.loaded = true; $('pp-loading').classList.add('hidden'); } });
    if (phone && !play) focusInput();
    resize();
    cancelAnimationFrame(raf);
    let lastT = performance.now();
    const loop = now => {
      const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      if (P && !P.paused) update(dt);
      if (P) draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    hud();
  }
  // Play mode (music tiles): tiles sit at their real time in the music (one row = the song's most common
  // note length), so the gaps between tiles follow the rhythm. Long notes are taller hold tiles, and a tile
  // never shares a lane with the tile before it (or with any tile it overlaps)
  // a real recording to play along with (Messiah); its audio element is the clock
  function makeRec(R) {
    const audio = new Audio(R.src);
    audio.preload = 'auto'; audio.preservesPitch = audio.mozPreservesPitch = audio.webkitPreservesPitch = true;
    audio.volume = Math.max(0, Math.min(1, (U.profile().settings.volume == null ? 80 : U.profile().settings.volume) / 100));
    return { audio, t0: R.t[0], lap: 0, ready: new Promise(res => { audio.addEventListener('canplaythrough', res, { once: true }); audio.addEventListener('error', res, { once: true }); setTimeout(res, 10000); }) };
  }
  // Learn mode with a recording: a tile's "beat" is its second in the recording
  function setupLearnRec() {
    const R = !allPiano() && window.PIANO_RECORDINGS && window.PIANO_RECORDINGS[P.song.id], n = P.song.ev.length;
    if (!R || R.t.length !== n) return;
    P.rec = makeRec(R); P.tb = R.t;
    const g = []; for (let i = 1; i < n; i++) if (R.t[i] - R.t[i - 1] > 0.02) g.push(R.t[i] - R.t[i - 1]);
    g.sort((a, b) => a - b); P.medGap = g.length ? g[Math.floor(g.length / 2)] : 0.5;
    P.lapLen = R.t[n - 1] - R.t[0] + 3;
    P.beat = R.t[0];
  }
  function learnRecStart(lead) {
    const a = P.rec.audio; P.rec.lap = P.lap;
    a.playbackRate = speedMul(); a.currentTime = Math.max(0, P.rec.t0 - lead); a.play().catch(() => {});
  }
  function setupRows() {
    const ev = P.song.ev, n = ev.length, L = P.keys.length, c = P.cols;
    P.rowOf = []; P.rowLen = []; P.isHold = []; P.pts = [];
    // a real recording (Messiah): the tiles fall with the recording, at the second each note is sung
    const R = !allPiano() && window.PIANO_RECORDINGS && window.PIANO_RECORDINGS[P.song.id];
    let at = ev.map(e => e[0]), unit = P.medGap;
    if (R && R.t.length === n) {
      at = R.t;
      const g = []; for (let i = 1; i < n; i++) if (at[i] - at[i - 1] > 0.02) g.push(at[i] - at[i - 1]);
      g.sort((a, b) => a - b); unit = g.length ? g[Math.floor(g.length / 2)] : 0.5;
      P.rec = makeRec(R); P.rec.rps = 1 / unit;
    }
    const b0 = at[0];
    for (let i = 0; i < n; i++) {
      const gap = i + 1 < n ? at[i + 1] - at[i] : Math.max(R ? ev[i][1] * unit / P.medGap : ev[i][1], unit);
      const ratio = gap / unit, hold = ratio >= 1.9;
      P.rowOf.push((at[i] - b0) / unit);
      P.isHold.push(hold);
      P.rowLen.push(hold ? Math.min(4, ratio) : Math.min(1, Math.max(0.6, ratio)));   // short notes stay big enough to tap
      P.pts.push(hold ? Math.min(4, Math.round(ratio)) : 0);
    }
    P.lapRows = P.rowOf[n - 1] + Math.max(1, P.rowLen[n - 1]) + 2;   // two empty rows before the next, faster round
    // stars: the song's points (1 per tile + 1 per held row) are split in three equal parts
    P.cum = []; let pts = 0;
    for (let i = 0; i < n; i++) { pts += 1 + P.pts[i]; P.cum.push(pts); }
    for (let i = 1; i < n; i++) {
      const banned = new Set([c[i - 1]]);
      for (let j = i - 2; j >= 0 && P.rowOf[j] + P.rowLen[j] > P.rowOf[i] - 0.05; j--) banned.add(c[j]);   // still on screen next to it
      if (!banned.has(c[i]) || banned.size >= L) continue;
      const dir = ev[i][2] > ev[i - 1][2] ? 1 : ev[i][2] < ev[i - 1][2] ? -1 : (c[i - 1] < L / 2 ? 1 : -1);
      for (const dl of [dir, -dir, 2 * dir, -2 * dir, 3 * dir, -3 * dir]) {
        const nc = c[i] + dl;
        if (nc >= 0 && nc < L && !banned.has(nc)) { c[i] = nc; break; }
      }
    }
    // the last tile also differs from the first one of the next round
    if (n > 2 && c[n - 1] === c[0]) {
      for (const dlt of [1, -1, 2, -2, 3, -3]) { const nc = c[n - 1] + dlt; if (nc >= 0 && nc < L && nc !== c[n - 2] && nc !== c[0]) { c[n - 1] = nc; break; } }
    }
    Object.assign(P, { row: 0, stars: 0, hold: null, fill: {}, celebrate: null, confetti: [], accAt: { i: 0, lap: 0 } });
  }
  const rowLenK = k => P.rowLen[k % nTiles()];
  const holdK = k => P.isHold[k % nTiles()];
  const rowStart = k => P.rowOf[k % nTiles()] + Math.floor(k / nTiles()) * P.lapRows;
  // the song's own tempo: a usual-length note is one row (kept between 1.4 and 6 rows a second)
  const rowSpeed = () => (P.rec ? P.rec.rps : Math.min(6, Math.max(1.4, P.song.bpm / 60 / P.medGap))) * Math.pow(LAP_SPEEDUP, P.lap);
  // the recording (re)starts: round 1 at the first tile, later rounds a second early and 15% faster each time
  function recStart(lead) {
    const R = P.rec; R.lap = P.lap;
    R.audio.playbackRate = Math.pow(LAP_SPEEDUP, P.lap);
    R.audio.currentTime = Math.max(0, R.t0 - lead);
    R.audio.play().catch(() => {});
  }
  function starUp(text, sub, long) {
    P.celebrate = { t: long ? 2.5 : 1.3, text, sub, long };
    Sound.play('star');
    for (let i = 0; i < (long ? 80 : 30); i++) P.confetti.push({ x: Math.random(), y: Math.random() * 0.4, vx: (Math.random() - 0.5) * 0.3, vy: -0.1 - Math.random() * 0.35, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, c: CONFETTI[i % 4] });
    hud();
  }
  function playTap(pid) {
    if (!P || P.over || P.paused) return;
    PianoAudio.ctx();
    const k = P.next, col = tileCol(k), hold = holdK(k), e = tileEv(k);
    P.pressed[col] = 0.15;
    if (!P.started && P.rec) recStart(0);
    P.started = true;
    if (!P.rec) PianoAudio.chord(e.slice(2), Math.min(2.5, e[1] / (rowSpeed() * P.medGap) + 0.1), P.part);   // a recording already sings it
    P.hits++; P.combo++; P.bestCombo = Math.max(P.bestCombo, P.combo);
    P.score += 1;
    P.pops.push({ col, t: 0.4, q: 1 });
    P.fill[k] = hold ? 0 : 1;
    if (hold) P.hold = { k, pid, h0: Math.min(P.row, rowStart(k)), got: 0 };
    P.next++;
    const n = nTiles();
    if (P.next % n === 0) {
      // song complete: three stars, then the song carries straight on, faster, for crowns
      P.lap++; P.stars = 2 + P.lap;
      P.freeze = 2.5;   // the tiles stop while the message shows, then the faster round goes on
      starUp(P.lap === 1 ? t('songDone') : '👑 ' + (P.lap - 1), P.lap === 1 ? '★★★' : '', true);
    } else if (P.lap === 0) {
      const s = P.cum[n - 1], got = (P.cum[P.next - 1] >= s * 2 / 3) ? 2 : (P.cum[P.next - 1] >= s / 3) ? 1 : 0;
      if (got > P.stars) { P.stars = got; starUp('★'.repeat(got), ''); }
    }
    hud();
  }
  function release(pid) { if (P && P.hold && (pid == null || P.hold.pid === pid)) P.hold = null; }
  function playUpdate(dt) {
    P.confetti = P.confetti.filter(c => { c.vy += 0.45 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; return c.y < 1.2; });
    if (P.celebrate && (P.celebrate.t -= dt) <= 0) P.celebrate = null;
    if (!P.started || P.over) return;
    if (P.freeze > 0) {   // break between rounds: nothing falls, nothing can be missed
      P.freeze -= dt;
      if (P.freeze <= 0 && P.rec) { recStart(1); P.row = P.lap * P.lapRows - P.rec.rps; }
      return;
    }
    if (P.rec) {
      // the recording is the clock: the tiles follow it exactly
      const a = P.rec.audio;
      P.row = Math.max(P.row, P.rec.lap * P.lapRows + (a.currentTime - P.rec.t0) * P.rec.rps);
    } else {
      P.row += dt * rowSpeed();
      playAccAhead();
    }
    if (P.hold) {
      const h = P.hold, len = rowLenK(h.k), p = Math.min(1, (P.row - h.h0) / len);
      P.fill[h.k] = Math.max(P.fill[h.k] || 0, p);
      const earned = Math.floor(p * P.pts[h.k % nTiles()] + 1e-6);   // keep holding: points as the fill climbs
      if (earned > h.got) { P.score += earned - h.got; h.got = earned; P.pops.push({ col: tileCol(h.k), t: 0.4, q: 1, plus: true }); hud(); }
      if (p >= 1) P.hold = null;
    }
    if (P.row - rowStart(P.next) > 0.3) {   // a tile slid past the line: the song ends (one life)
      P.flashes.push({ k: P.next, t: 0.6 });
      P.misses++; P.combo = 0; PianoAudio.scratch();
      hud(); finish();
    }
  }
  // Play mode: the rest of the music follows the song's own clock (the falling tiles), not your taps
  function playAccAhead() {
    const s = P.song, acc = s.acc || [];
    if (!acc.length) return;
    const bps = rowSpeed() * P.medGap, now = s.ev[0][0] + P.row * P.medGap, ahead = now + 0.25 * bps;
    const lapBeats = P.lapRows * P.medGap, at = P.accAt;
    for (let guard = 0; guard < 400; guard++) {
      const a = acc[at.i], b = a[0] + at.lap * lapBeats;
      if (b > ahead) break;
      if (b >= now - 0.05 * bps) PianoAudio.accNote(a[2], a[1] / bps, P.allPiano ? 'piano' : s.accInst[a[3]] || 'piano', (b - now) / bps);
      if (++at.i >= acc.length) { at.i = 0; at.lap++; }
    }
  }
  function stop() { cancelAnimationFrame(raf); PianoAudio.stopAcc(); if (P && P.rec) P.rec.audio.pause(); if (P) Sound.pauseMusic(false); P = null; }
  // the rest of the music for tile k, spread over the time until the next tile (spb = seconds per beat now)
  function playAcc(k, spb) {
    const s = P.song, i = k % nTiles(), seg = P.accSeg && P.accSeg[i];
    if (!seg || seg[0] === seg[1]) return;
    const b0 = s.ev[i][0], names = s.accInst;
    for (let a = seg[0]; a < seg[1]; a++) {
      const n = s.acc[a];
      PianoAudio.accNote(n[2], n[1] * spb, P.allPiano ? 'piano' : names[n[3]] || 'piano', (n[0] - b0) * spb);
    }
  }

  // tile k (Play mode repeats the song in faster rounds)
  const nTiles = () => P.song.ev.length;
  const tileEv = k => P.song.ev[k % nTiles()];
  const tileBeat = k => (P.tb ? P.tb[k % nTiles()] : tileEv(k)[0]) + Math.floor(k / nTiles()) * P.lapLen;
  const tileCol = k => P.cols[k % nTiles()];
  function speedMul() {
    if (P.play) return Math.pow(LAP_SPEEDUP, Math.floor(P.next / nTiles()));   // steady inside a round
    // Learn mode: a little faster through the song, and 15% faster on every new round
    const prog = (P.next % nTiles()) / nTiles(), lap = Math.pow(LAP_SPEEDUP, P.lap);
    return (P.practice ? 0.85 + 0.2 * prog : 1 + 0.25 * prog) * lap;
  }
  const lives = () => P.play ? 1 : 3;   // Play mode: one mistake ends the song (music tiles); Learn mode: three lives
  function secPerBeat() {
    if (P.tb) return 1 / speedMul();   // Learn mode with a recording: one "beat" = one second of the recording
    const bps = P.song.bpm / 60 * speedMul();
    if (P.play && P.ppb) return 1 / Math.max(bps, speedMul() * 0.62 * P.hcss / P.ppb);   // music-tiles pace: tiles keep falling quickly
    return 1 / bps;
  }

  function update(dt) {
    P.t += dt;
    P.notes.forEach(n => { n.y -= dt * 0.03 * n.s; if (n.y < -0.05) { n.y = 1.05; n.x = Math.random(); } });
    P.flashes = P.flashes.filter(f => (f.t -= dt) > 0);
    P.pops = P.pops.filter(f => (f.t -= dt) > 0);
    if (P.banner) { P.banner.t -= dt; if (P.banner.t <= 0) P.banner = null; }
    if (P.play) { playUpdate(dt); return; }
    if (!P.started || P.over) return;
    if (P.freeze > 0) {   // break between rounds: nothing falls, nothing can be missed
      P.freeze -= dt;
      if (P.freeze <= 0 && P.rec) learnRecStart(2);
      return;
    }
    const nb = tileBeat(P.next);
    if (P.rec) {
      // the recording is the clock; in practice mode it waits (pauses) at each tile until the right key
      const a = P.rec.audio, now = P.rec.lap * P.lapLen + a.currentTime;
      if (Math.abs(a.playbackRate - speedMul()) > 0.01) a.playbackRate = speedMul();
      if (P.practice && now >= nb) { if (!a.paused) a.pause(); P.beat = nb; }
      else P.beat = Math.max(P.beat, now);
    } else {
      let adv = dt / secPerBeat();
      if (P.practice && P.beat + adv > nb) adv = Math.max(0, nb - P.beat);   // Learn practice: wait for the right key
      P.beat += adv;
    }
    // a tile that slides past the line is a miss
    if (!P.practice && nb !== Infinity && (P.beat - nb) * secPerBeat() > 0.3) {
      P.flashes.push({ k: P.next, t: 0.45 });
      P.misses++; P.combo = 0; PianoAudio.wrong();
      if (!P.rec) playAcc(P.next, secPerBeat());   // the rest of the music carries on
      advance();
      hud();
      if (P.misses + P.wrongs >= lives()) finish();
    }
  }
  function advance() {
    P.next++;
    if (P.next % nTiles() === 0) {
      if (P.play) {
        // round complete: a star (then crowns), and the song starts again faster
        P.lap++;
        P.banner = { text: P.lap <= 3 ? '★'.repeat(P.lap) : '👑 ' + (P.lap - 3), t: 1.6 };
        Sound.play('star');
        P.beat = Math.max(P.beat, tileBeat(P.next) - 1.5);
      } else {
        // Learn mode: the song starts again straight away, faster, until the lives run out (or you stop)
        P.lap++;
        P.banner = { text: '🔁 ' + t('roundClap', P.lap), sub: t('againFaster', Math.round((Math.pow(LAP_SPEEDUP, P.lap) - 1) * 100)), t: 3.2 };
        Sound.play('star');
        P.beat = Math.max(P.beat, tileBeat(P.next) - 3);   // the faster round's first tiles wait just above the line
        P.freeze = 3;
        hud();
      }
    }
  }
  function key(ch, tapCol) {
    if (!P || P.over || P.paused) return;
    ch = (ch || '').toLowerCase();
    const col = tapCol != null ? tapCol : P.keys.indexOf(ch);
    if (col < 0 && !/^[a-z0-9;,./]$/.test(ch)) return;
    PianoAudio.ctx();
    if (P.freeze > 0 && col !== tileCol(P.next)) return;   // break between rounds: stray keys don't count
    if (col >= 0) { P.pressed[col] = 0.15; pressKeyRow(col); }
    const k = P.next;
    if (!P.started) {
      // like music tiles: the first tile waits at the bottom; pressing it starts the piece
      if (col !== tileCol(0)) return;
      P.started = true; P.beat = tileBeat(0);
      if (P.rec) learnRecStart(0);
    }
    const e = tileEv(k);
    const early = (tileBeat(k) - P.beat) * secPerBeat();
    if (col === tileCol(k)) {
      if (!P.play && early > 1.4) return;                  // Learn mode: right key, far too early: ignored, no penalty
      if (P.rec) { if (P.practice && P.rec.audio.paused && !(P.freeze > 0)) P.rec.audio.play().catch(() => {}); }   // the recording sings it
      else { PianoAudio.chord(e.slice(2), Math.min(e[1], 2) * secPerBeat(), P.part); playAcc(k, secPerBeat()); }
      const err = Math.abs(early);
      const q = err < 0.09 ? 1 : err < 0.2 ? 0.8 : 0.6;
      P.hits++; P.combo++; P.bestCombo = Math.max(P.bestCombo, P.combo);
      P.score += 1;   // like music tiles: one point per tile, so scores stay small and easy to remember
      P.pops.push({ col, t: 0.4, q });
      // the music keeps its own steady speed: hitting early never pulls the tiles faster
      advance();
      hud();
    } else {
      P.wrongs++; P.combo = 0;
      PianoAudio.wrong();
      P.flashes.push({ col: col >= 0 ? col : tileCol(k), t: 0.45 });
      hud();
      if (!P.practice && P.misses + P.wrongs >= lives()) finish();
    }
  }
  // Play mode: tapping empty space (or the wrong tile) is a mistake
  function missTap(col, y) {
    if (!P || P.over || P.paused) return;
    P.wrongs++; P.combo = 0; P.hold = null;
    if (P.play) PianoAudio.scratch(); else PianoAudio.wrong();
    P.flashes.push({ col, y, t: 0.6 });
    hud();
    if (P.misses + P.wrongs >= lives()) finish();
  }
  function accuracy() { const n = P.hits + P.misses + P.wrongs; return n ? P.hits / n * 100 : 100; }
  function finish() {
    if (P.over) return;
    P.over = true;
    PianoAudio.stopAcc();
    if (P.rec) P.rec.audio.pause();
    const profile = U.profile(), all = data(profile), md = modeData(profile), s = P.song;
    const acc = accuracy();
    let stars, done;
    if (P.play) { stars = P.stars; done = P.lap > 0; }
    else {
      done = P.lap > 0;
      stars = 0;
      if (done) { stars = 1; if (acc >= 90) stars = 2; if (acc >= 97 && P.misses === 0) stars = 3; }
    }
    let coins = P.play ? Math.min(3, stars) * 15 + Math.max(0, stars - 3) * 10 + Math.floor(P.hits / 10)
      : (done ? stars * 15 + Math.floor(P.hits / 10) : Math.floor(P.hits / 20));
    if (P.practice) coins = Math.floor(coins / 2);
    const r = md.songs[s.id] || { stars: 0, best: 0, bestAcc: 0, plays: 0, done: false };
    const firstDone = done && !r.done;
    r.plays++; r.stars = Math.max(r.stars || 0, stars); r.top = Math.max(r.top || 0, P.score);   // 'top' replaces the old, much bigger 'best' scores r.bestAcc = Math.max(r.bestAcc || 0, Math.round(acc));
    if (done) r.done = true;
    md.songs[s.id] = r; all.plays++; all.notes += P.hits; all.top = Math.max(all.top || 0, P.score);
    profile.coins += coins;
    Store.save();
    if (!P.play) Sound.play(done ? 'win' : 'lose');   // Play mode already ended with the record scratch
    const res = { done, stars, coins, acc, firstDone };
    setTimeout(() => { if (P && P.song === s) results(res); }, 900);
  }
  function results(r) {
    const s = P.song, list = songs(), nextIdx = P.index + 1;
    const hasNext = nextIdx < list.length && (P.play ? playStars(U.profile()) >= levelNeed(Math.floor(nextIdx / PER_LEVEL)) : r.done);
    const shownStars = Math.min(3, r.stars), crowns = Math.max(0, r.stars - 3);
    U.openModal(
      U.h('h2', { class: r.done ? 'win' : 'lose' }, P.play ? (r.done ? t('songDone') : r.stars ? t('starsGot', r.stars) : t('songOver')) : (r.done ? t('songComplete') : t('songOver'))),
      U.h('p', { class: 'center' }, title(s)),
      U.h('div', { class: 'res-stars' }, [0, 1, 2].map(i => U.h('span', { class: i < shownStars ? 'on' : '', style: `animation-delay:${0.2 + i * 0.25}s` }, '★')), crowns ? U.h('span', { class: 'on crowns' }, '👑' + crowns) : ''),
      U.h('div', { class: 'res-grid' },
        U.h('div', {}, U.h('b', {}, P.score), U.h('small', {}, t('score'))),
        U.h('div', {}, U.h('b', {}, Math.round(r.acc) + '%'), U.h('small', {}, t('accuracy'))),
        U.h('div', {}, U.h('b', {}, P.bestCombo), U.h('small', {}, t('bestCombo'))),
        U.h('div', {}, U.h('b', {}, '+' + r.coins), U.h('small', {}, t('coinsCap')))),
      P.play ? U.h('p', { class: 'goal-line' }, t('playStarsLine')) : U.h('p', { class: 'goal-line' }, `${Math.min(P.hits, nTiles())} / ${nTiles()} ${t('notesPlayed')}`),
      U.h('div', { class: 'row-btns' },
        U.h('button', { class: 'btn btn-ghost', onclick: () => { U.closeModal(); stop(); openMenu(); } }, t('songs')),
        U.h('button', { class: 'btn btn-ghost', onclick: () => { U.closeModal(); start(P.index); } }, t('retry') + ' ↻'),
        hasNext ? U.h('button', { class: 'btn btn-gold', onclick: () => { U.closeModal(); start(nextIdx); } }, t('next') + ' ▶') : ''));
    if (P.phone) $('piano-input').blur();
  }

  // ---------- drawing ----------
  function resize() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * d)); canvas.height = Math.max(1, Math.round(r.height * d));
  }
  function rr(x, y, w, h, r) { cx.beginPath(); if (cx.roundRect) cx.roundRect(x, y, w, h, Math.min(r, h / 2)); else cx.rect(x, y, w, h); }
  function draw() {
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return;
    const d = W / canvas.getBoundingClientRect().width || 1;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    const hue = 212;
    // creative backdrop: shifting night-sky gradient, drifting notes, soft aurora
    const g = cx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#05070d'); g.addColorStop(0.6, `hsl(${hue}, 55%, ${9 + Math.min(P.lap, 4) * 2}%)`); g.addColorStop(1, `hsl(${hue}, 65%, ${17 + Math.min(P.lap, 4) * 2}%)`);
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    for (let k = 0; k < 3; k++) {
      const ay = H * (0.18 + k * 0.17) + Math.sin(P.t * 0.4 + k) * 20 * d;
      const ag = cx.createLinearGradient(0, ay - 60 * d, 0, ay + 60 * d);
      ag.addColorStop(0, 'rgba(0,0,0,0)'); ag.addColorStop(0.5, `hsla(${hue + k * 6}, 90%, 60%, 0.07)`); ag.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = ag; cx.fillRect(0, ay - 60 * d, W, 120 * d);
    }
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    P.notes.forEach(n => {
      cx.fillStyle = `hsla(${hue}, ${n.c === 1 ? 0 : 90}%, ${75 + n.c * 8}%, ${0.12 + 0.1 * n.s})`;
      cx.font = `${Math.round((14 + n.s * 14) * d)}px serif`;
      cx.fillText(n.c === 0 ? '♪' : n.c === 1 ? '♫' : '♩', n.x * W, n.y * H);
    });
    const n = P.keys.length;
    const laneW = Math.min(W / n, (P.play ? 190 : 150) * d), x0 = (W - laneW * n) / 2;
    P.lane = { x0: x0 / d, w: laneW / d };
    const hitY = H - 26 * d;
    const base = P.play ? Math.max(H / 4.2, 88 * d)                    // Play mode: big music-tiles rows
      : Math.max(54 * d, Math.min(H * 0.17, 120 * d));                  // height of a tile of median length
    const pxPerBeat = base / Math.max(P.medGap, 0.0625);
    P.ppb = pxPerBeat / d; P.hcss = H / d; P.nextRect = null; P.lastRect = null;
    for (let c = 0; c < n; c++) {
      cx.fillStyle = c % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.055)';
      cx.fillRect(x0 + c * laneW, 0, laneW, H);
      if (P.pressed[c] > 0) { cx.fillStyle = `hsla(${hue}, 90%, 70%, 0.14)`; cx.fillRect(x0 + c * laneW, 0, laneW, H); P.pressed[c] -= 1 / 60; }
    }
    cx.strokeStyle = 'rgba(255,255,255,0.1)'; cx.lineWidth = 1 * d;
    for (let c = 1; c < n; c++) { cx.beginPath(); cx.moveTo(x0 + c * laneW, 0); cx.lineTo(x0 + c * laneW, H); cx.stroke(); }
    // hit line
    cx.strokeStyle = '#8fd3ff'; cx.lineWidth = 3 * d; cx.shadowColor = cx.strokeStyle; cx.shadowBlur = 14 * d;
    cx.beginPath(); cx.moveTo(x0, hitY); cx.lineTo(x0 + laneW * n, hitY); cx.stroke();
    cx.shadowBlur = 0;
    // tiles: each tile is as tall as the time until the next note, so tiles never overlap
    const font = `700 ${Math.round(Math.min(laneW, base) * 0.34)}px Fredoka, system-ui, sans-serif`;
    if (P.play) drawRows(W, H, d, x0, laneW, hitY, base);
    // Learn mode repeats the song in faster rounds, so tiles continue past the end of the first round
    for (let k = P.next; !P.play && k < P.next + 200; k++) {
      const yb = hitY - (tileBeat(k) - P.beat) * pxPerBeat;      // bottom of the tile
      if (yb < -10) break;
      const nextB = (k + 1) % nTiles() ? tileBeat(k + 1) : tileBeat(k) + Math.max(tileEv(k)[1], P.medGap);
      const h = Math.max(16 * d, Math.min(base * 2.4, (nextB - tileBeat(k)) * pxPerBeat - 4 * d));
      const c = tileCol(k), x = x0 + c * laneW + 4 * d, w = laneW - 8 * d;
      const isNext = k === P.next;
      if (isNext) P.nextRect = { x: x / d, y: (yb - h) / d, w: w / d, h: h / d };
      const lh = hue;
      if (isNext) { cx.shadowColor = `hsl(${lh}, 100%, 70%)`; cx.shadowBlur = 24 * d; }
      rr(x, yb - h, w, h, 12 * d);
      const tg = cx.createLinearGradient(0, yb - h, 0, yb);
      if (P.play) { tg.addColorStop(0, isNext ? '#4aa3ff' : '#1c2433'); tg.addColorStop(1, isNext ? '#1565c0' : '#05070d'); }
      else { tg.addColorStop(0, isNext ? '#ffffff' : '#e9eefb'); tg.addColorStop(1, isNext ? '#c9f3ff' : '#c7d0e6'); }
      cx.fillStyle = tg; cx.fill();
      cx.shadowBlur = 0;
      cx.lineWidth = 3 * d; cx.strokeStyle = isNext ? '#ffffff' : (P.play ? 'rgba(143,211,255,0.55)' : '#1e2536'); cx.stroke();
      if (tileEv(k).length > 3 && h > 26 * d) { cx.fillStyle = 'rgba(255,255,255,0.45)'; rr(x + 8 * d, yb - 12 * d, w - 16 * d, 5 * d, 3 * d); cx.fill(); }
      if (h > 22 * d) {
        cx.fillStyle = P.play ? '#ffffff' : '#1e2536'; cx.font = font;
        const label = !P.started && k === 0 ? (P.play ? t('tapStart') : P.keys[c].toUpperCase() + ' ▶') : (P.play ? '' : P.keys[c].toUpperCase());
        if (label) cx.fillText(label, x + w / 2, yb - Math.min(h, base) / 2);
      }
    }
    // hit pops & red flashes
    P.pops.forEach(p => {
      const a = p.t / 0.4, x = x0 + p.col * laneW + laneW / 2;
      if (p.plus) {
        cx.globalAlpha = a; cx.fillStyle = '#8fd3ff'; cx.font = `700 ${Math.round(26 * d)}px Fredoka, system-ui, sans-serif`;
        cx.fillText('+1', x, hitY - base * 0.6 - (1 - a) * 50 * d); cx.globalAlpha = 1;
        return;
      }
      cx.globalAlpha = a; cx.strokeStyle = p.q === 1 ? '#8fd3ff' : '#ffffff'; cx.lineWidth = 4 * d;
      cx.beginPath(); cx.arc(x, hitY - base / 2, laneW * 0.2 + (1 - a) * laneW * 0.4, 0, Math.PI * 2); cx.stroke();
      cx.globalAlpha = 1;
    });
    P.flashes.forEach(f => {
      const col = f.k != null ? tileCol(f.k) : f.col;
      cx.globalAlpha = Math.min(1, f.t / 0.2); cx.fillStyle = '#ff4d5e';
      if (P.play && f.k != null) { const fy = hitY - (rowStart(f.k) - P.row) * base, fh = rowLenK(f.k) * base - 3 * d; rr(x0 + col * laneW + 2 * d, fy - fh, laneW - 4 * d, fh, 10 * d); }
      else if (P.play) rr(x0 + col * laneW + 2 * d, f.y - base / 2, laneW - 4 * d, base - 3 * d, 10 * d);
      else rr(x0 + col * laneW + 4 * d, hitY - base, laneW - 8 * d, base - 4 * d, 12 * d);
      cx.fill();
      cx.globalAlpha = 1;
    });
    if (P.banner) {
      cx.globalAlpha = Math.min(1, P.banner.t);
      if (P.banner.sub) { cx.fillStyle = 'rgba(5,7,13,0.78)'; const bw = Math.min(W - 16 * d, 520 * d); rr(W / 2 - bw / 2, H * 0.2 - 44 * d, bw, (P.freeze > 0 ? 150 : 108) * d, 18 * d); cx.fill(); }
      cx.fillStyle = '#8fd3ff'; cx.font = `700 ${Math.round(Math.min(40 * d, W / 11))}px Fredoka, system-ui, sans-serif`;
      cx.fillText(P.banner.text, W / 2, H * 0.2);
      cx.font = `600 ${Math.round(18 * d)}px Fredoka, system-ui, sans-serif`; cx.fillStyle = '#fff';
      cx.fillText(P.banner.sub || t('fasterNow'), W / 2, H * 0.2 + 40 * d);
      if (P.freeze > 0) { cx.fillStyle = '#8fd3ff'; cx.font = `700 ${Math.round(34 * d)}px Fredoka, system-ui, sans-serif`; cx.fillText(Math.ceil(P.freeze), W / 2, H * 0.2 + 84 * d); }
      cx.globalAlpha = 1;
    }
    if (P.play) drawCelebration(W, H, d);
    if (!P.loaded && !P.started) {
      cx.fillStyle = 'rgba(30,37,54,0.85)'; const bw = Math.min(W - 20 * d, 300 * d);
      rr(W / 2 - bw / 2, H * 0.3, bw, 44 * d, 22 * d); cx.fill();
      cx.fillStyle = '#fff'; cx.font = `600 ${Math.round(17 * d)}px Fredoka, system-ui, sans-serif`;
      cx.fillText(t('loadingPiano'), W / 2, H * 0.3 + 22 * d);
    }
  }
  // Play mode tiles: one row each, long notes are tall hold tiles that fill up while held
  function drawRows(W, H, d, x0, laneW, hitY, T) {
    P.doneRects = [];
    const font = `700 ${Math.round(Math.min(laneW * 0.21, T * 0.3))}px Fredoka, system-ui, sans-serif`;
    for (let k = Math.max(0, P.next - 6); k < P.next + 80; k++) {
      const len = rowLenK(k), hold = holdK(k), yb = hitY - (rowStart(k) - P.row) * T, h = len * T - 3 * d;
      if (yb - h > H) continue;
      if (yb < -10 * d) break;
      const c = tileCol(k), x = x0 + c * laneW + 2 * d, w = laneW - 4 * d, top = yb - h;
      const done = k < P.next, isNext = k === P.next, fill = P.fill[k] || 0;
      if (isNext) P.nextRect = { x: x / d, y: top / d, w: w / d, h: h / d };
      if (done) P.doneRects.push({ x: x / d, y: top / d, w: w / d, h: h / d });
      if (isNext) { cx.shadowColor = '#4aa3ff'; cx.shadowBlur = 24 * d; }
      rr(x, top, w, h, 10 * d);
      const tg = cx.createLinearGradient(0, top, 0, yb);
      if (done && !hold) { tg.addColorStop(0, 'rgba(143,211,255,0.16)'); tg.addColorStop(1, 'rgba(143,211,255,0.06)'); }
      else { tg.addColorStop(0, isNext ? '#2f86e6' : '#141b28'); tg.addColorStop(1, isNext ? '#0d47a1' : '#05070d'); }
      cx.fillStyle = tg; cx.fill(); cx.shadowBlur = 0;
      cx.lineWidth = 2.5 * d; cx.strokeStyle = isNext ? '#ffffff' : 'rgba(143,211,255,0.45)'; cx.stroke();
      if (hold) {
        // hold tile: a guide line and a dot; the fill climbs from the bottom while held
        cx.fillStyle = 'rgba(143,211,255,0.5)'; cx.fillRect(x + w / 2 - 2 * d, top + 14 * d, 4 * d, h - 40 * d);
        if (fill > 0) {
          const fh = (h - 4 * d) * fill;
          cx.save(); rr(x + 2 * d, yb - 2 * d - fh, w - 4 * d, fh, 8 * d); cx.clip();
          const fg = cx.createLinearGradient(0, yb - fh, 0, yb);
          fg.addColorStop(0, '#ffffff'); fg.addColorStop(1, '#8fd3ff');
          cx.fillStyle = fg; cx.fillRect(x, yb - fh - 2 * d, w, fh + 2 * d); cx.restore();
        }
        cx.fillStyle = fill > 0 ? '#1565c0' : '#ffffff';
        cx.beginPath(); cx.arc(x + w / 2, yb - 22 * d, 10 * d, 0, Math.PI * 2); cx.fill();
      }
      if (isNext) {
        const label = !P.started ? t('tapStart') : hold ? t('holdTile') : '';
        if (label) {
          cx.fillStyle = '#ffffff'; cx.font = font;
          cx.fillText(label, x + w / 2, hold && P.started ? yb - T * 0.55 : yb - h / 2);
        }
      }
    }
  }
  function drawCelebration(W, H, d) {
    P.confetti.forEach(c => {
      cx.save(); cx.translate(c.x * W, c.y * H); cx.rotate(c.rot);
      cx.fillStyle = c.c; cx.fillRect(-5 * d, -3 * d, 10 * d, 6 * d); cx.restore();
    });
    if (!P.celebrate) return;
    // short text; after a whole round the tiles also stop for a moment, with a countdown
    const C = P.celebrate, a = Math.min(1, C.t / 0.4), y = H * 0.2;
    cx.globalAlpha = a; cx.shadowColor = '#000'; cx.shadowBlur = 10 * d;
    cx.fillStyle = '#8fd3ff'; cx.font = `700 ${Math.round(40 * d)}px Fredoka, system-ui, sans-serif`;
    cx.fillText(C.text, W / 2, y);
    if (C.sub) { cx.font = `700 ${Math.round(32 * d)}px Fredoka, system-ui, sans-serif`; cx.fillText(C.sub, W / 2, y + 44 * d); }
    if (C.long) {
      cx.fillStyle = '#ffffff'; cx.font = `600 ${Math.round(20 * d)}px Fredoka, system-ui, sans-serif`;
      cx.fillText(t('fasterNow'), W / 2, y + (C.sub ? 82 : 40) * d);
      if (P.freeze > 0) { cx.fillStyle = '#8fd3ff'; cx.font = `700 ${Math.round(34 * d)}px Fredoka, system-ui, sans-serif`; cx.fillText(Math.ceil(P.freeze), W / 2, y + (C.sub ? 124 : 82) * d); }
    }
    cx.shadowBlur = 0; cx.globalAlpha = 1;
  }
  function buildKeyRow() {
    const row = $('pp-keys'); row.innerHTML = '';
    P.keys.forEach((k, c) => row.append(U.h('div', { class: 'pp-key', 'data-c': c }, k.toUpperCase())));
  }
  function pressKeyRow(c) {
    const el = document.querySelector(`#pp-keys .pp-key[data-c="${c}"]`);
    if (el) { el.classList.remove('down'); void el.offsetWidth; el.classList.add('down'); }
  }
  function hud() {
    if (!P) return;
    $('pp-score').textContent = P.score;
    $('pp-combo').textContent = P.combo > 1 ? 'x' + P.combo : '';
    const L = lives(), lost = Math.min(L, P.misses + P.wrongs);
    $('pp-lives').textContent = P.practice ? t('practice') : '♥'.repeat(L - lost) + '♡'.repeat(lost);
    $('pp-progress').style.width = ((P.next % nTiles()) / nTiles() * 100) + '%';
    const st = P.stars || 0;
    $('pp-laps').textContent = P.play ? '★'.repeat(Math.min(3, st)) + '☆'.repeat(Math.max(0, 3 - st)) + (st > 3 ? ' 👑' + (st - 3) : '')
      : P.lap > 0 ? '🔁 ' + t('roundN', P.lap + 1) + ' · +' + Math.round((Math.pow(LAP_SPEEDUP, P.lap) - 1) * 100) + '%' : '';
    const nk = tileCol(P.next);
    document.querySelectorAll('#pp-keys .pp-key').forEach(el => el.classList.toggle('next', +el.dataset.c === nk));
  }
  function focusInput() { const i = $('piano-input'); i.value = ''; try { i.focus({ preventScroll: true }); } catch (e) { i.focus(); } }
  function pause() {
    if (!P || P.over) return;
    P.paused = true; if (P.play) release();
    PianoAudio.stopAcc();
    if (P.rec) P.rec.audio.pause();
    U.openModal(U.h('h2', {}, t('paused')),
      U.h('div', { class: 'row-btns', style: 'justify-content:center' },
        U.h('button', { class: 'btn btn-ghost', onclick: () => { U.closeModal(); stop(); openMenu(); } }, t('songs')),
        U.h('button', { class: 'btn btn-ghost', onclick: () => { U.closeModal(); start(P.index); } }, t('restart')),
        !P.play && P.lap > 0 ? U.h('button', { class: 'btn btn-ghost', onclick: () => { U.closeModal(); P.paused = false; finish(); } }, t('finishNow') + ' ✓') : '',
        U.h('button', { class: 'btn btn-gold', onclick: () => { U.closeModal(); P.paused = false; if (P.rec && P.started && !(P.freeze > 0)) P.rec.audio.play().catch(() => {}); if (P.phone && !P.play) focusInput(); } }, t('resume') + ' ▶')));
  }

  function init(helpers) {
    U = helpers;
    canvas = $('piano-canvas'); cx = canvas.getContext('2d');
    document.addEventListener('keydown', e => {
      if (U.screen() !== 'scr-piano' || e.target === $('piano-input')) return;
      if (!$('modal').classList.contains('hidden')) return;
      if (e.key === 'Escape') { pause(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key.length === 1 && P && !P.play) { e.preventDefault(); key(e.key); }
    });
    const inp = $('piano-input');
    inp.addEventListener('input', () => { const v = inp.value; inp.value = ''; if ($('modal').classList.contains('hidden')) for (const ch of v) key(ch); });
    $('pp-stage').addEventListener('pointerdown', e => {
      if (!P || e.target.closest('button')) return;
      if (P.play) {
        e.preventDefault();
        if (!$('modal').classList.contains('hidden') || !P.lane) return;
        const r = canvas.getBoundingClientRect();
        const px = e.clientX - r.left, py = e.clientY - r.top, R = P.nextRect, pad = 8;
        const inR = R => R && px >= R.x - pad && px <= R.x + R.w + pad && py >= R.y - pad && py <= R.y + R.h + pad;
        if (P.over) return;
        if (inR(P.lastRect)) return;                              // a second tap on the tile just played: harmless
        if (inR(R)) { P.lastRect = R; P.nextRect = null; playTap(e.pointerId); return; }   // the next tile's box is known only after the next frame
        if (!P.started) return;                                   // only the START tile starts the round
        if (P.freeze > 0) return;                                 // break between rounds: stray taps don't count
        if ((P.doneRects || []).some(inR)) return;                // tiles already played are safe to touch
        const c = Math.floor((px - P.lane.x0) / P.lane.w);
        missTap(c >= 0 && c < P.keys.length ? c : tileCol(P.next), py * (canvas.width / r.width));
        return;
      }
      if (P.phone) focusInput();
    });
    ['pointerup', 'pointercancel'].forEach(ev => window.addEventListener(ev, e => release(e.pointerId)));
    // long presses on the tiles must not open the copy / paste menu
    $('scr-piano').addEventListener('contextmenu', e => e.preventDefault());
    $('scr-piano').addEventListener('selectstart', e => e.preventDefault());
    $('btn-pp-pause').addEventListener('click', pause);
    $('btn-pm-back').addEventListener('click', openHome);
    $('btn-ph-back').addEventListener('click', () => U.back());
    $('btn-ph-play').addEventListener('click', () => openMenu('play'));
    $('btn-ph-learn').addEventListener('click', () => openMenu('learn'));
    document.querySelectorAll('.btn-sheets').forEach(b => b.addEventListener('click', openSheets));
    window.addEventListener('resize', () => { if (U.screen() === 'scr-piano') resize(); });
  }
  return { init, openHome, openMenu, stop, resize, data, songs, sheetMusic, playStars, state: () => P };
})();
