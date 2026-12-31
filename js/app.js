import * as THREE from '../assets/vendor/three.module.min.js';
import { ERAS, ITEMS, PLACES, CAPITALS, JERUSALEM, NAME_STEPS, REFUSALS, UI, CLAIMS_V } from './content.js';

// Flip to true only after a native Arabic speaker has reviewed the Arabic text.
const AR_REVIEWED = false;

/* ------------------------------------------------------------------ */
/* geography: the heightmap grid (same numbers as _src/terrain)        */
/* ------------------------------------------------------------------ */
const LON0 = 33.6, LON1 = 37.0, LAT0 = 29.2, LAT1 = 33.6, GW = 680, GH = 880; // GW/GH: relief + mask textures
const HW = 340, HH = 440; // terrain.bin: exactly the mesh's samples (see _src/terrain)
const LONC = (LON0 + LON1) / 2, LATC = (LAT0 + LAT1) / 2;
const KX = 111.32 * Math.cos(LATC * Math.PI / 180), KY = 111.32;
const MAPW = (LON1 - LON0) * KX, MAPH = (LAT1 - LAT0) * KY;
const EX = 5; // vertical exaggeration
const ll2xy = ([lon, lat]) => [(lon - LONC) * KX, (lat - LATC) * KY];
const xy2ll = (x, y) => [x / KX + LONC, y / KY + LATC];
const edgeFade = (u, v) => { const r = 2 * Math.hypot(u - 0.5, v - 0.5); const t = Math.min(Math.max((r - 0.62) / 0.36, 0), 1); return 1 - t * t * (3 - 2 * t); };
let HM = null;
function heightAt(lon, lat) {
  if (!HM) return 0;
  const u = (lon - LON0) / (LON1 - LON0), v = (lat - LAT0) / (LAT1 - LAT0);
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const c = Math.round(u * (HW - 1)), r = Math.round((1 - v) * (HH - 1));
  return Math.max(HM[r * HW + c], -30) / 1000 * EX * edgeFade(u, v);
}
function haversine([lo1, la1], [lo2, la2]) {
  const R = 6371, t = Math.PI / 180, dLa = (la2 - la1) * t, dLo = (lo2 - lo1) * t;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * t) * Math.cos(la2 * t) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function bearing([lo1, la1], [lo2, la2]) {
  const t = Math.PI / 180, y = Math.sin((lo2 - lo1) * t) * Math.cos(la2 * t);
  const x = Math.cos(la1 * t) * Math.sin(la2 * t) - Math.sin(la1 * t) * Math.cos(la2 * t) * Math.cos((lo2 - lo1) * t);
  return Math.atan2(y, x); // radians, 0 = north, clockwise
}

/* ------------------------------------------------------------------ */
/* language                                                            */
/* ------------------------------------------------------------------ */
const qs = new URLSearchParams(location.search);
let lang = qs.get('lang') || localStorage.getItem('lang') || 'he';
if (!UI[lang]) lang = 'he';
const T = (k) => UI[lang][k] ?? k;
const L = (o) => (o ? (o[lang] ?? o.en) : '');
const fmtNum = (n) => new Intl.NumberFormat(lang === 'ar' ? 'en-US' : lang === 'he' ? 'he-IL' : 'en-US').format(n);
function fmtYear(y) {
  if (y < 0) return { he: `${-y} לפנה״ס`, en: `${-y} BCE`, ar: `${-y} ق.م` }[lang];
  return String(y);
}
function eraYears(e) {
  const today = { he: 'היום', en: 'today', ar: 'اليوم' }[lang];
  const to = e.to >= 2026 ? today : null;
  if (e.from < 0 && e.to < 0) {
    const s = `${-e.from}-${-e.to} ${{ he: 'לפנה״ס', en: 'BCE', ar: 'ق.م' }[lang]}`;
    return e.id === 'israel-judah' ? `${{ he: 'כ-', en: 'c. ', ar: 'نحو ' }[lang]}${s}` : s;
  }
  if (e.from < 0) return `${fmtYear(e.from)} - ${e.to} ${{ he: 'לספירה', en: 'CE', ar: 'م' }[lang]}`;
  return `${e.from}-${to ?? e.to}`;
}

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const srcLinks = (arr) => arr.map((s) => `<a href="${esc(s.u)}" target="_blank" rel="noopener" lang="en">${esc(s.l)}</a>`).join(' · ');

let CREDITS = {};
fetch('assets/credits.json').then((r) => r.json()).then((j) => { CREDITS = j; renderSources(); }).catch(() => {});

function applyLang() {
  const html = document.documentElement;
  html.lang = lang; html.dir = lang === 'en' ? 'ltr' : 'rtl'; html.classList.remove('pre-i18n');
  document.title = `${T('title')} ${T('titleB')}`;
  document.querySelectorAll('[data-t]').forEach((n) => { n.textContent = T(n.dataset.t); });
  document.querySelectorAll('[data-ta]').forEach((n) => { n.setAttribute('aria-label', T(n.dataset.ta)); n.title = T(n.dataset.ta); });
  document.querySelectorAll('.langs [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  const d = $('.ar-draft'); d.hidden = !(lang === 'ar' && !AR_REVIEWED);
  // ask an AI to fact-check: it reads the plain-text claims page, since the site itself is rendered by script
  const base = location.origin + location.pathname.replace(/index\.html$/, '');
  const ask = T('askPrompt').replace('{site}', base).replace('{claims}', `${base}claims-${lang}.md?v=${CLAIMS_V}`);
  $('#ask-ai').href = 'https://chatgpt.com/?q=' + encodeURIComponent(ask);
  renderRail(); renderEra(true); renderName(); renderRefusals(); renderSources(); buildMarkers();
}
document.querySelectorAll('.langs [data-lang]').forEach((b) => b.addEventListener('click', () => {
  lang = b.dataset.lang; localStorage.setItem('lang', lang);
  const u = new URL(location.href); u.searchParams.set('lang', lang); history.replaceState(null, '', u);
  applyLang();
}));

/* ------------------------------------------------------------------ */
/* DOM renderers                                                       */
/* ------------------------------------------------------------------ */
let eraIdx = 0;
const eraOf = () => ERAS[eraIdx];

function renderRail() {
  const tr = $('#rail-track'); tr.innerHTML = '';
  tr.setAttribute('aria-label', T('eraLabel'));
  ERAS.forEach((e, i) => {
    const b = el('button', 'era-btn' + (e.own ? ' own' : ''));
    b.type = 'button'; b.style.setProperty('--c', e.color);
    b.setAttribute('aria-pressed', String(i === eraIdx));
    b.innerHTML = `<span class="y">${e.from < 0 ? fmtYear(e.from) : e.from}</span><span class="n">${esc(L(e.name))}</span>`;
    b.addEventListener('click', () => { pauseTour(); setEra(i); });
    tr.appendChild(b);
  });
}

function capitalRows(e) {
  return e.capitals.map((k) => {
    const c = CAPITALS[k]; const d = haversine(JERUSALEM, c.ll);
    const inLand = d < 80; // Jerusalem, Samaria: ruled from inside the land
    const km = inLand ? 0 : Math.round(d / 10) * 10;
    return { k, c, km, inLand, d };
  });
}

function renderEra(instant) {
  const e = eraOf();
  document.documentElement.style.setProperty('--era', e.color);
  $('#era-years').textContent = eraYears(e);
  $('#era-name').textContent = L(e.name);
  $('#era-ruler').textContent = L(e.ruler);
  $('#era-line').textContent = L(e.line);
  const chip = $('#era-chip'); chip.className = 'card-chip' + (e.own ? ' own' : ''); chip.textContent = e.own ? T('statOwn') : T('statForeign');
  $('#era-from').innerHTML = capitalRows(e).map((r) => `<div class="row"><span><span class="lbl">${esc(T('ruledFrom'))}</span> <b>${esc(L(r.c))}</b></span><span class="km${r.km === 0 ? ' zero' : ''}${r.inLand ? ' here' : ''}">${r.km === 0 ? (r.inLand ? esc(T('here')) : '0') : '≈' + fmtNum(r.km) + ' ' + esc(T('km'))}</span></div>`).join('');
  $('#era-text').textContent = L(e.text);
  const items = $('#era-items'); items.innerHTML = '';
  e.items.forEach((id) => {
    const it = ITEMS[id];
    const b = el('button', 'item-btn'); b.type = 'button';
    b.innerHTML = `<img src="assets/img/m/${it.img}.jpg" alt="" loading="lazy"><span>${esc(L(it.title))}<em>${esc(L(it.date))}${it.abroad ? ' · ' + esc(T('abroad')) : ''}</em></span>`;
    b.addEventListener('click', () => openItem(id));
    items.appendChild(b);
  });
  $('#era-comm').textContent = e.communities.map((k) => L(PLACES[k])).join(' · ');
  $('#era-src').innerHTML = `${esc(T('sources'))}: ${srcLinks(e.src)}`;
  $('#card-toggle').textContent = $('#card').classList.contains('open') ? T('less') : T('more');
  renderTour();
  measureCover();
  document.querySelectorAll('.era-btn').forEach((b, i) => b.setAttribute('aria-pressed', String(i === eraIdx)));
  const active = document.querySelectorAll('.era-btn')[eraIdx];
  if (active && matchMedia('(max-width: 860px)').matches) {
    // centre the era in the rail by scrolling the rail only (scrollIntoView would also scroll the page down to the map on load)
    const tr = $('#rail-track'), br = active.getBoundingClientRect(), rr = tr.getBoundingClientRect();
    tr.scrollBy({ left: (br.left + br.width / 2) - (rr.left + rr.width / 2), behavior: instant ? 'auto' : 'smooth' });
  }
  updateMarkersForEra();
  buildCapitalLines(instant);
}

function setEra(i) {
  i = Math.max(0, Math.min(ERAS.length - 1, i));
  if (i === eraIdx) return;
  eraIdx = i; renderEra(false);
}

$('#card-toggle').addEventListener('click', () => {
  const c = $('#card'); c.classList.toggle('open');
  const open = c.classList.contains('open');
  $('#card-toggle').setAttribute('aria-expanded', String(open));
  $('#card-toggle').textContent = open ? T('less') : T('more');
  if (open) pauseTour(); // reading the details: stop moving under them
});

/* tour: the eras play like stories, one line each; any touch on the timeline hands control back */
const DWELL = 6.5; // seconds per era
const tour = { playing: false, t: 0, started: false };
function renderTour() {
  const segs = $('#tour-segs');
  if (segs.children.length !== ERAS.length) { segs.innerHTML = ''; ERAS.forEach(() => segs.appendChild(el('span', null, '<i></i>'))); }
  [...segs.children].forEach((s, i) => { s.classList.toggle('done', i < eraIdx); s.classList.toggle('now', i === eraIdx); if (i !== eraIdx) s.style.removeProperty('--tp'); });
  const atEnd = eraIdx === ERAS.length - 1 && !tour.playing;
  const b = $('#tour-play'); b.setAttribute('aria-pressed', String(tour.playing)); b.classList.toggle('playing', tour.playing);
  const lbl = tour.playing ? T('tourPause') : (atEnd && tour.started ? T('tourReplay') : T('tourPlay'));
  $('#tour-label').textContent = lbl; b.setAttribute('aria-label', lbl);
  $('#tour-prev').disabled = eraIdx === 0; $('#tour-next').disabled = eraIdx === ERAS.length - 1;
}
function playTour() {
  if (eraIdx === ERAS.length - 1) { tour.t = 0; setEra(0); }
  tour.playing = true; tour.started = true; renderTour();
}
function pauseTour() { if (!tour.playing) return; tour.playing = false; renderTour(); }
function stepTour(dt) {
  if (!tour.playing || viewer.open) return;
  tour.t += dt;
  const cur = $('#tour-segs').children[eraIdx]; if (cur) cur.style.setProperty('--tp', Math.min(1, tour.t / DWELL));
  if (tour.t >= DWELL) {
    tour.t = 0;
    if (eraIdx < ERAS.length - 1) setEra(eraIdx + 1); else { tour.playing = false; renderTour(); }
  }
}
$('#tour-play').addEventListener('click', () => (tour.playing ? pauseTour() : playTour()));
$('#tour-prev').addEventListener('click', () => { tour.t = 0; setEra(eraIdx - 1); });
$('#tour-next').addEventListener('click', () => { tour.t = 0; setEra(eraIdx + 1); });

// rail: drag across, arrow keys
(() => {
  const tr = $('#rail-track');
  let dragging = false;
  const pick = (ev) => {
    const btns = [...tr.children]; let best = 0, bd = 1e9;
    btns.forEach((b, i) => { const r = b.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - ev.clientX); if (d < bd) { bd = d; best = i; } });
    setEra(best);
  };
  tr.addEventListener('pointerdown', (ev) => { pauseTour(); if (ev.pointerType === 'touch') return; dragging = true; tr.setPointerCapture(ev.pointerId); pick(ev); });
  tr.addEventListener('pointermove', (ev) => { if (dragging) pick(ev); });
  tr.addEventListener('pointerup', () => { dragging = false; });
  tr.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') pauseTour();
    const dir = document.documentElement.dir === 'rtl' ? -1 : 1;
    if (ev.key === 'ArrowRight') { setEra(eraIdx + dir); tr.children[eraIdx].focus(); ev.preventDefault(); }
    if (ev.key === 'ArrowLeft') { setEra(eraIdx - dir); tr.children[eraIdx].focus(); ev.preventDefault(); }
  });
})();

function renderName() {
  const ol = $('#name-steps'); ol.innerHTML = '';
  NAME_STEPS.forEach((s) => {
    ol.appendChild(el('li', null, `<span class="when mono">${esc(L(s.when))}</span><div><h3>${esc(L(s.title))}</h3><p>${esc(L(s.text))}</p><span class="src-a">${esc(T('source'))}: ${srcLinks(s.src)}</span></div>`));
  });
}

function renderRefusals() {
  const ol = $('#ledger'); ol.innerHTML = '';
  REFUSALS.forEach((r, i) => {
    const li = el('li');
    const badge = r.disputed ? `<span class="badge d">${esc(T('disputed'))}</span>` : r.context ? `<span class="badge">${esc(T('context'))}</span>` : '';
    li.innerHTML = `
      <p class="l-year">${r.year}${r.label ? `<small>${esc(L(r.label))}</small>` : ''}</p>
      <h3 class="l-title">${esc(L(r.title))} ${badge}</h3>
      <div class="l-col off"><h4>${esc(T('offer'))}</h4><p>${esc(L(r.offer))}</p></div>
      <div class="l-col ans"><h4>${esc(T('answer'))}</h4><p>${esc(L(r.answer))}</p></div>
      <div class="l-meta">
        ${r.note ? `<details class="l-note"><summary>${esc(T('otherSide'))}</summary><p>${esc(L(r.note))}</p></details>` : ''}
        <span class="src-a">${esc(T('sources'))}: ${srcLinks(r.src)}</span>
      </div>
      ${r.img ? `<button class="l-img" type="button" aria-label="${esc(L(r.title))}"><img src="assets/img/m/${r.img}.jpg" alt="" loading="lazy"></button>` : ''}`;
    if (r.img) li.querySelector('.l-img').addEventListener('click', () => openRaw(r));
    ol.appendChild(li);
  });
}

function renderSources() {
  const ul = $('#src-list'); if (!ul) return;
  const seen = new Map();
  const add = (arr) => arr.forEach((s) => { if (!seen.has(s.u)) seen.set(s.u, s.l); });
  ERAS.forEach((e) => add(e.src)); Object.values(ITEMS).forEach((it) => add(it.src)); NAME_STEPS.forEach((s) => add(s.src)); REFUSALS.forEach((r) => add(r.src));
  ul.innerHTML = [...seen].map(([u, l]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener" lang="en">${esc(l)}</a></li>`).join('');
  const il = $('#img-list');
  il.innerHTML = Object.entries(CREDITS).map(([k, c]) => {
    const it = ITEMS[k] || REFUSALS.find((r) => r.img === k);
    const name = it ? L(it.title) : k;
    return `<li>${esc(name)}: <a href="${esc(c.page)}" target="_blank" rel="noopener" lang="en">${esc(cleanArtist(c.artist))}, ${esc(c.license)}</a></li>`;
  }).join('');
}
const cleanArtist = (a) => (a || '').replace(/Unknown (author|artist)Unknown (author|artist)/, 'Unknown').replace(/^No machine-readable author provided\. /, '').replace(/\s*\(.*$/, '').slice(0, 60) || 'Wikimedia Commons';

/* viewer */
const viewer = $('#viewer');
function openItem(id) {
  const it = ITEMS[id], c = CREDITS[it.img];
  $('#v-img').src = `assets/img/${it.img}.jpg`; $('#v-img').alt = L(it.title);
  $('#v-date').textContent = L(it.date);
  $('#v-title').textContent = L(it.title);
  $('#v-place').textContent = L(it.place);
  $('#v-text').textContent = L(it.text);
  $('#v-src').innerHTML = `${esc(T('source'))}: ${srcLinks(it.src)}`;
  $('#v-credit').innerHTML = c ? `<a href="${esc(c.page)}" target="_blank" rel="noopener" lang="en">${esc(cleanArtist(c.artist))} · ${esc(c.license)}</a>` : '';
  viewer.showModal();
}
function openRaw(r) {
  const c = CREDITS[r.img];
  $('#v-img').src = `assets/img/${r.img}.jpg`; $('#v-img').alt = L(r.title);
  $('#v-date').textContent = String(r.year);
  $('#v-title').textContent = L(r.title);
  $('#v-place').textContent = '';
  $('#v-text').textContent = L(r.offer);
  $('#v-src').innerHTML = `${esc(T('sources'))}: ${srcLinks(r.src)}`;
  $('#v-credit').innerHTML = c ? `<a href="${esc(c.page)}" target="_blank" rel="noopener" lang="en">${esc(cleanArtist(c.artist))} · ${esc(c.license)}</a>` : '';
  viewer.showModal();
}
viewer.addEventListener('click', (ev) => { if (ev.target === viewer) viewer.close(); });

/* ------------------------------------------------------------------ */
/* three.js world                                                      */
/* ------------------------------------------------------------------ */
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = $('#world');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  document.documentElement.classList.add('no-webgl');
}
const scene = new THREE.Scene();
scene.background = new THREE.Color('#040506');
scene.fog = new THREE.Fog('#040506', 2400, 9000);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 1, 30000);
camera.up.set(0, 0, 1);

// stars
{
  const N = 2600, pos = new Float32Array(N * 3), R = 12000;
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    pos[i * 3] = R * s * Math.cos(th); pos[i * 3 + 1] = R * s * Math.sin(th); pos[i * 3 + 2] = R * u;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0xd9d2c3, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false });
  scene.add(new THREE.Points(g, m));
}

// terrain
const terrainMat = new THREE.ShaderMaterial({
  uniforms: {
    uRelief: { value: null }, uMask: { value: null },
    uTint: { value: new THREE.Color(ERAS[0].color) }, uTintAmt: { value: 1.0 },
    uTexel: { value: new THREE.Vector2(1 / GW, 1 / GH) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D uRelief; uniform sampler2D uMask; uniform vec3 uTint; uniform float uTintAmt; uniform vec2 uTexel;
    varying vec2 vUv;
    void main(){
      vec3 base = texture2D(uRelief, vUv).rgb;
      vec3 m = texture2D(uMask, vUv).rgb;
      float land = m.r;
      vec3 c0 = pow(base, vec3(1.18));
      float lum = dot(c0, vec3(0.299, 0.587, 0.114));
      vec3 stone = mix(vec3(lum), c0, 0.35) * 1.08;
      vec3 tinted = stone * mix(vec3(1.0), uTint * 1.35, 0.62);
      vec3 col = mix(stone, tinted, uTintAmt * land);
      float l1 = texture2D(uMask, vUv + vec2(uTexel.x, 0.)).r, l2 = texture2D(uMask, vUv - vec2(uTexel.x, 0.)).r;
      float l3 = texture2D(uMask, vUv + vec2(0., uTexel.y)).r, l4 = texture2D(uMask, vUv - vec2(0., uTexel.y)).r;
      float edge = clamp(abs(4.0 * land - (l1 + l2 + l3 + l4)) * 0.9, 0., 1.);
      vec3 bg = vec3(0.0157, 0.0196, 0.0235);
      col = mix(bg * 1.25, col, land);
      col += vec3(0.89, 0.68, 0.31) * edge * 0.55;
      vec2 ll = vec2(33.6 + vUv.x * 3.4, 29.2 + vUv.y * 4.4) * 2.0;
      vec2 gd = abs(fract(ll + 0.5) - 0.5) / fwidth(ll);
      float line = 1.0 - min(min(gd.x, gd.y), 1.0);
      col += vec3(0.92, 0.88, 0.8) * line * 0.04;
      float r = 2.0 * length(vUv - 0.5);
      col = mix(bg, col, 1.0 - smoothstep(0.62, 0.98, r));
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const SX = 340, SY = 440;
const terrainGeo = new THREE.PlaneGeometry(MAPW, MAPH, SX - 1, SY - 1);
const terrain = new THREE.Mesh(terrainGeo, terrainMat);
scene.add(terrain);

const texLoader = new THREE.TextureLoader();
const loadTex = (u) => new Promise((res) => texLoader.load(u, (t) => res(t)));
Promise.all([
  fetch('assets/terrain.bin').then((r) => r.arrayBuffer()),
  loadTex('assets/relief.jpg'), loadTex('assets/mask.png'),
]).then(([buf, relief, mask]) => {
  HM = new Int16Array(buf);
  relief.colorSpace = THREE.SRGBColorSpace; relief.anisotropy = 8;
  terrainMat.uniforms.uRelief.value = relief; terrainMat.uniforms.uMask.value = mask;
  const p = terrainGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ix = i % SX, iy = Math.floor(i / SX);
    const u = ix / (SX - 1), v = 1 - iy / (SY - 1);
    const c = Math.round(u * (HW - 1)), r = Math.round((1 - v) * (HH - 1));
    p.setZ(i, Math.max(HM[r * HW + c], -60) / 1000 * EX * edgeFade(u, v));
  }
  p.needsUpdate = true;
  buildMarkers(); buildCapitalLines(true);
  ready = true;
});
let ready = false;

/* capital lines */
let capGroup = new THREE.Group(); scene.add(capGroup);
let capAnim = 1, capLabels = [];
const goldMat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(eraOf().color), transparent: true, opacity: 0.95, fog: false, depthTest: true });
function buildCapitalLines(instant) {
  scene.remove(capGroup); capGroup.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  capGroup = new THREE.Group(); scene.add(capGroup);
  const capsEl = $('#caps'); capsEl.innerHTML = ''; capLabels = [];
  const e = eraOf();
  const [jx, jy] = ll2xy(JERUSALEM); const jz = heightAt(...JERUSALEM) + 0.6;
  const rows = capitalRows(e);
  const homeRows = rows.filter((r) => r.inLand);
  const northHome = homeRows.length > 1 ? homeRows.reduce((a, r) => (r.c.ll[1] > a.c.ll[1] ? r : a)) : null; // ll is [lon, lat]: the northern one
  rows.forEach((row) => {
    const label = el('div', 'cap' + (row.inLand ? ' home' : '') + (row === northHome ? ' up' : ''));
    if (row.inLand) {
      const [x, y] = ll2xy(row.c.ll); const z = heightAt(...row.c.ll) + 0.5;
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.2, 48), new THREE.MeshBasicMaterial({ color: 0xE2AE4F, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false }));
      ring.position.set(x, y, z); ring.userData.pulse = true; capGroup.add(ring);
      label.innerHTML = `<b>${esc(L(row.c))}</b><span class="km here">${esc(T('here'))}</span>`;
      capLabels.push({ el: label, pos: new THREE.Vector3(x, y, z + 6), inLand: true });
    } else {
      const b = bearing(JERUSALEM, row.c.ll);
      const dir = new THREE.Vector2(Math.sin(b), Math.cos(b));
      const onMap = row.d < 260 ? row.d : 300; // Damascus lands on the map; far capitals run off into the dark
      const end = new THREE.Vector3(jx + dir.x * onMap, jy + dir.y * onMap, 0);
      if (row.d < 260) end.z = heightAt(...row.c.ll) + 0.4;
      const mid = new THREE.Vector3((jx + end.x) / 2, (jy + end.y) / 2, Math.max(onMap * 0.22, 14));
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(jx, jy, jz), mid, end);
      const geo = new THREE.TubeGeometry(curve, 90, 0.85, 6, false);
      const tube = new THREE.Mesh(geo, goldMat()); tube.userData.grow = geo.index.count;
      capGroup.add(tube);
      const lblAt = row.d < 260 ? 1 : 0.7;
      const lp = curve.getPoint(lblAt);
      label.innerHTML = `<span class="arr">${row.d < 260 ? '●' : '→'}</span><b>${esc(L(row.c))}</b><span class="km">≈${fmtNum(row.km)} ${esc(T('km'))}</span>`;
      capLabels.push({ el: label, pos: lp, from: new THREE.Vector3(jx, jy, jz), to: curve.getPoint(1), far: row.d >= 260 });
    }
    capsEl.appendChild(label);
  });
  capAnim = instant || reduce ? 1 : 0;
}

/* markers (communities + evidence) projected from 3D to screen */
let lights = [], pins = [];
function buildMarkers() {
  const host = $('#pins'); if (!host) return;
  host.innerHTML = ''; lights = []; pins = [];
  Object.entries(PLACES).forEach(([k, p]) => {
    const n = el('div', 'light', `<i></i><span>${esc(L(p))}</span>`);
    host.appendChild(n);
    const [x, y] = ll2xy(p.ll);
    lights.push({ k, el: n, pos: new THREE.Vector3(x, y, heightAt(...p.ll) + 0.8) });
  });
  Object.entries(ITEMS).forEach(([id, it]) => {
    if (!it.ll) return;
    const b = el('button', 'pin', `<span class="pin-in"><img data-src="assets/img/t/${it.img}.jpg" alt=""></span><span class="pin-label">${esc(L(it.title))}</span>`);
    b.type = 'button'; b.setAttribute('aria-label', L(it.title));
    b.addEventListener('click', () => openItem(id));
    host.appendChild(b);
    const [x, y] = ll2xy(it.ll);
    const era = ERAS.find((e) => e.items.includes(id));
    pins.push({ id, era: era?.id, el: b, pos: new THREE.Vector3(x, y, heightAt(...it.ll) + 1.2) });
  });
  updateMarkersForEra();
}
function updateMarkersForEra() {
  const e = eraOf();
  const homes = capitalRows(e).filter((r) => r.inLand).map((r) => r.k);
  lights.forEach((l) => { l.el.classList.toggle('on', e.communities.includes(l.k)); l.el.classList.toggle('home', homes.includes(l.k)); });
  pins.forEach((p) => { const on = p.era === e.id; p.el.classList.toggle('on', on); p.el.tabIndex = on ? 0 : -1;
    if (on) { const im = p.el.querySelector('img[data-src]'); if (im) { im.src = im.dataset.src; im.removeAttribute('data-src'); } } }); // load a pin's picture only when its era is shown
}

/* ------------------------------------------------------------------ */
/* camera: scroll drives the descent, pointer drives exploration       */
/* ------------------------------------------------------------------ */
const descentEl = $('#descent'), stageEl = $('#map'), endEl = $('#end');
const view = { panX: 0, panY: 0, zoom: 1, tpanX: 0, tpanY: 0, tzoom: 1 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// on phones the card covers part of the map: frame the land in the free area instead of the whole screen
const cover = { x: 0, y: 0, cx: 0, cy: 0, top: 0 };
function measureCover() {
  const c = $('#card'); if (!c || c.classList.contains('open')) return; // keep the compact framing while details are open
  cover.x = 0; cover.y = 0; cover.top = 0;
  if (innerWidth > 860) return;
  const cs = getComputedStyle(c);
  if (innerWidth > innerHeight) cover.x = (document.documentElement.dir === 'rtl' ? 1 : -1) * (c.offsetWidth + parseFloat(cs.insetInlineStart || 0)) / 2;
  else { const top = $('.bar').getBoundingClientRect().bottom + 8; cover.top = top; cover.y = (c.offsetHeight + parseFloat(cs.bottom || 0) - top) / 2; }
}
function landedDist() {
  const a = innerWidth / innerHeight;
  const base = a < 0.8 ? 1000 : a < 1.2 ? 800 : 650;
  const availH = innerWidth > 860 || innerWidth > innerHeight ? innerHeight : innerHeight - 2 * cover.y - 2 * (cover.top || 0);
  return base * Math.sqrt(Math.max(1, innerHeight / Math.max(availH, 200)));
}
function camAt(p, out) {
  // p: 0 = orbit, 1 = landed
  const e = ease(clamp(p, 0, 1));
  const d0 = 4600, d1 = landedDist() / view.zoom;
  const dist = Math.exp(lerp(Math.log(d0), Math.log(d1), e));
  const pitch = lerp(88, 54, ease(clamp((p - 0.25) / 0.75, 0, 1))) * Math.PI / 180;
  const narrow = innerWidth / innerHeight < 0.8;
  const tx = view.panX * e, ty = lerp(0, narrow ? 20 : 48, e) + view.panY * e;
  out.target.set(tx, ty, 0);
  out.pos.set(tx, ty - dist * Math.cos(pitch), dist * Math.sin(pitch));
  out.dist = dist; out.e = e;
  return out;
}
const cam = { pos: new THREE.Vector3(), target: new THREE.Vector3(), dist: 0 };
let scrollP = 0, endP = 0;
function readScroll() {
  const r = descentEl.getBoundingClientRect();
  scrollP = clamp(-r.top / (r.height - innerHeight), 0, 1);
  const er = endEl.getBoundingClientRect();
  endP = clamp(1 - er.top / innerHeight, 0, 1.3);
  document.documentElement.style.setProperty('--hero-o', String(clamp(1 - scrollP / 0.22, 0, 1)));
  const sheetTop = $('#name').getBoundingClientRect().top;
  document.body.classList.toggle('on-sheet', sheetTop < innerHeight * 0.5 && er.top > innerHeight * 0.5);
  document.body.classList.toggle('on-map', scrollP > 0.55 && sheetTop > innerHeight * 0.35); // the map's bottom edge is busy: rail, card
}
addEventListener('scroll', readScroll, { passive: true });

$('#land').addEventListener('click', () => stageEl.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }));

// drag to pan (mouse: both axes; touch: horizontal only, vertical stays page scroll)
(() => {
  let down = null;
  stageEl.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('.card, .rail, .zoom, .pin, button, a')) return;
    down = { x: ev.clientX, y: ev.clientY, px: view.tpanX, py: view.tpanY, touch: ev.pointerType === 'touch' };
    stageEl.classList.add('dragging');
    if (!down.touch) stageEl.setPointerCapture(ev.pointerId);
  });
  stageEl.addEventListener('pointermove', (ev) => {
    if (!down) return;
    const k = (landedDist() / view.zoom) / innerHeight * 0.9;
    view.tpanX = clamp(down.px - (ev.clientX - down.x) * k, -MAPW * 0.45, MAPW * 0.45);
    if (!down.touch) view.tpanY = clamp(down.py + (ev.clientY - down.y) * k * 1.3, -MAPH * 0.45, MAPH * 0.45);
  });
  const up = () => { down = null; stageEl.classList.remove('dragging'); };
  stageEl.addEventListener('pointerup', up); stageEl.addEventListener('pointercancel', up);
  $('#zin').addEventListener('click', () => { view.tzoom = clamp(view.tzoom * 1.35, 0.8, 4); });
  $('#zout').addEventListener('click', () => { view.tzoom = clamp(view.tzoom / 1.35, 0.8, 4); });
})();

/* ------------------------------------------------------------------ */
/* render loop                                                         */
/* ------------------------------------------------------------------ */
const tintTarget = new THREE.Color(ERAS[0].color);
const v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
let visible = true, last = performance.now();
function resize() {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2)); // phones: the terrain is soft anyway, text is HTML
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  measureCover();
}
addEventListener('resize', () => { resize(); readScroll(); });

function project(p) {
  v3.copy(p).project(camera);
  return { x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight, ok: v3.z < 1 && v3.z > -1 };
}

const ro = { lat: $('#ro-lat'), lon: $('#ro-lon'), alt: $('#ro-alt') };
function frame(now) {
  requestAnimationFrame(frame);
  if (!renderer || !visible) return;
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  const k = 1 - Math.pow(0.0015, dt);
  view.panX = lerp(view.panX, view.tpanX, k); view.panY = lerp(view.panY, view.tpanY, k); view.zoom = lerp(view.zoom, view.tzoom, k);

  // descent, then (in the close) back up to orbit
  camAt(scrollP, cam);
  if (endP > 0) {
    const o = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    camAt(1 - ease(clamp(endP, 0, 1)) * 0.72, o);
    cam.pos.copy(o.pos); cam.target.copy(o.target); cam.e = o.e;
  }
  camera.position.copy(cam.pos); camera.lookAt(cam.target);
  cover.cx = lerp(cover.cx, cover.x * cam.e, k); cover.cy = lerp(cover.cy, cover.y * cam.e, k);
  camera.setViewOffset(innerWidth, innerHeight, cover.cx, cover.cy, innerWidth, innerHeight);

  tintTarget.set(eraOf().color);
  terrainMat.uniforms.uTint.value.lerp(tintTarget, 1 - Math.pow(0.02, dt));

  // capital lines grow out of Jerusalem
  if (capAnim < 1) capAnim = Math.min(1, capAnim + dt / 1.4);
  const g = ease(capAnim);
  capGroup.children.forEach((m) => {
    if (m.userData.grow) m.geometry.setDrawRange(0, Math.floor(m.userData.grow * g / 3) * 3);
    if (m.userData.pulse) { const s = reduce ? 1 : 1 + 0.25 * Math.sin(now / 420); m.scale.set(s, s, 1); }
  });

  renderer.render(scene, camera);

  // HTML overlays: only once the land is close enough to read
  const showUI = scrollP > 0.86 && endP < 0.35;
  const uiA = clamp((scrollP - 0.86) / 0.14, 0, 1) * clamp(1 - endP / 0.35, 0, 1);
  stageEl.style.setProperty('--ui', uiA);
  $('#pins').style.opacity = uiA; $('#caps').style.opacity = uiA * (capAnim > 0.85 ? 1 : 0);
  if (showUI && uiA > 0.9) {
    if (!tour.autoDone) { tour.autoDone = true; if (!reduce) playTour(); }
    stepTour(dt);
  }
  if (showUI) {
    const placed = [];
    for (const p of pins) {
      if (!p.el.classList.contains('on')) continue;
      const s = project(p.pos); let x = s.x, y = s.y;
      for (let n = 0; n < 6; n++) {
        const hit = placed.find((q) => Math.hypot(q[0] - x, q[1] - y) < 50);
        if (!hit) break;
        const a = Math.atan2(y - hit[1], x - hit[0]) || (n * 1.3 + 0.6);
        x = hit[0] + Math.cos(a) * 52; y = hit[1] + Math.sin(a) * 52;
      }
      placed.push([x, y]);
      p.el.style.left = x + 'px'; p.el.style.top = y + 'px';
    }
    // community lights: hide a label when it would collide with a pin or an earlier label
    const rtl = document.documentElement.dir === 'rtl';
    const rects = placed.map(([x, y]) => [x - 26, y - 26, x + 26, y + 26]);
    for (const l of lights) {
      if (!l.el.classList.contains('on')) continue;
      const s = project(l.pos);
      l.el.style.transform = `translate(${s.x}px, ${s.y}px)`;
      if (l.w == null || l.lang !== lang) { const sp = l.el.querySelector('span'); l.w = sp.offsetWidth || 40; l.lang = lang; }
      const r = rtl ? [s.x - 12 - l.w, s.y - 9, s.x - 8, s.y + 7] : [s.x + 8, s.y - 9, s.x + 12 + l.w, s.y + 7];
      const hit = rects.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
      l.el.classList.toggle('nolabel', hit);
      rects.push(hit ? [s.x - 4, s.y - 4, s.x + 4, s.y + 4] : r);
    }
    const homeRects = [];
    for (const c of capLabels) {
      const s = project(c.pos);
      const m = 70;
      const x = clamp(s.x, m + 40, innerWidth - m - 40), y = clamp(s.y, m + 40, innerHeight - m - 60);
      c.el.style.left = x + 'px'; c.el.style.top = y + 'px';
      c.el.classList.add('on');
      if (c.inLand && c.el.offsetWidth) {
        // home label: first spot that clears the evidence pins and the other home label
        const w = c.el.offsetWidth, h = c.el.offsetHeight;
        const below = [-w / 2, 16], above = [-w / 2, -h - 16];
        const cands = c.el.classList.contains('up') ? [above, [-w / 2, -h - 64], below] : [below, [-w / 2, 64], above];
        cands.push([20, -h / 2], [-w - 20, -h / 2]);
        const topLimit = innerWidth <= 860 ? 64 : 0; // keep clear of the top bar on phones
        const clear = (o) => { const r = [x + o[0], y + o[1], x + o[0] + w, y + o[1] + h]; if (r[1] < topLimit) return false;
          return !rects.slice(0, placed.length).concat(homeRects).some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]); };
        const o = cands.find(clear) || cands[0];
        c.el.style.transform = `translate(${o[0]}px, ${o[1]}px)`;
        homeRects.push([x + o[0], y + o[1], x + o[0] + w, y + o[1] + h]);
      }
      if (c.far) {
        const a = project(c.from), b = project(c.to);
        const ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        const arr = c.el.querySelector('.arr'); if (arr) arr.style.transform = `rotate(${ang}deg)`;
      }
    }
  }
  // HUD readout
  const [lon, lat] = xy2ll(cam.target.x, cam.target.y);
  ro.lat.textContent = lat.toFixed(2); ro.lon.textContent = lon.toFixed(2);
  ro.alt.textContent = fmtNumPlain(Math.round(cam.pos.z));
}
const fmtNumPlain = (n) => new Intl.NumberFormat('en-US').format(n);

// pause rendering while an opaque sheet covers the whole viewport
const io = new IntersectionObserver((entries) => {
  const anyVisible = [descentEl, stageEl, endEl].some((s) => { const r = s.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  visible = anyVisible;
}, { threshold: [0, 0.01] });
[descentEl, stageEl, endEl].forEach((s) => io.observe(s));

/* ------------------------------------------------------------------ */
resize(); readScroll(); applyLang(); requestAnimationFrame(frame);
window.__site = { tour, get ready() { return ready; }, setEra, get era() { return eraIdx; }, ERAS };
