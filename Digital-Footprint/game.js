/**
 * Digital Footprint: Your Online Life
 * Game Edukasi Interaktif Berbasis Web — Etika Profesi (Kelompok 15)
 */

// ==================== AUDIO ENGINE (Cozy Lo-Fi "Kos Malam" Theme + Soft SFX) ====================
// Musik latar: lo-fi chillhop hangat ~78 BPM, swing ringan, Rhodes, pad lembut,
// melodi kalimba/music-box dengan echo, brush drums, dan sedikit crackle vinyl.
// Semua disintesis langsung di browser (tanpa file audio eksternal).
const AudioEngine = (() => {
  let ctx = null;
  let noiseBuffer = null;
  let impulseBuffer = null;
  let crackleBuffer = null;
  let musicEnabled = false;
  let sfxEnabled = true;
  let schedulerTimer = null;
  let bus = null;
  let stepIdx = 0;
  let nextTime = 0;

  const BPM = 78;
  const STEP = 60 / BPM / 4; // durasi satu step (16th note)
  const SWING = STEP * 0.2;  // step ganjil sedikit "ngaret" -> groove santai
  const STEPS_PER_BAR = 16;
  const BARS = 8;

  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // Progresi 8 birama: Fmaj7 - Em7 - Dm7 - Cmaj7 | Am7 - Dm9 - G7sus - Cmaj9
  const bars = [
    { bass: 41, chord: [53, 57, 60, 64] }, // Fmaj7
    { bass: 40, chord: [52, 55, 59, 62] }, // Em7
    { bass: 38, chord: [50, 53, 57, 60] }, // Dm7
    { bass: 36, chord: [52, 55, 59, 60] }, // Cmaj7
    { bass: 45, chord: [52, 55, 57, 60] }, // Am7
    { bass: 38, chord: [53, 57, 60, 64] }, // Dm9
    { bass: 43, chord: [53, 55, 60, 62] }, // G7sus4
    { bass: 36, chord: [52, 55, 59, 62] }  // Cmaj9
  ];

  // Melodi kalimba: [step(0-15), nada MIDI, panjang dalam step]
  const melody = [
    [[2, 76, 2], [4, 79, 3], [7, 81, 3], [10, 79, 4]],
    [[0, 79, 3], [3, 76, 3], [6, 74, 2], [8, 76, 6]],
    [[2, 74, 2], [4, 77, 3], [7, 76, 3], [10, 74, 4]],
    [[0, 72, 4], [4, 76, 4], [8, 79, 4], [12, 76, 4]],
    [[2, 81, 2], [4, 79, 3], [7, 76, 3], [10, 79, 4]],
    [[0, 77, 3], [3, 76, 3], [6, 74, 2], [8, 72, 4], [12, 76, 4]],
    [[2, 74, 2], [4, 72, 3], [7, 74, 3], [10, 77, 4]],
    [[0, 76, 6], [6, 79, 4], [10, 76, 2], [12, 72, 4]]
  ];

  // ---------- Context & buffer helpers ----------
  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume();
    }
    if (ctx && !noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.25);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx && !impulseBuffer) {
      // Reverb ruangan kecil yang hangat (noise yang meluruh + di-lowpass)
      const len = Math.floor(ctx.sampleRate * 2.4);
      impulseBuffer = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulseBuffer.getChannelData(ch);
        let last = 0;
        for (let i = 0; i < len; i++) {
          last = last * 0.65 + (Math.random() * 2 - 1) * 0.35;
          data[i] = last * Math.pow(1 - i / len, 3);
        }
      }
    }
    if (ctx && !crackleBuffer) {
      // Crackle vinyl: desis tipis + "pop" kecil acak
      const len = Math.floor(ctx.sampleRate * 4);
      crackleBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = crackleBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.05;
      let pos = Math.floor(ctx.sampleRate * 0.1);
      while (pos < len - 64) {
        const amp = 0.25 + Math.random() * 0.75;
        for (let k = 0; k < 40; k++) {
          data[pos + k] += (Math.random() * 2 - 1) * amp * Math.pow(1 - k / 40, 2);
        }
        pos += Math.floor(ctx.sampleRate * (0.12 + Math.random() * 0.5));
      }
    }
  }

  // ---------- Music bus (master chain, reverb, echo, tape wobble) ----------
  function buildBus() {
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.6, now + 1.2); // fade-in halus

    const tone = ctx.createBiquadFilter(); // sentuhan "lo-fi": buang desis tinggi
    tone.type = "lowpass";
    tone.frequency.value = 6000;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;

    out.connect(tone);
    tone.connect(comp);
    comp.connect(ctx.destination);

    const dry = ctx.createGain();
    dry.connect(out);

    // Reverb
    const revIn = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = impulseBuffer;
    const revOut = ctx.createGain();
    revOut.gain.value = 0.55;
    revIn.connect(convolver);
    convolver.connect(revOut);
    revOut.connect(out);

    // Echo dotted-eighth untuk melodi
    const delayIn = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = (60 / BPM) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = "lowpass";
    delayTone.frequency.value = 2400;
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.6;
    delayIn.connect(delay);
    delay.connect(delayTone);
    delayTone.connect(fb);
    fb.connect(delay);
    delayTone.connect(delayOut);
    delayOut.connect(out);
    delayOut.connect(revIn);

    // Tape wobble: LFO lambat pada detune
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.45;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 7; // cents
    lfo.connect(lfoGain);
    lfo.start(now);

    // Crackle vinyl
    const crackle = ctx.createBufferSource();
    crackle.buffer = crackleBuffer;
    crackle.loop = true;
    const crackleHp = ctx.createBiquadFilter();
    crackleHp.type = "highpass";
    crackleHp.frequency.value = 1400;
    const crackleGain = ctx.createGain();
    crackleGain.gain.value = 0.045;
    crackle.connect(crackleHp);
    crackleHp.connect(crackleGain);
    crackleGain.connect(out);
    crackle.start(now);

    return { out, dry, revIn, delayIn, lfo, lfoGain, crackle };
  }

  function stopBus(b) {
    if (!b || !ctx) return;
    const t = ctx.currentTime;
    try {
      b.out.gain.cancelScheduledValues(t);
      b.out.gain.setValueAtTime(Math.max(b.out.gain.value, 0.0001), t);
      b.out.gain.linearRampToValueAtTime(0.0001, t + 0.45);
    } catch (e) { /* abaikan */ }
    setTimeout(() => {
      try { b.lfo.stop(); } catch (e) { /* abaikan */ }
      try { b.crackle.stop(); } catch (e) { /* abaikan */ }
      try { b.out.disconnect(); } catch (e) { /* abaikan */ }
    }, 650);
  }

  function route(node, rev = 0, del = 0) {
    node.connect(bus.dry);
    if (rev > 0) {
      const g = ctx.createGain();
      g.gain.value = rev;
      node.connect(g);
      g.connect(bus.revIn);
    }
    if (del > 0) {
      const g = ctx.createGain();
      g.gain.value = del;
      node.connect(g);
      g.connect(bus.delayIn);
    }
  }

  // ---------- Instruments ----------
  function playKick(t, vol = 0.3) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.13);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    route(gain);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  function playBrush(t, vol = 0.07) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 2200;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
    src.connect(filter);
    filter.connect(gain);
    route(gain, 0.18);
    src.start(t, Math.random() * 0.05);
    src.stop(t + 0.18);
  }

  function playHat(t, vol = 0.03) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 8000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
    src.connect(filter);
    filter.connect(gain);
    route(gain);
    src.start(t, Math.random() * 0.15);
    src.stop(t + 0.05);
  }

  function playBass(t, midi, dur = 0.7, vol = 0.16) {
    const f = mtof(midi);
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator(); // harmonik tipis agar terdengar di speaker HP
    const gain = ctx.createGain();
    const gain2 = ctx.createGain();
    osc.type = "sine";
    osc2.type = "triangle";
    osc.frequency.setValueAtTime(f, t);
    osc2.frequency.setValueAtTime(f * 2, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    gain2.gain.value = 0.2;
    osc.connect(gain);
    osc2.connect(gain2);
    gain2.connect(gain);
    route(gain);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + dur + 0.05);
    osc2.stop(t + dur + 0.05);
  }

  // Rhodes: carrier sine + modulator FM yang cepat meluruh (suara "tine")
  function playRhodesNote(t, midi, dur, vol) {
    const f = mtof(midi);
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const gain = ctx.createGain();
    carrier.type = "sine";
    mod.type = "sine";
    carrier.frequency.setValueAtTime(f, t);
    mod.frequency.setValueAtTime(f, t);
    modGain.gain.setValueAtTime(f * 1.6, t);
    modGain.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.35);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    bus.lfoGain.connect(carrier.detune);
    carrier.connect(gain);
    route(gain, 0.35);
    carrier.start(t);
    mod.start(t);
    carrier.stop(t + dur + 0.05);
    mod.stop(t + dur + 0.05);
  }

  function playRhodes(t, notes, dur = 1.6, vel = 1) {
    notes.forEach((m, i) => playRhodesNote(t + i * 0.014, m, dur, 0.035 * vel));
  }

  // Pad lembut yang menahan akord sepanjang birama
  function playPad(t, notes, dur) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 650;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(1, t + 0.9);
    gain.gain.setValueAtTime(1, t + dur - 0.8);
    gain.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    filter.connect(gain);
    route(gain, 0.5);
    notes.slice(0, 3).forEach((m) => {
      [-6, 6].forEach((cents) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(mtof(m - 12), t);
        osc.detune.setValueAtTime(cents, t);
        bus.lfoGain.connect(osc.detune);
        g.gain.value = 0.009;
        osc.connect(g);
        g.connect(filter);
        osc.start(t);
        osc.stop(t + dur + 0.7);
      });
    });
  }

  // Kalimba / music box
  function playKalimba(t, midi, dur) {
    const f = mtof(midi);
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const gainOv = ctx.createGain();
    osc.type = "sine";
    overtone.type = "sine";
    osc.frequency.setValueAtTime(f, t);
    overtone.frequency.setValueAtTime(f * 4.01, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.075, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    gainOv.gain.setValueAtTime(0.22, t);
    gainOv.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain);
    overtone.connect(gainOv);
    gainOv.connect(gain);
    route(gain, 0.45, 0.5);
    osc.start(t);
    overtone.start(t);
    osc.stop(t + dur + 0.05);
    overtone.stop(t + dur + 0.05);
  }

  // ---------- Sequencer (lookahead scheduler, timing stabil) ----------
  function scheduleStep(i, baseTime) {
    const s = i % STEPS_PER_BAR;
    const barIdx = Math.floor(i / STEPS_PER_BAR) % BARS;
    const loopIdx = Math.floor(i / (STEPS_PER_BAR * BARS));
    const bar = bars[barIdx];
    const t = baseTime + (s % 2 === 1 ? SWING : 0);
    const beat = 60 / BPM;

    // Drums
    if (s === 0) playKick(t, 0.3);
    if (s === 10) playKick(t, 0.22);
    if (barIdx % 2 === 1 && s === 14) playKick(t, 0.14);
    if (s === 4 || s === 12) playBrush(t, 0.07);
    if ((barIdx === 3 || barIdx === 7) && s === 15) playBrush(t, 0.03);
    if (s % 2 === 0) playHat(t, s % 4 === 0 ? 0.032 : 0.02);
    else if (s === 3 || s === 11 || s === 15) playHat(t, 0.01);

    // Bass
    if (s === 0) playBass(t, bar.bass, beat * 1.6, 0.17);
    if (s === 7) playBass(t, bar.bass, beat * 0.5, 0.1);
    if (s === 10) playBass(t, bar.bass + 12, beat * 0.6, 0.08);
    if (barIdx % 2 === 0 && s === 14) playBass(t, bar.bass + 7, beat * 0.5, 0.08);

    // Rhodes comping
    if (s === 0) {
      playRhodes(t, bar.chord, beat * 3, 1);
      playPad(t, bar.chord, STEP * STEPS_PER_BAR);
    }
    if (s === 6) playRhodes(t, bar.chord.slice(1), beat * 0.9, 0.55);
    if (s === 11 && barIdx % 2 === 0) playRhodes(t, bar.chord.slice(1), beat * 0.7, 0.4);

    // Melodi kalimba (selang-seling per putaran supaya tidak membosankan)
    if (loopIdx % 2 === 0) {
      melody[barIdx].forEach(([ms, midi, len]) => {
        if (ms === s) playKalimba(t, midi, Math.max(0.5, len * STEP * 1.8));
      });
    }
  }

  function scheduler() {
    if (!musicEnabled || !ctx || !bus) return;
    const lookahead = document.hidden ? 1.2 : 0.22;
    // Jika tab sempat dibekukan browser, lompati ke waktu sekarang (tanpa ledakan not)
    if (nextTime < ctx.currentTime - 0.1) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + lookahead) {
      scheduleStep(stepIdx, nextTime);
      nextTime += STEP;
      stepIdx++;
    }
  }

  // ---------- SFX (tidak diubah) ----------
  function playTone(freq, duration, type = "sine", volume = 0.04) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playSfx(kind) {
    if (!sfxEnabled) return;
    ensureContext();
    if (kind === "click") playTone(520, 0.06, "sine", 0.035);
    if (kind === "notify") {
      playTone(660, 0.08, "sine", 0.04);
      setTimeout(() => playTone(880, 0.11, "sine", 0.04), 80);
    }
    if (kind === "good") {
      playTone(523.25, 0.1, "sine", 0.045);
      setTimeout(() => playTone(659.25, 0.12, "sine", 0.045), 90);
      setTimeout(() => playTone(783.99, 0.16, "sine", 0.045), 180);
    }
    if (kind === "bad") {
      playTone(300, 0.12, "triangle", 0.04);
      setTimeout(() => playTone(230, 0.18, "triangle", 0.04), 120);
    }
  }

  function setMusic(on) {
    musicEnabled = on;
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    if (bus) {
      stopBus(bus);
      bus = null;
    }
    if (on) {
      ensureContext();
      if (!ctx) { musicEnabled = false; return; }
      bus = buildBus();
      stepIdx = 0;
      nextTime = ctx.currentTime + 0.12;
      scheduler();
      schedulerTimer = setInterval(scheduler, 40);
    }
  }

  function setSfx(on) {
    sfxEnabled = on;
  }

  return { playSfx, setMusic, setSfx, isMusicOn: () => musicEnabled };
})();

// ==================== GAME DATA ====================
const INTRO_SLIDES = [
  {
    bg: "bg-room",
    pill: "Pagi Hari — Kamar Kos Nara",
    speaker: null,
    mood: "neutral",
    text: "Pagi ini matahari udah nembus jendela kosan. Alarm bunyi terus, kopi masih ngebul, dan HP udah rame sama notif."
  },
  {
    bg: "bg-room",
    pill: "Pagi Hari — Kamar Kos Nara",
    speaker: "Nara",
    mood: "happy",
    text: "\"Hai! Aku Nara, anak semester 3. Hari ini jadwalku lumayan padet dari ngampus, ngerjain tugas kelompok, sampe nongkrong di kafe. Yuk temenin aku biar nggak salah langkah di dunia maya!\""
  }
];

const SCENARIOS = [
  {
    id: "s1",
    bg: "bg-room",
    pill: "HARI 1 — SKENARIO 1/5",
    title: "SKENARIO 01 — Izin Aplikasi",
    bestChoiceId: "B",
    phoneTitle: "📱 Ponsel Nara · SnapNgobrol",
    phoneHtml: `
      <p><strong>SnapNgobrol</strong> minta akses ke:</p>
      <ul class="phone-list">
        <li>📍 Lokasi Kamu (Sepanjang Waktu)</li>
        <li>👥 Semua Kontak HP</li>
        <li>🖼️ Galeri Foto &amp; Video</li>
      </ul>
    `,
    speaker: "Nara",
    mood: "worried",
    prompt: "Kamu baru download SnapNgobrol, aplikasi chat yang lagi viral. Pas baru dibuka, langsung muncul pop-up izin. \"Hah, kok minta semuanya sih? Padahal aku cuma mau chat doang...\"",
    choices: [
      {
        id: "A",
        label: "A. Izinkan Semua (Allow All)",
        statusLevel: "bad",
        statusLabel: "Waduh, Bahaya",
        mood: "shocked",
        deltas: { privacy: -15, security: -5, exposure: 20 },
        phoneResultHtml: `<div class="phone-warn">⚠️ Lokasi, Kontak, &amp; Galeri aktif semua.<br/>Aplikasi bebas ngintip data di belakang layar.</div>`,
        feedback: "Waduh, jangan asal pencet 'Allow All' biar cepet dong! Aplikasi jadi bisa nyedot daftar kontak temenmu sama riwayat lokasi tanpa alasan yang jelas.",
        ethicsNote: "Prinsip Least Privilege & UU PDP: Kasih izin seperlunya aja yang sesuai sama fungsi utama aplikasinya.",
        reviewSummary: "Kamu langsung pencet izinkan semua, jadi aplikasi bebas ngakses lokasi sama galeri.",
        reviewTip: "Lain kali cek satu-satu izinnya—kalau cuma buat chat, nggak butuh akses lokasi terus-terusan."
      },
      {
        id: "B",
        label: "B. Pilih Izin Seperlunya",
        statusLevel: "good",
        statusLabel: "Aman Banget",
        mood: "happy",
        deltas: { privacy: 15, security: 10, exposure: -10 },
        phoneResultHtml: `<div class="phone-success">✅ Cuma izin dasar chat yang nyala.<br/>Lokasi &amp; Galeri aman terkendali.</div>`,
        feedback: "Cakep! Kamu pilah dulu mana yang beneran dibutuhin buat chat. Data pribadimu tetap aman tanpa ganggu fitur utamanya.",
        ethicsNote: "Pasal 20 UU PDP: Kamu punya hak penuh buat milih dan membatasi data pribadi apa aja yang boleh diproses aplikasi.",
        reviewSummary: "Kamu milih buat nyaring izin aplikasi dan cuma ngasih akses yang emang dibutuhin.",
        reviewTip: "Kebiasaan mantap! Ini cara paling pas biar aplikasi tetep jalan tapi privasi nggak jebol."
      },
      {
        id: "C",
        label: "C. Tolak Semua & Hapus",
        statusLevel: "mid",
        statusLabel: "Aman, Tapi Ribet",
        mood: "neutral",
        deltas: { privacy: 10, security: 5, exposure: -5 },
        phoneResultHtml: `<div class="phone-success">🛡️ Semua izin ditolak.<br/>Aplikasinya langsung kamu uninstall.</div>`,
        feedback: "Aman banget sih, nggak ada data yang bocor. Cuma sayangnya kamu jadi ketinggalan info di grup temen-temenmu.",
        ethicsNote: "Tips: Nolak aplikasi yang rakus data itu wajar kok, atau kamu bisa ajak temen pindah ke aplikasi chat yang lebih ramah privasi.",
        reviewSummary: "Kamu langsung nolak semua izin dan hapus aplikasinya biar aman total.",
        reviewTip: "Aman sih, tapi sebenernya masih bisa dipakai kalau kamu cuma matiin izin yang nggak penting."
      }
    ]
  },
  {
    id: "s2",
    bg: "bg-room",
    pill: "HARI 1 — SKENARIO 2/5",
    title: "SKENARIO 02 — Chat Mencurigakan",
    bestChoiceId: "C",
    phoneTitle: "📩 Pesan Masuk · +62 812-XXXX-991",
    phoneHtml: `
      <div class="phone-alert">
        <strong>[ADMIN AKADEMIK KAMPUS]</strong><br/>
        Akun portal mahasiswa kamu bakal diblokir dalam 2 jam! Buruan verifikasi NIM &amp; password di:<br/>
        <u>http://portal-kampus-verif.xyz</u>
      </div>
    `,
    speaker: "Nara",
    mood: "worried",
    prompt: "Pas lagi siap-siap ngampus, ada chat masuk dari nomor asing ngaku Admin Kampus. \"Hah, beneran mau diblokir? Tapi kok link-nya mencurigakan gini ya...\"",
    choices: [
      {
        id: "A",
        label: "A. Klik Link & Isi Password",
        statusLevel: "bad",
        statusLabel: "Kena Phishing!",
        mood: "shocked",
        deltas: { privacy: -15, security: -25, exposure: 20 },
        phoneResultHtml: `<div class="phone-warn">🚨 Password terkirim ke web palsu!<br/>Akun portalmu bisa langsung dibajak.</div>`,
        feedback: "Aduh, itu jebakan phishing! Pelaku sengaja nakut-nakutin pakai batas waktu 2 jam biar kamu panik dan langsung nyerahin password.",
        ethicsNote: "Ingat ya: Pihak kampus resmi nggak bakal pernah minta password lewat chat pribadi atau link aneh.",
        reviewSummary: "Kamu sempet klik link-nya dan masukin data login karena panik takut diblokir.",
        reviewTip: "Kalau ada pesan yang buru-buru dan pakai domain aneh (.xyz), langsung curiga dan jangan diklik!"
      },
      {
        id: "B",
        label: "B. Balas Chat Buat Nanya",
        statusLevel: "mid",
        statusLabel: "Kurang Aman",
        mood: "worried",
        deltas: { privacy: -5, security: -5, exposure: 5 },
        phoneResultHtml: `<div class="phone-warn">⚠️ Nomormu ketahuan aktif.<br/>Siap-siap dapet rayuan atau spam lanjutan.</div>`,
        feedback: "Mending nggak usah dibales, soalnya itu ngasih tahu penipu kalau nomormu aktif dan gampang dipancing ngobrol.",
        ethicsNote: "Tips Aman: Kalau ragu soal info akademik, langsung cek website resmi kampus atau tanya ke grup angkatan.",
        reviewSummary: "Kamu bales chat-nya buat mastiin, yang bikin nomormu ditandai aktif sama pengirim.",
        reviewTip: "Nggak usah diladenin—langsung konfirmasi ke web resmi kampus aja."
      },
      {
        id: "C",
        label: "C. Cek Pengirim, Blokir & Lapor",
        statusLevel: "good",
        statusLabel: "Waspada Banget",
        mood: "happy",
        deltas: { privacy: 10, security: 20, exposure: -10 },
        phoneResultHtml: `<div class="phone-success">✅ Nomor diblokir &amp; dilaporin.<br/>Link nggak disentuh sama sekali.</div>`,
        feedback: "Pinter banget! Kamu sadar domain link-nya mencurigakan, nggak ngeklik sama sekali, terus langsung blokir dan laporin ke pihak kampus.",
        ethicsNote: "Etika Profesi TI: Ngelaporin kasus phishing itu ngebantu banget biar mahasiswa lain nggak ikut jadi korban.",
        reviewSummary: "Kamu langsung nyadar itu penipuan, nggak klik link, terus blokir dan laporin.",
        reviewTip: "Mantap! Sikap skeptis sama link asing ini wajib banget dipertahanin."
      }
    ]
  },
  {
    id: "s3",
    bg: "bg-campus",
    pill: "HARI 1 — SKENARIO 3/5",
    title: "SKENARIO 03 — Medsos & Jejak Digital",
    bestChoiceId: "B",
    phoneTitle: "📸 Draft Story · Media Sosial",
    phoneHtml: `
      <p><strong>Foto:</strong> Selfie sambil megang KTM baru (NIM, Nama Lengkap, &amp; Tanggal Lahir kelihatan jelas).</p>
      <p><strong>Tag Lokasi:</strong> Gedung Fasilkom · Live</p>
    `,
    speaker: "Nara",
    mood: "happy",
    prompt: "Sampai di kampus, kamu seneng banget baru dapet KTM dan pengen update Story. \"Fotonya estetik sih! Tapi NIM sama tanggal lahirku kelihatan jelas banget...\"",
    choices: [
      {
        id: "A",
        label: "A. Langsung Gas Posting + Lokasi",
        statusLevel: "bad",
        statusLabel: "Oversharing!",
        mood: "shocked",
        deltas: { privacy: -20, security: -10, exposure: 25 },
        phoneResultHtml: `<div class="phone-warn">⚠️ Foto KTM &amp; lokasi live kebuka ke publik.<br/>Data pribadimu gampang disalahgunakan.</div>`,
        feedback: "Waduh, posting kartu identitas plus lokasi real-time itu bahaya banget! Orang asing bisa pakai data itu buat pinjol ilegal atau ngelacak posisimu.",
        ethicsNote: "UU PDP (Pasal 4): NIM, nama lengkap, dan tanggal lahir itu data pribadi yang wajib dijaga biar nggak disalahgunakan.",
        reviewSummary: "Kamu langsung posting foto KTM lengkap sama tag lokasi tanpa disensor.",
        reviewTip: "Jangan pernah umbar kartu identitas di medsos—selalu tutup atau blur bagian sensitifnya dulu."
      },
      {
        id: "B",
        label: "B. Blur KTM & Matiin Lokasi",
        statusLevel: "good",
        statusLabel: "Cerdas Bermedsos",
        mood: "happy",
        deltas: { privacy: 15, security: 10, exposure: -10 },
        phoneResultHtml: `<div class="phone-success">✅ Bagian sensitif udah di-blur.<br/>Tag lokasi real-time dimatiin.</div>`,
        feedback: "Nah ini baru keren! Tetep bisa eksis update Story tanpa ngorbanin data pribadi. Nyensor info sensitif sebelum posting itu kebiasaan digital yang sehat.",
        ethicsNote: "Literasi Digital: Main medsos itu boleh banget, asal ngerti batasan mana yang aman dijadiin jejak digital.",
        reviewSummary: "Kamu nyensor data di KTM dan matiin tag lokasi sebelum di-upload ke Story.",
        reviewTip: "Pas banget! Tetap seru update Story tanpa bikin data pribadi bocor."
      },
      {
        id: "C",
        label: "C. Batalin Posting Sama Sekali",
        statusLevel: "mid",
        statusLabel: "Aman, Tapi Sayang",
        mood: "neutral",
        deltas: { privacy: 10, security: 5, exposure: -5 },
        phoneResultHtml: `<div class="phone-success">🛡️ Draft dihapus.<br/>Nggak ada foto yang di-upload.</div>`,
        feedback: "Datamu emang aman sih, tapi sebenernya nggak perlu sampe takut posting kok—cukup kasih stiker atau blur di bagian KTM-nya aja udah beres.",
        ethicsNote: "Catatan: Literasi digital itu bukan berarti anti medsos, tapi tahu cara main yang aman.",
        reviewSummary: "Kamu milih buat batal posting sama sekali daripada ambil risiko.",
        reviewTip: "Aman sih, tapi lain kali cukup sensor bagian datanya aja biar tetep bisa berbagi momen."
      }
    ]
  },
  {
    id: "s4",
    bg: "bg-cafe",
    pill: "HARI 1 — SKENARIO 4/5",
    title: "SKENARIO 04 — Wi-Fi Publik & 2FA",
    bestChoiceId: "C",
    phoneTitle: "📶 Wi-Fi · Kafe_Gratis_NoPass",
    phoneHtml: `
      <div class="phone-alert">
        <strong>Jaringan Terbuka (Open Network):</strong><br/>
        Wi-Fi ini nggak pakai password &amp; nggak terenkripsi. Kamu lagi mau transfer uang kas lewat m-Banking.
      </div>
    `,
    speaker: "Nara",
    mood: "worried",
    prompt: "Sorenya kamu nugas di kafe dan harus buru-buru transfer uang kas kelompok. \"Wi-Fi kafenya kenceng sih, tapi kok nggak pakai password ya?\"",
    choices: [
      {
        id: "A",
        label: "A. Tetep Login Pakai Wi-Fi Gratis",
        statusLevel: "bad",
        statusLabel: "Rawan Disadap!",
        mood: "shocked",
        deltas: { privacy: -15, security: -20, exposure: 15 },
        phoneResultHtml: `<div class="phone-warn">🚨 Transaksi lewat jaringan terbuka.<br/>Lalu lintas datamu gampang diintip orang lain.</div>`,
        feedback: "Bahaya, bro! Login akun bank atau email utama di Wi-Fi publik tanpa password itu rawan disadap sama orang yang satu jaringan.",
        ethicsNote: "Keamanan Jaringan: Hindari buka m-Banking atau login akun penting pas lagi numpang Wi-Fi gratisan.",
        reviewSummary: "Kamu tetep lanjut login dan transaksi pakai Wi-Fi kafe yang terbuka.",
        reviewTip: "Kalau urusan duit atau akun penting, selalu pindah ke kuota pribadi ya!"
      },
      {
        id: "B",
        label: "B. Pakai Wi-Fi, Tanpa 2FA",
        statusLevel: "mid",
        statusLabel: "Masih Berisiko",
        mood: "worried",
        deltas: { privacy: -5, security: -10, exposure: 10 },
        phoneResultHtml: `<div class="phone-warn">⚠️ Cuma ngandelin password doang.<br/>Kalau bocor, akun langsung kebuka.</div>`,
        feedback: "Tanpa Verifikasi 2 Langkah (2FA), kalau password kamu sampe ketahuan di jaringan publik, orang lain bisa langsung masuk tanpa halangan.",
        ethicsNote: "Tips Keamanan: Nyalain 2FA di semua akun penting biar ada gembok tambahannya.",
        reviewSummary: "Kamu pakai Wi-Fi publik dan akunmu belum dilindungi verifikasi 2 langkah (2FA).",
        reviewTip: "Aktifin 2FA mulai sekarang, dan hindari jaringan publik buat akun sensitif."
      },
      {
        id: "C",
        label: "C. Pindah Kuota HP + Nyalain 2FA",
        statusLevel: "good",
        statusLabel: "Akun Kokoh!",
        mood: "happy",
        deltas: { privacy: 10, security: 20, exposure: -10 },
        phoneResultHtml: `<div class="phone-success">✅ Pindah ke data seluler pribadi.<br/>Verifikasi 2 Langkah (2FA) aktif.</div>`,
        feedback: "Mantap jiwa! Kamu langsung matiin Wi-Fi, pindah ke kuota pribadi buat transfer, dan pastiin 2FA nyala. Aman sentosa!",
        ethicsNote: "Kebiasaan Bagus: Pisahin mana jaringan buat streaming santai dan mana yang buat transaksi sensitif.",
        reviewSummary: "Kamu pindah ke kuota HP pribadi buat transaksi dan mastiin 2FA aktif.",
        reviewTip: "Sempurna! Ini standar aman paling oke pas lagi kerja di tempat umum."
      }
    ]
  },
  {
    id: "s5",
    bg: "bg-campus",
    pill: "HARI 1 — SKENARIO 5/5",
    title: "SKENARIO 05 — Etika Privasi Teman",
    bestChoiceId: "B",
    phoneTitle: "📷 Kamera · Ruang Diskusi Kampus",
    phoneHtml: `
      <p>Kamu motret suasana kerja kelompok buat di-upload ke Story.</p>
      <div class="phone-alert">
        Di belakang, kelihatan <strong>temenmu lagi ketiduran mangap</strong> dan <strong>layar laptopnya nampilin file nilai &amp; chat pribadi</strong>.
      </div>
    `,
    speaker: "Nara",
    mood: "worried",
    prompt: "Sebelum balik, kamu foto momen kerja kelompok. Pas dicek lagi, muka temenmu lagi aib banget dan layar laptopnya kebaca jelas. \"Lucu sih buat becandaan, tapi kasian juga nggak sih...\"",
    choices: [
      {
        id: "A",
        label: "A. Langsung Upload Buat Becandaan",
        statusLevel: "bad",
        statusLabel: "Nggak Etis!",
        mood: "shocked",
        deltas: { privacy: -20, security: -5, exposure: 20 },
        phoneResultHtml: `<div class="phone-warn">🚨 Foto aib &amp; layar laptop temen tersebar.<br/>Bisa bikin temen malu dan datanya bocor.</div>`,
        feedback: "Waduh, jangan ya! Upload foto orang lain tanpa izin—apalagi pas lagi aib dan kelihatan dokumen pribadinya—itu melanggar etika dan privasi.",
        ethicsNote: "Etika Profesi & UU PDP: Menjaga privasi orang lain sama pentingnya kayak jaga data sendiri. Biasain minta izin (consent) dulu!",
        reviewSummary: "Kamu langsung upload foto itu buat becandaan tanpa izin temenmu.",
        reviewTip: "Becanda ada batasnya—selalu tanya izin dulu sebelum nge-post muka atau layar orang lain."
      },
      {
        id: "B",
        label: "B. Minta Izin & Sensor Layar/Wajah",
        statusLevel: "good",
        statusLabel: "Etis Banget!",
        mood: "happy",
        deltas: { privacy: 20, security: 10, exposure: -10 },
        phoneResultHtml: `<div class="phone-success">✅ Udah izin ke temennya.<br/>Layar laptop &amp; bagian sensitif disensor.</div>`,
        feedback: "Keren banget, Nar! Kamu nunjukin fotonya ke temenmu dulu, terus nyensor layar laptopnya atau foto ulang yang lebih oke. Semua hepi!",
        ethicsNote: "Kode Etik Profesi TI: Profesional di era digital itu butuh empati, persetujuan (consent), dan tanggung jawab ke privasi orang lain.",
        reviewSummary: "Kamu minta izin dulu dan nyensor layar laptop temenmu sebelum upload.",
        reviewTip: "Sikap yang super dewasa dan etis—pertahanin terus!"
      },
      {
        id: "C",
        label: "C. Kirim ke Grup Kelas Aja",
        statusLevel: "mid",
        statusLabel: "Tetep Berisiko",
        mood: "worried",
        deltas: { privacy: -10, security: 0, exposure: 10 },
        phoneResultHtml: `<div class="phone-warn">⚠️ Foto nyebar di grup gede.<br/>Tetep bisa di-screenshot tanpa izin.</div>`,
        feedback: "Meski cuma di grup kelas, foto dan data di layar laptop temenmu tetep bisa di-screenshot atau disebar ulang tanpa kendali.",
        ethicsNote: "Catatan Etika: Grup chat bukan alasan buat ngabaikan izin dan privasi temen sendiri.",
        reviewSummary: "Kamu nggak upload ke medsos, tapi tetep ngirim fotonya ke grup kelas tanpa izin.",
        reviewTip: "Di grup pun tetap berisiko nyebar—mending sensor atau nggak usah dikirim sekalian."
      }
    ]
  }
];

// ==================== GAME STATE ====================
const state = {
  phase: "menu",
  introIndex: 0,
  scenarioIndex: 0,
  stats: { privacy: 50, security: 50, exposure: 50 },
  decisions: [],
  typewriterEnabled: true,
  typingTimer: null
};

// ==================== DOM REFERENCES ====================
const el = {
  sceneBg: document.getElementById("scene-bg"),
  topHud: document.getElementById("top-hud"),
  scenePill: document.getElementById("scene-pill"),
  sceneTitle: document.getElementById("scene-title"),
  barPrivacy: document.getElementById("bar-privacy"),
  barSecurity: document.getElementById("bar-security"),
  barExposure: document.getElementById("bar-exposure"),
  valPrivacy: document.getElementById("val-privacy"),
  valSecurity: document.getElementById("val-security"),
  valExposure: document.getElementById("val-exposure"),

  screenMenu: document.getElementById("screen-menu"),
  screenPlay: document.getElementById("screen-play"),
  screenEnding: document.getElementById("screen-ending"),

  menuNara: document.getElementById("menu-nara"),
  playNara: document.getElementById("play-nara"),
  phoneStage: document.getElementById("phone-stage"),
  phoneTitle: document.getElementById("phone-title"),
  phoneBody: document.getElementById("phone-body"),

  speakerTag: document.getElementById("speaker-tag"),
  dialogueText: document.getElementById("dialogue-text"),
  ethicsNote: document.getElementById("ethics-note"),
  dialogueFooter: document.getElementById("dialogue-footer"),
  deltaBadges: document.getElementById("delta-badges"),
  btnNext: document.getElementById("btn-next"),
  choicesGrid: document.getElementById("choices-grid"),

  endingBadge: document.getElementById("ending-badge"),
  endingTitle: document.getElementById("ending-title"),
  endingSubtitle: document.getElementById("ending-subtitle"),
  endingNara: document.getElementById("ending-nara"),
  endingQuote: document.getElementById("ending-quote"),
  endingStats: document.getElementById("ending-stats"),
  endingTips: document.getElementById("ending-tips"),

  btnMusicQuick: document.getElementById("btn-music-quick"),
  toggleMusic: document.getElementById("toggle-music"),
  toggleSfx: document.getElementById("toggle-sfx"),
  toggleTypewriter: document.getElementById("toggle-typewriter"),
  reviewList: document.getElementById("review-list")
};

// ==================== HELPERS ====================
function clamp(val) {
  return Math.max(0, Math.min(100, val));
}

function setBackground(bgClass) {
  el.sceneBg.className = `scene-bg ${bgClass}`;
}

function setMood(spriteEl, mood) {
  let brows = `
    <path d="M72 73 Q80 69 88 73" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M112 73 Q120 69 128 73" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
  `;
  let eyes = `
    <ellipse cx="80" cy="87" rx="5.5" ry="7" fill="#2a1a12"/>
    <circle cx="82" cy="84.5" r="2.2" fill="#fff"/>
    <ellipse cx="120" cy="87" rx="5.5" ry="7" fill="#2a1a12"/>
    <circle cx="122" cy="84.5" r="2.2" fill="#fff"/>
  `;
  let mouth = `<path d="M93 108 Q100 112 107 108" stroke="#3b261d" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
  let blushOpacity = "0.55";
  let sweat = "";

  if (mood === "happy") {
    brows = `
      <path d="M72 71 Q80 65 88 71" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M112 71 Q120 65 128 71" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
    `;
    mouth = `<path d="M90 105 Q100 117 110 105" stroke="#3b261d" stroke-width="3.5" fill="#f28b82" stroke-linecap="round"/>`;
    blushOpacity = "0.85";
  } else if (mood === "worried") {
    brows = `
      <path d="M71 75 Q80 71 88 68" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M112 68 Q120 71 129 75" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
    `;
    mouth = `<path d="M92 111 Q100 105 108 111" stroke="#3b261d" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
    blushOpacity = "0.25";
    sweat = `<path d="M137 64 Q143 74 137 78 Q131 74 137 64 Z" fill="#7fc8f8" stroke="#3b6e9c" stroke-width="1.5"/>`;
  } else if (mood === "shocked") {
    brows = `
      <path d="M71 67 Q80 61 88 67" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M112 67 Q120 61 129 67" stroke="#3b261d" stroke-width="3" fill="none" stroke-linecap="round"/>
    `;
    eyes = `
      <ellipse cx="80" cy="87" rx="6.5" ry="8.5" fill="#2a1a12"/>
      <circle cx="82.5" cy="84" r="2.6" fill="#fff"/>
      <ellipse cx="120" cy="87" rx="6.5" ry="8.5" fill="#2a1a12"/>
      <circle cx="122.5" cy="84" r="2.6" fill="#fff"/>
    `;
    mouth = `<ellipse cx="100" cy="109" rx="6.5" ry="7.5" fill="#3b261d"/>`;
    blushOpacity = "0.2";
    sweat = `<path d="M137 64 Q143 74 137 78 Q131 74 137 64 Z" fill="#7fc8f8" stroke="#3b6e9c" stroke-width="1.5"/>`;
  }

  spriteEl.innerHTML = `
    <svg viewBox="0 0 200 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Nara">
      <path d="M46 72 C46 28, 154 28, 154 72 L158 128 C158 136, 146 140, 140 135 L60 135 C54 140, 42 136, 42 128 Z" fill="#3f271d" stroke="#2a1a12" stroke-width="4" stroke-linejoin="round"/>
      <path d="M44 210 C44 152, 66 138, 100 138 C134 138, 156 152, 156 210 Z" fill="#648bb8" stroke="#2a1a12" stroke-width="4" stroke-linejoin="round"/>
      <path d="M80 139 L100 154 L120 139" fill="#fffaf0" stroke="#2a1a12" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M88 142 L100 184 L112 142" fill="none" stroke="#e4954c" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="89" y="182" width="22" height="26" rx="4" fill="#fffaf0" stroke="#2a1a12" stroke-width="3"/>
      <rect x="93" y="187" width="14" height="6" rx="2" fill="#e4954c"/>
      <line x1="93" y1="198" x2="107" y2="198" stroke="#b49a78" stroke-width="2.5" stroke-linecap="round"/>
      <rect x="90" y="120" width="20" height="22" rx="8" fill="#f5cdb0" stroke="#2a1a12" stroke-width="3.5"/>
      <circle cx="53" cy="92" r="9" fill="#f5cdb0" stroke="#2a1a12" stroke-width="3.5"/>
      <circle cx="147" cy="92" r="9" fill="#f5cdb0" stroke="#2a1a12" stroke-width="3.5"/>
      <rect x="55" y="45" width="90" height="82" rx="34" fill="#fbd7bd" stroke="#2a1a12" stroke-width="4"/>
      <path d="M52 72 C52 38, 148 38, 148 72 C136 56, 120 58, 108 66 C98 54, 78 56, 52 72 Z" fill="#3f271d" stroke="#2a1a12" stroke-width="4" stroke-linejoin="round"/>
      <path d="M72 47 Q94 40 116 46" stroke="#634234" stroke-width="4" fill="none" stroke-linecap="round"/>
      <rect x="122" y="54" width="18" height="8" rx="4" transform="rotate(-12 131 58)" fill="#e4954c" stroke="#2a1a12" stroke-width="2.5"/>
      <ellipse cx="73" cy="98" rx="9" ry="5" fill="#f28b82" opacity="${blushOpacity}"/>
      <ellipse cx="127" cy="98" rx="9" ry="5" fill="#f28b82" opacity="${blushOpacity}"/>
      ${brows}
      ${eyes}
      <path d="M98 96 Q100 99 102 96" stroke="#d19a79" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      ${mouth}
      ${sweat}
      <rect x="136" y="150" width="34" height="54" rx="7" fill="#3d2c21" stroke="#2a1a12" stroke-width="3.5"/>
      <rect x="141" y="156" width="24" height="39" rx="3" fill="#dff1fa"/>
      <circle cx="153" cy="199" r="2.2" fill="#b8a596"/>
      <circle cx="139" cy="182" r="9" fill="#fbd7bd" stroke="#2a1a12" stroke-width="3.5"/>
    </svg>
  `;
}

function updateStatsHud() {
  const { privacy, security, exposure } = state.stats;
  el.barPrivacy.style.width = `${privacy}%`;
  el.barSecurity.style.width = `${security}%`;
  el.barExposure.style.width = `${exposure}%`;
  el.valPrivacy.textContent = privacy;
  el.valSecurity.textContent = security;
  el.valExposure.textContent = exposure;
}

function typeText(targetEl, fullText) {
  if (state.typingTimer) clearInterval(state.typingTimer);
  if (!state.typewriterEnabled) {
    targetEl.textContent = fullText;
    return;
  }
  targetEl.textContent = "";
  let i = 0;
  state.typingTimer = setInterval(() => {
    targetEl.textContent += fullText[i];
    i++;
    if (i >= fullText.length) {
      clearInterval(state.typingTimer);
      state.typingTimer = null;
    }
  }, 15);
}

function updateNavHighlight(jumpKey) {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.jump === jumpKey);
  });
}

function showOnlyScreen(screenEl) {
  el.screenMenu.classList.add("hidden");
  el.screenPlay.classList.add("hidden");
  el.screenEnding.classList.add("hidden");
  screenEl.classList.remove("hidden");
}

// ==================== RENDERERS ====================
function renderMenu() {
  state.phase = "menu";
  setBackground("bg-room");
  setMood(el.menuNara, "happy");
  el.topHud.classList.add("hidden");
  showOnlyScreen(el.screenMenu);
  updateNavHighlight("menu");
}

function startNewGame() {
  state.stats = { privacy: 50, security: 50, exposure: 50 };
  state.decisions = [];
  state.introIndex = 0;
  state.scenarioIndex = 0;
  updateStatsHud();
  renderIntro();
}

function renderIntro() {
  state.phase = "intro";
  const slide = INTRO_SLIDES[state.introIndex];
  setBackground(slide.bg);
  el.topHud.classList.remove("hidden");
  el.scenePill.textContent = slide.pill;
  el.sceneTitle.classList.add("hidden");

  showOnlyScreen(el.screenPlay);
  el.phoneStage.classList.add("hidden");
  el.choicesGrid.classList.add("hidden");
  el.dialogueFooter.classList.remove("hidden");
  el.deltaBadges.classList.add("hidden");
  el.ethicsNote.classList.add("hidden");

  if (slide.speaker) {
    el.speakerTag.textContent = slide.speaker;
    el.speakerTag.classList.remove("hidden");
  } else {
    el.speakerTag.classList.add("hidden");
  }

  setMood(el.playNara, slide.mood);
  typeText(el.dialogueText, slide.text);
  el.btnNext.textContent = "Lanjutkan ▶";
  updateNavHighlight("intro");
}

function renderScenario(index) {
  state.phase = "scenario";
  state.scenarioIndex = index;
  const sc = SCENARIOS[index];

  setBackground(sc.bg);
  el.topHud.classList.remove("hidden");
  el.scenePill.textContent = sc.pill;
  el.sceneTitle.textContent = sc.title;
  el.sceneTitle.classList.remove("hidden");

  showOnlyScreen(el.screenPlay);
  el.phoneStage.classList.remove("hidden");
  el.phoneTitle.textContent = sc.phoneTitle;
  el.phoneBody.innerHTML = sc.phoneHtml;
  AudioEngine.playSfx("notify");

  el.speakerTag.textContent = sc.speaker;
  el.speakerTag.classList.remove("hidden");
  setMood(el.playNara, sc.mood);

  el.ethicsNote.classList.add("hidden");
  el.dialogueFooter.classList.add("hidden");
  el.choicesGrid.classList.remove("hidden");
  typeText(el.dialogueText, sc.prompt);

  el.choicesGrid.innerHTML = "";
  sc.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.textContent = choice.label;
    btn.addEventListener("click", () => handleChoice(sc, choice));
    el.choicesGrid.appendChild(btn);
  });

  updateNavHighlight(sc.id);
}

function handleChoice(sc, choice) {
  state.phase = "consequence";

  state.stats.privacy = clamp(state.stats.privacy + choice.deltas.privacy);
  state.stats.security = clamp(state.stats.security + choice.deltas.security);
  state.stats.exposure = clamp(state.stats.exposure + choice.deltas.exposure);
  updateStatsHud();

  const isBest = choice.id === sc.bestChoiceId;
  AudioEngine.playSfx(isBest ? "good" : choice.deltas.exposure > 10 ? "bad" : "click");

  const existingIdx = state.decisions.findIndex((d) => d.scenarioId === sc.id);
  const record = {
    scenarioId: sc.id,
    title: sc.title.replace(/^SKENARIO \d+ — /, ""),
    chosenLabel: choice.label,
    statusLevel: choice.statusLevel,
    statusLabel: choice.statusLabel,
    reviewSummary: choice.reviewSummary,
    reviewTip: choice.reviewTip
  };
  if (existingIdx >= 0) {
    state.decisions[existingIdx] = record;
  } else {
    state.decisions.push(record);
  }

  el.scenePill.textContent = `${sc.pill} · HASIL`;
  el.sceneTitle.textContent = choice.statusLabel;
  setMood(el.playNara, choice.mood);
  el.phoneBody.innerHTML = choice.phoneResultHtml;

  el.choicesGrid.classList.add("hidden");
  el.dialogueFooter.classList.remove("hidden");
  el.deltaBadges.classList.remove("hidden");
  el.ethicsNote.classList.remove("hidden");
  el.ethicsNote.innerHTML = `<strong>💡 Catatan Etika:</strong> ${choice.ethicsNote}`;

  typeText(el.dialogueText, choice.feedback);

  const fmtDelta = (label, val, invertGood = false) => {
    const sign = val > 0 ? `+${val}` : `${val}`;
    let cls = "delta-neutral";
    if (val !== 0) {
      const good = invertGood ? val < 0 : val > 0;
      cls = good ? "delta-good" : "delta-bad";
    }
    return `<span class="delta-pill ${cls}">${label} ${sign}</span>`;
  };

  el.deltaBadges.innerHTML =
    fmtDelta("Privasi", choice.deltas.privacy) +
    fmtDelta("Keamanan", choice.deltas.security) +
    fmtDelta("Eksposur", choice.deltas.exposure, true);

  el.btnNext.textContent =
    state.scenarioIndex < SCENARIOS.length - 1 ? "Lanjut Skenario ▶" : "Lihat Hasil Akhir ▶";
}

function renderEnding() {
  state.phase = "ending";
  setBackground("bg-room");
  el.topHud.classList.add("hidden");
  showOnlyScreen(el.screenEnding);
  updateNavHighlight("ending");

  const { privacy, security, exposure } = state.stats;
  const totalScore = privacy + security - exposure;

  let predicate;
  if (totalScore >= 115 && exposure <= 35) {
    predicate = {
      badge: "🛡️ Privacy Guardian",
      title: "Jagoan Privasi Digital!",
      subtitle: "Kamu udah pinter banget jaga data pribadi sekaligus ngehargain privasi temen.",
      mood: "happy",
      quote: "\"Asik! Seharian ini aman jaya tanpa drama kebocoran data!\"",
      tips: "<strong>Tips Lanjutan:</strong> Pertahanin kebiasaan ngecek izin aplikasi, nyalain 2FA, dan selalu minta izin sebelum nge-post foto orang lain."
    };
  } else if (totalScore >= 50) {
    predicate = {
      badge: "📘 Digital Learner",
      title: "Lumayan Oke, Tinggal Dikit Lagi!",
      subtitle: "Kamu udah cukup peka sama risiko di internet, cuma masih ada beberapa celah kecil.",
      mood: "happy",
      quote: "\"Lumayan lah! Masih ada beberapa kebiasaan yang perlu aku rapihin lagi.\"",
      tips: "<strong>Tips Lanjutan:</strong> Jangan gampang kepancing chat yang nakut-nakutin, selalu sensor data sensitif sebelum posting, dan hindari transaksi di Wi-Fi gratisan."
    };
  } else {
    predicate = {
      badge: "⚠️ Oversharer",
      title: "Waduh, Jejak Digitalmu Bocor Nih!",
      subtitle: "Banyak banget data pribadi yang keumbar dan akunmu gampang banget disalahgunakan.",
      mood: "worried",
      quote: "\"Duh... ternyata kebiasaan sepeleku selama ini bahaya banget buat privasi.\"",
      tips: "<strong>Tips Lanjutan:</strong> Yuk mulai beresin izin aplikasi di HP, ganti password + nyalain 2FA, dan lebih hati-hati sebelum ngeklik atau nge-post sesuatu."
    };
  }

  el.endingBadge.textContent = predicate.badge;
  el.endingTitle.textContent = predicate.title;
  el.endingSubtitle.textContent = predicate.subtitle;
  setMood(el.endingNara, predicate.mood);
  el.endingQuote.textContent = predicate.quote;
  el.endingTips.innerHTML = predicate.tips;

  el.endingStats.innerHTML = `
    <div class="stat-row">
      <span class="stat-label">🛡️ Perlindungan Privasi</span>
      <div class="stat-bar-wrap"><div class="stat-bar bar-privacy" style="width:${privacy}%"></div></div>
      <span class="stat-val">${privacy}</span>
    </div>
    <div class="stat-row">
      <span class="stat-label">🔐 Keamanan Akun</span>
      <div class="stat-bar-wrap"><div class="stat-bar bar-security" style="width:${security}%"></div></div>
      <span class="stat-val">${security}</span>
    </div>
    <div class="stat-row">
      <span class="stat-label">📡 Eksposur Digital</span>
      <div class="stat-bar-wrap"><div class="stat-bar bar-exposure" style="width:${exposure}%"></div></div>
      <span class="stat-val">${exposure}</span>
    </div>
  `;
}

function openReviewModal() {
  if (state.decisions.length === 0) {
    el.reviewList.innerHTML = `<p>Belum ada catatan pilihan nih. Coba mainin skenarionya dulu yuk biar kelihatan rekap keputusanmu di sini!</p>`;
  } else {
    el.reviewList.innerHTML = `<div class="review-cards">` +
      state.decisions
        .map((d, idx) => {
          const tagCls = d.statusLevel === "good" ? "tag-good" : d.statusLevel === "mid" ? "tag-mid" : "tag-bad";
          return `
            <div class="review-card">
              <div class="review-card-top">
                <span class="review-card-title">${idx + 1}. ${d.title}</span>
                <span class="review-tag ${tagCls}">${d.statusLabel}</span>
              </div>
              <div class="review-choice">Pilihan kamu: ${d.chosenLabel}</div>
              <p class="review-note">${d.reviewSummary} <em>${d.reviewTip}</em></p>
            </div>
          `;
        })
        .join("") +
      `</div>`;
  }
  document.getElementById("modal-review").classList.remove("hidden");
}

// ==================== AUDIO CONTROLS ====================
function toggleMusicUI(on) {
  AudioEngine.setMusic(on);
  el.toggleMusic.checked = on;
  el.btnMusicQuick.textContent = `🎵 Musik: ${on ? "ON" : "OFF"}`;
}

// ==================== EVENT LISTENERS ====================
document.getElementById("btn-start").addEventListener("click", () => {
  AudioEngine.playSfx("click");
  startNewGame();
});

document.getElementById("btn-howto").addEventListener("click", () => {
  AudioEngine.playSfx("click");
  document.getElementById("modal-howto").classList.remove("hidden");
});

document.getElementById("btn-settings").addEventListener("click", () => {
  AudioEngine.playSfx("click");
  document.getElementById("modal-settings").classList.remove("hidden");
});

el.btnNext.addEventListener("click", () => {
  AudioEngine.playSfx("click");
  if (state.phase === "intro") {
    if (state.introIndex < INTRO_SLIDES.length - 1) {
      state.introIndex++;
      renderIntro();
    } else {
      renderScenario(0);
    }
  } else if (state.phase === "consequence") {
    if (state.scenarioIndex < SCENARIOS.length - 1) {
      renderScenario(state.scenarioIndex + 1);
    } else {
      renderEnding();
    }
  }
});

document.getElementById("btn-play-again").addEventListener("click", () => {
  AudioEngine.playSfx("click");
  startNewGame();
});

document.getElementById("btn-review").addEventListener("click", () => {
  AudioEngine.playSfx("click");
  openReviewModal();
});

document.getElementById("btn-back-menu").addEventListener("click", () => {
  AudioEngine.playSfx("click");
  renderMenu();
});

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    AudioEngine.playSfx("click");
    document.getElementById(btn.dataset.close).classList.add("hidden");
  });
});

el.toggleMusic.addEventListener("change", (e) => toggleMusicUI(e.target.checked));
el.btnMusicQuick.addEventListener("click", () => toggleMusicUI(!AudioEngine.isMusicOn()));

el.toggleSfx.addEventListener("change", (e) => AudioEngine.setSfx(e.target.checked));
el.toggleTypewriter.addEventListener("change", (e) => {
  state.typewriterEnabled = e.target.checked;
});

// Bottom scene quick-jump navigation
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    AudioEngine.playSfx("click");
    const target = btn.dataset.jump;
    if (target === "menu") renderMenu();
    else if (target === "intro") {
      state.introIndex = 0;
      renderIntro();
    } else if (target === "ending") {
      renderEnding();
    } else {
      const idx = SCENARIOS.findIndex((s) => s.id === target);
      if (idx >= 0) renderScenario(idx);
    }
  });
});

// Initialize
renderMenu();
