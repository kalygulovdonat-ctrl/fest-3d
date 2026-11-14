// ЧАСТОТА — частицы перетекают между фигурами по скроллу и дышат в такт музыке.
import * as THREE from 'three';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 900px)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const $ = (id) => document.getElementById(id);
const BPM = 122;

/* ------------------------------------------------------------------ */
/* Данные (заглушки) и интерфейс                                       */
/* ------------------------------------------------------------------ */
const BASE = ['#5b3dff', '#ff2e88', '#c6ff3d'];
const ACTS = [
  { name: 'Нора Квант', stage: 'Карьер', when: 'Пт · 23:30', c: ['#2a5bff', '#35e0ff', '#eafcff'], hex: '#35e0ff' },
  { name: 'Мята 808', stage: 'Ангар', when: 'Пт · 02:00', c: ['#0f7a4c', '#3dffa0', '#f5ff6b'], hex: '#3dffa0' },
  { name: 'Ohm Sister', stage: 'Карьер', when: 'Сб · 22:00', c: ['#7a1cff', '#ff2e88', '#ffd1e8'], hex: '#ff2e88' },
  { name: 'Полярный сдвиг', stage: 'Лес', when: 'Сб · 19:00', c: ['#1a3aa8', '#8fb4ff', '#ffffff'], hex: '#8fb4ff' },
  { name: 'Tesla Garden', stage: 'Карьер', when: 'Сб · 00:30', c: ['#a8300f', '#ff7a1a', '#ffe14d'], hex: '#ff7a1a' },
  { name: 'Диджей Тишина', stage: 'Ангар', when: 'Сб · 04:00', c: ['#3a3a48', '#b9b9c9', '#ffffff'], hex: '#d6d6e2' },
  { name: 'Kiln', stage: 'Лес', when: 'Вс · 17:30', c: ['#8a2a1a', '#ff5a3c', '#ffc9a8'], hex: '#ff5a3c' },
  { name: 'Субтон', stage: 'Карьер', when: 'Вс · 23:00', c: ['#5b3dff', '#c6ff3d', '#ffffff'], hex: '#c6ff3d' },
];
const tint = { to: BASE };

$('lineupList').innerHTML = ACTS.map((a, i) => `
  <li class="act" tabindex="0" data-i="${i}" style="--c:${a.hex}">
    <span class="act__n">${String(i + 1).padStart(2, '0')}</span>
    <span class="act__name">${a.name}</span>
    <span class="act__meta"><b>${a.stage}</b> ${a.when}</span>
  </li>`).join('');
const list = $('lineupList');
const setTint = (e) => { const li = e.target.closest('.act'); tint.to = li ? ACTS[+li.dataset.i].c : BASE; };
list.addEventListener('pointerover', setTint);
list.addEventListener('focusin', setTint);
list.addEventListener('pointerleave', () => { tint.to = BASE; });
list.addEventListener('focusout', () => { tint.to = BASE; });

// обратный отсчёт
const START = new Date('2027-08-14T16:00:00');
function tick() {
  let s = Math.max(0, Math.floor((START - Date.now()) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  $('cdD').textContent = String(d).padStart(3, '0'); $('cdH').textContent = String(h).padStart(2, '0');
  $('cdM').textContent = String(m).padStart(2, '0'); $('cdS').textContent = String(s).padStart(2, '0');
}
tick(); setInterval(tick, 1000);

// билеты и подписка: оплата и рассылка не подключены — говорим об этом прямо
document.querySelector('.tiers').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tier]'); if (!b) return;
  $('tierNote').textContent = `«${b.dataset.tier}» — выбрано. Это демо: оплата ещё не подключена.`;
});
$('subForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('email'), ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim()), note = $('subNote');
  note.classList.toggle('is-error', !ok);
  input.setAttribute('aria-invalid', String(!ok));
  note.textContent = ok ? 'Адрес принят. Это демо: рассылка ещё не подключена.' : 'Похоже, в адресе ошибка — проверьте его.';
  if (!ok) input.focus();
});
document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const t = document.querySelector(a.getAttribute('href')); if (!t) return;
  e.preventDefault(); t.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
}));

/* ------------------------------------------------------------------ */
/* Звук: маленький синтезатор и секвенсор на Web Audio                 */
/* ------------------------------------------------------------------ */
const audio = { on: false, ctx: null, analyser: null, data: null, timer: 0, step: 0, next: 0 };
function buildAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain(); master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  const analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.55;
  master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
  const delay = ctx.createDelay(1); delay.delayTime.value = (60 / BPM) * 0.75;
  const fb = ctx.createGain(); fb.gain.value = 0.34; delay.connect(fb); fb.connect(delay); delay.connect(master);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate), ch = nb.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  Object.assign(audio, { ctx, master, analyser, delay, noise: nb, data: new Uint8Array(analyser.frequencyBinCount) });
}
const env = (g, t, peak, dur) => { g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); };
function kick(t) {
  const { ctx, master } = audio, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
  env(g, t, 0.95, 0.34); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.36);
}
function hat(t, vel) {
  const { ctx, master, noise } = audio, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = 'highpass'; f.frequency.value = 7200; env(g, t, vel, 0.05);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 0.07);
}
function bass(t, freq) {
  const { ctx, master } = audio, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.value = freq; f.type = 'lowpass'; f.Q.value = 7;
  f.frequency.setValueAtTime(820, t); f.frequency.exponentialRampToValueAtTime(160, t + 0.2);
  env(g, t, 0.3, 0.24); o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 0.26);
}
function arp(t, freq) {
  const { ctx, master, delay } = audio, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = freq; env(g, t, 0.11, 0.2);
  o.connect(g); g.connect(master); g.connect(delay); o.start(t); o.stop(t + 0.22);
}
const CHORDS = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
const ROOTS = [55, 43.65, 65.41, 49];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 0, 1, 2];
function schedule() {
  const { ctx } = audio, dur = 60 / BPM / 4;
  while (audio.next < ctx.currentTime + 0.12) {
    const s = audio.step % 16, bar = Math.floor(audio.step / 16) % 4, t = audio.next;
    if (s % 4 === 0) kick(t);
    if (s % 4 === 2) hat(t, 0.22); else if (s % 2 === 1) hat(t, 0.07);
    if ([0, 3, 6, 8, 11, 14].includes(s)) bass(t, ROOTS[bar] * (s === 11 ? 2 : 1));
    if (s !== 4 && s !== 12) arp(t, CHORDS[bar][ARP[s]] * 2);
    audio.step += 1; audio.next += dur;
  }
}
async function toggleSound() {
  const btn = $('sound');
  if (!audio.ctx) { try { buildAudio(); } catch (e) { $('soundLabel').textContent = 'Звук недоступен'; return; } }
  audio.on = !audio.on;
  btn.setAttribute('aria-pressed', String(audio.on));
  $('soundLabel').textContent = audio.on ? 'Выключить звук' : 'Включить звук';
  const { ctx, master } = audio;
  if (audio.on) {
    await ctx.resume();
    audio.next = ctx.currentTime + 0.06; audio.step = 0;
    master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(0.5, ctx.currentTime, 0.25);
    audio.timer = setInterval(schedule, 25); schedule();
  } else {
    clearInterval(audio.timer);
    master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    setTimeout(() => { if (!audio.on) ctx.suspend(); }, 500);
  }
}
$('sound').addEventListener('click', toggleSound);
document.addEventListener('visibilitychange', () => { if (document.hidden && audio.on) toggleSound(); });

/* ------------------------------------------------------------------ */
/* Скролл → номер фигуры (дробный: между фигурами частицы в пути)      */
/* ------------------------------------------------------------------ */
const secs = [...document.querySelectorAll('.sec')];
let mids = [];
const measure = () => { mids = secs.map((s) => { const r = s.getBoundingClientRect(); return r.top + scrollY + r.height / 2; }); };
function shapeAt() {
  const y = scrollY + innerHeight / 2;
  if (y <= mids[0]) return 0;
  for (let i = 0; i < mids.length - 1; i++) if (y < mids[i + 1]) return i + sstep(0.22, 0.78, (y - mids[i]) / (mids[i + 1] - mids[i]));
  return mids.length - 1;
}
addEventListener('resize', measure);
measure();
if (document.fonts) document.fonts.ready.then(measure);

/* ------------------------------------------------------------------ */
/* 3D: частицы                                                         */
/* ------------------------------------------------------------------ */
const canvas = $('scene');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('no-webgl'); document.body.classList.remove('is-loading'); }
if (renderer) {
  const fontReady = document.fonts ? Promise.race([document.fonts.load('400 200px "Dela Gothic One"'), new Promise((r) => setTimeout(r, 2500))]) : Promise.resolve();
  fontReady.then(init, init);
}

function init() {
  const N = small ? 26000 : 64000;
  const dpr = Math.min(devicePixelRatio, small ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setClearColor(0x07060b, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 100);
  camera.position.z = 9;
  const R = (() => { let s = 20270814; return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const gauss = () => (R() + R() + R() + R() - 2) / 2;

  /* ---------- пять фигур ---------- */
  const shapes = [0, 1, 2, 3, 4].map(() => new Float32Array(N * 3));
  const put = (k, i, x, y, z) => { shapes[k][i * 3] = x; shapes[k][i * 3 + 1] = y; shapes[k][i * 3 + 2] = z; };
  // текст «14—16» — точки берём из пикселей холста
  const txt = (() => {
    const c = document.createElement('canvas'); c.width = 1100; c.height = 330;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '400 250px "Dela Gothic One", "Arial Black", sans-serif'; x.fillText('14—16', 550, 175, 1060);
    const d = x.getImageData(0, 0, 1100, 330).data, pts = [];
    for (let py = 0; py < 330; py += 2) for (let px = 0; px < 1100; px += 2) if (d[(py * 1100 + px) * 4 + 3] > 120) pts.push(px, py);
    return pts;
  })();
  const GOLD = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    // 0 — сфера с ядром
    { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * GOLD, core = R() < 0.16;
      const rad = core ? 0.9 + R() * 0.35 : 2.25 * (1 + 0.05 * Math.sin(y * 9) + gauss() * 0.02);
      put(0, i, Math.cos(a) * r * rad, y * rad, Math.sin(a) * r * rad); }
    // 1 — звуковые волны: ряды лент
    { const x = (R() - 0.5) * 13, row = Math.floor(R() * 34), z = (row / 33 - 0.5) * 6;
      put(1, i, x, -0.9 + Math.sin(x * 0.9 + row * 0.35) * 0.32 * Math.cos(z * 0.9) + gauss() * 0.015, z); }
    // 2 — тройной узел
    { const t = R() * Math.PI * 2, rr = 1.55 + 0.62 * Math.cos(3 * t), o = 0.2 * Math.cbrt(R()), u = R() * Math.PI * 2, v = Math.acos(2 * R() - 1);
      put(2, i, rr * Math.cos(2 * t) + o * Math.sin(v) * Math.cos(u), rr * Math.sin(2 * t) + o * Math.sin(v) * Math.sin(u), -0.75 * Math.sin(3 * t) + o * Math.cos(v)); }
    // 3 — дата
    if (txt.length) { const k = Math.floor(R() * (txt.length / 2)) * 2;
      put(3, i, ((txt[k] + R() * 2) / 1100 - 0.5) * 9.4, -((txt[k + 1] + R() * 2) / 330 - 0.5) * 2.82, gauss() * 0.1); }
    else put(3, i, (R() - 0.5) * 9, (R() - 0.5) * 2.6, gauss() * 0.1);
    // 4 — галактика
    { const r = Math.pow(R(), 0.62) * 9.5, a = r * 0.62 + Math.floor(R() * 3) * (Math.PI * 2 / 3) + gauss() * 0.42, y = gauss() * 0.3 * (1.15 - r / 11);
      const x = Math.cos(a) * r, z = Math.sin(a) * r, ct = Math.cos(1.08), st = Math.sin(1.08);
      put(4, i, x, y * ct - z * st, y * st + z * ct); }
  }
  const rand = new Float32Array(N * 4);
  for (let i = 0; i < rand.length; i++) rand[i] = R();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(shapes[0], 3));
  ['p1', 'p2', 'p3', 'p4'].forEach((n, k) => geo.setAttribute(n, new THREE.BufferAttribute(shapes[k + 1], 3)));
  geo.setAttribute('aR', new THREE.BufferAttribute(rand, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);

  const U = {
    uT: { value: 0 }, uTime: { value: 0 }, uBeat: { value: 0 }, uHigh: { value: 0 }, uSpin: { value: 0 },
    uPx: { value: dpr }, uSize: { value: small ? 38 : 36 }, uMouse: { value: new THREE.Vector3(99, 99, 0) },
    uC1: { value: new THREE.Color(BASE[0]) }, uC2: { value: new THREE.Color(BASE[1]) }, uC3: { value: new THREE.Color(BASE[2]) },
  };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 p1, p2, p3, p4; attribute vec4 aR;
      uniform float uT, uTime, uBeat, uHigh, uSpin, uPx, uSize; uniform vec3 uMouse, uC1, uC2, uC3;
      varying vec3 vCol; varying float vA;
      float st(float x, float r){ return smoothstep(0., 1., clamp(x * 1.5 - r * 0.5, 0., 1.)); }
      void main(){
        float r = aR.x;
        vec3 p = mix(position, p1, st(uT, r));
        p = mix(p, p2, st(uT - 1., r)); p = mix(p, p3, st(uT - 2., r)); p = mix(p, p4, st(uT - 3., r));
        float wWave = 1. - clamp(abs(uT - 1.), 0., 1.);
        float wText = 1. - clamp(abs(uT - 3.), 0., 1.);
        // волны бегут и подпрыгивают на бочку
        p.y += wWave * sin(p.x * 1.3 + uTime * 1.7 + p.z * 0.9) * 0.34 * (0.55 + uBeat * 1.5);
        // в пути между фигурами частицы разлетаются
        float mid = sin(fract(uT) * 3.14159);
        vec3 n = vec3(sin(p.y * 2.1 + uTime * 0.7 + r * 6.3), cos(p.z * 1.7 + uTime * 0.6 + aR.y * 6.3), sin(p.x * 1.9 + uTime * 0.8 + aR.z * 6.3));
        p += n * (0.035 + mid * 0.6 * aR.w + uHigh * 0.1) * (1. - wText * 0.55 * (1. - mid));
        float c = cos(uSpin), s = sin(uSpin);
        p.xz = mat2(c, -s, s, c) * p.xz;
        p *= 1. + uBeat * 0.075 * (0.3 + aR.y) * (1. - wText * 0.7);
        vec2 d = p.xy - uMouse.xy; float dl = length(d);
        p.xy += d / (dl + 1e-4) * smoothstep(1.5, 0., dl) * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPx * (0.45 + aR.z * 1.0) * (1. + uBeat * 0.9 * aR.y) / -mv.z;
        float g = clamp(p.y * 0.2 + 0.5 + (aR.x - .5) * 0.55, 0., 1.);
        vCol = mix(mix(uC1, uC2, smoothstep(0., .55, g)), uC3, smoothstep(.5, 1., g));
        vA = (0.35 + 0.65 * aR.w) * (0.75 + uBeat * 0.5);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol; varying float vA;
      void main(){
        float d = length(gl_PointCoord - .5);
        float a = smoothstep(.5, .05, d) * vA * 0.95;
        gl_FragColor = vec4(vCol * a, a);
      }`,
  }));
  const group = new THREE.Group(); group.add(points); scene.add(group);

  /* ---------- где стоит фигура в каждой секции: [x, y, масштаб] ---------- */
  const PLACE = small
    ? [[0, 1.3, 0.78], [0, 0.4, 0.6], [0, 2.1, 0.5], [0, 2.3, 0.44], [0, 0.4, 0.7]]
    : [[1.5, 0.35, 1.32], [0, -0.2, 1], [-2.9, 0, 1], [0, 2.1, 0.92], [0.6, 0.2, 1]];
  const SPIN = [1, 0, 1, 0, 0.35];
  const at = (arr, t, k) => { const i = Math.min(arr.length - 2, Math.floor(t)), f = clamp(t - i, 0, 1); return lerp(arr[i][k], arr[i + 1][k], f); };

  const mouse = new THREE.Vector2(9, 9), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
  if (matchMedia('(pointer: fine)').matches) addEventListener('pointermove', (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), { passive: true });

  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  });

  const clock = new THREE.Clock(), cols = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  let started = false, tSmooth = shapeAt(), spin = 0, beat = 0, high = 0, intro = reduceMotion ? 1 : 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (document.hidden) return;
    const time = clock.elapsedTime, k = (r) => (reduceMotion ? 1 : 1 - Math.exp(-dt * r));
    if (!started) { started = true; document.body.classList.remove('is-loading'); }
    intro = Math.min(1, intro + dt / 2.2);

    // бит: из анализатора звука, а без звука — тихий метроном в том же темпе
    let b = 0, h = 0;
    if (audio.on && audio.analyser) {
      audio.analyser.getByteFrequencyData(audio.data);
      for (let i = 0; i < 5; i++) b += audio.data[i]; b = Math.pow(b / (5 * 255), 2.2) * 1.5;
      for (let i = 28; i < 80; i++) h += audio.data[i]; h = (h / (52 * 255)) * 3;
    } else if (!reduceMotion) b = Math.pow(Math.max(0, Math.sin((time * Math.PI * BPM) / 60)), 10) * 0.32;
    beat = b > beat ? lerp(beat, b, k(40)) : lerp(beat, b, k(7));
    high = lerp(high, h, k(10));

    tSmooth = lerp(tSmooth, shapeAt(), k(4.5));
    const t = tSmooth;
    U.uT.value = t; U.uTime.value = reduceMotion ? 0 : time; U.uBeat.value = Math.min(beat, 1.2); U.uHigh.value = Math.min(high, 1);

    // вращение: сфера и узел крутятся, волны и дата смотрят на зрителя
    spin += dt * 0.22 * (reduceMotion ? 0 : 1);
    const sw = at(SPIN.map((v) => [v]), t, 0), wrapped = Math.atan2(Math.sin(spin), Math.cos(spin));
    U.uSpin.value = wrapped * sw;

    const e = 1 - Math.pow(1 - intro, 3);
    group.position.set(at(PLACE, t, 0), at(PLACE, t, 1), 0);
    group.scale.setScalar(at(PLACE, t, 2) * lerp(0.55, 1, e) * Math.min(1.15, Math.max(0.8, camera.aspect / 1.6)));
    group.rotation.x = (reduceMotion ? 0 : Math.sin(time * 0.2) * 0.08) + (1 - e) * 0.9;

    // курсор расталкивает частицы
    ray.setFromCamera(mouse, camera);
    if (ray.ray.intersectPlane(plane, hit)) U.uMouse.value.copy(hit).sub(group.position).divideScalar(group.scale.x);

    // цвет артиста под курсором
    cols.forEach((c, i) => { c.set(tint.to[i]); [U.uC1, U.uC2, U.uC3][i].value.lerp(c, k(5)); });

    renderer.render(scene, camera);
  }
  frame();
}
