// ratio. — logica client (vanilla JS, nessuna dipendenza)
'use strict';
const CAT = window.RATIO_CATALOG || {};
const I18N = window.RATIO_I18N || { it: {} };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Ambienti senza scrollIntoView (anteprime/test): i tasti che scorrono
// alla sezione devono comunque dare il loro effetto visibile (toast/modale)
// invece di lanciare e sembrare morti.
if (window.Element && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function () {};
}

// Storage che non esplode mai: in anteprima file singolo / iframe sandbox
// localStorage può lanciare SecurityError e uccidere tutto lo script.
const store = (() => {
  const mem = {};
  return {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } },
    set(k, v) { mem[k] = String(v); try { localStorage.setItem(k, v); } catch (e) { /* solo memoria */ } },
    remove(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* ok */ } },
  };
})();

// Se catalog.js / i18n.js mancano (file singolo), lo strumento deve
// comunque funzionare: catalogo minimo coerente + testi italiani base.
const FALLBACK_CATALOG = {
  cpus: [
    { id: 'fb-i7-6700', name: 'Intel Core i7-6700', brand: 'Intel', socket: 'LGA1151', cores: 4, threads: 8, base: 3.4, boost: 4.0, tdp: 65, score: 300 },
    { id: 'fb-r5-5600', name: 'AMD Ryzen 5 5600', brand: 'AMD', socket: 'AM4', cores: 6, threads: 12, base: 3.5, boost: 4.4, tdp: 65, score: 520 },
    { id: 'fb-i5-12400f', name: 'Intel Core i5-12400F', brand: 'Intel', socket: 'LGA1700', cores: 6, threads: 12, base: 2.5, boost: 4.4, tdp: 65, score: 540 },
  ],
  gpus: [
    { id: 'fb-2070s', name: 'ASUS ROG Strix RTX 2070 Super', brand: 'ASUS', vram: 8, tdp: 215, length: 300, fans: 3, connectors: '2x8pin', score: 520 },
    { id: 'fb-4060', name: 'NVIDIA GeForce RTX 4060', brand: 'NVIDIA', vram: 8, tdp: 115, length: 240, fans: 2, connectors: '1x8pin', score: 560 },
    { id: 'fb-7800xt', name: 'AMD Radeon RX 7800 XT', brand: 'AMD', vram: 16, tdp: 263, length: 287, fans: 3, connectors: '2x8pin', score: 760 },
  ],
  motherboards: [
    { id: 'fb-z170', name: 'ASRock Z170 Extreme4', brand: 'ASRock', socket: 'LGA1151', chipset: 'Z170', form: 'ATX', ramGen: 'DDR4', ramSlots: 4, pcie: 3 },
    { id: 'fb-b550', name: 'MSI B550 Tomahawk', brand: 'MSI', socket: 'AM4', chipset: 'B550', form: 'ATX', ramGen: 'DDR4', ramSlots: 4, pcie: 4 },
    { id: 'fb-b660', name: 'ASUS Prime B660-Plus D4', brand: 'ASUS', socket: 'LGA1700', chipset: 'B660', form: 'ATX', ramGen: 'DDR4', ramSlots: 4, pcie: 4 },
  ],
  ram: [
    { id: 'fb-lpx16', name: 'Corsair Vengeance LPX 16GB DDR4-2666', brand: 'Corsair', gen: 'DDR4', capacity: 16, sticks: 2, speed: 2666, cl: 16 },
    { id: 'fb-lpx8', name: 'Corsair Vengeance LPX 8GB DDR4-2666', brand: 'Corsair', gen: 'DDR4', capacity: 8, sticks: 1, speed: 2666, cl: 16 },
    { id: 'fb-lpx32', name: 'Corsair Vengeance LPX 32GB DDR4-3600', brand: 'Corsair', gen: 'DDR4', capacity: 32, sticks: 2, speed: 3600, cl: 18 },
  ],
  psus: [
    { id: 'fb-550m', name: 'Corsair Vengeance 550M', brand: 'Corsair', watts: 550, efficiency: '80+ Bronze', modular: 'semi' },
    { id: 'fb-750', name: 'Seasonic Focus GX-750', brand: 'Seasonic', watts: 750, efficiency: '80+ Gold', modular: 'full' },
  ],
  cases: [
    { id: 'fb-p300a', name: 'Phanteks Eclipse P300A Mesh', brand: 'Phanteks', form: 'ATX', maxGpu: 360, maxCooler: 160, grilles: { front: true, top: true, rear: true, bottom: true, side: false }, fansIncluded: 1, verticalGpu: false, panelGap: 20 },
    { id: 'fb-4000d', name: 'Corsair 4000D Airflow', brand: 'Corsair', form: 'ATX', maxGpu: 360, maxCooler: 170, grilles: { front: true, top: true, rear: true, bottom: true, side: false }, fansIncluded: 2, verticalGpu: true, panelGap: 35 },
  ],
  coolers: [
    { id: 'fb-212', name: 'Cooler Master Hyper 212', brand: 'Cooler Master', type: 'air', height: 152, fans: 1 },
    { id: 'fb-aio240', name: 'Arctic Liquid Freezer II 240', brand: 'Arctic', type: 'aio', radiator: 240, fans: 2 },
  ],
  storage: [
    { id: 'fb-nvme', name: 'Samsung 970 EVO Plus 500GB', brand: 'Samsung', type: 'nvme', capacity: 500, read: 3500, write: 3200 },
    { id: 'fb-ssd', name: 'Crucial MX500 500GB', brand: 'Crucial', type: 'sata-ssd', capacity: 500, read: 560, write: 510 },
    { id: 'fb-hdd', name: 'WD Blue 1TB HDD', brand: 'WD', type: 'hdd', capacity: 1024, read: 150, write: 150 },
  ],
  fans: [
    { id: 'fb-fan120', name: 'Arctic P12 PWM', brand: 'Arctic', size: 120, cfm: 56, rpm: 1800 },
    { id: 'fb-fan140', name: 'Noctua NF-A14 PWM', brand: 'Noctua', size: 140, cfm: 82, rpm: 1500 },
  ],
  games: [
    { id: 'fb-warzone', name: 'Call of Duty: Warzone', brand: 'Activision', cpuDemand: 85, gpuDemand: 90, vram: 10 },
    { id: 'fb-fc', name: 'EA Sports FC 26', brand: 'EA', cpuDemand: 55, gpuDemand: 45, vram: 6 },
    { id: 'fb-cyberpunk', name: 'Cyberpunk 2077', brand: 'CD Projekt Red', cpuDemand: 70, gpuDemand: 100, vram: 12 },
  ],
};
let catalogFallbackUsed = false;
for (const [k, v] of Object.entries(FALLBACK_CATALOG)) {
  if (!Array.isArray(CAT[k]) || !CAT[k].length) { CAT[k] = v; catalogFallbackUsed = true; }
}
const FALLBACK_IT = {
  tagline: 'build pc 3d · fps estimator', heroTitle: 'il tuo PC non è lento. è sbilanciato.',
  heroSub: "assembla il tuo PC pezzo per pezzo: ratio. calcola chi fa da tappo tra CPU e GPU, la compatibilità reale e gli FPS con intervallo dichiarato.",
  heroSubBasic: "assembla il tuo PC pezzo per pezzo: ratio. calcola chi fa da tappo tra CPU e GPU, la compatibilità reale e gli FPS con intervallo dichiarato.",
  heroTitleAdvanced: "ogni millisecondo\nha un colpevole.",
  heroSubAdvanced: "abbonati o acquista Pro per smontare e montare il modello 3D del tuo computer, qui sul sito.",
  modeBasic: 'base', modeAdvanced: 'avanzata',
  stepComponents: '1 · componenti', stepVerdict: '2 · il verdetto, in millisecondi', step3d: '3 · pc 3d',
  cpu: 'processore (CPU)', gpu: 'scheda video (GPU)', motherboard: 'scheda madre', ram: 'memoria RAM',
  psu: 'alimentatore', case_: 'case', cooler: 'dissipatore', storage: 'archiviazione', fans: 'ventole case',
  game: 'gioco', resolution: 'risoluzione', refresh: 'refresh monitor (Hz)', search: 'cerca modello…',
  addAnother: 'aggiungi un altro', remove: 'rimuovi', gpuMount: 'montaggio scheda video',
  mountHorizontal: 'orizzontale', mountVertical: 'verticale', fanGroup: 'gruppo ventole',
  quantity: 'quantità', position: 'posizione', direction: 'direzione', intake: 'immissione', exhaust: 'espulsione',
  posFront: 'frontale', posRear: 'posteriore', posTop: 'superiore', posBottom: 'inferiore', posSide: 'laterale',
  estimatedFps: 'fps stimati', interval: 'intervallo', confidence: 'confidenza',
  frameTimeCpu: 'frame time CPU', frameTimeGpu: 'frame time GPU', bottleneck: 'bottleneck',
  cpuBound: 'limitato dalla CPU', gpuBound: 'limitato dalla GPU', balanced: 'bilanciato',
  verdictCpu: 'la CPU limita i frame: la GPU aspetta.', verdictGpu: 'la GPU limita i frame: la CPU ha margine.',
  verdictGood: 'build bilanciata per questo scenario.', low1: '1% low', low01: '0.1% low', waveTitle: 'onda = frame time', waveSmooth: 'liscia: frame stabili', waveRough: 'agitata: 1% low basso', waveHint: 'muovi mouse o dito per deformarla',
  compatibility: 'compatibilità', compatible: 'compatibile', incompatible: 'incompatibile',
  shareProfile: 'condividi profilo', downloadTxt: 'scarica .txt', downloadJson: 'scarica .json', cardPng: 'card png',
  copied: 'copiato negli appunti ✓', saved: 'salvato ✓', errorGeneric: 'qualcosa non ha funzionato, riprova',
  advancedTitle: 'laboratorio tecnico', csvTitle: 'log CSV reale (CapFrameX / PresentMon / RTSS)',
  csvHint: 'trascina o scegli un file CSV: percentili esatti dai tuoi dati.',
  csvFrames: 'frame analizzati', csvAvg: 'fps medi',
  vramPressure: 'pressione VRAM', ramBandwidth: 'banda RAM', pcieLink: 'link PCIe', mainThread: 'thread principale',
  framePacing: 'frame pacing', powerHeadroom: 'margine alimentatore', airflowScore: 'punteggio airflow',
  gpuTemp: 'temp. GPU stimata', cpuTemp: 'temp. CPU stimata',
  airflow: 'airflow', exploded: 'vista esplosa', fullscreen: 'schermo intero',
  workshop: 'officina', removeGlass: 'togli vetro', putGlass: 'rimetti vetro', workshopReset: 'rimetti tutto',
  workshopHint: 'officina: click sinistro per prelevare un pezzo, trascinalo sul tappetino di fianco al case, tieni premuto il tasto destro per ruotarlo, rotella per avvicinare; riportalo vicino al case per rimetterlo a posto.',
  csvProOnly: 'log CSV riservato a ratio. Pro', csvExport: 'esporta log CSV',
  rotateHint: 'trascina per ruotare · rotella o pinch per zoom',
  proTitle: 'ratio. pro', proInactive: 'passa a Pro', proActive: 'Pro attivo',
  proFeatures: 'pc 3d con airflow · build salvate · export 3d e sfondi · diagnostica completa',
  demo3d: "demo 3d gratis: ruota e zoom per 5 ore totali su questo dispositivo/browser · officina, airflow, vista esplosa, schermo intero, export e personalizzazione completa con Pro",
  demoRemaining: "tempo demo rimasto",
  demoExpired: "demo 3d gratuita terminata su questo dispositivo/browser: officina e modello 3d completo sono ratio. Pro",
  heroDemo: "prova la demo 3D gratis",
  heroPro3d: "vedi il PC in 3D (Pro)",
  liveNote: "risultato aggiornato in tempo reale mentre modifichi i dati · premi calcola per andare al verdetto",
  incompatibleVerdict: "build incompatibile: nessun FPS finché non correggi gli errori",
  cartEmpty: "carrello vuoto: ratio. Pro si acquista su Gumroad, poi incolli qui la chiave licenza.",
  cartPro: "ratio. Pro è già attivo su questo dispositivo.",
  proLifetime: 'lifetime', proMonthly: 'mensile', oneTime: 'una tantum', perMonth: '/mese',
  buyGumroad: 'acquista su Gumroad', haveKey: 'hai già una chiave licenza?', activate: 'attiva Pro',
  invalidKey: 'chiave o credenziali non valide', exportProOnly: 'funzione riservata a ratio. Pro',
  account: 'account', login: 'accedi', register: 'registrati', logout: 'esci',
  email: 'email', password: 'password', newPassword: 'nuova password',
  forgotPassword: 'password dimenticata?', resetCode: 'codice di recupero', resetSent: 'codice inviato (se l’email esiste)',
  deleteAccount: 'elimina account', myBuilds: 'le mie build', buildName: 'nome build',
  saveBuild: 'salva build', noBuilds: 'nessuna build salvata', wear: 'usura', health: 'salute',
  privacy: 'privacy', cookies: 'cookie', terms: 'termini', withdrawal: 'recesso e rimborsi', accept: 'accetta',
  cookieTitle: 'privacy & cookie', cookieText1: 'usiamo solo tecnologie necessarie per far funzionare lo strumento (configurazione, carrello, stato Pro su questo dispositivo). Cookie di analisi e marketing sono', cookieStrong: 'spenti finché non li accetti', cookieText2: ': puoi rifiutarli tutti e usare comunque tutto. dettagli nella', cookiePolicy: 'cookie policy', acceptAll: 'accetta tutti', rejectNonEssential: 'rifiuta non necessari', personalize: 'personalizza', allModels: 'tutti',
  footerNote: 'ratio. — analisi tecnica indipendente.',
};
I18N.it = { ...FALLBACK_IT, ...(I18N.it || {}) };

const CATS = [
  ['cpus', 'cpu'], ['gpus', 'gpu'], ['motherboards', 'motherboard'], ['ram', 'ram'],
  ['psus', 'psu'], ['cases', 'case_'], ['coolers', 'cooler'], ['storage', 'storage'],
];
const state = {
  lang: new URLSearchParams(location.search).get('lang') || store.get('ratio_lang') || 'it',
  mode: 'basic',
  sel: {},          // cat -> id principale
  extras: {},       // cat -> [id,...]
  mount: 'horizontal',
  fanGroups: [],    // {fanId, qty, position, direction}
  wear: {},         // storage id -> 0..100
  ramConfig: [],    // per kit RAM [principale, ...extra]: {speed: MT/s impostati|null=rated, xmp: bool}
  pro: store.get('ratio_pro') === '1',
  user: null,
  airflow: false,
  exploded: 0,
  workshopOn: false, glassOff: false, removedParts: [], // officina 3D: detail[] da pc3d.js
  csvLog: null, // {name, frames, avgFps, p50, low1, low01, series:[frametime ms in ordine]} solo Pro
  rgb: (() => { try { return JSON.parse(store.get('ratio_rgb') || 'null'); } catch (e) { return null; } })()
    || { on: true, color: '#22d3ee', gpuLogoColor: '#ff1a1a', effect: 'rainbow', speed: 1, brightness: 1,
         zones: { gpu: true, ram: true, fans: true, logo: true } },
  custom: (() => { try { return JSON.parse(store.get('ratio_custom') || 'null'); } catch (e) { return null; } })()
    || { ramColor: '#232a34', ramFinish: 'metal', ramRgb: true, fansRgb: true,
         coolerColor: '', caseColor: '', moboAccent: '', cableColor: '#2a2f36' },
};
if (!I18N[state.lang]) state.lang = 'it';
const t = (k) => (I18N[state.lang] && I18N[state.lang][k]) || I18N.it[k] || k;
const byId = (cat, id) => (CAT[cat] || []).find((x) => x.id === id);
// ---------- demo 3D gratis: 5 ore totali per dispositivo/browser ----------
// Persistenza locale multi-segnale, senza fingerprinting: localStorage +
// cookie first-party + IndexedDB + Cache Storage. Si tiene il massimo letto
// e si riscrive ovunque, così cancellare un solo archivio non azzera il timer.
// Limite onesto: senza backend, cancellare tutti i dati del sito o usare
// incognito/altro browser può far ripartire la demo; nessuna antifrode assoluta.
const DEMO3D_LIMIT_MS = 5 * 60 * 60 * 1000;
const DEMO3D_KEY = 'ratio_demo3d_used_ms_v80';
function demoCookieRead() {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + DEMO3D_KEY + '=([0-9]+)'));
    return m ? Number(m[1]) || 0 : 0;
  } catch (e) { return 0; }
}
function demoCookieWrite(ms) {
  try {
    document.cookie = DEMO3D_KEY + '=' + Math.round(ms) + '; Max-Age=' + (365 * 24 * 3600) +
      '; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  } catch (e) { /* cookie bloccati: restano gli altri archivi */ }
}
let demoUsedMs = Math.min(DEMO3D_LIMIT_MS,
  Math.max(Number(store.get(DEMO3D_KEY)) || 0, demoCookieRead()));
let demoLoaded = false, demoLoadPromise = null, demoLastTick = null;
let demoViewerVisible = false, demoPersistAt = 0;
const demoExpired = () => demoUsedMs >= DEMO3D_LIMIT_MS;
const demoRemainingMs = () => Math.max(0, DEMO3D_LIMIT_MS - demoUsedMs);
function formatDemoRemaining() {
  const sec = Math.ceil(demoRemainingMs() / 1000);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
  return h + ':' + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}
function demoIdb(op, value) {
  return new Promise((resolve) => {
    try {
      if (!window.indexedDB) return resolve(0);
      const req = indexedDB.open('ratio-demo3d', 1);
      req.onupgradeneeded = () => { try { req.result.createObjectStore('kv'); } catch (e) {} };
      req.onerror = () => resolve(0);
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction('kv', op === 'get' ? 'readonly' : 'readwrite');
          const st = tx.objectStore('kv');
          const r = op === 'get' ? st.get(DEMO3D_KEY) : st.put(Math.round(value), DEMO3D_KEY);
          r.onsuccess = () => { const v = Number(r.result) || 0; db.close(); resolve(v); };
          r.onerror = () => { db.close(); resolve(0); };
        } catch (e) { resolve(0); }
      };
    } catch (e) { resolve(0); }
  });
}
async function demoCache(op, value) {
  try {
    if (!window.caches) return 0;
    const cache = await caches.open('ratio-demo3d-v80');
    const url = new URL('/__ratio_demo3d_used_ms', location.origin).href;
    if (op === 'get') {
      const hit = await cache.match(url);
      return hit ? Number(await hit.text()) || 0 : 0;
    }
    await cache.put(url, new Response(String(Math.round(value)), { headers: { 'Content-Type': 'text/plain' } }));
    return value;
  } catch (e) { return 0; }
}
function persistDemoUsage(force) {
  demoUsedMs = Math.min(DEMO3D_LIMIT_MS, Math.max(0, demoUsedMs));
  store.set(DEMO3D_KEY, String(Math.round(demoUsedMs)));
  demoCookieWrite(demoUsedMs);
  const now = Date.now();
  if (force || now - demoPersistAt > 10000) {
    demoPersistAt = now;
    demoIdb('set', demoUsedMs); demoCache('set', demoUsedMs);
  }
}
function loadDemoUsage() {
  if (demoLoaded) return Promise.resolve(demoUsedMs);
  if (!demoLoadPromise) {
    demoLoadPromise = Promise.all([demoIdb('get'), demoCache('get')]).then(([idbMs, cacheMs]) => {
      demoUsedMs = Math.min(DEMO3D_LIMIT_MS,
        Math.max(demoUsedMs, Number(store.get(DEMO3D_KEY)) || 0, demoCookieRead(), idbMs || 0, cacheMs || 0));
      demoLoaded = true;
      persistDemoUsage(true);
      syncDemoUi();
      return demoUsedMs;
    }).catch(() => { demoLoaded = true; return demoUsedMs; });
  }
  return demoLoadPromise;
}
function syncDemoUi() {
  const lock = document.getElementById('viewerLock');
  const note = document.getElementById('demo3dNote');
  const count = document.getElementById('demo3dCountdown');
  const wrap = document.getElementById('viewerWrap');
  const hero = document.getElementById('hero3dBtn');
  const expired = !state.pro && demoExpired();
  if (lock) {
    lock.hidden = !!state.pro;
    lock.classList.toggle('demo-expired', expired);
    lock.classList.toggle('demo-active', !state.pro && !expired);
  }
  if (note) note.textContent = expired ? t('demoExpired') : t('demo3d');
  if (count) count.textContent = state.pro ? '' :
    (expired ? '' : t('demoRemaining') + ' · ' + formatDemoRemaining() + ' / 5:00:00');
  if (wrap) wrap.classList.toggle('demo-expired', expired);
  if (hero) hero.textContent = state.pro || expired ? t('heroPro3d') : t('heroDemo');
}
function tickDemo3d() {
  const now = Date.now();
  const active = !state.pro && state.mode === 'advanced' && demoViewerVisible &&
    !document.hidden && !demoExpired();
  if (active && demoLastTick) {
    demoUsedMs = Math.min(DEMO3D_LIMIT_MS, demoUsedMs + Math.min(2000, Math.max(0, now - demoLastTick)));
    persistDemoUsage(demoExpired());
    if (demoExpired()) {
      state.airflow = false; state.exploded = 0;
      if (typeof stopViewerLoop === 'function') stopViewerLoop();
      syncPaywallUi();
    }
  }
  demoLastTick = active ? now : null;
  if (!state.pro && state.mode === 'advanced') syncDemoUi();
}
function initDemo3d() {
  loadDemoUsage();
  const wrap = document.getElementById('viewerWrap');
  if (wrap && window.IntersectionObserver) {
    new IntersectionObserver((entries) => {
      demoViewerVisible = entries.some((e) => e.isIntersecting && e.intersectionRatio > 0.12);
      if (!demoViewerVisible) { tickDemo3d(); demoLastTick = null; }
    }, { threshold: [0, 0.12, 0.35] }).observe(wrap);
  } else demoViewerVisible = true;
  setInterval(tickDemo3d, 1000);
  document.addEventListener('visibilitychange', () => { tickDemo3d(); persistDemoUsage(true); });
  window.addEventListener('beforeunload', () => persistDemoUsage(true));
  window.addEventListener('pagehide', () => persistDemoUsage(true));
  syncDemoUi();
}

const finiteNum = (v, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
const clampNum = (v, min, max, fallback = min) => Math.max(min, Math.min(max, finiteNum(v, fallback)));
function sanitizeNumbers(value, seen = new WeakSet()) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) { for (let i=0;i<value.length;i++) value[i]=sanitizeNumbers(value[i],seen); }
  else { for (const k of Object.keys(value)) { try { value[k]=sanitizeNumbers(value[k],seen); } catch(e) {} } }
  return value;
}
const deviceId = (() => {
  let d = store.get('ratio_device');
  if (!d) { d = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('ratio_device', d); }
  return d;
})();

// ---------- FX: anteprime illustrate, reveal, micro-interazioni ----------
// Tutto vive in app.js (stili iniettati + DOM creato qui): nessun altro file toccato.
const FX_REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trunc = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
function hashStr(s) { let h = 0; for (let i = 0; i < String(s).length; i++) h = (h * 31 + String(s).charCodeAt(i)) | 0; return Math.abs(h); }

(function injectFxStyles() {
  if (document.getElementById('ratio-fx-styles')) return;
  const st = document.createElement('style');
  st.id = 'ratio-fx-styles';
  st.textContent = `
  #topbar{transition:padding .35s ease,background .35s ease,box-shadow .35s ease,border-color .35s ease}
  #topbar .logo{transition:font-size .35s ease}
  #topbar.scrolled{padding-top:calc(.32rem + env(safe-area-inset-top));padding-bottom:.32rem;
    background:rgba(7,9,12,.97);box-shadow:0 10px 34px rgba(0,0,0,.55),0 1px 0 rgba(182,240,156,.14);backdrop-filter:blur(10px)}
  #topbar.scrolled .logo{font-size:1.22rem}
  #topbar.scrolled #mainnav a{font-size:.85rem}
  .reveal{opacity:1;transform:none;transition:opacity .7s ease var(--reveal-delay,0ms),transform .7s cubic-bezier(.22,.8,.3,1) var(--reveal-delay,0ms),filter .7s ease var(--reveal-delay,0ms)}
  html.reveal-armed .reveal:not(.in-view){opacity:0;transform:translateY(26px)}
  .reveal.in-view{opacity:1;transform:none}
  html.reveal-failsafe .reveal{opacity:1!important;transform:none!important;filter:none!important}
  .reveal.reveal-instant{transition:none}
  .picker{transition:transform .35s ease}
  .picker:hover{transform:translateY(-3px)}
  .picker.reveal:hover{transform:translateY(-3px)}
  .comp-preview{position:relative;display:block;width:100%;margin:.35rem 0 .55rem;padding:0;overflow:hidden;cursor:zoom-in;
    background:#0a0f14;border:1px solid var(--line);border-radius:14px;color:var(--text);font:inherit;text-align:start;
    transition:border-color .3s ease,box-shadow .3s ease,transform .3s ease}
  .comp-preview:hover,.comp-preview:focus-visible{border-color:var(--accent);outline:none;
    box-shadow:0 8px 28px rgba(0,0,0,.5),0 0 0 1px var(--accent),0 0 22px rgba(182,240,156,.16)}
  .comp-preview:active{transform:scale(.985)}
  .comp-preview svg{display:block;width:100%;height:auto;aspect-ratio:16/9;transition:transform .55s cubic-bezier(.22,.8,.3,1)}
  .comp-preview:hover svg{transform:scale(1.045)}
  .comp-preview-name{display:block;padding:.45rem .65rem;font-size:.83rem;font-weight:650;line-height:1.25;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:var(--panel2);border-top:1px solid var(--line)}
  .comp-preview-zoom{position:absolute;top:.45rem;inset-inline-end:.45rem;width:1.55rem;height:1.55rem;border-radius:50%;
    display:flex;align-items:center;justify-content:center;background:rgba(7,9,12,.78);color:var(--lime);
    border:1px solid rgba(182,240,156,.45);font-size:.85rem;pointer-events:none;transition:transform .3s ease}
  .comp-preview:hover .comp-preview-zoom{transform:scale(1.15) rotate(8deg)}
  .comp-preview.mini{width:96px;flex:0 0 96px;margin:0;aspect-ratio:auto;min-height:0}
  .comp-preview.mini .comp-preview-name{display:none}
  .comp-preview.fan-prev{width:168px;flex:0 0 168px;margin:0;aspect-ratio:auto;min-height:0}
  .gauge-ring{transition:background .35s ease}
  /* lock Pro: testo visibile ma mai sopra i controlli (airflow/esplosa/fullscreen
     e drag canvas restano cliccabili anche senza Pro, anteprima canvas) */
  #viewerWrap .viewer-lock{pointer-events:none}
  #viewerWrap .viewer-lock button{pointer-events:auto}
  #viewerWrap .viewer-tools,#viewerWrap .airflow-legend{z-index:6}
  #airflowBtn.active{border-color:transparent;color:#04141a}
  .extra{align-items:center}
  #compPreviewOverlay{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;
    padding:1rem;background:rgba(3,5,8,.82);backdrop-filter:blur(8px)}
  #compPreviewOverlay[hidden]{display:none}
  .comp-overlay-card{width:min(760px,94vw);max-height:92vh;overflow:auto;background:var(--panel);
    border:1px solid var(--line);border-radius:20px;padding:1rem;box-shadow:0 30px 80px rgba(0,0,0,.65);
    animation:fxPop .38s cubic-bezier(.22,.9,.3,1.15)}
  .comp-overlay-card svg{display:block;width:100%;height:auto;border-radius:14px;border:1px solid var(--line)}
  .comp-overlay-card h3{margin:.9rem 0 .25rem;font-size:1.25rem}
  .comp-overlay-card .spec{color:var(--muted);margin:0 0 .8rem}
  .comp-overlay-top{display:flex;justify-content:flex-end;margin-bottom:.6rem}
  @keyframes fxPop{from{opacity:0;transform:scale(.92) translateY(14px)}to{opacity:1;transform:none}}
  @keyframes fxNotice{0%{opacity:0;transform:translateY(6px) scale(.96)}60%{opacity:1;transform:translateY(-1px) scale(1.03)}100%{opacity:1;transform:none}}
  .notice{display:inline-block}
  .notice.notice-pop{animation:fxNotice .45s cubic-bezier(.22,.9,.3,1.2)}
  .compat.compat-pop{animation:fxNotice .45s ease}
  .pill,.mode-btn,.seg button{position:relative;overflow:hidden;transition:transform .18s ease,border-color .25s ease,background .25s ease,box-shadow .25s ease,color .25s ease}
  .pill:hover{transform:translateY(-1px);box-shadow:0 6px 18px rgba(0,0,0,.35)}
  .pill:active,.mode-btn:active,.seg button:active{transform:scale(.95)}
  .pill:focus-visible,.mode-btn:focus-visible,.seg button:focus-visible{outline:2px solid var(--cyan);outline-offset:2px}
  .fx-ripple{position:absolute;border-radius:50%;pointer-events:none;background:rgba(182,240,156,.35);
    transform:translate(-50%,-50%) scale(0);animation:fxRipple .55s ease-out forwards}
  body[data-mode="advanced"] .fx-ripple{background:rgba(34,211,238,.35)}
  @keyframes fxRipple{to{transform:translate(-50%,-50%) scale(1);opacity:0}}
  select,input{transition:border-color .25s ease,box-shadow .25s ease}
  select:focus,input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(182,240,156,.16)}
  body[data-mode="advanced"] select:focus,body[data-mode="advanced"] input:focus{box-shadow:0 0 0 3px rgba(34,211,238,.18)}
  .bar i{transition:width .65s cubic-bezier(.22,.8,.3,1);will-change:width}
  .ms-row .bar i{box-shadow:0 0 12px rgba(182,240,156,.35)}
  .ms-row.is-bound b{color:var(--accent)}
  .ms-row.is-bound .bar i{background:linear-gradient(90deg,var(--cyan),var(--accent));box-shadow:0 0 16px rgba(34,211,238,.55)}
  #fpsValue{display:inline-block;transition:color .45s ease}
  #fpsValue.fx-tick{animation:fxTick .45s cubic-bezier(.22,.9,.3,1.2)}
  @keyframes fxTick{0%{transform:scale(1.045)}100%{transform:scale(1)}}
  body.mode-switching .hero,body.mode-switching .panel{animation:fxModeIn .5s ease}
  body.mode-switching #advancedBox{animation:fxModeIn .55s cubic-bezier(.22,.8,.3,1)}
  @keyframes fxModeIn{from{opacity:.35;transform:translateY(10px)}to{opacity:1;transform:none}}
  .plan,.diag{transition:transform .3s ease,border-color .3s ease}
  .plan:hover,.diag:hover{transform:translateY(-3px);border-color:var(--accent)}
  .modal-card{animation:fxPop .35s cubic-bezier(.22,.9,.3,1.1)}
  .cookie:not([hidden]){animation:fxNotice .5s ease}
  .build-list li{animation:fxNotice .4s ease}
  #ratioModal{position:fixed;inset:0;z-index:110;display:flex;align-items:center;justify-content:center;
    padding:1rem;background:rgba(3,5,8,.82);backdrop-filter:blur(8px)}
  #ratioModal[hidden]{display:none}
  .ratio-modal-card{width:min(560px,94vw);max-height:90vh;overflow:auto;background:var(--panel,#0d1117);
    border:1px solid var(--line,#2c3e52);border-radius:20px;padding:1.15rem;box-shadow:0 30px 80px rgba(0,0,0,.65);
    animation:fxPop .38s cubic-bezier(.22,.9,.3,1.15);color:var(--text,#f2f5f7)}
  .ratio-modal-card h3{margin:.1rem 2rem .55rem 0;font-size:1.2rem}
  .ratio-modal-card p{color:var(--muted,#9aa7b4);line-height:1.5}
  .ratio-modal-top{display:flex;justify-content:flex-end}
  .ratio-modal-actions{display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1rem}
  .ratio-modal-actions a{text-decoration:none}
  .ratio-modal-card textarea,.ratio-modal-card input[type="text"]{width:100%;box-sizing:border-box;background:var(--panel2,#11161f);
    color:var(--text,#f2f5f7);border:1px solid var(--line,#2c3e52);border-radius:12px;padding:.65rem .8rem;font:inherit}
  .ratio-modal-card textarea{min-height:9rem;resize:vertical}
  .ratio-demo-banner{display:flex;gap:.8rem;align-items:center;flex-wrap:wrap;border:1px dashed var(--cyan,#22d3ee);
    border-radius:14px;padding:.8rem 1rem;margin:0 0 1rem;background:rgba(34,211,238,.06);color:var(--muted,#9aa7b4)}
  .ratio-demo-banner b{color:var(--text,#f2f5f7)}
  .fx-shake{animation:fxShake .45s ease}
  @keyframes fxShake{0%,100%{transform:none}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
  .fx-pulse-target{animation:fxPulseTarget 1.1s ease 2}
  @keyframes fxPulseTarget{0%,100%{box-shadow:none}50%{box-shadow:0 0 0 3px var(--accent,#b6f09c),0 0 34px rgba(182,240,156,.35)}}
  .csv-drop.drag{border-color:var(--accent,#b6f09c);background:rgba(182,240,156,.07)}
  @media (prefers-reduced-motion:reduce){
    .reveal{opacity:1!important;transform:none!important;transition:none!important}
    .comp-preview svg,.comp-preview,.pill,.mode-btn,.seg button,.picker,.plan,.diag{transition:none!important}
    .comp-overlay-card,.modal-card,.cookie,.build-list li,.notice.notice-pop,#fpsValue.fx-tick,
    body.mode-switching .hero,body.mode-switching .panel,body.mode-switching #advancedBox{animation:none!important}
    .bar i{transition:none!important}
  }`;
  (document.head || document.documentElement).appendChild(st);
})();

// --- SVG illustrato per categoria (lime/ciano su scuro, dati reali del modello) ---
let svgUid = 0;
const KIND = { cpus: 'cpu', gpus: 'gpu', motherboards: 'motherboard', ram: 'ram', psus: 'psu', cases: 'case', coolers: 'cooler', storage: 'storage', fans: 'fan' };
function fanBlades(cx, cy, r, accent, spin) {
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#0d141d" stroke="${accent}" stroke-width="2.5"/>`;
  for (let i = 0; i < 7; i++) {
    s += `<path d="M ${cx} ${cy} q ${r * 0.55} ${-r * 0.28} ${r * 0.82} ${r * 0.18} q ${-r * 0.5} ${r * 0.3} ${-r * 0.82} ${-r * 0.18}" fill="rgba(154,167,180,.5)" transform="rotate(${spin + i * 51.4} ${cx} ${cy})"/>`;
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${r * 0.3}" fill="#16202c" stroke="${accent}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="${r * 0.1}" fill="${accent}"/>`;
}
function compSvg(cat, x) {
  const kind = KIND[cat] || 'cpu';
  const name = x ? x.name : '—';
  const seed = hashStr(name);
  const A = seed % 2 ? '#b6f09c' : '#22d3ee';       // accento principale
  const B = seed % 2 ? '#22d3ee' : '#b6f09c';       // accento secondario
  const spin = seed % 50;
  const uid = 'fxg' + (++svgUid);
  const dark = '#131c27', mid = '#1c2938', line = '#2c3e52';
  let art = '';
  if (kind === 'cpu') {
    let pins = '';
    for (let i = 0; i < 9; i++) {
      const p = 118 + i * 10.5;
      pins += `<line x1="${p}" y1="30" x2="${p}" y2="42" stroke="${B}" stroke-width="2.4"/><line x1="${p}" y1="138" x2="${p}" y2="150" stroke="${B}" stroke-width="2.4"/>` +
        `<line x1="98" y1="${48 + i * 10.5}" x2="110" y2="${48 + i * 10.5}" stroke="${B}" stroke-width="2.4"/><line x1="210" y1="${48 + i * 10.5}" x2="222" y2="${48 + i * 10.5}" stroke="${B}" stroke-width="2.4"/>`;
    }
    const cores = Math.min(16, Math.max(2, (x && x.cores) || 4));
    const cols = Math.ceil(Math.sqrt(cores));
    let dots = '';
    for (let i = 0; i < cores; i++) dots += `<rect x="${136 + (i % cols) * 13}" y="${64 + Math.floor(i / cols) * 13}" width="9" height="9" rx="2" fill="${i % 3 ? A : B}" opacity=".9"/>`;
    art = pins + `<rect x="110" y="40" width="100" height="100" rx="10" fill="${mid}" stroke="${A}" stroke-width="2.5"/>
      <rect x="128" y="56" width="64" height="64" rx="7" fill="${dark}" stroke="${line}"/>${dots}
      <path d="M110 52 l12 -12 M222 128 l-12 12" stroke="${B}" stroke-width="3"/>
      <text x="160" y="168" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.socket || '')} · ${esc(x && x.cores || '')}C/${esc(x && x.threads || '')}T</text>`;
  } else if (kind === 'gpu') {
    const fans = Math.min(3, Math.max(1, (x && x.fans) || 2));
    const w = Math.max(180, Math.min(272, ((x && x.length) || 240) * 0.85));
    const x0 = 160 - w / 2;
    let f = '';
    for (let i = 0; i < fans; i++) f += fanBlades(x0 + w * (i + 0.5) / fans, 96, Math.min(34, w / fans * 0.36), i % 2 ? B : A, spin + i * 24);
    art = `<rect x="${x0 - 8}" y="52" width="10" height="92" rx="3" fill="${line}"/>
      <rect x="${x0}" y="58" width="${w}" height="78" rx="12" fill="${mid}" stroke="${A}" stroke-width="2.5"/>
      <rect x="${x0}" y="58" width="${w}" height="14" rx="7" fill="${dark}"/>
      <rect x="${x0 + w - 58}" y="46" width="42" height="12" rx="3" fill="${dark}" stroke="${B}"/>
      <path d="M ${x0 + 14} 66 h ${w * 0.4}" stroke="${B}" stroke-width="3" stroke-linecap="round"/>${f}
      <text x="160" y="154" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.vram || '')}GB · ${esc(x && x.length || '')}mm · ${esc(x && x.tdp || '')}W</text>`;
  } else if (kind === 'motherboard') {
    const slots = Math.min(4, Math.max(2, (x && x.ramSlots) || 4));
    let ram = '', pcie = '';
    for (let i = 0; i < slots; i++) ram += `<rect x="${196 + i * 13}" y="38" width="7" height="76" rx="2" fill="${i % 2 ? B : A}" opacity=".85"/>`;
    for (let i = 0; i < 3; i++) pcie += `<rect x="86" y="${104 + i * 13}" width="${i ? 92 : 132}" height="7" rx="2" fill="${i ? line : A}"/>`;
    art = `<rect x="72" y="26" width="182" height="128" rx="10" fill="#10202b" stroke="${A}" stroke-width="2.5"/>
      <rect x="96" y="42" width="52" height="52" rx="6" fill="${dark}" stroke="${B}" stroke-width="2"/>
      <rect x="110" y="56" width="24" height="24" rx="4" fill="${mid}" stroke="${line}"/>
      ${ram}${pcie}
      <circle cx="168" cy="66" r="13" fill="${dark}" stroke="${B}"/><circle cx="168" cy="66" r="5" fill="${B}"/>
      <rect x="78" y="34" width="14" height="30" rx="3" fill="${line}"/><rect x="78" y="68" width="14" height="18" rx="3" fill="${line}"/>
      <text x="163" y="148" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.chipset || '')} · ${esc(x && x.form || '')} · ${esc(x && x.ramGen || '')}</text>`;
  } else if (kind === 'ram') {
    const sticks = Math.min(4, Math.max(1, (x && x.sticks) || 2));
    let s = '';
    for (let i = 0; i < sticks; i++) {
      const sx = 160 - sticks * 34 + i * 68;
      let chips = '';
      for (let j = 0; j < 4; j++) chips += `<rect x="${sx + 8}" y="${52 + j * 19}" width="34" height="14" rx="3" fill="${dark}" stroke="${line}"/>`;
      s += `<rect x="${sx}" y="34" width="50" height="104" rx="7" fill="${mid}" stroke="${i % 2 ? B : A}" stroke-width="2.4"/>
        <path d="M ${sx} 46 l 50 -10 v 14 l -50 10z" fill="${i % 2 ? B : A}" opacity=".8"/>${chips}
        <rect x="${sx + 4}" y="138" width="42" height="7" fill="#d9b45b"/>`;
    }
    art = s + `<text x="160" y="162" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.capacity || '')}GB · ${esc(x && x.gen || '')}-${esc(x && x.speed || '')} CL${esc(x && x.cl || '')}</text>`;
  } else if (kind === 'psu') {
    let cables = '';
    for (let i = 0; i < 4; i++) cables += `<path d="M 238 ${66 + i * 16} q 42 ${-8 + i * 7} 58 ${6 + i * 9}" fill="none" stroke="${i % 2 ? B : A}" stroke-width="3.4" stroke-linecap="round"/>`;
    art = `<rect x="66" y="40" width="174" height="102" rx="12" fill="${mid}" stroke="${A}" stroke-width="2.5"/>
      ${fanBlades(118, 91, 36, A, spin)}
      <rect x="168" y="58" width="56" height="42" rx="6" fill="${dark}" stroke="${line}"/>
      <text x="196" y="86" text-anchor="middle" font-size="19" font-weight="700" fill="${B}" font-family="monospace">${esc(x && x.watts || '')}W</text>
      <text x="196" y="120" text-anchor="middle" font-size="10.5" fill="#9aa7b4" font-family="monospace">${esc(trunc(x && x.efficiency || '', 16))}</text>${cables}`;
  } else if (kind === 'case') {
    const gr = (x && x.grilles) || {};
    let dots = '';
    if (gr.front) for (let r = 0; r < 9; r++) for (let c = 0; c < 2; c++) dots += `<circle cx="${124 + c * 11}" cy="${44 + r * 12}" r="2.6" fill="${B}" opacity=".85"/>`;
    let top = '';
    if (gr.top) for (let i = 0; i < 6; i++) top += `<line x1="${150 + i * 12}" y1="27" x2="${156 + i * 12}" y2="27" stroke="${A}" stroke-width="3"/>`;
    art = `<path d="M118 34 L142 20 H222 L204 34 Z" fill="${dark}" stroke="${line}"/>${top}
      <rect x="112" y="32" width="96" height="122" rx="9" fill="${mid}" stroke="${A}" stroke-width="2.5"/>
      <rect x="112" y="32" width="30" height="122" rx="9" fill="#0c141f"/>
      ${gr.front ? dots : `<line x1="127" y1="48" x2="127" y2="140" stroke="${B}" stroke-width="3" stroke-linecap="round"/>`}
      <rect x="150" y="44" width="50" height="98" rx="6" fill="rgba(34,211,238,.08)" stroke="${line}"/>
      <rect x="156" y="86" width="38" height="13" rx="3" fill="${B}" opacity=".75"/>
      <circle cx="168" cy="64" r="11" fill="none" stroke="${A}" stroke-width="2.4"/>
      <rect x="156" y="118" width="38" height="16" rx="3" fill="${dark}" stroke="${line}"/>
      <line x1="124" y1="154" x2="124" y2="162" stroke="${line}" stroke-width="5"/><line x1="196" y1="154" x2="196" y2="162" stroke="${line}" stroke-width="5"/>
      <text x="262" y="82" text-anchor="middle" font-size="12" fill="#9aa7b4" font-family="monospace">${esc(x && x.form || '')}</text>
      <text x="262" y="102" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">GPU ≤${esc(x && x.maxGpu || '')}mm</text>`;
  } else if (kind === 'cooler') {
    if (x && x.type === 'aio') {
      const fans = Math.min(3, Math.max(1, x.fans || 2));
      let f = '';
      for (let i = 0; i < fans; i++) f += fanBlades(160 + (i - (fans - 1) / 2) * 72, 56, 30, i % 2 ? B : A, spin + i * 30);
      art = `<rect x="${160 - fans * 38}" y="22" width="${fans * 76}" height="68" rx="11" fill="${mid}" stroke="${A}" stroke-width="2.5"/>${f}
        <path d="M 196 90 q 26 30 -8 44 M 178 90 q 8 34 -22 44" fill="none" stroke="${B}" stroke-width="5" stroke-linecap="round"/>
        <circle cx="150" cy="140" r="19" fill="${dark}" stroke="${A}" stroke-width="2.5"/><circle cx="150" cy="140" r="7" fill="${A}"/>
        <text x="228" y="146" font-size="11" fill="#9aa7b4" font-family="monospace">AIO ${esc(x.radiator || '')}mm</text>`;
    } else {
      let fins = '';
      for (let i = 0; i < 9; i++) fins += `<line x1="${118 + i * 11}" y1="34" x2="${118 + i * 11}" y2="132" stroke="${line}" stroke-width="4"/>`;
      art = `<rect x="110" y="30" width="102" height="106" rx="9" fill="${mid}" stroke="${A}" stroke-width="2.5"/>${fins}
        ${fanBlades(161, 83, 38, A, spin)}
        <path d="M 128 136 q 4 16 22 18 M 161 136 v 18 M 194 136 q -4 16 -22 18" fill="none" stroke="#d9b45b" stroke-width="4" stroke-linecap="round"/>
        <text x="252" y="88" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.height || '')}mm</text>`;
    }
  } else if (kind === 'storage') {
    if (x && x.type === 'nvme') {
      let chips = '';
      for (let i = 0; i < 4; i++) chips += `<rect x="${78 + i * 46}" y="76" width="38" height="30" rx="4" fill="${dark}" stroke="${i % 2 ? B : line}"/>`;
      art = `<rect x="42" y="66" width="238" height="52" rx="9" fill="#0e2418" stroke="${A}" stroke-width="2.5"/>${chips}
        <rect x="42" y="80" width="24" height="24" fill="#d9b45b"/>
        <circle cx="268" cy="92" r="6" fill="none" stroke="${B}" stroke-width="2.4"/>
        <text x="160" y="142" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">NVMe · ${esc(x.capacity || '')}GB · ${esc(x.read || '')}/${esc(x.write || '')} MB/s</text>`;
    } else {
      const hdd = x && /hdd/i.test(x.type || '');
      art = `<rect x="78" y="42" width="166" height="96" rx="12" fill="${mid}" stroke="${A}" stroke-width="2.5"/>
        ${hdd ? `<circle cx="140" cy="90" r="34" fill="${dark}" stroke="${B}" stroke-width="2.4"/><circle cx="140" cy="90" r="11" fill="${line}"/><path d="M 140 90 L 196 62" stroke="${A}" stroke-width="4" stroke-linecap="round"/>`
              : `<rect x="96" y="60" width="130" height="34" rx="6" fill="${dark}" stroke="${line}"/><path d="M 104 82 h 96" stroke="${B}" stroke-width="3" stroke-linecap="round"/>`}
        <rect x="96" y="116" width="52" height="10" rx="3" fill="#d9b45b"/>
        <text x="204" y="126" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.capacity || '')}GB</text>`;
    }
  } else { // fan
    art = `<rect x="96" y="24" width="128" height="128" rx="20" fill="${mid}" stroke="${A}" stroke-width="2.5"/>
      ${fanBlades(160, 88, 54, A, spin)}
      ${[[112, 40], [208, 40], [112, 136], [208, 136]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="5" fill="${dark}" stroke="${B}" stroke-width="2"/>`).join('')}
      <text x="160" y="168" text-anchor="middle" font-size="11" fill="#9aa7b4" font-family="monospace">${esc(x && x.size || '')}mm · ${esc(x && x.cfm || '')} CFM · ${esc(x && x.rpm || '')} rpm</text>`;
  }
  return `<svg viewBox="0 0 320 180" role="img" aria-label="${esc(name)}" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="${uid}" cx="50%" cy="32%" r="85%">
      <stop offset="0%" stop-color="#16222f"/><stop offset="100%" stop-color="#07090c"/></radialGradient></defs>
    <rect width="320" height="180" fill="url(#${uid})"/>
    <path d="M0 156 H320" stroke="${line}" stroke-width="1" opacity=".55"/>
    <circle cx="${40 + seed % 240}" cy="${26 + seed % 30}" r="34" fill="${A}" opacity=".07"/>
    ${art}
    <text x="14" y="22" font-size="11" font-weight="700" fill="${A}" font-family="monospace">${esc(trunc((x && x.brand) || '', 15))}</text>
    <text x="306" y="22" text-anchor="end" font-size="10" letter-spacing="2" fill="#9aa7b4" font-family="monospace">${kind.toUpperCase()}</text>
  </svg>`;
}
function previewHtml(cat, x, cls) {
  if (!x) return '';
  return `<button type="button" class="comp-preview picker-preview ${cls || ''}" data-cat="${esc(cat)}" aria-label="${esc(x.name)}" title="${esc(x.name)}">
    ${compSvg(cat, x)}<span class="comp-preview-zoom" aria-hidden="true">⤢</span>
    <span class="comp-preview-name">${esc(x.name)}</span></button>`;
}
let previewReturnFocus = null;
function openPreview(cat, x) {
  if (!x) return;
  let ov = document.getElementById('compPreviewOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'compPreviewOverlay'; ov.hidden = true;
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="comp-overlay-card">
      <div class="comp-overlay-top"><button type="button" class="pill small" id="compPreviewClose">✕</button></div>
      <div id="compPreviewArt"></div><h3 id="compPreviewName"></h3><p class="spec" id="compPreviewSpec"></p>
      <button type="button" class="pill small" id="compPreviewDownload">scarica illustrazione .svg</button></div>`;
    document.body.appendChild(ov);
    const close = () => { ov.hidden = true; if (previewReturnFocus) previewReturnFocus.focus(); };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    ov.querySelector('#compPreviewClose').addEventListener('click', close);
    ov.querySelector('#compPreviewDownload').addEventListener('click', () => {
      const svg = ov.querySelector('#compPreviewArt svg');
      const name = (ov.querySelector('#compPreviewName').textContent || 'componente')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.svg';
      if (svg) saveFile(name, new Blob([svg.outerHTML], { type: 'image/svg+xml' }), null);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ov.hidden) close(); });
  }
  previewReturnFocus = document.activeElement;
  ov.querySelector('#compPreviewArt').innerHTML = compSvg(cat, x);
  ov.querySelector('#compPreviewName').textContent = x.name;
  ov.querySelector('#compPreviewSpec').textContent =
    cat === 'fans' ? `${x.size}mm · ${x.cfm} CFM · ${x.rpm} rpm` : specLine(cat, x);
  ov.hidden = false;
  ov.querySelector('#compPreviewClose').focus();
}

// --- scroll reveal (si riattiva salendo e scendendo) ---
// Anti-anteprima-vuota: il contenuto nasce VISIBILE (CSS). Solo qui,
// dopo aver creato IntersectionObserver e marcato .in-view ciò che è
// già a schermo, aggiungiamo html.reveal-armed che nasconde il resto
// fuori schermo. Failsafe: se IO non risponde entro ~900ms (o manca),
// html.reveal-failsafe mostra tutto. Il timer in index.html copre
// anche il caso in cui app.js non parta proprio entro ~1s.
let revealObs = null;
let revealLive = false;
let revealSyncQueued = false;
function inViewport(el) {
  const r = el.getBoundingClientRect();
  return r.bottom > -window.innerHeight * 0.04 && r.top < window.innerHeight * 1.04;
}
function syncReveal() {
  // Fallback manuale (scroll/resize/pageshow): su iPhone IO può
  // ritardare o perdere eventi con pannelli altissimi; questo
  // ricalcolo garantisce .in-view corretto in entrambe le direzioni.
  $$('.reveal').forEach((el) => el.classList.toggle('in-view', inViewport(el)));
}
function queueSyncReveal() {
  if (revealSyncQueued) return;
  revealSyncQueued = true;
  requestAnimationFrame(() => { revealSyncQueued = false; syncReveal(); });
}
function revealFailsafe() {
  const root = document.documentElement;
  root.classList.remove('reveal-armed', 'reveal-arming');
  root.classList.add('reveal-failsafe');
  $$('.reveal').forEach((el) => el.classList.add('in-view'));
}
function addReveal(el, delay) {
  if (!el || el.classList.contains('reveal')) return;
  el.classList.add('reveal');
  if (delay) el.style.setProperty('--reveal-delay', delay + 'ms');
  // già a schermo (o failsafe attivo): visibile subito, niente flash
  if (FX_REDUCED || document.documentElement.classList.contains('reveal-failsafe') || inViewport(el)) {
    el.classList.add('in-view', 'reveal-instant');
    requestAnimationFrame(() => el.classList.remove('reveal-instant'));
  }
  if (revealObs) revealObs.observe(el);
}
function observeReveals(root) {
  if (revealObs) $$('.reveal', root || document).forEach((el) => revealObs.observe(el));
  queueSyncReveal();
}
function initReveal() {
  const root = document.documentElement;
  if (FX_REDUCED || !('IntersectionObserver' in window)) {
    $$('.hero > *, .panel, .plan, footer').forEach((el) => el.classList.add('reveal', 'in-view'));
    root.classList.add('reveal-live');
    root.classList.remove('reveal-failsafe');
    if (window.__ratioRevealFailsafe) clearTimeout(window.__ratioRevealFailsafe);
    return;
  }
  try {
    revealObs = new IntersectionObserver((entries) => {
      if (!revealLive) {
        revealLive = true;
        root.classList.add('reveal-live');
        if (window.__ratioRevealFailsafe) clearTimeout(window.__ratioRevealFailsafe);
      }
      for (const en of entries) en.target.classList.toggle('in-view', en.isIntersecting);
    }, { threshold: 0, rootMargin: '4% 0px 4% 0px' });
  } catch (err) {
    revealFailsafe();
    return;
  }
  $$('.hero > *').forEach((el, i) => addReveal(el, i * 90));
  $$('.panel, footer').forEach((el) => addReveal(el));
  $$('.plan').forEach((el, i) => addReveal(el, i * 110));
  observeReveals(document);
  syncReveal(); // ciò che è a schermo è .in-view PRIMA di armare
  // Arma senza transizioni: fuori schermo si nasconde di colpo
  // (invisibile comunque), a schermo resta visibile. Niente flash.
  /* Pages: contenuto visibile di default, reveal solo decorativo */ root.classList.add('reveal-live');
  root.classList.remove('reveal-failsafe');
  void root.offsetHeight;
  requestAnimationFrame(() => { root.classList.remove('reveal-arming'); syncReveal(); });
  // Watchdog: IO muto entro ~900ms = mostra tutto, mai pagina vuota.
  setTimeout(() => { if (!revealLive) revealFailsafe(); else syncReveal(); }, 900);
  window.addEventListener('scroll', queueSyncReveal, { passive: true });
  window.addEventListener('resize', queueSyncReveal, { passive: true });
  window.addEventListener('orientationchange', queueSyncReveal, { passive: true });
  window.addEventListener('pageshow', queueSyncReveal); // ritorno da bfcache iPhone
}

// --- conteggio animato (FPS / ms / low) ---
const numAnims = new Map();
function animateText(el, target, format) {
  if (!el || !isFinite(target)) return;
  target = Math.max(0, target);
  const firstRender = el.dataset.fxValue === undefined;
  const from = Math.max(0, parseFloat(el.dataset.fxValue || '0') || 0);
  el.dataset.fxValue = target;
  // v81 reload: sotto splash i valori devono gia' essere finali, niente
  // conteggio da 0 che al reveal mostra low transitoriamente troppo bassi.
  if (firstRender || FX_REDUCED || from === target) {
    cancelAnimationFrame(numAnims.get(el)); numAnims.delete(el);
    el.textContent = format(target); return;
  }
  cancelAnimationFrame(numAnims.get(el));
  const start = performance.now(), dur = 560;
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    const v = Math.max(0, from + (target - from) * eased);
    el.dataset.fxValue = v;
    el.textContent = format(v);
    if (p < 1) numAnims.set(el, requestAnimationFrame(step));
    else { el.dataset.fxValue = target; el.textContent = format(target); }
  };
  numAnims.set(el, requestAnimationFrame(step));
}
function popNotice(el) {
  if (!el || FX_REDUCED || !el.textContent.trim()) return;
  el.classList.remove('notice-pop'); void el.offsetWidth; el.classList.add('notice-pop');
}
// --- niente notifiche toast (v43) ---
// Andrea: i riquadri in alto (utente/carrello/Pro e ogni altro
// controllo, mobile e desktop, base e avanzata) non devono mai
// apparire: facevano laggare e spostavano il layout. toast() resta
// come no-op per tutti i chiamanti; restano solo gli avvisi dedicati
// gia' presenti nelle sezioni (auth/licenza/export/build), scritti
// da notice() nei loro spazi riservati.
function toast() {}
function notice(el, msg, kind) {
  if (el) { el.textContent = msg; el.classList.toggle('warn', kind === 'warn'); el.classList.toggle('bad', kind === 'bad'); popNotice(el); }
  else toast(msg, kind);
}
function shake(el) {
  if (!el || FX_REDUCED) return;
  el.classList.remove('fx-shake'); void el.offsetWidth; el.classList.add('fx-shake');
}
function pulseTarget(el) {
  if (!el || FX_REDUCED) return;
  el.classList.remove('fx-pulse-target'); void el.offsetWidth; el.classList.add('fx-pulse-target');
  setTimeout(() => el.classList.remove('fx-pulse-target'), 2400);
}

// ---------- navigazione sezioni (anche nascoste in basic) ----------
// In basic #pc3d è display:none: senza rivelarla prima, «guarda il pc 3d»
// scorreva verso una sezione invisibile e sembrava non cliccabile.
function revealPc3d() {
  // vista 3D SOLO advanced: da basic si passa ad advanced, mai 3D in basic
  if (state.mode !== 'advanced') setMode('advanced');
  document.body.classList.add('pc3d-open');
  const section = document.getElementById('pc3d');
  if (section) section.classList.add('in-view');
  syncDemoUi(); syncPaywallUi();
  // canvas montato mentre la sezione era nascosta: ridisegna a misura vera
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event('resize'));
    pc3dFailedAt = 0; sync3dSoon();
  });
  return section;
}
let goToToken = 0;
function goToSection(id) {
  const target = id === 'pc3d' ? revealPc3d() : document.getElementById(id);
  if (!target) return null;
  target.classList.add('in-view');
  pulseTarget(target);
  try { history.replaceState(null, '', '#' + id); } catch (err) { /* anteprima */ }
  // v85: atterraggio esatto. Il cambio basic->advanced e il mount 3D
  // spostano il layout durante lo scroll smooth (overshoot su FAQ/footer):
  // si aspetta l'assestamento, si calcola la Y vera sotto l'header e si
  // corregge una volta se il layout si e' mosso ancora. Un gesto
  // dell'utente annulla la correzione.
  const token = ++goToToken;
  const exactY = () => {
    const bar = document.getElementById('topbar');
    const head = bar ? bar.getBoundingClientRect().height : 0;
    return Math.max(0, target.getBoundingClientRect().top + window.scrollY - head - 14);
  };
  const cancel = () => { if (token === goToToken) goToToken++; };
  window.addEventListener('wheel', cancel, { once: true, passive: true });
  window.addEventListener('touchstart', cancel, { once: true, passive: true });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (token !== goToToken) return;
    window.scrollTo({ top: exactY(), behavior: FX_REDUCED ? 'auto' : 'smooth' });
    setTimeout(() => {
      if (token !== goToToken) return;
      const y = exactY();
      if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: 'auto' });
    }, 750);
  }));
  return target;
}
let modalReturnFocus = null;
// Link esterni (Gumroad): in anteprima iframe i popup possono essere bloccati
// in silenzio -> se window.open fallisce, modale con URL selezionabile.
function openExternal(url) {
  let w = null;
  try { w = window.open(url, '_blank', 'noopener'); } catch (e) { w = null; }
  if (w) { toast('apertura Gumroad in una nuova scheda… dopo l’acquisto incolla qui la chiave licenza'); return true; }
  openModal({
    title: 'apri Gumroad',
    bodyHtml: `<p>il browser ha bloccato la nuova scheda in questa anteprima.
      copia questo indirizzo e aprilo tu:</p>
      <input type="text" readonly id="extUrl" value="${esc(url)}">`,
    actions: [
      { label: 'chiudi' },
      { label: 'seleziona indirizzo', accent: true, keepOpen: true, onClick: (ov) => {
        const i = ov.querySelector('#extUrl'); i.focus(); i.select();
        toast('indirizzo selezionato: copia con Ctrl/Cmd+C');
      } },
    ],
  });
  return false;
}
function openModal({ title, bodyHtml, actions }) {
  let ov = document.getElementById('ratioModal');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'ratioModal'; ov.hidden = true;
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="ratio-modal-card">
      <div class="ratio-modal-top"><button type="button" class="pill small" id="ratioModalClose">✕</button></div>
      <h3 id="ratioModalTitle"></h3><div id="ratioModalBody"></div>
      <div class="ratio-modal-actions" id="ratioModalActions"></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', (e) => { if (e.target === ov) closeModal(); });
    ov.querySelector('#ratioModalClose').addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ov.hidden) closeModal(); });
  }
  modalReturnFocus = document.activeElement;
  ov.querySelector('#ratioModalTitle').textContent = title || 'ratio.';
  ov.querySelector('#ratioModalBody').innerHTML = bodyHtml || '';
  const act = ov.querySelector('#ratioModalActions');
  act.innerHTML = '';
  for (const a of actions || [{ label: 'ok' }]) {
    const el = document.createElement(a.href ? 'a' : 'button');
    el.className = 'pill' + (a.accent ? ' accent' : '');
    el.textContent = a.label;
    if (a.href) { el.href = a.href; if (a.target) { el.target = a.target; el.rel = 'noopener'; } if (a.download) el.download = a.download; }
    else el.type = 'button';
    el.addEventListener('click', (e) => {
      if (a.href && /^https?:/.test(a.href) && !a.download) {
        e.preventDefault();
        if (!openExternal(a.href)) return; // popup bloccato: modale con URL copiabile
      }
      const r = a.onClick ? a.onClick(ov) : undefined;
      if (!a.keepOpen && r !== false) closeModal();
    });
    act.appendChild(el);
  }
  ov.hidden = false;
  const first = ov.querySelector('#ratioModalBody input, #ratioModalBody textarea') || ov.querySelector('#ratioModalClose');
  if (first) first.focus();
  return ov;
}
function closeModal() {
  const ov = document.getElementById('ratioModal');
  if (ov) ov.hidden = true;
  if (modalReturnFocus && modalReturnFocus.focus) modalReturnFocus.focus();
}
// Header via quando una modale e' aperta (legale, cookie policy,
// anteprima componente, modali generiche): si alza e sparisce,
// ridiscende alla chiusura con X, click fuori o Esc. Un solo
// osservatore copre anche le modali create dopo l'avvio.
function syncModalHeader() {
  const open = ['legalModal', 'ratioModal', 'compPreviewOverlay', 'contactsModal']
    .some((id) => { const el = document.getElementById(id); return el && !el.hidden; });
  document.body.classList.toggle('modal-open', open);
}
function initModalHeader() {
  syncModalHeader();
  new MutationObserver(syncModalHeader)
    .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
}
function initFx() {
  initReveal();
  // header compatto allo scroll
  const bar = $('#topbar');
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; if (bar) bar.classList.toggle('scrolled', window.scrollY > 24); });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  // ripple/feedback pulsanti (delegato: copre anche quelli creati dopo)
  document.addEventListener('pointerdown', (e) => {
    if (FX_REDUCED) return;
    const btn = e.target.closest && e.target.closest('.pill,.mode-btn,.seg button');
    if (btn && btn.closest && btn.closest('.viewer-tools,.fs-close')) return; // comandi 3D: niente cerchio overlay
    if (btn && btn.classList && btn.classList.contains('mode-btn')) return; // slider modalità: niente ripple, si trascina
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const rip = document.createElement('span');
    rip.className = 'fx-ripple';
    const d = Math.max(r.width, r.height) * 2.1;
    rip.style.width = rip.style.height = d + 'px';
    rip.style.left = (e.clientX - r.left) + 'px';
    rip.style.top = (e.clientY - r.top) + 'px';
    btn.appendChild(rip);
    setTimeout(() => rip.remove(), 600);
  });
  // notice animate quando il testo cambia
  if ('MutationObserver' in window) {
    const mo = new MutationObserver((muts) => {
      for (const m of muts) popNotice(m.target.nodeType === 1 ? m.target : m.target.parentElement);
    });
    $$('.notice').forEach((el) => mo.observe(el, { childList: true, characterData: true, subtree: true }));
  }
}

function defaults() {
  const pick = (cat, match, fallbackIdx = 0) => {
    const list = CAT[cat] || [];
    const found = list.find(match);
    return (found || list[fallbackIdx] || {}).id;
  };
  state.sel = {
    cpus: pick('cpus', (x) => /i7-6700(?!K)/.test(x.name)),
    gpus: pick('gpus', (x) => /2070 Super/.test(x.name) && /Strix/.test(x.name)),
    motherboards: pick('motherboards', (x) => /Z170 Extreme4/.test(x.name)),
    ram: pick('ram', (x) => /Vengeance LPX/.test(x.name) && x.capacity === 16 && x.speed === 2666),
    psus: pick('psus', (x) => /Vengeance 550M/.test(x.name)),
    cases: pick('cases', (x) => /P300A/.test(x.name)),
    coolers: pick('coolers', (x) => /Hyper 212/.test(x.name)),
    storage: pick('storage', (x) => x.type === 'nvme'),
  };
  const extraRam = (CAT.ram || []).find((x) => /Vengeance LPX/.test(x.name) && x.capacity === 8 && x.speed === 2666)
    || (CAT.ram || []).find((x) => /Vengeance LPX/.test(x.name) && x.capacity === 8);
  state.extras = extraRam ? { ram: [extraRam.id] } : {};
  // build Andrea: 2x8 + 2x4 Vengeance LPX, tutti a 2666 MT/s con XMP attivo
  state.ramConfig = [{ speed: 2666, xmp: true }, ...(extraRam ? [{ speed: 2666, xmp: true }] : [])];
  state.fanGroups = [];
  const fan = (CAT.fans || [])[0];
  if (fan) state.fanGroups = [
    { fanId: fan.id, qty: 3, position: 'front', direction: 'intake' },
    { fanId: fan.id, qty: 1, position: 'rear', direction: 'exhaust' },
    { fanId: fan.id, qty: 1, position: 'top', direction: 'exhaust' },
  ];
}
function validateSelections() {
  for (const [cat] of CATS) {
    if (!byId(cat, state.sel[cat])) state.sel[cat] = (CAT[cat] || [])[0]?.id;
    state.extras[cat] = (Array.isArray(state.extras[cat]) ? state.extras[cat] : []).filter(id => byId(cat,id));
  }
  state.fanGroups = (Array.isArray(state.fanGroups)?state.fanGroups:[]).filter(g=>g&&byId('fans',g.fanId)).map(g=>({...g,qty:clampNum(g.qty,0,24,1),position:['front','rear','top','bottom','side'].includes(g.position)?g.position:'front',direction:g.direction==='exhaust'?'exhaust':'intake'}));
  state.wear = Object.fromEntries(Object.entries(state.wear||{}).map(([k,v])=>[k,clampNum(v,0,100,0)]));
  state.ramConfig = (Array.isArray(state.ramConfig)?state.ramConfig:[]).map(c=>({speed:Number(c?.speed)>0?clampNum(c.speed,400,12000,2666):null,xmp:c?.xmp!==false}));
  if (!['horizontal','vertical'].includes(state.mount)) state.mount='horizontal';
}
function allSelected(cat) {
  return [state.sel[cat], ...(state.extras[cat] || [])].filter(Boolean).map((id) => byId(cat, id)).filter(Boolean);
}
const main = (cat) => byId(cat, state.sel[cat]);
// Frequenza RAM per kit: quella impostata dall'utente (XMP/EXPO) e' quella
// che entra nei calcoli. XMP spento = profilo JEDEC base della generazione.
const RAM_SPEED_STEPS = {
  DDR2: [400,533,667,800,1066,1200],
  DDR3: [800,1066,1333,1600,1866,2133,2400,2600,2666,2800,2933,3000,3100,3200],
  DDR4: [1600,1866,2133,2400,2666,2800,2933,3000,3200,3333,3400,3466,3600,3733,3800,3866,4000,4133,4200,4266,4333,4400,4533,4600,4666,4800,5000,5066,5133,5200,5333],
  DDR5: [3200,3600,4000,4400,4800,5200,5600,5800,6000,6200,6400,6600,6800,7000,7200,7400,7600,7800,8000,8200,8400,8533,8600,8800,9000,9200],
};
function ramSpeedSteps(item) {
  const base = RAM_SPEED_STEPS[item?.gen] || RAM_SPEED_STEPS.DDR4;
  const rated = item?.speed;
  return [...new Set([...base, ...(rated ? [rated] : [])])].sort((a,b)=>a-b);
}
function jedecSpeed(gen) {
  return { DDR5: 4800, DDR4: 2133, DDR3: 1600, DDR2: 800 }[gen] || 2133;
}
function ramConfigAt(i) {
  if (!Array.isArray(state.ramConfig)) state.ramConfig = [];
  if (!state.ramConfig[i]) state.ramConfig[i] = { speed: null, xmp: true };
  return state.ramConfig[i];
}
function effectiveRam(item, i) {
  if (!item) return item;
  const cfg = ramConfigAt(i);
  const rated = item.speed || 2666;
  const set = Number(cfg.speed) > 0 ? Number(cfg.speed) : rated;
  const xmp = cfg.xmp !== false;
  const speed = xmp ? set : Math.min(set, jedecSpeed(item.gen));
  return { ...item, speed, ratedSpeed: rated, setSpeed: set, xmp, ocRatio: xmp ? set / rated : 1 };
}
function allSelectedRam() {
  return [state.sel.ram, ...(state.extras.ram || [])].filter(Boolean)
    .map((id, i) => effectiveRam(byId('ram', id), i)).filter(Boolean);
}

// ---------- onda background interattiva (frame time / 1% low) ----------
// L'onda È il frame time della build: 1% low vicino agli fps medi = onda
// liscia e regolare; 1% low basso = onda ampia, irregolare, agitata.
// Mouse e dito la deformano in tempo reale (canvas dietro tutto,
// pointer-events:none: non blocca mai tasti né scroll).
const wave = {
  canvas: null, ctx: null, w: 0, h: 0, raf: 0, t0: 0, lastNow: 0,
  px: -9999, py: -9999, sx: -9999, sy: -9999, pAmp: 0, ripples: [],
  // si muove SOLO con mouse/dito: phase avanza in proporzione all'energia
  // del puntatore, che si rilassa lentamente (niente moto autonomo)
  phase: 0, jitterPhase: 0, energy: 0, kick: 0, lastPx: -9999, lastPy: -9999,
  // parametri correnti (interpolati) e target dall'analisi
  cur: { amp: 14, freq: 1.3, speed: 0.45, jitter: 0.6, agit: 0.2, hueMix: 0 },
  tgt: { amp: 14, freq: 1.3, speed: 0.45, jitter: 0.6, agit: 0.2, hueMix: 0 },
  fps: 0, low1: 0, low01: 0, ratio: 0, bound: 'balanced', mode: 'basic', real: false,
  stars: [], starLinks: [], starSeedW: 0, starSeedH: 0, reduced: false, mobile: false,
};
function waveSetAnalysis(a, real) {
  if (!a || !isFinite(a.fps) || a.fps <= 0) return;
  wave.fps = a.fps; wave.low1 = a.low1 || 0; wave.low01 = a.low01 || wave.low1 * 0.82; wave.bound = a.bound || 'balanced';
  wave.real = !!real;
  wave.ratio = wave.low01 / a.fps; // onda = 0.1% low
  const stability = Math.max(0, Math.min(1, (wave.ratio - 0.55) / 0.4));
  let agit = 1 - stability;
  if (wave.low01 < 35) agit = Math.min(1, agit + 0.25);       // low assoluto basso
  else if (wave.low01 < 60) agit = Math.min(1, agit + 0.12);
  if (wave.bound === 'cpu') agit = Math.min(1, agit + 0.08); // CPU-bound = più stutter
  wave.tgt = {
    amp: 10 + agit * 20,                       // ampiezza contenuta, mai seghettata
    freq: 1.05 + agit * 0.85 + Math.min(0.35, a.fps / 700), // frequenza dolce
    speed: 0.32 + Math.min(0.55, a.fps / 420) + agit * 0.25,
    jitter: agit * 2.6,                        // irregolarità appena percettibile
    agit,
    hueMix: 0,  // onda lime come originale Muse, anche in advanced
  };
  const leg = document.getElementById('waveLegend');
  if (leg) {
    const pct = Math.round(wave.ratio * 100);
    leg.innerHTML = `<span>${t('waveTitle')} · 0.1% low <b>${Math.round(wave.low01)} fps</b> (${pct}%) · ` +
      `${agit > 0.45 ? t('waveRough') : t('waveSmooth')}${wave.real ? ' · log reale' : ''} · ${t('waveHint')}</span>`;
  }
  if (typeof window !== 'undefined') window.__ratioWave = wave; // verifica/test
}
function waveResize() {
  const c = wave.canvas; if (!c) return;
  // v65: size the bitmap from the canvas' rendered box (fixed, inset:-2px),
  // not innerHeight. On iOS/Android the CSS viewport (lvh/dvh/toolbar) and
  // innerHeight can disagree; that mismatch stretched/clipped the drawing.
  const host = c.parentElement;
  const cssW = c.clientWidth || (host && host.clientWidth) || window.innerWidth || document.documentElement.clientWidth || 0;
  const cssH = c.clientHeight || (host && host.clientHeight) || window.innerHeight || document.documentElement.clientHeight || 0;
  const wasMobile = wave.mobile; wave.mobile = cssW < 700 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const dpr = Math.min(1.5, window.devicePixelRatio || 1); // nitido, cap leggero
  const oldW = wave.w, oldH = wave.h;
  wave.w = Math.ceil(cssW); wave.h = Math.ceil(cssH);
  // Toolbar show/hide resizes the fixed canvas while scrolling: scale the
  // existing constellation instead of reseeding it into a visible jump/cut.
  if (oldW > 0 && oldH > 0 && wave.stars.length && (oldW !== wave.w || oldH !== wave.h)) {
    const kx = wave.w / oldW, ky = wave.h / oldH;
    for (const st of wave.stars) { st.hx *= kx; st.x *= kx; st.hy *= ky; st.y *= ky; }
    wave.starSeedW = wave.w; wave.starSeedH = wave.h;
  }
  c.width = Math.round(wave.w * dpr); c.height = Math.round(wave.h * dpr);
  if (wave.ctx) wave.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  wave.settledDrawn = false; if (wasMobile !== wave.mobile) wave.starSeedW = 0;
  waveSeedStars();
}
function waveSeedStars() {
  const { w, h } = wave;
  if (!w || !h) return;
  if (Math.abs(w - wave.starSeedW) < 40 && Math.abs(h - wave.starSeedH) < 40 && wave.stars.length) return;
  wave.starSeedW = w; wave.starSeedH = h;
  // costellazione deterministica (stessa a ogni ricarica), piu fitta in basso
  let seed = 987654321;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const mobile = wave.mobile;
  const count = mobile ? 54 : Math.max(42, Math.min(118, Math.round(w * h / 15000)));
  wave.stars = Array.from({ length: count }, () => {
    // Overscan past every edge and cover the whole viewport uniformly:
    // no empty band at the top and no constellation ending at an edge.
    const hx = -48 + rnd() * (w + 96);
    const hy = -48 + rnd() * (h + 96);
    return { hx, hy, x: hx, y: hy, vx: 0, vy: 0,
      r: 0.8 + rnd() * 1.7, depth: 0.35 + rnd() * 0.65,
      phase: rnd() * Math.PI * 2, tw: 0.55 + rnd() * 0.45 };
  });
  const maxD = mobile ? 104 : 138;
  wave.starLinks = [];
  for (let i = 0; i < wave.stars.length; i++) {
    for (let j = i + 1; j < wave.stars.length; j++) {
      const a = wave.stars[i], b = wave.stars[j];
      const d = Math.hypot(a.hx - b.hx, a.hy - b.hy);
      if (d < maxD) wave.starLinks.push([i, j, d]);
    }
  }
}
function waveColor(alpha, shift) {
  // lime -> cyan per modalità; agitazione spinge verso ambra/magenta
  const m = wave.cur.hueMix, ag = wave.cur.agit;
  const mix = (a, b, k) => Math.round(a + (b - a) * k);
  let r = mix(200, 46, m), g = mix(255, 230, m), b = mix(107, 255, m);
  r = mix(r, 255, ag * 0.45); g = mix(g, 170, ag * 0.35); b = mix(b, 90, ag * 0.3);
  if (shift) { r = mix(r, 46, .5); b = mix(b, 255, .5); }
  return `rgba(${r},${g},${b},${alpha})`;
}
function waveYAt(x, L, t, now) {
  const { w, h } = wave, cur = wave.cur;
  const u = x / Math.max(1, w);
  let y = h * L.base
    + Math.sin(u * Math.PI * 2 * cur.freq + t * 1.6 + L.phase) * cur.amp * L.ampK
    + Math.sin(u * Math.PI * 2 * cur.freq * 0.53 - t * 1.05 + L.phase * 1.7) * cur.amp * 0.38 * L.ampK
    + Math.sin(u * Math.PI * 5 + wave.jitterPhase * 1.4 + L.phase) * cur.jitter * L.ampK;
  if (wave.pAmp > 0.01 && wave.sx > -9000) {
    const dx = (x - wave.sx) / 210;
    const dy = Math.max(0, 1 - Math.abs(wave.sy - h * L.base) / (h * 0.85));
    y -= Math.exp(-dx * dx) * 74 * Math.min(1.25, wave.pAmp) * dy * L.ampK;
  }
  for (const r of wave.ripples) {
    const age = (now - r.start) / 2600, rad = age * 300;
    const d = Math.abs(x - r.x);
    y -= Math.exp(-Math.pow((d - rad) / 160, 2)) * 13 * Math.sin(Math.PI * Math.min(1, age)) * L.ampK;
  }
  return y;
}
function waveDraw(now) {
  if (window.matchMedia && window.matchMedia('(max-width:820px), (pointer:coarse) and (max-width:1024px)').matches) { wave.raf = 0; return; }
  wave.raf = requestAnimationFrame(waveDraw);
  const ctx = wave.ctx; if (!ctx || document.hidden) { wave.lastNow = now; return; }
  // fluidita' Android/iOS (v45), look identico: cap ~60fps anche su
  // schermi 120Hz e, a riposo totale (energia 0, niente ripple, colori
  // assestati, stelle ferme), niente ridisegno del canvas a ogni frame.
  if (now - (wave.lastDraw || 0) < (wave.mobile ? 33 : 15)) return; // mobile ~24fps
  const settled = !wave.kick && wave.energy < 0.001 && !wave.ripples.length
    && Object.keys(wave.cur).every((k) => Math.abs(wave.cur[k] - wave.tgt[k]) < 0.002)
    && wave.stars.every((st) => Math.abs(st.vx) + Math.abs(st.vy) < 0.6);
  if (settled && wave.settledDrawn) { wave.lastNow = now; return; }
  wave.settledDrawn = settled;
  wave.lastDraw = now;
  const dt = Math.min(0.05, Math.max(0.001, (now - (wave.lastNow || now)) / 1000));
  wave.lastNow = now;
  wave.kick *= Math.exp(-dt * 0.8);
  if (wave.kick < 0.0005) wave.kick = 0;
  wave.energy += ((wave.reduced ? 0 : wave.kick) - wave.energy) * (1 - Math.exp(-dt * 3.4));
  if (wave.energy < 0.0005 && !wave.kick) wave.energy = 0;
  // a riposo tutto fermo: fase e costellazione si muovono solo col puntatore
  wave.phase += dt * wave.cur.speed * wave.energy * (wave.mobile ? 0.65 : 0.85);
  wave.jitterPhase += dt * wave.energy * (wave.mobile ? 0.7 : 1);
  const t = wave.phase;
  const pk = 1 - Math.exp(-dt * 2.2);
  for (const k of Object.keys(wave.cur)) wave.cur[k] += (wave.tgt[k] - wave.cur[k]) * pk;
  let pvx = 0, pvy = 0;
  if (wave.sx > -9000) {
    const sk = 1 - Math.exp(-dt * 3.4);
    pvx = (wave.px - wave.sx) * sk / Math.max(dt, 0.008);
    pvy = (wave.py - wave.sy) * sk / Math.max(dt, 0.008);
    wave.sx += (wave.px - wave.sx) * sk;
    wave.sy += (wave.py - wave.sy) * sk;
  }
  wave.pAmp = wave.energy * (wave.mobile ? 0.72 : 1);
  wave.ripples = wave.ripples.filter((r) => now - r.start < 2600);
  const { w, h } = wave, cur = wave.cur;
  ctx.clearRect(0, 0, w, h);
  const layers = [
    { base: 0.84, ampK: 1, alpha: 0.07, line: 0.72, phase: 0 },
    { base: 0.92, ampK: 0.72, alpha: 0.03, line: 0.4, phase: 2.1 },
    { base: 0.58, ampK: 0.42, alpha: 0.022, line: 0.3, phase: 4.2 },
  ];
  // v66: keep the ambient mid wave on mobile too; still lightweight.
  const mainLayer = layers[0];
  // --- fisica costellazione: molla verso casa (ancorata all'onda) ---
  // passando col mouse/dito i punti vengono presi e spostati, poi
  // tornano dolcemente e si riconnettono tra loro e all'onda.
  const grabR = wave.mobile ? 118 : 190;
  for (const st of wave.stars) {
    const waveOff = (waveYAt(st.hx, mainLayer, t, now) - h * mainLayer.base);
    const anchorK = Math.max(0, Math.min(1, (st.hy / h - 0.45) / 0.5)) * st.depth;
    const tx = st.hx + Math.sin(st.phase + wave.jitterPhase * 0.7) * cur.agit * 2.2 * st.depth;
    const ty = st.hy + waveOff * anchorK * 0.55
      + Math.cos(st.phase * 1.3 + wave.jitterPhase * 0.6) * cur.agit * 2.6 * st.depth;
    // molla morbida + smorzamento: ritorno armonioso, niente scatti
    const springK = wave.mobile ? 9 : 14;
    st.vx += (tx - st.x) * springK * dt;
    st.vy += (ty - st.y) * springK * dt;
    if (wave.sx > -9000 && wave.energy > 0.015) {
      const dx = st.x - wave.sx, dy = st.y - wave.sy;
      const d = Math.hypot(dx, dy);
      if (d < grabR && d > 0.01) {
        const fall = Math.pow(1 - d / grabR, 1.6) * Math.min(1.2, wave.energy);
        // presa: il punto segue il movimento del puntatore + lieve attrazione
        const grabK = wave.mobile ? 3.6 : 5.4;
        st.vx += (pvx * 0.62 - dx * 1.25) * fall * dt * grabK;
        st.vy += (pvy * 0.62 - dy * 1.25) * fall * dt * grabK;
      }
    }
    const damp = Math.exp(-dt * 3.6);
    st.vx *= damp; st.vy *= damp;
    st.x += st.vx * dt; st.y += st.vy * dt;
  }
  // --- riempimento onda (sotto, leggero) ---
  for (const L of layers) {
    ctx.beginPath();
    for (let x = -12; x <= w + 12; x += (wave.mobile ? 18 : 10)) {
      const y = waveYAt(x, L, t, now);
      if (x === -12) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineTo(w + 12, h + 12); ctx.lineTo(-12, h + 12); ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, waveColor(L.alpha, false));
    grad.addColorStop(1, waveColor(L.alpha, true));
    ctx.fillStyle = grad; ctx.fill();
  }
  // --- collegamenti costellazione ---
  // 1% low stabile: connessioni lunghe e luminose; instabile: si accorciano
  const linkMax = (w < 700 ? 112 : 138) * (1.12 - cur.agit * 0.34);
  ctx.lineWidth = 1; ctx.lineCap = 'round';
  for (const [i, j] of wave.starLinks) {
    const a = wave.stars[i], b = wave.stars[j];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > linkMax) continue;
    const yFade = 0.84 + 0.16 * Math.max(0, Math.min(1, ((a.y + b.y) / 2) / h));
    const alpha = (1 - d / linkMax) * 0.42 * yFade;
    if (alpha < 0.012) continue;
    ctx.strokeStyle = waveColor(alpha, false);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // fili dalla costellazione all'onda: si riconnettono alla curva
  for (const st of wave.stars) {
    if (st.hy < h * 0.52) continue;
    const wy = waveYAt(st.x, mainLayer, t, now);
    const d = Math.abs(wy - st.y);
    if (d > 230 || d < 14) continue;
    const alpha = (1 - d / 230) * 0.16 * st.depth;
    ctx.strokeStyle = waveColor(alpha, true);
    ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(st.x, wy); ctx.stroke();
  }
  // --- punti ---
  for (const st of wave.stars) {
    const yFade = 0.84 + 0.16 * Math.max(0, Math.min(1, st.y / h));
    const twinkle = 0.82 + 0.18 * Math.sin(st.phase + wave.jitterPhase * 2.2) * Math.min(1, wave.energy + 0.25);
    const alpha = 0.78 * yFade * st.tw * twinkle;
    ctx.fillStyle = waveColor(alpha, false);
    ctx.shadowColor = waveColor(0.65, false);
    ctx.shadowBlur = wave.mobile ? 0 : 7 * st.depth;
    ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  // punto sul mouse/dito + fili verso i punti presi
  if (wave.sx > -9000 && wave.energy > 0.02) {
    for (const st of wave.stars) {
      const d = Math.hypot(st.x - wave.sx, st.y - wave.sy);
      if (d > grabR) continue;
      ctx.strokeStyle = waveColor((1 - d / grabR) * 0.42, false);
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(wave.sx, wave.sy); ctx.lineTo(st.x, st.y); ctx.stroke();
    }
    ctx.fillStyle = waveColor(0.95, false);
    ctx.shadowColor = waveColor(0.8, false); ctx.shadowBlur = wave.mobile ? 0 : 14;
    ctx.beginPath(); ctx.arc(wave.sx, wave.sy, wave.mobile ? 2.4 : 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // --- linee onda sopra la costellazione ---
  for (const L of layers) {
    ctx.beginPath();
    const pts = [];
    for (let x = -12; x <= w + 12; x += (wave.mobile ? 16 : 8)) pts.push([x, waveYAt(x, L, t, now)]);
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    ctx.strokeStyle = waveColor(L.line, false);
    ctx.lineWidth = L === mainLayer ? 1.8 : 1.2;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = waveColor(0.5, false); ctx.shadowBlur = wave.mobile ? 0 : 9;
    ctx.stroke(); ctx.shadowBlur = 0;
  }
}

// v74 mobile only: fixed blue field continues under the Safari bar and
// fades smoothly to a clearer readable lime tint with whole-page scroll
// progress (basic and advanced). Scrolling back up reverses it naturally.
const mobileScrollBg = {
  bound: false, raf: 0, current: 0, target: 0, initialized: false, theme: '',
};
function initMobileScrollBackground() {
  if (mobileScrollBg.bound || typeof window === 'undefined') return;
  mobileScrollBg.bound = true;
  const mq = window.matchMedia ? window.matchMedia('(max-width:820px), (pointer:coarse) and (max-width:1024px)') : null;
  const reduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const blue = [[10,26,51],[6,16,31],[4,16,31]];
  const lime = [[56,98,30],[40,78,23],[25,56,16]];
  const mix = (a,b,k) => Math.round(a + (b-a)*k);
  const hex = (rgb) => '#' + rgb.map((n) => n.toString(16).padStart(2,'0')).join('');
  const apply = (progress) => {
    const stops = blue.map((rgb,i) => rgb.map((n,j) => mix(n,lime[i][j],progress)));
    root.style.setProperty('--ratio-mobile-bg-top', hex(stops[0]));
    root.style.setProperty('--ratio-mobile-bg-mid', hex(stops[1]));
    root.style.setProperty('--ratio-mobile-bg-bottom', hex(stops[2]));
    root.style.setProperty('--ratio-mobile-bg', hex(stops[1]));
    root.style.setProperty('--ratio-mobile-bg-rgb', stops[1].join(','));
    root.style.setProperty('--ratio-mobile-lime-glow', (progress*0.30).toFixed(3));
    // v74: browser chrome stays black; header is black glass, page background fades.
    if (meta && mobileScrollBg.theme !== '#000000') {
      mobileScrollBg.theme = '#000000';
      meta.setAttribute('content', '#000000');
    }
  };
  const clearDesktop = () => {
    if (mobileScrollBg.raf) cancelAnimationFrame(mobileScrollBg.raf);
    mobileScrollBg.raf = 0; mobileScrollBg.initialized = false; mobileScrollBg.theme = '';
    ['--ratio-mobile-bg-top','--ratio-mobile-bg-mid','--ratio-mobile-bg-bottom','--ratio-mobile-bg','--ratio-mobile-bg-rgb','--ratio-mobile-lime-glow']
      .forEach((name) => root.style.removeProperty(name));
    if (meta) meta.setAttribute('content', '#06101f');
  };
  const step = () => {
    mobileScrollBg.raf = 0;
    if (!mq || !mq.matches) { clearDesktop(); return; }
    const diff = mobileScrollBg.target - mobileScrollBg.current;
    if ((reduced && reduced.matches) || Math.abs(diff) < 0.0007) {
      mobileScrollBg.current = mobileScrollBg.target;
    } else {
      mobileScrollBg.current += diff * 0.16;
      mobileScrollBg.raf = requestAnimationFrame(step);
    }
    apply(mobileScrollBg.current);
  };
  const update = () => {
    if (!mq || !mq.matches) { clearDesktop(); return; }
    const doc = document.documentElement;
    const height = Math.max(doc.scrollHeight || 0, document.body ? document.body.scrollHeight || 0 : 0);
    const viewport = window.innerHeight || doc.clientHeight || 0;
    const maxScroll = Math.max(1, height - viewport);
    const y = window.scrollY || doc.scrollTop || 0;
    mobileScrollBg.target = Math.max(0, Math.min(1, y / maxScroll));
    if (!mobileScrollBg.initialized) {
      mobileScrollBg.initialized = true;
      mobileScrollBg.current = mobileScrollBg.target;
    }
    if (!mobileScrollBg.raf) mobileScrollBg.raf = requestAnimationFrame(step);
  };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  window.addEventListener('orientationchange', update, { passive: true });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', update, { passive: true });
  if (mq && mq.addEventListener) mq.addEventListener('change', update);
  if (typeof ResizeObserver !== 'undefined' && document.body) {
    // Basic/advanced have different page heights; recalculate progress
    // after a mode switch even if the user has not scrolled yet.
    new ResizeObserver(update).observe(document.body);
  }
  update();
}

function initWave() {
  initMobileScrollBackground();
  wave.canvas = document.getElementById('waveCanvas');
  if (!wave.canvas) return;
  // v71: iPhone/Android simple blue background; do not run constellation/wave.
  const simpleMobile = !!(window.matchMedia && window.matchMedia('(max-width:820px), (pointer:coarse) and (max-width:1024px)').matches);
  wave.simpleMobile = simpleMobile;
  if (simpleMobile) {
    wave.canvas.style.display = 'none';
    if (wave.raf) cancelAnimationFrame(wave.raf);
    wave.raf = 0;
    if (!wave.simpleResizeBound) {
      wave.simpleResizeBound = true;
      window.addEventListener('resize', () => {
        if (!(window.matchMedia && window.matchMedia('(max-width:820px), (pointer:coarse) and (max-width:1024px)').matches) && !wave.raf) initWave();
      }, { passive: true });
    }
    if (typeof window !== 'undefined') window.__ratioWave = wave;
    return;
  }
  wave.canvas.style.display = '';
  try { wave.ctx = wave.canvas.getContext('2d'); } catch (e) { wave.ctx = null; }
  wave.t0 = performance.now();
  waveResize();
  wave.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); let waveResizeTimer = 0; const waveResizeSoon = () => { clearTimeout(waveResizeTimer); waveResizeTimer = setTimeout(waveResize, 90); }; window.addEventListener('resize', waveResizeSoon, { passive: true }); window.addEventListener('orientationchange', waveResizeSoon, { passive: true }); if (window.visualViewport) window.visualViewport.addEventListener('resize', waveResizeSoon, { passive: true }); document.addEventListener('visibilitychange', () => { if (!document.hidden) waveResizeSoon(); });
  // ascolto sul window (passivo): il canvas non intercetta nulla
  // v57: tocco mobile riattivato ma leggero — eventi passivi (scroll mai
  // bloccato), throttle ~30ms, energia cappata, niente shadowBlur mobile.
  let waveLastTrack = 0;
  const track = (e, force) => {
    if (wave.reduced || (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'touch' && e.pointerType !== 'pen')) return;
    const nowMs = performance.now();
    if (!force && wave.mobile && nowMs - waveLastTrack < 30) return;
    waveLastTrack = nowMs;
    wave.px = e.clientX; wave.py = e.clientY;
    if (wave.sx < -9000) { wave.sx = e.clientX; wave.sy = e.clientY; }
    if (wave.lastPx > -9000) {
      const dist = Math.hypot(e.clientX - wave.lastPx, e.clientY - wave.lastPy);
      // energia proporzionale al movimento: tocco fermo = quasi nulla
      wave.kick = Math.min(wave.mobile ? 0.85 : 1.35, wave.kick + dist / (wave.mobile ? 230 : 150));
    }
    wave.lastPx = e.clientX; wave.lastPy = e.clientY;
  };
  window.addEventListener('pointermove', (e) => track(e, false), { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (wave.reduced) return;
    wave.lastPx = -9999; wave.lastPy = -9999;
    track(e, true);
    wave.kick = Math.min(wave.mobile ? 0.85 : 1.35, wave.kick + (wave.mobile ? 0.5 : 0.85));
    wave.ripples.push({ x: e.clientX, start: performance.now() });
    const maxRipples = wave.mobile ? 2 : 5;
    while (wave.ripples.length > maxRipples) wave.ripples.shift();
  }, { passive: true });
  window.addEventListener('pointerup', () => { wave.lastPx = -9999; wave.lastPy = -9999; }, { passive: true });
  window.addEventListener('pointerleave', () => { wave.lastPx = -9999; wave.lastPy = -9999; }, { passive: true });
  document.addEventListener('mouseleave', () => { wave.lastPx = -9999; wave.lastPy = -9999; });
  if (wave.ctx && !wave.raf) wave.raf = requestAnimationFrame(waveDraw);
  if (typeof window !== 'undefined') window.__ratioWave = wave;
}

// ---------- i18n / modalità ----------
function renderHeroCopy() {
  const advanced = state.mode === 'advanced';
  const titleEl = document.querySelector('[data-i18n="heroTitle"]');
  const subEl = document.querySelector('[data-i18n="heroSub"]');
  if (titleEl) {
    const title = t(advanced ? 'heroTitleAdvanced' : 'heroTitle');
    const lines = title.split('\n');
    if (lines.length > 1) {
      // titolo avanzata: una sola frase, niente punto dopo la prima riga
      titleEl.innerHTML = lines[0] + '<br><span class="hero-accent">' + lines.slice(1).join('<br>') + '</span>';
    } else {
      const parts = title.split('. ');
      titleEl.innerHTML = parts.length > 1
        ? parts[0] + '. <span class="hero-accent">' + parts.slice(1).join('. ') + '</span>'
        : title;
    }
  }
  if (subEl) subEl.textContent = t(advanced ? 'heroSubAdvanced' : 'heroSubBasic');
}
// ---------- traduzione completa UI (frasi + pattern) ----------
// Ogni testo visibile non coperto da data-i18n (statico, dinamico, modali,
// officina, avvisi) viene tradotto per frase esatta o pattern con valori
// dinamici. Dizionario: valori it->lingua di RATIO_I18N + RATIO_PHRASES.
// Nomi componenti/marchi non sono nel dizionario: restano invariati.
const PHRASE_PLACEHOLDER = '\u0001';
let phraseCache = { lang: null, exact: null, patterns: null };
const phraseMemo = new Map();
function phraseMaps() {
  if (phraseCache.lang === state.lang) return phraseCache;
  const exact = new Map(); const patterns = [];
  if (state.lang !== 'it') {
    const dict = I18N[state.lang] || {};
    for (const k of Object.keys(I18N.it || {})) {
      const src = I18N.it[k]; const dst = dict[k];
      if (src && dst && src !== dst && !exact.has(src)) exact.set(src, dst);
    }
    const phrases = (window.RATIO_PHRASES || {})[state.lang] || {};
    for (const src of Object.keys(phrases)) {
      const dst = phrases[src];
      if (!dst || src === dst) continue;
      if (src.includes(PHRASE_PLACEHOLDER)) {
        const re = new RegExp('^' + src.split(PHRASE_PLACEHOLDER)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$');
        patterns.push({ re, dst, len: src.length });
      } else exact.set(src, dst);
    }
    patterns.sort((a, b) => b.len - a.len);
  }
  phraseCache = { lang: state.lang, exact, patterns };
  return phraseCache;
}
function translatePhrase(raw) {
  if (state.lang === 'it' || raw == null) return raw;
  const s = String(raw);
  const lead = (s.match(/^\s*/) || [''])[0];
  const trail = (s.match(/\s*$/) || [''])[0];
  const core = s.trim().replace(/\s+/g, ' ');
  if (!core) return s;
  const memoKey = state.lang + '\u0000' + core;
  if (phraseMemo.has(memoKey)) {
    const hit = phraseMemo.get(memoKey);
    return hit == null ? s : lead + hit + trail;
  }
  const { exact, patterns } = phraseMaps();
  let out = exact.get(core);
  if (out == null) {
    for (const p of patterns) {
      const m = core.match(p.re);
      if (m) {
        out = p.dst.replace(/\{(\d+)\}/g, (whole, n) => {
          const val = m[Number(n)] != null ? m[Number(n)] : '';
          return translatePhrase(val);
        });
        break;
      }
    }
  }
  // residui incorporati in stringhe composte ("gioco · mentre compili",
  // "spec · impostata 3200, effettiva 2666 MT/s"): traduci segmento per
  // segmento, i nomi modello senza corrispondenza restano invariati.
  if (out == null && core.includes(' · ')) {
    const segs = core.split(' · ');
    const done = segs.map((seg) => translatePhrase(seg));
    if (done.some((seg, i) => seg !== segs[i])) out = done.join(' · ');
  }
  phraseMemo.set(memoKey, out == null ? null : out);
  return out == null ? s : lead + out + trail;
}
const nodeOriginals = new WeakMap(); // text node -> { orig, shown }
const attrOriginals = new WeakMap(); // element -> { attr: { orig, shown } }
function skipNode(el) {
  return !el || !el.closest || !!el.closest(
    'script, style, textarea, [data-i18n], #legalBody, #langSelect, [data-no-translate]');
}
function translateTextNode(node) {
  if (!node.parentElement || skipNode(node.parentElement)) return;
  let rec = nodeOriginals.get(node);
  if (!rec || (node.nodeValue !== rec.shown && node.nodeValue !== rec.orig)) {
    rec = { orig: node.nodeValue, shown: node.nodeValue };
    nodeOriginals.set(node, rec);
  }
  const next = state.lang === 'it' ? rec.orig : translatePhrase(rec.orig);
  if (node.nodeValue !== next) node.nodeValue = next;
  rec.shown = next;
}
function translateAttrs(el) {
  if (skipNode(el)) return;
  for (const attr of ['placeholder', 'title', 'aria-label']) {
    if (!el.hasAttribute || !el.hasAttribute(attr)) continue;
    let recs = attrOriginals.get(el);
    if (!recs) { recs = {}; attrOriginals.set(el, recs); }
    const cur = el.getAttribute(attr);
    let rec = recs[attr];
    if (!rec || (cur !== rec.shown && cur !== rec.orig)) rec = recs[attr] = { orig: cur, shown: cur };
    const next = state.lang === 'it' ? rec.orig : translatePhrase(rec.orig);
    if (cur !== next) el.setAttribute(attr, next);
    rec.shown = next;
  }
}
function translateDom(root) {
  const scope = root && root.nodeType === 1 ? root : document.body;
  if (!scope) return;
  if (scope.nodeType === 1) translateAttrs(scope);
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 3) translateTextNode(n);
    else translateAttrs(n);
  }
  if (scope === document.body) {
    document.title = state.lang === 'it'
      ? 'ratio. — build PC 3D e FPS estimator | analisi bottleneck, frame time e compatibilità'
      : translatePhrase('ratio. — build PC 3D e FPS estimator | analisi bottleneck, frame time e compatibilità');
  }
}
let phraseObserver = null;
function initPhraseObserver() {
  if (phraseObserver || typeof MutationObserver === 'undefined') return;
  phraseObserver = new MutationObserver((mutations) => {
    for (const mu of mutations) {
      if (mu.type === 'characterData') translateTextNode(mu.target);
      else for (const added of mu.addedNodes) {
        if (added.nodeType === 3) translateTextNode(added);
        else if (added.nodeType === 1) translateDom(added);
      }
    }
  });
  phraseObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
}
function initLanguageMenu() {
  const sel = $('#langSelect'); if (!sel || sel.dataset.menuReady) return; sel.dataset.menuReady='1';
  const names={it:'italiano',en:'english',de:'deutsch',fr:'français',es:'español',ar:'العربية',ru:'русский',nl:'nederlands'};
  const wrap=document.createElement('div'); wrap.className='lang-menu-wrap';
  sel.parentNode.insertBefore(wrap,sel); wrap.appendChild(sel); sel.classList.add('lang-native'); sel.tabIndex=-1; sel.setAttribute('aria-hidden','true');
  const btn=document.createElement('button'); btn.type='button'; btn.className='lang-btn'; btn.setAttribute('aria-haspopup','listbox'); btn.setAttribute('aria-expanded','false');
  const menu=document.createElement('div'); menu.className='lang-menu'; menu.setAttribute('role','listbox'); menu.hidden=true;
  const sync=()=>{const cur=names[sel.value]?sel.value:'it';if(sel.value!==cur)sel.value=cur;btn.textContent=cur.toUpperCase();btn.setAttribute('aria-label','language: '+names[cur]);[...menu.children].forEach(x=>{const on=x.dataset.lang===cur;x.setAttribute('aria-selected',String(on));x.classList.toggle('is-selected',on);});};
  const build=()=>{menu.replaceChildren();Object.entries(names).forEach(([code,name])=>{const b=document.createElement('button');b.type='button';b.className='lang-opt';b.dataset.lang=code;b.setAttribute('role','option');b.innerHTML='<b>'+code.toUpperCase()+'</b><span>'+name+'</span>';b.addEventListener('click',()=>{menu.hidden=true;btn.setAttribute('aria-expanded','false');if(sel.value!==code){sel.value=code;sel.dispatchEvent(new Event('change',{bubbles:true}));}sync();btn.focus();});menu.appendChild(b);});sync();};
  build();
  btn.addEventListener('click',(e)=>{e.stopPropagation();if(menu.hidden)build();menu.hidden=!menu.hidden;btn.setAttribute('aria-expanded',String(!menu.hidden));sync();});
  document.addEventListener('pointerdown',(e)=>{if(!wrap.contains(e.target)){menu.hidden=true;btn.setAttribute('aria-expanded','false');}},true);
  document.addEventListener('keydown',(e)=>{if(e.key==='Escape'){menu.hidden=true;btn.setAttribute('aria-expanded','false');}});
  sel.addEventListener('change',sync); wrap.append(btn,menu); sync();
}
function applyLang() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i18n]').forEach((el) => {
    if (el.dataset.i18n === 'heroTitle' || el.dataset.i18n === 'heroSub') return;
    el.textContent = t(el.dataset.i18n);
  });
  renderHeroCopy();
  $('#langSelect').value = state.lang; const _lb=document.querySelector('.lang-btn'); if(_lb){_lb.textContent=state.lang.toUpperCase();_lb.setAttribute('aria-label','language: '+({it:'italiano',en:'english',de:'deutsch',fr:'français',es:'español',ar:'العربية',ru:'русский',nl:'nederlands'}[state.lang]||state.lang));} document.querySelectorAll('.lang-opt').forEach(x=>{const on=x.dataset.lang===state.lang;x.setAttribute('aria-selected',String(on));x.classList.toggle('is-selected',on);});
  store.set('ratio_lang', state.lang);
  buildPickers(); buildFanConfig(); update();
  translateDom(document.body); syncDemoUi(); syncPaywallUi();
}
let modeSwitchTimer = null;
function setMode(mode) {
  const changed = state.mode !== mode;
  state.mode = mode;
  document.body.dataset.mode = mode;
  renderHeroCopy();
  if (mode === 'basic') { document.body.classList.remove('pc3d-open');
    if (window.__ratioFs && window.__ratioFs.isOpen()) window.__ratioFs.set(false);
    if (state.workshopOn || state.removedParts.length || state.glassOff) {
      // officina solo advanced: rimetti tutto e spegni (niente pezzi fantasma in basic)
      if (pc3dMounted && pc3dAvailable() && RatioPC3D.resetWorkshop) {
        try { applyWorkshopState(RatioPC3D.resetWorkshop()); } catch (e) { /* stato locale sotto */ }
      }
      if (pc3dMounted && pc3dAvailable() && RatioPC3D.setWorkshop) {
        try { applyWorkshopState(RatioPC3D.setWorkshop(false)); } catch (e) { /* idem */ }
      }
      state.workshopOn = false; state.glassOff = false; state.removedParts = [];
      syncWorkshopUi();
    } }
  if (changed && !FX_REDUCED) {
    document.body.classList.remove('mode-switching'); void document.body.offsetWidth;
    document.body.classList.add('mode-switching');
    clearTimeout(modeSwitchTimer);
    modeSwitchTimer = setTimeout(() => document.body.classList.remove('mode-switching'), 600);
  }
  $('#modeBasicBtn').classList.toggle('active', mode === 'basic');
  $('#modeAdvancedBtn').classList.toggle('active', mode === 'advanced');
  $('#modeBasicBtn').setAttribute('aria-pressed', String(mode === 'basic'));
  $('#modeAdvancedBtn').setAttribute('aria-pressed', String(mode === 'advanced'));
  // cursore pill guidato da --mode-pos: click e drag condividono la variabile
  const mt = document.querySelector('#topbar .mode-toggle');
  if (mt && !mt.classList.contains('mode-dragging')) {
    mt.style.setProperty('--mode-pos', mode === 'advanced' ? '1' : '0');
    mt.classList.remove('mode-preview-basic', 'mode-preview-advanced');
  }
  wave.mode = mode; wave.tgt.hueMix = 0; // lime sempre, come originale
  if (mode === 'advanced') { syncDemoUi(); syncPaywallUi(); sync3dSoon(); }
}

// slider modalità trascinabile stile Apple: tieni premuto e trascina il
// cursore tra base e avanzata, snap elastico al rilascio (anche flick).
// Il click semplice resta: sotto i 6px di movimento decidono i bottoni.
function initModeDrag() {
  const toggle = document.querySelector('#topbar .mode-toggle');
  if (!toggle || toggle.dataset.dragReady) return;
  toggle.dataset.dragReady = '1';
  let down = null;
  const posOf = (mode) => (mode === 'advanced' ? 1 : 0);
  const applyPos = (pos) => {
    toggle.style.setProperty('--mode-pos', String(pos));
    toggle.classList.toggle('mode-preview-advanced', pos >= 0.5);
    toggle.classList.toggle('mode-preview-basic', pos < 0.5);
  };
  toggle.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const rect = toggle.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    down = {
      id: e.pointerId, startX: e.clientX, startPos: posOf(state.mode),
      travel: Math.max(1, rect.width / 2 - 5), rtl,
      dragging: false, lastX: e.clientX, lastT: performance.now(), vel: 0, pos: posOf(state.mode),
    };
  });
  toggle.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const dx = (e.clientX - down.startX) * (down.rtl ? -1 : 1);
    if (!down.dragging) {
      if (Math.abs(dx) < 6) return;
      down.dragging = true;
      toggle.classList.add('mode-dragging');
      toggle.style.setProperty('--mode-scale', '1.03');
      try { toggle.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    }
    const now = performance.now();
    if (now > down.lastT) down.vel = (e.clientX - down.lastX) / (now - down.lastT) * (down.rtl ? -1 : 1);
    down.lastX = e.clientX; down.lastT = now;
    // resistenza elastica oltre i bordi, come iOS
    let pos = down.startPos + dx / down.travel;
    if (pos < 0) pos = pos * 0.18;
    if (pos > 1) pos = 1 + (pos - 1) * 0.18;
    down.pos = pos;
    applyPos(pos);
    e.preventDefault();
  });
  const finish = (e, cancelled) => {
    if (!down || e.pointerId !== down.id) return;
    const d = down; down = null;
    if (!d.dragging) return; // click semplice: gestiscono i bottoni
    toggle.classList.remove('mode-dragging');
    toggle.style.setProperty('--mode-scale', '1');
    // niente click fantasma dopo il drag
    const suppress = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    toggle.addEventListener('click', suppress, { capture: true, once: true });
    setTimeout(() => toggle.removeEventListener('click', suppress, { capture: true }), 350);
    let target = d.pos >= 0.5 ? 1 : 0;
    if (!cancelled && Math.abs(d.vel) > 0.35) target = d.vel > 0 ? 1 : 0; // flick
    if (cancelled) target = d.startPos;
    applyPos(target); // transizione elastica CSS verso lo snap
    setMode(target === 1 ? 'advanced' : 'basic');
  };
  toggle.addEventListener('pointerup', (e) => finish(e, false));
  toggle.addEventListener('pointercancel', (e) => finish(e, true));
}
// click su ratio. (header e footer): torna in cima, smooth
function initBrandTop() {
  $$('#topbar .brand, .footer-brand .logo, .footer-bottom a[href="#top"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: FX_REDUCED ? 'auto' : 'smooth' });
      if (history.replaceState) history.replaceState(null, '', location.pathname + location.search);
    });
  });
}

// ---------- selettori componenti ----------
function specLine(cat, x) {
  if (!x) return '';
  switch (cat) {
    case 'cpus': return `${x.cores}C/${x.threads}T · ${x.boost} GHz · ${x.tdp}W · ${x.socket}`;
    case 'gpus': return `${x.vram}GB VRAM · ${x.tdp}W · ${x.length}mm · ${x.fans} fan · ${x.connectors}`;
    case 'motherboards': return `${x.chipset} · ${x.socket} · ${x.form} · ${x.ramGen}${x.ramKind ? ' ' + x.ramKind : ''} · PCIe ${x.pcie}`;
    case 'ram': return `${x.capacity}GB (${x.sticks}×${x.capacity / x.sticks}) · ${x.gen}-${x.speed} CL${x.cl}${x.ramKind ? ' ' + x.ramKind : ''}` + (x.setSpeed && x.setSpeed !== x.speed ? ` · impostata ${x.setSpeed}, effettiva ${x.speed} MT/s` : '');
    case 'psus': return `${x.watts}W · ${x.efficiency} · ${x.modular}`;
    case 'cases': return `${x.form} · GPU ≤${x.maxGpu}mm · cooler ≤${x.maxCooler}mm`;
    case 'coolers': return x.type === 'aio' ? `AIO ${x.radiator}mm · ${x.fans} fan` : `${x.height}mm · ${x.fans} fan`;
    case 'storage': return `${x.type} · ${x.capacity}GB · ${x.read}/${x.write} MB/s`;
    case 'fans': return `${x.size}mm · ${x.cfm} CFM · ${x.rpm} rpm`;
    default: return '';
  }
}
function optionsHtml(cat, selectedId, filter) {
  return (CAT[cat] || [])
    .filter((x) => !filter || x.name.toLowerCase().includes(filter))
    .map((x) => `<option value="${esc(x.id)}"${x.id === selectedId ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
}

// ---------- ricerca testuale contestuale nei selettori (v46) ----------
// Il <select> resta nel DOM (valore + eventi change invariati per tutto il
// resto dell'app) ma viene nascosto: al suo posto, nella stessa identica
// scatola, un campo di testo con elenco filtrato mentre scrivi. Niente
// righe aggiunte alla card: altezze e layout restano quelli di prima.
let comboSuppressOpen = false;
let comboSeq = 0;
function normSearch(s) {
  return String(s || '').toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function enhanceCombo(select, opts) {
  if (!select || select.dataset.combo) return select && select._combo;
  opts = opts || {};
  select.dataset.combo = '1';
  const itemsFn = opts.items || (() => [...select.options].map((o) => ({ value: o.value, label: o.textContent, search: o.textContent })));
  const wrap = document.createElement('div');
  wrap.className = 'combo';
  select.parentNode.insertBefore(wrap, select);
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'combo-input';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('inputmode', 'search');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  if (opts.label) input.setAttribute('aria-label', opts.label);
  input.title = t('search');
  input.placeholder = t('search');
  const list = document.createElement('div');
  list.className = 'combo-list';
  list.id = 'combo-list-' + (++comboSeq);
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  input.setAttribute('aria-controls', list.id);
  select.classList.add('combo-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  wrap.appendChild(select);
  wrap.appendChild(input);
  wrap.appendChild(list);

  let rendered = [];
  let active = -1;
  const selectedLabel = () => {
    const it = itemsFn().find((x) => x.value === select.value);
    return it ? it.label : (select.selectedOptions[0] ? select.selectedOptions[0].textContent : '');
  };
  const paintActive = (scroll) => {
    [...list.querySelectorAll('.combo-opt')].forEach((el, i) => {
      el.classList.toggle('active', i === active);
      if (i === active) {
        input.setAttribute('aria-activedescendant', el.id);
        if (scroll) el.scrollIntoView({ block: 'nearest' });
      }
    });
    if (active < 0) input.removeAttribute('aria-activedescendant');
  };
  function render(query) {
    const tokens = normSearch(query).split(' ').filter(Boolean);
    const all = itemsFn();
    const filtered = tokens.length
      ? all.filter((x) => { const hay = normSearch(x.search || x.label); return tokens.every((tk) => hay.includes(tk)); })
      : all;
    rendered = filtered.slice(0, 120);
    if (opts.onFilter) opts.onFilter(filtered.length, query || '');
    list.innerHTML = rendered.map((x, i) =>
      `<button type="button" class="combo-opt" role="option" id="${list.id}-${i}" data-value="${esc(x.value)}" aria-selected="${x.value === select.value}">${esc(x.label)}</button>`).join('')
      + (filtered.length > rendered.length
        ? `<div class="combo-more">${esc((t('comboMore') || '+{n}').replace('{n}', filtered.length - rendered.length))}</div>` : '')
      + (!filtered.length ? `<div class="combo-empty">${esc(t('comboNone') || '—')}</div>` : '');
    if (query) list.scrollTop = 0;
    active = query ? (rendered.length ? 0 : -1)
      : Math.max(0, rendered.findIndex((x) => x.value === select.value));
    paintActive(!query);
  }
  function open(query) {
    render(query || '');
    list.hidden = false;
    requestAnimationFrame(() => {
      const r = list.getBoundingClientRect();
      const shift = r.left < 8 ? 8 - r.left : (r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0);
      list.style.transform = `translateX(calc(-50% + ${shift}px))`;
    });
    input.setAttribute('aria-expanded', 'true');
    paintActive(!query);
  }
  function close(restore) {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    if (restore) input.value = selectedLabel();
    if (opts.onFilter) opts.onFilter(null, '');
  }
  function choose(value) {
    const it = itemsFn().find((x) => x.value === value);
    if (it) input.value = it.label;
    close(false);
    if (select.value !== value) {
      select.value = value;
      comboSuppressOpen = true;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      comboSuppressOpen = false;
    }
  }
  input.addEventListener('focus', () => {
    if (comboSuppressOpen) return;
    input.select();
    open('');
  });
  input.addEventListener('click', () => { if (list.hidden && !comboSuppressOpen) open(''); });
  input.addEventListener('input', () => open(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) { open(''); return; }
      const d = e.key === 'ArrowDown' ? 1 : -1;
      active = Math.max(0, Math.min(rendered.length - 1, active + d));
      paintActive(true);
    } else if (e.key === 'Enter') {
      if (!list.hidden && rendered[active]) { e.preventDefault(); choose(rendered[active].value); }
    } else if (e.key === 'Escape') {
      if (!list.hidden) { e.preventDefault(); close(true); }
    } else if (e.key === 'Tab') {
      close(true);
    }
  });
  // Mobile: lo scroll touch della lista NON deve selezionare, chiudere il
  // dropdown o far perdere focus/tastiera. Si sceglie solo al tap vero
  // (pointerup con movimento minimo); mouse resta immediato ma senza blur.
  let comboTouch = null;
  let comboPointerInside = false;
  input.addEventListener('blur', () => {
    if (comboTouch || comboPointerInside) return;
    close(true);
  });
  list.addEventListener('pointerdown', (e) => {
    comboPointerInside = true;
    const btn = e.target.closest('.combo-opt');
    if (e.pointerType === 'mouse') {
      if (!btn) return;
      e.preventDefault();
      choose(btn.dataset.value);
      return;
    }
    comboTouch = { id: e.pointerId, x: e.clientX, y: e.clientY,
      scrollTop: list.scrollTop, value: btn ? btn.dataset.value : null, moved: false };
  });
  list.addEventListener('pointermove', (e) => {
    if (!comboTouch || e.pointerId !== comboTouch.id) return;
    if (Math.abs(e.clientY - comboTouch.y) > 8 || Math.abs(e.clientX - comboTouch.x) > 12 ||
        Math.abs(list.scrollTop - comboTouch.scrollTop) > 2) comboTouch.moved = true;
  }, { passive: true });
  list.addEventListener('touchmove', () => { if (comboTouch) comboTouch.moved = true; }, { passive: true });
  list.addEventListener('scroll', () => {
    if (comboTouch && Math.abs(list.scrollTop - comboTouch.scrollTop) > 2) comboTouch.moved = true;
  }, { passive: true });
  const comboPointerEnd = (e, cancelled) => {
    comboPointerInside = false;
    if (!comboTouch || e.pointerId !== comboTouch.id) return;
    const touch = comboTouch;
    comboTouch = null;
    if (!cancelled && !touch.moved && touch.value) {
      e.preventDefault();
      choose(touch.value);
    } else if (document.activeElement !== input) {
      // Mantieni tastiera/focus dopo lo scroll della lista.
      input.focus({ preventScroll: true });
    }
  };
  list.addEventListener('pointerup', (e) => comboPointerEnd(e, false));
  list.addEventListener('pointercancel', (e) => comboPointerEnd(e, true));
  document.addEventListener('pointerdown', (e) => {
    if (!list.hidden && !wrap.contains(e.target)) close(true);
  }, true);
  list.addEventListener('mousemove', (e) => {
    const btn = e.target.closest('.combo-opt');
    if (!btn) return;
    const i = [...list.querySelectorAll('.combo-opt')].indexOf(btn);
    if (i >= 0 && i !== active) { active = i; paintActive(false); }
  });
  input.value = selectedLabel();
  const api = {
    input, open, close, choose,
    sync() { input.placeholder = t('search'); input.title = t('search'); if (list.hidden) input.value = selectedLabel(); },
  };
  select._combo = api;
  return api;
}
function comboItems(cat) {
  return () => (CAT[cat] || []).map((x) => ({ value: x.id, label: x.name, search: x.name + ' ' + specLine(cat, x) }));
}
function buildPickers() {
  const wrap = $('#pickers');
  wrap.innerHTML = '';
  for (const [cat, labelKey] of CATS) {
    const div = document.createElement('div');
    div.className = 'picker';
    div.dataset.cat = cat;
    const shortLabel = cat === 'cpus' ? 'CPU' : t(labelKey).replace(/\s*\([^)]*\)\s*/g, '').trim();
    const modelsWord = { it: 'modelli', en: 'models', de: 'modelle', fr: 'modèles', es: 'modelos', ar: 'طراز', ru: 'моделей', nl: 'modellen' }[state.lang] || 'modelli';
    const addLabel = state.lang === 'it'
      ? ({ cpus: 'aggiungi una seconda CPU', gpus: "aggiungi un'altra scheda video", motherboards: "aggiungi un'altra scheda madre", ram: "aggiungi un altro kit ram", psus: "aggiungi un altro alimentatore", cases: "aggiungi un altro case", coolers: "aggiungi un altro dissipatore", storage: "aggiungi un'altra archiviazione" }[cat] || t('addAnother'))
      : t('addAnother') + ' · ' + shortLabel;
    div.innerHTML = `<div class="picker-head"><label>${shortLabel} · ${(CAT[cat] || []).length} ${modelsWord} A→Z</label></div>
      <div class="picker-row">
        ${previewHtml(cat, main(cat))}
        <select aria-label="${t(labelKey)}">${optionsHtml(cat, state.sel[cat])}</select>
        <button type="button" class="all-btn" aria-expanded="false" aria-label="${t('allModels') || 'tutti'}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg><span>${t('allModels') || 'tutti'}</span></button>
      </div>
      <div class="spec">${specLine(cat, cat === 'ram' ? effectiveRam(main(cat), 0) : main(cat))}</div>
      <div class="extras"></div>
      <button type="button" class="add-extra">+ ${addLabel}</button>
      <button type="button" class="manual-add">+ manuale</button>`;
    const allBtn = div.querySelector('.all-btn');
    const select = div.querySelector('select');
    const prev = div.querySelector('.comp-preview');
    if (prev) prev.addEventListener('click', () => openPreview(cat, main(cat)));
    const specEl = div.querySelector('.spec');
    const combo = enhanceCombo(select, {
      items: comboItems(cat),
      label: t(labelKey) + ' · ' + t('search'),
      onFilter: (n, q) => {
        if (!specEl) return;
        specEl.textContent = q
          ? `${n} ${modelsWord} · “${q}”`
          : specLine(cat, cat === 'ram' ? effectiveRam(main(cat), 0) : main(cat));
      },
    });
    if (allBtn) allBtn.addEventListener('click', () => {
      combo.input.focus();
      combo.input.select();
      combo.open('');
      allBtn.setAttribute('aria-expanded', 'true');
    });
    select.addEventListener('change', () => {
      state.sel[cat] = select.value;
      // kit RAM nuovo: frequenza nominale XMP/EXPO, non quella del kit precedente
      if (cat === 'ram') state.ramConfig[0] = { speed: null, xmp: true };
      buildPickers();
      const a = update();
      const again = document.querySelector(`.picker[data-cat="${cat}"] .combo-input`);
      if (again) again.focus();
      toast(`${main(cat) ? main(cat).name : cat} → ${Math.round(a.fps)} fps stimati`);
    });
    div.querySelector('.add-extra').addEventListener('click', () => {
      (state.extras[cat] = state.extras[cat] || []).push(state.sel[cat]);
      if (cat === 'ram') ramConfigAt(state.extras.ram.length); // nuovo kit: rated + XMP on
      buildPickers(); update();
      toast(`${t(labelKey)}: +1 (${allSelected(cat).length} totali) — cambia il modello nel nuovo selettore`);
    });

    div.querySelector('.manual-add').addEventListener('click', () => {
      const ov = openModal({
        title: `${t(labelKey)} · modello manuale`,
        bodyHtml: `<p>per rarità non in catalogo: le specifiche tecniche partono dal modello
          selezionato ora (${esc(main(cat) ? main(cat).name : '—')}), cambia solo il nome.</p>
          <input type="text" id="manualName" placeholder="nome modello" autocomplete="off">`,
        actions: [
          { label: 'annulla' },
          { label: 'aggiungi e seleziona', accent: true, onClick: (modal) => {
            const input = modal.querySelector('#manualName');
            const name = (input.value || '').trim();
            if (!name) { shake(input); toast('scrivi prima il nome del modello', 'warn'); return false; }
            const tpl = JSON.parse(JSON.stringify(main(cat) || (CAT[cat] || [])[0] || {}));
            tpl.id = 'manual-' + cat + '-' + Date.now().toString(36);
            tpl.name = name; tpl.manual = true;
            (CAT[cat] = CAT[cat] || []).push(tpl);
            CAT[cat].sort((a, b) => a.name.localeCompare(b.name));
            state.sel[cat] = tpl.id; buildPickers(); update();
            toast(`“${name}” aggiunto e selezionato ✓`);
          } },
        ],
      });
      const input = ov.querySelector('#manualName');
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); ov.querySelectorAll('.ratio-modal-actions .pill')[1].click(); }
      });
    });
    const extrasBox = div.querySelector('.extras');
    (state.extras[cat] || []).forEach((id, i) => {
      const row = document.createElement('div');
      row.className = 'extra row gap';
      row.innerHTML = `${previewHtml(cat, byId(cat, id), 'mini')}<select style="flex:1;min-width:0" aria-label="${t(labelKey)}">${optionsHtml(cat, id)}</select>
        <button type="button" class="pill small remove-extra">${t('remove')}</button>`;
      const ep = row.querySelector('.comp-preview');
      if (ep) ep.addEventListener('click', () => openPreview(cat, byId(cat, state.extras[cat][i])));
      const extraSelect = row.querySelector('select');
      enhanceCombo(extraSelect, { items: comboItems(cat), label: t(labelKey) + ' · ' + t('search') });
      extraSelect.addEventListener('change', (e) => {
        state.extras[cat][i] = e.target.value;
        if (cat === 'ram') state.ramConfig[i + 1] = { speed: null, xmp: true };
        buildPickers();
        const a = update();
        const again = document.querySelectorAll(`.picker[data-cat="${cat}"] .extra .combo-input`)[i];
        if (again) again.focus();
        toast(`${byId(cat, e.target.value) ? byId(cat, e.target.value).name : cat} → ${Math.round(a.fps)} fps stimati`);
      });
      row.querySelector('.remove-extra').addEventListener('click', () => {
        state.extras[cat].splice(i, 1); if (cat === 'ram' && Array.isArray(state.ramConfig)) state.ramConfig.splice(i + 1, 1); buildPickers(); update(); toast(t('remove') + ' ✓');
      });
      extrasBox.appendChild(row);
      if (cat === 'ram') extrasBox.appendChild(ramFreqRow(byId(cat, id), i + 1));
      if (cat === 'storage') extrasBox.appendChild(wearRow(id));
    });
    if (cat === 'ram') {
      const freq = ramFreqRow(main(cat), 0);
      div.insertBefore(freq, extrasBox);
      const total = document.createElement('div');
      total.className = 'ram-total spec';
      total.setAttribute('aria-live', 'polite');
      div.appendChild(total);
    }
    if (cat === 'storage') div.appendChild(wearRow(state.sel.storage));
    wrap.appendChild(div);
  }
  const gs = $('#gameSelect');
  const curGame = gs.value;
  gs.innerHTML = (CAT.games || []).map((g) => `<option value="${g.id}">${g.name}</option>`).join('');
  if (curGame) gs.value = curGame;
  else { const wz = (CAT.games || []).find((g) => /Warzone/i.test(g.name)); if (wz) gs.value = wz.id; }
  enhanceCombo(gs, {
    items: () => (CAT.games || []).map((g) => ({ value: g.id, label: g.name, search: g.name })),
    label: t('game') + ' · ' + t('search'),
  });
  if (gs._combo) gs._combo.sync();
  $$('.picker', wrap).forEach((el, i) => addReveal(el, (i % 4) * 80));
  observeReveals(wrap);
}
function ramFreqRow(item, index) {
  const row = document.createElement('div');
  row.className = 'ram-freq-row';
  if (!item) return row;
  const cfg = ramConfigAt(index);
  const rated = item.speed || 2666;
  const set = Number(cfg.speed) > 0 ? Number(cfg.speed) : rated;
  const steps = ramSpeedSteps(item);
  if (!steps.includes(set)) steps.push(set);
  steps.sort((a,b)=>a-b);
  const profile = item.gen === 'DDR5' ? 'XMP/EXPO' : 'XMP';
  const opts = steps.map((v) => `<option value="${v}"${v===set?' selected':''}>${v} MT/s${v===rated?' · nominale '+profile:''}${v===jedecSpeed(item.gen)?' · JEDEC':''}${v>rated?' · OC':''}</option>`).join('');
  row.innerHTML = `<label class="ram-freq-field"><span>frequenza kit ${index + 1} · ${esc(item.gen || '')}</span>
      <select aria-label="frequenza RAM kit ${index + 1} in MT/s">${opts}</select></label>
    <label class="ram-xmp"><input type="checkbox" ${cfg.xmp !== false ? 'checked' : ''}><span>${profile}</span></label>
    <span class="ram-freq-meta"></span>`;
  const select = row.querySelector('select');
  const xmpBox = row.querySelector('input[type="checkbox"]');
  const meta = row.querySelector('.ram-freq-meta');
  const paint = () => {
    // v75: rileggi sempre la config corrente. validateSelections() puo'
    // sostituire gli oggetti ramConfig durante update(): una cfg catturata
    // alla creazione diventava stale e toggle/meta/analisi si disallineavano.
    const current = ramConfigAt(index);
    const eff = effectiveRam(item, index);
    const oc = eff.ocRatio > 1.001 ? ` · OC +${Math.round((eff.ocRatio-1)*100)}% oltre ${profile}` : '';
    xmpBox.checked = eff.xmp;
    xmpBox.setAttribute('aria-checked', String(eff.xmp));
    row.dataset.xmp = eff.xmp ? 'on' : 'off';
    row.classList.toggle('ram-xmp-on', eff.xmp);
    row.classList.toggle('ram-xmp-off', !eff.xmp);
    const xmpLabel = row.querySelector('.ram-xmp');
    if (xmpLabel) {
      xmpLabel.classList.toggle('is-on', eff.xmp);
      xmpLabel.classList.toggle('is-off', !eff.xmp);
      xmpLabel.dataset.state = eff.xmp ? 'on' : 'off';
    }
    if (Number(current.speed) > 0) select.value = String(current.speed);
    meta.textContent = eff.xmp
      ? `effettiva ${eff.speed} MT/s · nominale ${rated}${oc}`
      : `${profile} disattivato: effettiva ${eff.speed} MT/s (JEDEC ${jedecSpeed(item.gen)})`;
    row.classList.toggle('ram-freq-over', eff.ocRatio > 1.001);
    return eff;
  };
  paint();
  select.addEventListener('change', () => {
    const current = ramConfigAt(index);
    current.speed = Number(select.value); paint();
    const a = update(); paint();
    toast(`RAM kit ${index + 1}: impostata ${current.speed} · tutti a ${a.ramSpeed} MT/s (kit più lento)`);
  });
  xmpBox.addEventListener('change', () => {
    const current = ramConfigAt(index);
    current.xmp = xmpBox.checked; paint();
    const a = update(); paint();
    toast(`${profile} ${current.xmp ? 'attivo' : 'spento'} · RAM ${a.ramSpeed} MT/s · ${Math.round(a.fps)} fps stimati`);
  });
  return row;
}
function wearRow(id) {
  const row = document.createElement('div');
  row.className = 'field wear-row';
  const item = byId('storage', id) || {};
  // Struttura creata UNA volta: durante il trascinamento aggiorniamo solo i
  // testi, mai innerHTML (ricreare lo slider a ogni input lo uccideva a meta'
  // drag: si poteva solo cliccare sulla barra, non trascinare il cursore).
  row.innerHTML = `<span class="wear-head"><span>${t('wearStorage')}</span><b class="wear-val"></b></span>
    <input type="range" min="0" max="100" step="1" aria-label="${t('wearStorage')}">
    <span class="wear-meta"></span><span class="wear-status"></span>`;
  const slider = row.querySelector('input');
  const valEl = row.querySelector('.wear-val');
  const metaEl = row.querySelector('.wear-meta');
  const statusEl = row.querySelector('.wear-status');
  const paint = () => {
    const v = state.wear[id] || 0;
    const health = 100 - v;
    const factor = Math.max(0.25, 1 - v / 130);
    const read = item.read ? Math.round(item.read * factor) : null;
    const write = item.write ? Math.round(item.write * Math.max(0.2, 1 - v / 115)) : null;
    const years = (v / 12).toFixed(1).replace('.', ['en','ar','ru'].includes(state.lang) ? '.' : ',');
    valEl.textContent = v + '%';
    slider.style.setProperty('--fill', v + '%');
    slider.setAttribute('aria-valuetext', v + '%');
    metaEl.innerHTML = `${t('healthEstimated')} <b>${health}%</b> · età equivalente ~${years} anni` +
      (read ? ` · velocità stimata <b>${read}/${write} MB/s</b> (da ${item.read}/${item.write})` : '');
    statusEl.className = 'wear-status ' + (v >= 55 ? 'wear-warn' : 'wear-ok');
    statusEl.textContent = v >= 80 ? '⚠ usura critica: fai backup e valuta la sostituzione'
      : v >= 55 ? 'usura alta: controlla salute e backup' : 'salute ok';
  };
  slider.value = state.wear[id] || 0;
  paint();
  let raf = 0;
  const schedule = () => { // update() al massimo una volta per frame: drag fluido
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; update(); });
  };
  slider.addEventListener('input', () => {
    state.wear[id] = Number(slider.value);
    paint();
    schedule();
  });
  slider.addEventListener('change', () => { if (raf) cancelAnimationFrame(raf); raf = 0; update(); });
  // drag esplicito col puntatore (mouse/dito): il cursore segue anche fuori
  // dalla barra grazie a setPointerCapture, con snap fluido 0..100
  slider.addEventListener('pointerdown', (e) => {
    slider.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const r = slider.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      const v = Math.round(ratio * 100);
      if (v !== Number(slider.value)) {
        slider.value = v;
        state.wear[id] = v;
        paint();
        schedule();
      }
    };
    move(e);
    const up = () => {
      slider.removeEventListener('pointermove', move);
      slider.removeEventListener('pointerup', up);
      slider.removeEventListener('pointercancel', up);
      if (raf) cancelAnimationFrame(raf); raf = 0; update();
    };
    slider.addEventListener('pointermove', move);
    slider.addEventListener('pointerup', up);
    slider.addEventListener('pointercancel', up);
  });
  return row;
}

// ---------- ventole configurabili ----------
function buildFanConfig() {
  const box = $('#fanConfig');
  box.innerHTML = `<h3>${t('fans')}</h3>`;
  state.fanGroups.forEach((g, i) => {
    const div = document.createElement('div');
    div.className = 'fan-group';
    const posOpts = ['front', 'rear', 'top', 'bottom', 'side']
      .map((p) => `<option value="${p}"${g.position === p ? ' selected' : ''}>${t('pos' + p[0].toUpperCase() + p.slice(1))}</option>`).join('');
    div.innerHTML = `
      ${previewHtml('fans', byId('fans', g.fanId), 'fan-prev')}
      <label class="field"><span>${t('fanGroup')}</span>
        <select class="fg-fan">${(CAT.fans || []).map((f) => `<option value="${f.id}"${f.id === g.fanId ? ' selected' : ''}>${f.name} · ${f.size}mm</option>`).join('')}</select></label>
      <label class="field"><span>${t('quantity')}</span><input class="fg-qty" type="number" min="1" max="10" value="${g.qty}" style="width:5rem"></label>
      <label class="field"><span>${t('position')}</span><select class="fg-pos">${posOpts}</select></label>
      <label class="field"><span>${t('direction')}</span>
        <select class="fg-dir">
          <option value="intake"${g.direction === 'intake' ? ' selected' : ''}>${t('intake')}</option>
          <option value="exhaust"${g.direction === 'exhaust' ? ' selected' : ''}>${t('exhaust')}</option>
        </select></label>
      <button type="button" class="pill small remove-fan-group">${t('remove')}</button>`;
    const fp = div.querySelector('.comp-preview');
    if (fp) fp.addEventListener('click', () => openPreview('fans', byId('fans', g.fanId)));
    enhanceCombo(div.querySelector('.fg-fan'), {
      items: () => (CAT.fans || []).map((f) => ({ value: f.id, label: `${f.name} · ${f.size}mm`, search: `${f.name} ${f.size}mm ${f.cfm} CFM ${f.rpm} rpm` })),
      label: t('fans') + ' · ' + t('search'),
    });
    div.querySelector('.fg-fan').addEventListener('change', (e) => {
      g.fanId = e.target.value;
      if (fp) { const f = byId('fans', g.fanId); fp.innerHTML = compSvg('fans', f) +
        '<span class="comp-preview-zoom" aria-hidden="true">⤢</span><span class="comp-preview-name">' + esc(f ? f.name : '') + '</span>';
        fp.setAttribute('aria-label', f ? f.name : ''); fp.title = f ? f.name : ''; }
      const a = update();
      toast(`${byId('fans', g.fanId) ? byId('fans', g.fanId).name : t('fans')} · airflow ${a.airflowScore}/100`);
    });
    div.querySelector('.fg-qty').addEventListener('input', (e) => { g.qty = Math.max(1, Math.min(10, Number(e.target.value) || 1)); update(); });
    div.querySelector('.fg-qty').addEventListener('change', (e) => { e.target.value = g.qty; toast(`${t('fans')}: ${state.fanGroups.reduce((n, x) => n + x.qty, 0)} ventole case`); });
    div.querySelector('.fg-pos').addEventListener('change', (e) => {
      g.position = e.target.value; const a = update();
      toast(`${t('position')}: ${e.target.selectedOptions[0].textContent} · intake ${a.intakeCfm} / exhaust ${a.exhaustCfm} CFM`);
    });
    div.querySelector('.fg-dir').addEventListener('change', (e) => {
      g.direction = e.target.value; const a = update();
      toast(`${t('direction')}: ${e.target.selectedOptions[0].textContent} · intake ${a.intakeCfm} / exhaust ${a.exhaustCfm} CFM`);
    });
    div.querySelector('.remove-fan-group').addEventListener('click', () => {
      state.fanGroups.splice(i, 1); buildFanConfig(); update();
      toast(state.fanGroups.length ? t('remove') + ' ✓' : 'nessun gruppo ventole: airflow a zero, aggiungine uno qui sotto', state.fanGroups.length ? '' : 'warn');
    });
    box.appendChild(div);
  });
  const add = document.createElement('button');
  add.type = 'button'; add.className = 'pill small'; add.textContent = '+ ' + t('addAnother');
  add.addEventListener('click', () => {
    const fan = (CAT.fans || [])[0];
    if (!fan) { toast('catalogo ventole non caricato in questa anteprima', 'warn'); return; }
    state.fanGroups.push({ fanId: fan.id, qty: 1, position: 'front', direction: 'intake' });
    buildFanConfig(); update();
    toast(`gruppo ventole aggiunto (${state.fanGroups.length}) — imposta posizione e direzione`);
  });
  box.appendChild(add);
  $$('.fan-group', box).forEach((el, i) => addReveal(el, (i % 3) * 70));
  observeReveals(box);
}


// ---------- modello FPS/temperature calibrato su benchmark reali ----------
// Riferimento: i7-6700 + RTX 2070 Super, 24GB DDR4-2666, 1080p, preset alto,
// nativo, niente ray tracing. I profili gioco sono gli FPS CPU/GPU di quel
// riferimento; hardware diverso scala con rapporti reali (IPC/core/cache,
// potenza GPU, RAM), poi preset/risoluzione/upscaling/RT e throttling termico.
const GAME_PROFILES = [
  [/warzone|modern warfare|black ops/i, { cpu: 118, gpu: 140, cap: 320, rt: .55 }],
  [/counter-strike|cs2/i, { cpu: 215, gpu: 340, cap: 850, rt: .8 }],
  [/valorant/i, { cpu: 310, gpu: 470, cap: 1000, rt: .85 }],
  [/fc 26|fifa|efootball/i, { cpu: 106, gpu: 185, cap: 240, rt: .8 }],
  [/cyberpunk/i, { cpu: 96, gpu: 68, cap: 260, rt: .36 }],
  [/alan wake|black myth|stalker|ark:|assassin|shadows/i, { cpu: 88, gpu: 58, cap: 220, rt: .42 }],
  [/hogwarts/i, { cpu: 86, gpu: 70, cap: 240, rt: .5 }],
  [/fortnite/i, { cpu: 152, gpu: 172, cap: 420, rt: .55 }],
  [/apex|overwatch|rainbow six|rocket league/i, { cpu: 190, gpu: 240, cap: 600, rt: .75 }],
  [/battlefield/i, { cpu: 102, gpu: 105, cap: 320, rt: .55 }],
  [/flight simulator/i, { cpu: 58, gpu: 72, cap: 180, rt: .65 }],
  [/minecraft/i, { cpu: 220, gpu: 260, cap: 700, rt: .35 }],
  [/elden ring|dark souls/i, { cpu: 92, gpu: 88, cap: 120, rt: .55 }],
];
function gameProfile(game) {
  const hit = GAME_PROFILES.find(([re]) => re.test(game.name || ''));
  if (hit) return hit[1];
  const cd = game.cpuDemand || 60, gd = game.gpuDemand || 60;
  return {
    cpu: Math.max(52, 205 - cd * 1.35),          // demand 35→158, 65→117, 85→90, 95→77
    gpu: Math.max(50, 300 - gd * 2.3),           // demand 35→220, 60→162, 90→93, 100→70
    cap: gd <= 45 ? 650 : gd <= 65 ? 420 : gd <= 85 ? 320 : 240,
    rt: .55,
  };
}
function cpuPerf(cpu) {
  if (!cpu) return .25;
  // score catalogo ancorato: i7-6700=300 -> perf 1. Esponente .72: gli score
  // sintetici/multicore non scalano 1:1 nei giochi. Correzioni per generazione
  // (IPC reale): Ryzen 3000 e Intel 9/10/11 gen rendono meno dello score,
  // la cache X3D rende di piu' nei giochi a parita' di score.
  let perf = Math.pow(Math.max(40, cpu.score || 200) / 300, .72);
  perf *= .94 + Math.min(16, cpu.threads || 4) / 16 * .11;      // 8T≈.995, 16T=1.05
  perf *= .97 + Math.min(6, cpu.boost || 3.5) / 6 * .05;        // boost reale
  const n = cpu.name || '';
  if (/x3d/i.test(n)) perf *= 1.1;                               // cache 3D nei giochi
  if (/threadripper/i.test(n)) perf *= .78;                      // tanti core, gaming no
  if (/xeon/i.test(n)) perf *= .72;                              // workstation: clock/IPC gaming inferiori
  if (/ryzen [3579] 3\d{3}/i.test(n)) perf *= .88;               // Zen2: IPC minore
  else if (/ryzen [3579] 5\d{3}/i.test(n) && !/x3d/i.test(n)) perf *= .96;
  if (/core i[3579]-(9|10|11)\d{3}/i.test(n)) perf *= .92;       // Skylake+++ IPC
  if ((cpu.cores || 4) <= 2) perf *= .8;
  else if ((cpu.threads || 8) <= 6) perf *= .95;                 // 6 thread soffrono nei giochi moderni
  return Math.max(.12, Math.min(3.1, perf));
}
function gpuPerf(gpu) {
  if (!gpu) return .2;
  // Perf raster REALE relativa a RTX 2070 Super = 1.00 (medie benchmark
  // 1440p/4K tipo TechPowerUp/Hardware Unboxed), normalizzata per chip:
  // una AIB non cambia classe (4090 AIB = 4090 FE +~2%, non +22% di score).
  // Prima: 3070 = 2070S identiche e 4070 solo +25%: upgrade invisibili.
  const CHIP = [
    [/rtx pro 6000.*max-q/,2.9],[/rtx pro 6000/,3.3],[/rtx pro 5000/,2.55],[/rtx pro 4500/,2.05],
    [/rtx pro 4000.*sff/,1.25],[/rtx pro 4000/,1.65],[/rtx pro 2000/,1.05],[/r9700/,2.12],
    [/rtx 6000 ada/,2.55],[/rtx 5000 ada/,2.05],[/rtx 4500 ada/,1.72],[/rtx 4000 sff ada/,1.05],
    [/rtx 2000 ada/,0.88],[/rtx a6000/,1.72],[/titan rtx/,1.18],
    [/radeon pro w7900/,2.05],[/radeon pro w7800/,1.78],[/radeon pro w7700/,1.25],
    [/arc pro b60/,1.25],[/arc pro b50/,0.78],
    [/5090/,3.25],[/5080/,2.45],[/5070 ti/,2.12],[/5070/,1.82],[/5060 ti/,1.42],[/5060/,1.28],[/5050/,1.02],
    [/4090/,2.72],[/4080 super/,2.38],[/4080/,2.28],[/4070 ti super/,2.05],[/4070 ti/,1.92],
    [/4070 super/,1.78],[/4070/,1.62],[/4060 ti/,1.25],[/4060/,1.12],
    [/3090 ti/,1.82],[/3090/,1.72],[/3080 ti/,1.62],[/3080/,1.55],[/3070 ti/,1.38],[/3070/,1.28],
    [/3060 ti/,1.18],[/3060/,0.95],[/3050 6gb/,0.58],[/3050/,0.72],
    [/2080 ti/,1.28],[/2080 super/,1.12],[/2080/,1.06],[/2070 super/,1.0],[/2070/,0.92],
    [/2060 super/,0.88],[/2060/,0.78],[/1660 ti/,0.66],[/1660 super/,0.64],[/1660/,0.6],[/1650 super/,0.52],
    [/9070 xt/,2.18],[/9070 gre/,1.72],[/9070/,1.95],[/9060 xt/,1.35],[/9060/,1.18],[/9050/,0.84],
    [/7900 xtx/,2.28],[/7900 xt/,2.05],[/7900 gre/,1.85],[/7800 xt/,1.68],[/7700 xt/,1.38],
    [/7600 xt/,1.08],[/7600/,0.98],
    [/6950 xt/,1.82],[/6900 xt/,1.72],[/6800 xt/,1.58],[/6800/,1.42],[/6750 xt/,1.3],
    [/6700 xt/,1.22],[/6650 xt/,0.95],[/6600 xt/,0.9],[/6600/,0.82],[/6500 xt/,0.48],[/radeon vii/,0.82],
    [/b580/,1.08],[/b570/,0.92],[/a770/,1.0],[/a750/,0.85],
  ];
  const name = (gpu.name || '').toLowerCase();
  const hit = CHIP.find(([re]) => re.test(name));
  // fallback dallo score catalogo (2070S=520): esponente 1.38 decomprime la
  // scala schiacciata in alto (1060 260->0.38, 6700XT 620->1.27, 7800XT 760->1.69)
  let perf = hit ? hit[1] : Math.pow(Math.max(60, Math.min(1000, gpu.score || 300)) / 520, 1.38);
  if (/\boc\b|overclock/.test(name)) perf *= 1.02;               // AIB OC: +2% reale
  if (/gtx 1[06]|gtx 9/.test(name)) perf *= .94;                 // driver/architettura vecchia
  return Math.max(.08, Math.min(3.4, perf));
}
function ramFactor(rams, cpu, channels = 2) {
  if (!rams.length) return .82;
  const gb = rams.reduce((s, r) => s + r.capacity, 0);
  const sticks = rams.reduce((s, r) => s + r.sticks, 0);
  const speed = Math.min(...rams.map((r) => r.speed || 2666));
  const cl = Math.max(...rams.map((r) => r.cl || 16));
  const latencyNs = cl * 2000 / speed;                           // CL16/2666=12ns
  // sensibilita' alla RAM: alta su CPU vecchie/senza cache grande, bassa su X3D
  const sens = cpu && /x3d/i.test(cpu.name || '') ? .5 : 1;
  let f = 1 + Math.log2(Math.max(1600, speed) / 2666) * .045 * sens; // 3200:+1.2%, DDR5-6000:+5.3%
  f *= Math.max(.98, Math.min(1.02, 1 + (12 - latencyNs) * .004 * sens));
  if (sticks < channels) f *= .82 + .06 * sticks;                 // canali RAM non saturati
  else if (sticks > channels) f *= .99;                           // command rate / 2 DIMM per canale
  const ramOc = Math.max(...rams.map((r) => speed / (r.ratedSpeed || r.speed || speed)));
  if (ramOc > 1.12) f *= Math.max(.94, 1 - (ramOc - 1.12) * .12); // OC spinto: errori/ritraining, guadagno non lineare
  if (gb < 8) f *= .82; else if (gb < 12) f *= .88;
  else if (gb < 16) f *= .94; else if (gb >= 32) f *= 1.01;
  return Math.max(.72, Math.min(1.12, f));
}
// Pipeline CPU->GPU: il frame time reale non e' min(cpu,gpu) secco (upgrade
// GPU a CPU-bound = zero guadagno, falso) ne' la somma (troppo pessimista):
// soft-min p=6. Bilanciato: ~89% del minore; uno domina: tende al minore ma
// l'altro continua a contare un po', come nei benchmark reali.
function combineFps(cpuFps, gpuFps) {
  const p = 6;
  return Math.pow(Math.pow(cpuFps, -p) + Math.pow(gpuFps, -p), -1 / p);
}
function estimateFps(o) {
  o = o || {};
  o.resFactor = clampNum(o.resFactor, .1, 16, 1);
  o.cpuThrottle = clampNum(o.cpuThrottle ?? 1, .1, 1, 1);
  o.gpuThrottle = clampNum(o.gpuThrottle ?? 1, .1, 1, 1);
  o.psuFactor = clampNum(o.psuFactor ?? 1, .1, 1, 1);
  o.wearMax = clampNum(o.wearMax, 0, 100, 0);
  o.ramChannels = clampNum(o.ramChannels || 2, 1, 8, 2);
  o.game = o.game || { name:'—', cpuDemand:60, gpuDemand:60, vram:6 };
  o.rams = (o.rams || []).filter(Boolean).map(r=>({...r,capacity:clampNum(r.capacity,0,1024,0),sticks:clampNum(r.sticks,0,16,0),speed:clampNum(r.speed,400,12000,2666),ratedSpeed:clampNum(r.ratedSpeed||r.speed,400,12000,2666),cl:clampNum(r.cl,8,80,16)}));
  if (o && o.missingEssential) {
    // cpu/gpu/mobo/psu/ram rimossi in officina: il PC non si avvia.
    // frame time 0 dichiarato (mai Infinity/NaN in UI), bound sul pezzo mancante.
    return { fps: 0, cpuFps: 0, gpuFps: 0, cpuFt: 0, gpuFt: 0,
      bound: o.missingEssential === 'gpu' ? 'gpu' : 'cpu',
      low1: 0, low01: 0, cap: 0, vramRatio: 0, uncertainty: 0 };
  }
  const prof = gameProfile(o.game);
  const preset = { competitive: [1.1, 1.5], low: [1.07, 1.38], medium: [1.03, 1.18],
    high: [1, 1], ultra: [.96, .76] }[o.preset || 'high'] || [1, 1];
  // DLSS/FSR senza frame generation: guadagno reale GPU-bound per qualita'
  const upscale = { off: 1, quality: 1.42, balanced: 1.62, performance: 1.88,
    ultra: 2.25 }[o.upscale || 'off'] || 1;
  let cpuFps = prof.cpu * cpuPerf(o.cpu) * ramFactor(o.rams, o.cpu, o.ramChannels || 2) * preset[0];
  cpuFps *= Math.pow(o.resFactor, -.04);                         // a 4K la CPU pesa poco meno
  // scaling GPU compresso a bassa risoluzione (overhead driver/CPU): la
  // perf relativa 1440p/4K non si trasferisce intera a 1080p/720p
  const resScale = o.resFactor < 1 ? .8 : o.resFactor < 1.4 ? .88 : 1;
  let gpuFps = prof.gpu * Math.pow(gpuPerf(o.gpu), resScale) * preset[1] * upscale;
  gpuFps /= Math.pow(o.resFactor, .78);                          // pixel + costi fissi: 1440p /1.57, 4K /2.95
  if (o.rt) {
    const arch = /rtx pro|rtx 50/i.test(o.gpu?.name || '') ? 1.35 : /rtx 40|ada generation/i.test(o.gpu?.name || '') ? 1.25
      : /rtx 30|rtx a6000/i.test(o.gpu?.name || '') ? 1.1 : /rtx/i.test(o.gpu?.name || '') ? 1
      : /rx 7|rx 9|r9700|radeon pro w7/i.test(o.gpu?.name || '') ? .9 : .55;
    gpuFps *= Math.min(.85, prof.rt * arch);
    cpuFps *= .93;                                               // BVH/scene RT sulla CPU
  }
  // VRAM insufficiente: calo medio contenuto, stutter forte sui low (sotto).
  // Il fabbisogno catalogo e' allocazione, non minimo: fattore .88, e
  // l'upscaling renderizza a risoluzione minore -> meno VRAM.
  const vramNeed = (o.game.vram || 6) * .88 * Math.pow(o.resFactor, .35)
    * (o.preset === 'ultra' ? 1.1 : 1) / Math.sqrt(upscale);
  const vramRatio = o.gpu ? vramNeed / Math.max(2, o.gpu.vram || 8) : 1;
  if (vramRatio > 1) gpuFps *= Math.max(.78, 1 - (vramRatio - 1) * .22);
  // throttling termico da case/ventole/dissipatore/montaggio (analyze)
  cpuFps *= o.cpuThrottle ?? 1;
  gpuFps *= o.gpuThrottle ?? 1;
  // PSU sotto fabbisogno: non "piu' lento" ma instabile/shutdown sotto
  // transienti -> penalita' dichiarata su media e low, errore in compatibilita'
  const psuFactor = o.psuFactor ?? 1;
  let fps = Math.min(combineFps(cpuFps, gpuFps), prof.cap) * psuFactor;
  // storage molto usurato: streaming texture piu' lento, effetto piccolo sulla media
  const wear = o.wearMax || 0;
  if (wear > 70) fps *= 1 - (wear - 70) * .001;                  // 100% -> -3%
  fps = Math.max(3, fps); // floor basso: a 4K RT ultra 4 vs 7 fps e una differenza vera
  const bound = cpuFps < gpuFps * .92 ? 'cpu' : gpuFps < cpuFps * .92 ? 'gpu' : 'balanced';
  let lowRatio = bound === 'cpu' ? .8 : bound === 'gpu' ? .87 : .84;
  if ((o.cpu?.threads || 8) <= 4) lowRatio -= .06;
  else if ((o.cpu?.threads || 8) <= 6) lowRatio -= .03;
  if (vramRatio > 1) lowRatio -= Math.min(.14, (vramRatio - 1) * .16);
  if ((o.cpuThrottle ?? 1) < .98 || (o.gpuThrottle ?? 1) < .98) lowRatio -= .03;
  if (wear >= 80) lowRatio -= .06; else if (wear >= 55) lowRatio -= .03;
  if (psuFactor < 1) lowRatio -= .05;
  const ramGb = (o.rams || []).reduce((s, r) => s + r.capacity, 0);
  const ramSticks = (o.rams || []).reduce((s, r) => s + r.sticks, 0);
  if (ramSticks === 1) lowRatio -= .04;
  if (ramGb && ramGb < 16) lowRatio -= .04;
  const ramRun = (o.rams || []).length ? Math.min(...o.rams.map((r) => r.speed || 2666)) : 0;
  const ramOc = (o.rams || []).length ? Math.max(...o.rams.map((r) => ramRun / (r.ratedSpeed || r.speed || ramRun))) : 1;
  if (ramOc > 1.08) lowRatio -= Math.min(.07, (ramOc - 1.08) * .18);
  const low1 = fps * Math.max(.55, lowRatio);
  const low01 = fps * Math.max(.42, lowRatio - .15);
  cpuFps = clampNum(cpuFps, 1, 2000, 60); gpuFps = clampNum(gpuFps, 1, 2000, 60); fps = clampNum(fps, 0, 2000, Math.min(cpuFps,gpuFps));
  return sanitizeNumbers({ fps, cpuFps, gpuFps, cpuFt: 1000 / cpuFps, gpuFt: 1000 / gpuFps,
    bound, low1, low01, cap: prof.cap, vramRatio,
    uncertainty: bound === 'balanced' ? .1 : .08 });
}
if (typeof window !== 'undefined') window.__ratioEstimate = estimateFps;

// ---------- motore di analisi ----------
function analyze() {
  validateSelections();
  const cpu = main('cpus'), gpu = main('gpus'), mobo = main('motherboards'),
    psu = main('psus'), kase = main('cases'), cooler = main('coolers');
  const rams = allSelectedRam(), storages = allSelected('storage'), gpus = allSelected('gpus');
  const game = byId('games', $('#gameSelect').value) || (CAT.games || [])[0] || { cpuDemand: 50, gpuDemand: 50, vram: 6, name: '—' };
  const [rw0, rh0] = String($('#resSelect').value || '1920x1080').split('x').map(Number);
  const rw = clampNum(rw0, 320, 15360, 1920), rh = clampNum(rh0, 240, 8640, 1080);
  const resFactor = clampNum((rw * rh) / (1920 * 1080), .1, 16, 1);
  const refresh = clampNum($('#refreshSelect').value, 30, 1000, 144);

  // ---- officina 3D: i pezzi sul tavolo contano davvero nell'analisi ----
  const removedParts = Array.isArray(state.removedParts) ? state.removedParts : [];
  const removedKinds = new Set(removedParts.map((d) => d && d.kind).filter(Boolean));
  const glassOff = !!state.glassOff || removedKinds.has('glass');
  const removedRam = removedParts.filter((d) => d && d.kind === 'ram');
  const ramGBTotal = rams.reduce((s, r) => s + r.capacity, 0);
  const ramSticksTotal = rams.reduce((s, r) => s + r.sticks, 0);
  const ramGbPerStick = ramSticksTotal ? ramGBTotal / ramSticksTotal : 0;
  const ramGB = Math.max(0, ramGBTotal - removedRam.reduce(
    (sum, d) => sum + (Number(d.gb) > 0 ? Number(d.gb) : ramGbPerStick), 0));
  const ramSticks = Math.max(0, ramSticksTotal - removedRam.length);
  const ramSpeed = rams.length ? Math.min(...rams.map((r) => r.speed)) : 0;
  const ramGen = rams[0] ? rams[0].gen : null;

  // ventole rimosse in officina: riduci la qty effettiva del gruppo
  // position+direction (dal primo gruppo che matcha; fallback stessa
  // direction, poi qualsiasi gruppo) prima di TUTTI i calcoli ventole:
  // CFM, conteggio, pressione e rumore escludono la ventola sul tavolo.
  const effFanGroups = (Array.isArray(state.fanGroups)?state.fanGroups:[]).map((g) => ({ ...g, qty: clampNum(g && g.qty, 0, 24, 0) }));
  {
    const byKey = {};
    for (const d of removedParts) {
      if (!d || d.kind !== 'fan') continue;
      const k = (d.position || '') + '|' + (d.direction || '');
      byKey[k] = (byKey[k] || 0) + 1;
    }
    for (const [k, n] of Object.entries(byKey)) {
      const [pos, dir] = k.split('|');
      let left = n;
      const passes = [
        (g) => g.position === pos && g.direction === dir,
        (g) => dir && g.direction === dir,
        () => true,
      ];
      for (const match of passes) {
        for (const g of effFanGroups) {
          if (!left) break;
          if (!match(g) || g.qty <= 0) continue;
          const take = Math.min(g.qty, left);
          g.qty -= take; left -= take;
        }
        if (!left) break;
      }
    }
  }
  // airflow dai gruppi ventole + dissipatore + GPU
  let intakeCfm = 0, exhaustCfm = 0, caseFanCount = 0;
  for (const g of effFanGroups) {
    const f = byId('fans', g.fanId); if (!f) continue;
    const grille = kase && kase.grilles ? kase.grilles[g.position] : false;
    const eff = finiteNum(f.cfm) * g.qty * (grille ? 0.85 : 0.55); // mesh/pannello chiuso strozzano
    if (g.direction === 'intake') intakeCfm += eff; else exhaustCfm += eff;
    caseFanCount += g.qty;
  }
  const coolerRemoved = removedKinds.has('cooler');
  const coolerFans = coolerRemoved ? 0 : (cooler ? cooler.fans : 0);
  const gpuRemoved = removedKinds.has('gpu') || removedKinds.has('gpu2');
  const gpuFans = gpuRemoved ? 0 : gpus.reduce((s, g) => s + finiteNum(g.fans), 0);
  const balance = intakeCfm + exhaustCfm > 0 ? 1 - Math.abs(intakeCfm - exhaustCfm) / (intakeCfm + exhaustCfm) : 0;
  const meshFrac = kase && kase.grilles
    ? Object.values(kase.grilles).filter(Boolean).length / Math.max(1, Object.keys(kase.grilles).length) : .4;
  // pressione statica + rumore stimati da rpm/taglia/CFM catalogo (dichiarati stimati)
  let pressureSum = 0, noisePow = 0, fanDetail = [];
  for (const g of effFanGroups) {
    const f = byId('fans', g.fanId); if (!f || g.qty <= 0) continue;
    const grille = kase && kase.grilles ? kase.grilles[g.position] : false;
    const p = Math.pow((f.rpm || 1500) / 1500, 2) * Math.pow(120 / (f.size || 120), 1.4) * 1.55; // mmH2O stimati
    const dba = 16 + 13 * Math.log2(Math.max(600, f.rpm || 1500) / 600) + (f.size >= 140 ? -2 : 0) - 6; // curva gaming ~75% rpm
    pressureSum += p * g.qty * (grille ? 1 : 0.62);
    noisePow += g.qty * Math.pow(10, dba / 10);
    fanDetail.push({ name: f.name, qty: g.qty, position: g.position, direction: g.direction,
      cfm: f.cfm, rpm: f.rpm, size: f.size, pressure: +p.toFixed(2), dba: Math.round(dba), grille: !!grille });
  }
  const fanPressure = caseFanCount ? pressureSum / caseFanCount : 0;
  const caseNoiseDb = noisePow ? 10 * Math.log10(noisePow) : 0;
  const flow = Math.min(1, (intakeCfm + exhaustCfm) / 260);
  let airflowScore = Math.round(100 * flow * (.45 + .35 * balance + .2 * meshFrac));
  if (!caseFanCount) airflowScore = Math.min(airflowScore, 12);

  // montaggio GPU
  const gap = kase ? (kase.panelGap ?? 30) : 30;
  let mountPenalty = 0, gpuTempDelta = 0;
  if (state.mount === 'vertical') {
    if (gap < 15) { mountPenalty = 14; gpuTempDelta = 11; }
    else if (gap < 30) { mountPenalty = 6; gpuTempDelta = 5; }
    else if (gap < 45) { mountPenalty = 2; gpuTempDelta = 3; }
    airflowScore = Math.max(0, airflowScore - mountPenalty);
  }

  // temperature stimate: carico reale, dissipatore, ventole, case, montaggio
  const cpuRemoved = removedKinds.has('cpu');
  const moboRemoved = removedKinds.has('mobo');
  const psuRemoved = removedKinds.has('psu');
  const storageRemoved = removedKinds.has('storage');
  const missingEssential = cpuRemoved ? 'cpu' : gpuRemoved ? 'gpu'
    : moboRemoved ? 'mobo' : psuRemoved ? 'psu'
    : (removedRam.length && ramSticks <= 0) ? 'ram' : null;
  const installedWatts = (cpu ? finiteNum(cpu.tdp) : 0) + gpus.reduce((s, g) => s + finiteNum(g.tdp), 0) + 90;
  const totalWatts = Math.max(1,(cpu && !cpuRemoved ? finiteNum(cpu.tdp) : 0)
    + (gpuRemoved ? 0 : gpus.reduce((s, g) => s + finiteNum(g.tdp), 0)) + 90);
  const psuWatts = psuRemoved ? 0 : allSelected('psus').reduce((s, p) => s + finiteNum(p.watts), 0);
  const headroom = psuWatts ? Math.round((psuWatts / totalWatts - 1) * 100) : 0;
  // PSU: efficienza -> calore sprecato (in parte nel case) + rumore ventola
  // a carico + instabilita' se sotto fabbisogno (transienti GPU inclusi)
  const psuEff = /titanium/i.test(psu?.efficiency || '') ? .94
    : /platinum/i.test(psu?.efficiency || '') ? .92
    : /gold/i.test(psu?.efficiency || '') ? .90
    : /bronze/i.test(psu?.efficiency || '') ? .85
    : /silver/i.test(psu?.efficiency || '') ? .88 : .82;
  const psuLoad = psuWatts ? totalWatts / psuWatts : 1;
  const psuWasteW = Math.round(totalWatts * (1 / psuEff - 1));
  const psuFactor = psuWatts && headroom < 0 ? .97 : 1; // instabilita', non lentezza: -3% e low peggiori
  const formDelta = kase?.form === 'ITX' ? 4 : kase?.form === 'mATX' ? 2 : (kase?.form === 'E-ATX' || kase?.form === 'EEB' || kase?.form === 'CEB') ? -1 : 0;
  const fanlessDelta = caseFanCount === 0 ? 8 : caseFanCount === 1 ? 4 : 0;
  const caseHeat = (totalWatts / 450) * (1 - airflowScore / 130) + psuWasteW / 900;
  // CPU: watt gaming reali (non TDP pieno), capacita' dissipatore effettiva
  // ~62% del rating marketing, hotspot X3D/Intel K, volume case, ventole
  const coolerCap = coolerRemoved ? 18 : (cooler ? (cooler.tdpRating || 150) : 95) * .62;
  const cpuGamingW = cpu ? Math.min(190, cpu.tdp * (/x3d/i.test(cpu.name) ? .72 : (cpu.cores || 4) >= 12 ? .8 : .85)) : 60;
  const cpuLoad = cpuGamingW / Math.max(18, coolerCap);
  let cpuTemp = 34 + cpuLoad * 46 + caseHeat * 7 + formDelta + fanlessDelta
    + (cpu && /x3d/i.test(cpu.name) ? 9 : cpu && /core i[79]-\d+K/i.test(cpu.name) ? 4 : 0)
    - (!coolerRemoved && cooler && cooler.type === 'aio' ? 5 : 0)
    - Math.min(3, coolerFans) - (glassOff ? 2 : 0);
  // GPU: salto termico ~sqrt(watt), dissipatore da ventole+slot, montaggio
  const gpuCooler = .75 + (gpu?.fans || 2) * .12 + (gpu?.slots || 2) * .05;
  let gpuTemp = 42 + (gpu ? 24 * Math.sqrt(gpu.tdp / 215) / gpuCooler : 14)
    + caseHeat * 6 + gpuTempDelta + formDelta + fanlessDelta - (glassOff ? 2 : 0);
  cpuTemp = Math.round(Math.max(38, Math.min(102, cpuTemp)));
  gpuTemp = Math.round(Math.max(40, Math.min(96, gpuTemp)));
  if (coolerRemoved && cpu && !cpuRemoved) cpuTemp = Math.max(cpuTemp, 100);
  if (missingEssential) { cpuTemp = 30; gpuTemp = 30; } // spento: temperatura ambiente
  let cpuThrottle = cpuTemp <= 90 ? 1 : Math.max(.84, 1 - (cpuTemp - 90) * .014);
  if (coolerRemoved && !missingEssential) cpuThrottle = Math.min(cpuThrottle, .55);
  const gpuThrottle = gpuTemp <= 83 ? 1 : Math.max(.85, 1 - (gpuTemp - 83) * .012);
  // rumore TOTALE stimato: case + GPU + dissipatore + PSU, somma logaritmica.
  // GPU/dissipatore salgono con temperatura e carico: piu' caldo = piu' rumoroso.
  const gpuNoiseDb = gpuRemoved || !gpu ? 0
    : 28 + 6 * Math.log2(Math.max(60, gpu.tdp) / 115) - ((gpu.fans || 2) - 2) * 1.5
      + Math.max(0, gpuTemp - 70) * .35 + (state.mount === 'vertical' && gap < 30 ? 3 : 0);
  const coolerNoiseDb = coolerRemoved || !cooler ? 0
    : cooler.type === 'aio' ? 29 + cpuLoad * 7
    : 27 + cpuLoad * 9 - Math.min(2, coolerFans - 1);
  const psuNoiseDb = psuRemoved ? 0 : psuLoad < .45 ? 18 : Math.min(38, 22 + (psuLoad - .45) * 32);
  const noiseParts = { case: Math.round(caseNoiseDb), gpu: Math.round(gpuNoiseDb),
    cooler: Math.round(coolerNoiseDb), psu: Math.round(psuNoiseDb) };
  const noiseDb = missingEssential ? 0 : Math.round(10 * Math.log10(
    [caseNoiseDb, gpuNoiseDb, coolerNoiseDb, psuNoiseDb]
      .reduce((sum, d) => sum + (d ? Math.pow(10, d / 10) : 0), 0)) + (glassOff ? 2 : 0));

  // RAM parziale sul tavolo: riduci i kit dall'ultimo, conservando
  // velocita/CL dei kit rimasti (togliere un banco non deve alzare gli FPS)
  let effRams = rams;
  if (removedRam.length && ramSticks > 0 && rams.length) {
    effRams = rams.map((r) => ({ ...r }));
    let left = removedRam.length;
    for (let i = effRams.length - 1; i >= 0 && left > 0; i--) {
      const kit = effRams[i];
      const take = Math.min(kit.sticks, left);
      kit.capacity = Math.max(0, kit.capacity - take * (kit.capacity / Math.max(1, kit.sticks)));
      kit.sticks -= take; left -= take;
    }
    effRams = effRams.filter((r) => r.sticks > 0);
    if (!effRams.length) effRams = rams;
  }
  const wearMax = storageRemoved ? 0
    : storages.reduce((s, d) => Math.max(s, state.wear[d.id] || 0), 0);
  const est = estimateFps({ cpu, gpu, rams: effRams, game, resFactor, cpuThrottle, gpuThrottle,
    missingEssential, wearMax, psuFactor,
    ramChannels: mobo?.ramChannels || 2,
    preset: ($('#presetSelect') || {}).value || 'high',
    upscale: ($('#upscaleSelect') || {}).value || 'off',
    rt: !!($('#rtSelect') && $('#rtSelect').value === 'on') });
  const { cpuFt, gpuFt, fps, bound, uncertainty, low1, low01 } = est;
  const vramUse = Math.min(100, Math.round(est.vramRatio * 100));
  const bandwidth = ramSpeed ? Math.round(ramSpeed * 8 * Math.min(mobo?.ramChannels || 2, Math.max(1, ramSticks)) / 100) / 10 : 0;
  // RAM: tutti i kit girano alla frequenza effettiva del piu' lento.
  // Oltre il rated XMP/EXPO servono tensione/timing: salgono temperatura e
  // rischio instabilita' (errori, crash, 1% low peggiori nel modello).
  const ramOcRatio = rams.length ? Math.max(...rams.map((r) => ramSpeed / (r.ratedSpeed || r.speed || ramSpeed))) : 1;
  const ramBaseV = { DDR2: 1.8, DDR3: 1.5, DDR4: 1.2, DDR5: 1.1 }[ramGen] || 1.2;
  const ramXmpV = { DDR2: 2.1, DDR3: 1.65, DDR4: 1.35, DDR5: 1.35 }[ramGen] || 1.35;
  const ramVoltage = rams.length ? +(Math.min(ramXmpV + .25,
    (rams.some((r) => r.xmp) ? ramXmpV : ramBaseV) + Math.max(0, ramOcRatio - 1) * .45)).toFixed(2) : 0;
  const ramTemp = rams.length ? Math.round(Math.max(32, Math.min(78,
    36 + caseHeat * 5 + Math.max(0, ramSpeed / jedecSpeed(ramGen) - 1) * 13
    + Math.max(0, ramOcRatio - 1) * 34 + Math.max(0, ramSticks - 2) * 1.6
    + fanlessDelta * .7 - (glassOff ? 2 : 0)))) : 0;
  const ramStability = rams.length ? Math.round(Math.max(5, Math.min(100,
    100 - Math.max(0, ramOcRatio - 1) * 190 - Math.max(0, ramTemp - 58) * 1.4
    - (ramSticks >= 4 && ramOcRatio > 1 ? 8 : 0)
    - (new Set(rams.map((r) => r.ratedSpeed)).size > 1 && ramOcRatio > 1 ? 5 : 0)))) : 0;

  // compatibilità
  const errors = [], warns = [];
  if (cpu && mobo && cpu.socket !== mobo.socket) errors.push(`socket CPU ${cpu.socket} ≠ scheda madre ${mobo.socket}`);
  if (mobo && ramGen && mobo.ramGen !== ramGen) errors.push(`RAM ${ramGen} ≠ scheda madre ${mobo.ramGen}`);
  if (mobo && ramSticks > mobo.ramSlots) errors.push(`${ramSticks} banchi RAM > ${mobo.ramSlots} slot`);
  const moboRamKinds = String((mobo && mobo.ramKind) || 'UDIMM').split('/');
  const badRamKind = mobo && rams.find((r) => !moboRamKinds.includes(r.ramKind || 'UDIMM'));
  if (badRamKind) errors.push(`RAM ${badRamKind.ramKind || 'UDIMM'} ≠ scheda madre ${mobo.ramKind || 'UDIMM'}`);
  // CEB (305x267, fori ATX) entra nei case E-ATX; EEB (305x330) vuole case SSI-EEB
  const formRank = { ITX: 1, mATX: 2, ATX: 3, CEB: 4, 'E-ATX': 5, EEB: 6 };
  if (mobo && kase && formRank[mobo.form] > formRank[kase.form]) errors.push(`${mobo.form} non entra in case ${kase.form}`);
  gpus.forEach((g, i) => { if (kase && g.length > kase.maxGpu) errors.push(`GPU${i ? ' ' + (i + 1) : ''} ${g.length}mm > case max ${kase.maxGpu}mm`); });
  if (cooler && kase && cooler.type === 'air' && cooler.height > kase.maxCooler) errors.push(`dissipatore ${cooler.height}mm > case max ${kase.maxCooler}mm`);
  if (psuWatts && psuWatts < totalWatts) errors.push(`alimentatore ${psuWatts}W < fabbisogno ~${totalWatts}W`);
  if (state.mount === 'vertical' && kase && !kase.verticalGpu) warns.push('il case non dichiara supporto verticale nativo: serve riser + staffa');
  if (state.mount === 'vertical' && gap < 15) errors.push(`GPU verticale a ~${gap}mm dal pannello: ventole soffocate`);
  else if (state.mount === 'vertical' && gap < 30) warns.push(`GPU verticale a ~${gap}mm dal pannello: temperature più alte`);
  if (psuWatts && headroom >= 0 && headroom < 25) warns.push(`margine alimentatore basso (${headroom}%)`);
  if (ramGB && ramGB < 16) warns.push(`${ramGB}GB RAM: sotto i 16GB consigliati`);
  if (rams.length > 1 && new Set(rams.map((r) => r.speed)).size > 1)
    warns.push(`kit RAM a frequenze diverse: tutti girano a ${ramSpeed} MT/s (il kit più lento)`);
  rams.forEach((r, i) => {
    if (r.setSpeed > r.ratedSpeed && ramSpeed > r.ratedSpeed) warns.push(`RAM kit ${i + 1}: overclock ${ramSpeed}/${r.ratedSpeed} MT/s oltre XMP · ~${ramVoltage}V · ~${ramTemp}°C · stabilità stimata ${ramStability}/100`);
    if (!r.xmp && r.setSpeed > r.speed) warns.push(`RAM kit ${i + 1}: XMP spento, limitata a ${r.speed} MT/s JEDEC`);
  });
  if (ramStability && ramStability < 70) warns.push(`RAM instabile stimata (${ramStability}/100): testa MemTest86, valuta tensione/timing o scendi di frequenza`);
  else if (ramTemp >= 60) warns.push(`RAM ~${ramTemp}°C: sopra i 60°C l'overclock RAM perde stabilità`);
  if (vramUse > 112) warns.push('VRAM satura a questa risoluzione/dettagli');
  if (wearMax >= 80) warns.push(`archiviazione usurata al ${wearMax}%: velocità effettiva e 1% low ne risentono`);
  if (cpuTemp > 90) warns.push(`CPU ~${cpuTemp}°C: throttling termico, FPS ridotti`);
  if (gpuTemp > 83) warns.push(`GPU ~${gpuTemp}°C: throttling termico, FPS ridotti`);
  if (fps > refresh * 1.15) warns.push(`fps sopra il refresh ${refresh}Hz: valuta un cap per il frame pacing`);
  // officina: errori chiari, il PC non si avvia senza pezzi essenziali
  if (cpuRemoved) errors.push('CPU rimossa: il PC non si avvia');
  if (gpuRemoved) errors.push('scheda video rimossa: il PC non si avvia');
  if (moboRemoved) errors.push('scheda madre rimossa: il PC non si avvia');
  if (psuRemoved) errors.push('alimentatore rimosso: il PC non si avvia');
  if (removedRam.length && ramSticks <= 0) errors.push('RAM rimossa: il PC non si avvia');
  else if (removedRam.length) warns.push(`RAM rimossa in parte: restano ${ramGB}GB su ${ramSticks} banchi`);
  if (coolerRemoved && !missingEssential) warns.push('dissipatore rimosso: CPU in throttling termico / protezione termica, FPS ridotti forte');
  if (storageRemoved) warns.push('archiviazione rimossa: nessun disco di avvio sul tappetino dell’officina');
  if (glassOff) warns.push('vetro tolto: case aperto, più aria ma più polvere e rumore');

  // ---- punteggi con senso: fattori reali, spiegati uno per uno ----
  const requiredCfm = Math.round(1.77 * installedWatts / 10); // build installata: stabile anche a pezzi rimossi // CFM per ΔT interno ~10°C
  const throughput = Math.min(intakeCfm, exhaustCfm) + 0.3 * Math.abs(intakeCfm - exhaustCfm);
  // portata totale conta: togliere una ventola intake abbassa lo score anche
  // se il bilanciamento intake/exhaust migliora sulla carta
  const totalFlowFactor = Math.min(1, (intakeCfm + exhaustCfm) / Math.max(60, requiredCfm * 3));
  const flowScore = Math.round(100 * Math.min(1, throughput / Math.max(30, requiredCfm)) * totalFlowFactor);
  const balanceScore = Math.round(balance * 100);
  const meshScore = Math.round(meshFrac * 100);
  const pressureScore = Math.round(100 * Math.min(1, fanPressure / 2.2));
  const thermalScore = Math.round(Math.max(0, Math.min(100,
    100 - Math.max(0, cpuTemp - 72) * 2.2 - Math.max(0, gpuTemp - 70) * 2.6)));
  const noiseScore = noiseDb ? Math.round(Math.max(0, Math.min(100, (55 - noiseDb) / 23 * 100))) : 60; // 32dBA=100, 55dBA=0
  airflowScore = caseFanCount ? Math.round(
    flowScore * .38 + balanceScore * .2 + meshScore * .14 + pressureScore * .13 + thermalScore * .15
    - mountPenalty) : Math.min(airflowScore, 12);
  airflowScore = Math.max(0, Math.min(100, airflowScore + (glassOff ? 4 : 0)));
  const psuScore = psuWatts ? Math.round(Math.max(0, Math.min(100,
    (headroom < 0 ? 5 : headroom < 15 ? 40 + headroom : headroom < 25 ? 62 + headroom
      : headroom <= 80 ? 96 : 90) + (psuEff - .85) * 60))) : 30;
  const ramScore = Math.round(Math.max(0, Math.min(100,
    (ramGB >= 32 ? 42 : ramGB >= 16 ? 36 : ramGB >= 8 ? 20 : 8)
    + (ramSticks >= 2 ? 26 : 6) + Math.min(32, (ramSpeed / 6400) * 32) - Math.max(0, 85 - ramStability) * .25)));
  const balanceBuild = est.cpuFps && est.gpuFps
    ? Math.round(Math.max(35, Math.min(100, 100 - Math.abs(Math.log2(est.cpuFps / est.gpuFps)) * 30))) : 60;
  const compatScore = errors.length ? Math.max(0, 45 - errors.length * 18) : Math.max(55, 100 - warns.length * 7);
  const storageBase = storages.length
    ? Math.max(...storages.map((d) => d.type === 'nvme' ? 92 : d.type === 'sata-ssd' ? 78 : 45)) : 40;
  const storageScore = Math.round(Math.max(5, storageBase - wearMax * 0.5));
  let buildScore = Math.round(compatScore * .22 + thermalScore * .17 + airflowScore * .15
    + psuScore * .11 + ramScore * .09 + balanceBuild * .12 + storageScore * .06 + noiseScore * .08);
  if (errors.length) buildScore = Math.min(buildScore, 49);
  const pressureType = intakeCfm > exhaustCfm * 1.12 ? 'positiva (meno polvere)'
    : exhaustCfm > intakeCfm * 1.12 ? 'negativa (più polvere)' : 'neutra';
  const scoreFactors = [
    { label: 'portata aria', score: flowScore, value: `${Math.round(throughput)} / ${requiredCfm} CFM richiesti`,
      note: `servono ~${requiredCfm} CFM effettivi per smaltire ${installedWatts}W con ΔT ~10°C` },
    { label: 'bilanciamento intake/exhaust', score: balanceScore, value: `${intakeCfm} / ${exhaustCfm} CFM · pressione ${pressureType}`,
      note: 'intake leggermente superiore = pressione positiva, meno polvere' },
    { label: 'mesh / restrizioni case', score: meshScore, value: `${Math.round(meshFrac * 100)}% pannelli mesh`,
      note: glassOff ? 'vetro tolto: case aperto, airflow +4 (più polvere/rumore)'
        : 'pannello chiuso strozza le ventole: CFM effettivi ridotti nel calcolo' },
    { label: 'pressione statica ventole (stimata)', score: pressureScore, value: fanPressure ? fanPressure.toFixed(2) + ' mmH₂O medi' : '—',
      note: 'da rpm e taglia catalogo: conta su mesh, filtri e radiatori' },
    { label: 'temperature / throttling', score: thermalScore, value: `CPU ~${cpuTemp}°C · GPU ~${gpuTemp}°C`,
      note: cpuThrottle < 1 || gpuThrottle < 1 ? 'throttling attivo: FPS ridotti nel modello' : 'nessun throttling stimato' },
    { label: 'rumore stimato totale', score: noiseScore, value: noiseDb ? '~' + noiseDb + ' dBA' + (glassOff ? ' (vetro tolto)' : '') : '—',
      note: `case ~${noiseParts.case} · GPU ~${noiseParts.gpu} · dissipatore ~${noiseParts.cooler} · PSU ~${noiseParts.psu} dBA, somma logaritmica` },
    { label: 'alimentatore', score: psuScore, value: `${psuWatts}W · margine ${headroom}% · carico ${Math.round(psuLoad * 100)}%`,
      note: `efficienza ~${Math.round(psuEff * 100)}%: ~${psuWasteW}W sprecati in calore; margine sano 25–80% (transienti GPU)` },
    { label: 'archiviazione', score: storageScore, value: storages.length ? `${storages.map((d) => d.type).join('+')} · usura max ${wearMax}%` : '—',
      note: wearMax >= 55 ? 'usura alta: 1% low e streaming texture ne risentono nel modello' : 'usura sotto controllo' },
    { label: 'RAM', score: ramScore, value: `${ramGB}GB · ${ramSticks} banchi · ${ramSpeed} MT/s · ~${ramTemp}°C · stabilità ${ramStability}/100`,
      note: ramOcRatio > 1.001 ? `overclock oltre XMP (+${Math.round((ramOcRatio-1)*100)}%, ~${ramVoltage}V): temperatura e instabilità entrano in FPS/1% low` : 'tutti i kit girano alla frequenza del più lento; dual channel e velocità contano su 1% low' },
    { label: 'equilibrio CPU/GPU', score: balanceBuild, value: `${est.bound} · CPU ${Math.round(est.cpuFps)} / GPU ${Math.round(est.gpuFps)} fps potenziali`,
      note: 'rapporto reale in questo gioco/risoluzione: lontano da 1 = soldi sprecati da un lato' },
    { label: 'compatibilità', score: compatScore, value: errors.length ? errors.length + ' errori' : 'ok',
      note: warns.length ? warns.length + ' avvisi da leggere sopra' : 'nessun avviso' },
  ];

  return sanitizeNumbers({
    cpu, gpu, mobo, psu, kase, cooler, rams, storages, game, refresh,
    buildScore, scoreFactors, requiredCfm, throughput: Math.round(throughput),
    fanPressure: +fanPressure.toFixed(2), noiseDb, noiseParts, psuEff, psuLoad: +psuLoad.toFixed(2), psuWasteW, pressureType, fanDetail,
    thermalScore, noiseScore,
    ramGB, ramSticks, ramSpeed, ramTemp, ramVoltage, ramStability, ramOcRatio: +ramOcRatio.toFixed(3), intakeCfm: Math.round(intakeCfm), exhaustCfm: Math.round(exhaustCfm),
    caseFanCount, coolerFans, gpuFans, airflowScore, gap, gpuTempDelta,
    cpuFt, gpuFt, fps, bound, uncertainty, low1, low01,
    totalWatts, psuWatts, headroom, gpuTemp, cpuTemp, vramUse, bandwidth, wearMax,
    errors, warns, cpuThrottle, gpuThrottle, est,
    workshop: { on: !!state.workshopOn, glassOff, removed: removedParts, missingEssential },
  });
}

function update(skip3d) { if (!skip3d) sync3dSoon();
  const a = analyze();
  const ramTotalEl = document.querySelector('.picker[data-cat="ram"] .ram-total');
  if (ramTotalEl) ramTotalEl.textContent = `RAM · ${a.ramGB}GB · ${a.ramSticks} banchi · ${a.ramSpeed} MT/s`;
  const incompatible = a.errors.length > 0;
  document.body.classList.toggle('build-incompatible', incompatible);
  const calcNote = document.querySelector('.calc-note');
  if (calcNote) calcNote.textContent = t('liveNote');
  const fpsEl = $('#fpsValue');
  const prevFps = parseFloat(fpsEl.dataset.fxValue || '0') || 0;
  const ring = document.querySelector('.gauge-ring');
  if (incompatible) {
    fpsEl.dataset.fxValue = '0'; fpsEl.textContent = '—';
    if (ring) ring.style.background = 'conic-gradient(rgba(255,90,90,.85) 0 100%,rgba(255,255,255,.07) 100%)';
  } else animateText(fpsEl, a.fps, (v) => {
    if (ring) {
      const pct = Math.max(2, Math.min(100, v / Math.max(1, a.refresh) * 100));
      ring.style.background = `conic-gradient(var(--accent,#b6f09c) 0 ${pct}%,rgba(255,255,255,.07) ${pct}% 100%)`;
    }
    return String(Math.round(v));
  });
  if (!incompatible && !FX_REDUCED && Math.abs(prevFps - a.fps) >= 1) {
    fpsEl.classList.remove('fx-tick'); void fpsEl.offsetWidth; fpsEl.classList.add('fx-tick');
  }
  $('#fpsInterval').textContent = incompatible ? t('incompatibleVerdict') :
    `${t('interval')} ${Math.round(a.fps * (1 - a.uncertainty))}–${Math.round(a.fps * (1 + a.uncertainty))} fps · ${a.game.name}`;
  $('#fpsConfidence').textContent = incompatible ? a.errors[0] :
    `${t('confidence')} ${a.bound === 'balanced' ? '±9%' : '±7%'}`;
  if (incompatible) {
    $('#cpuMs').textContent = '—'; $('#gpuMs').textContent = '—';
    $('#cpuMs').dataset.fxValue = '0'; $('#gpuMs').dataset.fxValue = '0';
  } else {
    animateText($('#cpuMs'), a.cpuFt, (v) => v.toFixed(2) + ' ms');
    animateText($('#gpuMs'), a.gpuFt, (v) => v.toFixed(2) + ' ms');
  }
  const maxMs = Math.max(a.cpuFt, a.gpuFt, 1);
  requestAnimationFrame(() => {
    $('#cpuBar').style.width = incompatible ? '0%' : (a.cpuFt / maxMs * 100) + '%';
    $('#gpuBar').style.width = incompatible ? '0%' : (a.gpuFt / maxMs * 100) + '%';
  });
  const cpuRow = $('#cpuBar').closest('.ms-row'), gpuRow = $('#gpuBar').closest('.ms-row');
  if (cpuRow) cpuRow.classList.toggle('is-bound', !incompatible && a.bound === 'cpu');
  if (gpuRow) gpuRow.classList.toggle('is-bound', !incompatible && a.bound === 'gpu');
  const pct = Math.round(Math.abs(a.cpuFt - a.gpuFt) / maxMs * 100);
  $('#bottleneckLine').textContent = incompatible ? t('incompatible') :
    `${t('bottleneck')}: ${a.bound === 'cpu' ? t('cpuBound') : a.bound === 'gpu' ? t('gpuBound') : t('balanced')}${a.bound !== 'balanced' ? ' (' + pct + '%)' : ''}`;
  $('#verdictText').textContent = incompatible ? t('incompatibleVerdict') + ' · ' + a.errors.join(' · ') :
    a.bound === 'cpu' ? t('verdictCpu') : a.bound === 'gpu' ? t('verdictGpu') : t('verdictGood');
  if (incompatible) {
    $('#low1').textContent = '—'; $('#low01').textContent = '—';
    $('#low1').dataset.fxValue = '0'; $('#low01').dataset.fxValue = '0';
  } else {
    animateText($('#low1'), a.low1, (v) => Math.round(v) + ' fps');
    animateText($('#low01'), a.low01, (v) => Math.round(v) + ' fps');
  }
  waveSetAnalysis(a);
  const hlB = $('#heroLiveBound');
  if (hlB) {
    hlB.textContent = incompatible ? t('incompatible') :
      a.bound === 'balanced' ? t('balanced') : t('bottleneck') + ' ' + a.bound.toUpperCase();
    $('#heroLiveGame').textContent = incompatible ? a.errors[0] : a.game.name + ' · mentre compili';
    $('#heroLiveCpu').textContent = incompatible ? '—' : '~' + a.cpuFt.toFixed(1) + ' ms';
    $('#heroLiveGpu').textContent = incompatible ? '—' : '~' + a.gpuFt.toFixed(1) + ' ms';
    const fluid = Math.max(0, Math.min(100, Math.round(100 * (a.low1 / Math.max(1, a.fps)) * Math.min(1, a.fps / 144))));
    $('#heroLiveFluid').textContent = incompatible ? '—' : fluid + '/100';
  }

  const gauge = document.querySelector('.gauge-card');
  if (gauge && !gauge.dataset.bound) {
    gauge.dataset.bound = '1'; gauge.style.cursor = 'pointer';
    gauge.title = 'tocca per il dettaglio fps';
    gauge.addEventListener('click', () => {
      const cur = analyze();
      toast(`${Math.round(cur.fps)} fps stimati · intervallo ${Math.round(cur.fps * (1 - cur.uncertainty))}–${Math.round(cur.fps * (1 + cur.uncertainty))} · 1% low ${Math.round(cur.low1)} · ${t('bottleneck')}: ${cur.bound}`);
    });
  }
  const box = $('#compatBox');
  const compatSig = a.errors.join('|') + '#' + a.warns.join('|');
  const compatChanged = box.dataset.sig !== undefined && box.dataset.sig !== compatSig;
  box.dataset.sig = compatSig;
  box.className = 'compat ' + (a.errors.length ? 'bad' : a.warns.length ? 'warn' : 'ok');
  if (compatChanged && !FX_REDUCED) {
    box.classList.remove('compat-pop'); void box.offsetWidth; box.classList.add('compat-pop');
  }
  box.innerHTML = `<b>${t('compatibility')}: ${a.errors.length ? t('incompatible') : t('compatible')}</b>` +
    (a.errors.length || a.warns.length
      ? `<ul>${[...a.errors, ...a.warns].map((s) => `<li>${s}</li>`).join('')}</ul>` : '');

  const diag = [
    [t('vramPressure'), a.vramUse + '%'],
    [t('ramBandwidth'), a.bandwidth + ' GB/s'],
    [t('pcieLink'), a.mobo ? 'PCIe ' + a.mobo.pcie : '—'],
    [t('mainThread'), Math.min(100, Math.round(a.cpuFt / Math.max(a.cpuFt, a.gpuFt) * 100)) + '%'],
    [t('framePacing'), a.fps > a.refresh ? `${a.refresh}Hz cap consigliato` : 'ok'],
    [t('powerHeadroom'), a.headroom + '%'],
    [t('airflowScore'), a.airflowScore + '/100'],
    [t('gpuTemp'), '~' + a.gpuTemp + '°C'],
    [t('cpuTemp'), '~' + a.cpuTemp + '°C'],
    ['intake / exhaust', `${a.intakeCfm} / ${a.exhaustCfm} CFM`],
    ['fan case/cooler/GPU', `${a.caseFanCount} / ${a.coolerFans} / ${a.gpuFans}`],
    ['RAM', `${a.ramGB}GB · ${a.ramSticks} banchi · ${a.ramSpeed} MT/s`],
    ['punteggio build', a.buildScore + '/100'],
    ['CFM richiesti (ΔT 10°C)', a.requiredCfm + ' CFM'],
    ['pressione statica stimata', a.fanPressure ? a.fanPressure + ' mmH₂O' : '—'],
    ['rumore totale stimato', a.noiseDb ? '~' + a.noiseDb + ' dBA' : '—'],
    ['pressione interna', a.pressureType],
  ];
  $('#diagGrid').innerHTML = diag.map(([k, v]) => `<div class="diag"><span>${k}</span><b>${v}</b></div>`).join('');
  const sp = document.getElementById('scorePanel');
  if (sp) {
    const bar = (v) => `<span class="score-bar"><i style="width:${Math.max(2, Math.min(100, v))}%"></i></span>`;
    sp.innerHTML = `<div class="score-head"><div><span>punteggio build</span><b>${a.buildScore}<small>/100</small></b></div>
      <div><span>punteggio airflow</span><b>${a.airflowScore}<small>/100</small></b></div>
      <div><span>rumore stimato</span><b>${a.noiseDb ? '~' + a.noiseDb : '—'}<small> dBA</small></b></div></div>
      <ul class="score-factors">${a.scoreFactors.map((f) => `<li><div class="score-row"><span>${f.label}</span>${bar(f.score)}<b>${f.score}</b></div>
        <p>${f.value} — ${f.note}</p></li>`).join('')}</ul>
      <p class="muted">punteggi calcolati dai dati reali scelti: CFM e rpm ventole, mesh del case, TDP e temperature stimate, bilanciamento intake/exhaust. pressione e rumore sono stimati da rpm/taglia, non misurati.</p>`;
  }
  $('#airflowSummary').textContent =
    ` · intake ${a.intakeCfm} CFM · exhaust ${a.exhaustCfm} CFM · ${t('airflowScore')} ${a.airflowScore}/100`;
  // 3D montato: MAI canvas fallback sopra; sync solo se non skip3d
  // (officina: il 3D ha gia lo stato giusto, risincronizzare lo resetterebbe)
  if (!pc3dMounted) {
    if (state.mode === 'advanced' && (state.pro || !demoExpired())) drawViewer(a);
  } else if (!skip3d) sync3dSoon();
  syncWorkshopUi();
  return a;
}

// ---------- export / condivisione ----------
function profileText(a) {
  const lines = [
    translatePhrase('ratio. — profilo'), '',
    ...CATS.map(([cat, k]) => `${t(k)}: ${allSelected(cat).map((x) => x.name).join(' + ') || '—'}`),
    `${t('game')}: ${a.game.name}`,
    `${t('gpuMount')}: ${t(state.mount === 'vertical' ? 'mountVertical' : 'mountHorizontal')}`,
    '', a.errors.length ? `${t('estimatedFps')}: — (${t('incompatibleVerdict')})`
      : `${t('estimatedFps')}: ${Math.round(a.fps)} (${Math.round(a.fps * (1 - a.uncertainty))}–${Math.round(a.fps * (1 + a.uncertainty))})`,
    a.errors.length ? `${t('frameTimeCpu')}: — · ${t('frameTimeGpu')}: —`
      : `${t('frameTimeCpu')}: ${a.cpuFt.toFixed(2)} ms · ${t('frameTimeGpu')}: ${a.gpuFt.toFixed(2)} ms`,
    `${t('bottleneck')}: ${a.errors.length ? t('incompatible') : a.bound}`,
    `${t('compatibility')}: ${a.errors.length ? t('incompatible') : t('compatible')}`,
    ...a.errors.map((e) => '  ✗ ' + translatePhrase(e)), ...a.warns.map((w) => '  ! ' + translatePhrase(w)),
    '', 'ratiopc.it',
  ];
  return lines.join('\n');
}
async function saveFile(name, blob, noticeEl, note) {
  if (!blob) { notice(noticeEl, t('errorGeneric'), 'bad'); return false; }
  try {
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name });
      notice(noticeEl, `${t('saved')} · ${name}`);
      return true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') { toast(translatePhrase('condivisione annullata')); return false; }
    // share non riuscito: si continua col download classico
  }
  let url = null;
  try {
    url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    notice(noticeEl, `${t('saved')} · ${name}${note ? ' · ' + note : ''}`);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    let embedded = false;
    try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
    if (embedded) {
      // in anteprima iframe il download può essere bloccato senza dirlo:
      // link manuale di riserva, dichiarato
      openModal({
        title: name,
        bodyHtml: '<p>download avviato. se in questa anteprima non è partito, usa il pulsante qui sotto.</p>',
        actions: [
          { label: 'ok, è partito' },
          { label: 'scarica ' + name, accent: true, href: url, download: name, target: '_blank' },
        ],
      });
    }
    return true;
  } catch (e) {
    // download automatico bloccato (iframe/anteprima): link manuale in modale
    try {
      const href = url || URL.createObjectURL(blob);
      openModal({
        title: name,
        bodyHtml: '<p>il download automatico è bloccato in questa anteprima: usa il pulsante qui sotto.</p>',
        actions: [
          { label: 'chiudi' },
          { label: 'scarica ' + name, accent: true, href, download: name, target: '_blank' },
        ],
      });
      if (noticeEl) noticeEl.textContent = name;
      return true;
    } catch (e2) {
      notice(noticeEl, t('errorGeneric'), 'bad');
      return false;
    }
  }
}
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    throw new Error('clipboard non disponibile');
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e2) { return false; }
  }
}
function cardPng(a) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 630;
  const x = c.getContext('2d');
  if (!x) return Promise.resolve(null); // canvas non disponibile: saveFile avvisa
  x.fillStyle = '#07090c'; x.fillRect(0, 0, 1200, 630);
  x.fillStyle = '#b6f09c'; x.font = 'bold 64px sans-serif'; x.fillText('ratio.', 60, 110);
  x.fillStyle = '#f2f5f7'; x.font = '40px sans-serif';
  x.fillText(`${a.cpu ? a.cpu.name : ''}`, 60, 210);
  x.fillText(`${a.gpu ? a.gpu.name : ''}`, 60, 270);
  x.fillStyle = '#22d3ee'; x.font = 'bold 150px sans-serif';
  x.fillText(a.errors && a.errors.length ? '— fps' : Math.round(a.fps) + ' fps', 60, 460);
  x.fillStyle = '#9aa7b4'; x.font = '34px sans-serif';
  x.fillText(`${a.game.name} · ${t('bottleneck')}: ${a.errors && a.errors.length ? t('incompatible') : a.bound} · ratiopc.it`, 60, 550);
  return new Promise((res) => {
    try {
      c.toBlob((b) => {
        if (b) return res(b);
        try {
          const bin = atob(c.toDataURL('image/png').split(',')[1]);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          res(new Blob([bytes], { type: 'image/png' }));
        } catch (e) { res(null); }
      }, 'image/png');
    } catch (e) { res(null); }
  });
}



// ---------- officina 3D (advanced + Pro): stato da pc3d.js ----------
// Contratto: setWorkshop(on)/toggleGlass()/resetWorkshop()/getWorkshopState()
// -> {on, glassOff, removed:[detail]}; mount options.onWorkshopChange(state,msg).
function workshopSig() {
  return JSON.stringify([!!state.workshopOn, !!state.glassOff,
    (state.removedParts || []).map((d) => (d && d.id) || (d && d.kind) || '')]);
}
function applyWorkshopState(ws) {
  if (!ws || typeof ws !== 'object') return false;
  const before = workshopSig();
  if (typeof ws.on === 'boolean') state.workshopOn = ws.on;
  if (typeof ws.glassOff === 'boolean') state.glassOff = ws.glassOff;
  if (Array.isArray(ws.removed)) state.removedParts = ws.removed.filter(Boolean);
  if (!state.workshopOn) {
    // il vetro si toglie anche fuori officina: resta tolto, gli altri pezzi no
    state.removedParts = state.glassOff
      ? state.removedParts.filter((d) => d && d.kind === 'glass') : [];
  }
  syncWorkshopUi();
  return workshopSig() !== before;
}

function syncPaywallUi() {
  const free = !state.pro;
  if (free) { state.airflow = false; state.exploded = 0; }
  const airflow = document.getElementById('airflowBtn');
  if (airflow) {
    airflow.disabled = free;
    airflow.classList.toggle('pro-locked', free);
    airflow.classList.toggle('active', !free && !!state.airflow);
    airflow.setAttribute('aria-pressed', String(!free && !!state.airflow));
    airflow.title = free ? t('exportProOnly') : '';
  }
  const legend = document.getElementById('airflowLegend');
  if (legend) legend.hidden = free || !state.airflow;
  const exploded = document.getElementById('explodedRange');
  if (exploded) {
    exploded.disabled = free;
    if (free) { exploded.value = '0'; const v = document.getElementById('explodedVal'); if (v) v.textContent = '0%'; }
    exploded.title = free ? t('exportProOnly') : '';
    const lab = exploded.closest('.exploded');
    if (lab) lab.classList.toggle('pro-locked', free);
  }
  ['fullscreenBtn', 'workshopBtn', 'glassBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { el.disabled = free; el.classList.toggle('pro-locked', free); el.title = free ? t('exportProOnly') : ''; }
  });
  const reset = document.getElementById('workshopResetBtn');
  if (reset) { reset.disabled = free || !state.workshopOn; reset.classList.toggle('pro-locked', free); }
  ['glbBtn', 'usdzBtn', 'wallBtn', 'wallVBtn', 'gifBtn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { el.classList.toggle('pro-locked', free); el.title = free ? t('exportProOnly') : ''; }
  });
  syncDemoUi();
}
function syncWorkshopUi() {
  const on = !!state.workshopOn;
  const btn = document.getElementById('workshopBtn');
  const glass = document.getElementById('glassBtn');
  const reset = document.getElementById('workshopResetBtn');
  const hint = document.getElementById('workshopHint');
  const removedEl = document.getElementById('workshopRemoved');
  if (btn) { btn.classList.toggle('active', on); btn.setAttribute('aria-pressed', String(on)); }
  if (glass) {
    glass.disabled = !state.pro; // vetro: Pro (demo = solo ruota/zoom)
    glass.classList.toggle('active', !!state.glassOff);
    glass.setAttribute('aria-pressed', String(!!state.glassOff));
    const lbl = glass.querySelector('[data-i18n]') || glass;
    lbl.textContent = t(state.glassOff ? 'putGlass' : 'removeGlass');
  }
  if (reset) reset.disabled = !state.pro || !on;
  if (hint) hint.hidden = !on;
  if (removedEl) {
    const parts = (state.removedParts || []).filter((d) => d && d.kind !== 'glass');
    removedEl.hidden = !on || !parts.length;
    if (on && parts.length) {
      removedEl.textContent = t('workshop') + ' · '
        + parts.map((d) => d.label || d.kind || d.id).join(' · ');
    } else removedEl.textContent = '';
  }
}
function onWorkshopChange(ws, message) {
  const changed = applyWorkshopState(ws);
  if (message) toast(message);
  if (changed) update(true); // rianalizza SENZA risincronizzare il 3D
}
function workshopGate() {
  if (state.mode !== 'advanced') setMode('advanced');
  if (!state.pro) { goPro(t('workshop') + ': ' + t('exportProOnly')); return false; }
  return true;
}
async function toggleWorkshop() {
  if (!workshopGate()) return;
  const turnOn = !state.workshopOn;
  if (!pc3dMounted) {
    pc3dFailedAt = 0;
    const mounted = await sync3d();
    if (!mounted || !pc3dAvailable() || !RatioPC3D.setWorkshop) {
      toast(t('workshop') + ': 3D non disponibile in questa anteprima', 'warn');
      return;
    }
  }
  if (!turnOn && RatioPC3D.resetWorkshop) {
    // spegnendo: prima rimetti tutto in ordine, poi chiudi l'officina
    try { if (applyWorkshopState(RatioPC3D.resetWorkshop())) update(true); } catch (e) { /* sotto */ }
  }
  try {
    const ws = RatioPC3D.setWorkshop(turnOn);
    if (applyWorkshopState(ws)) update(true); else syncWorkshopUi();
    if (!turnOn) { state.workshopOn = false;
      state.removedParts = state.glassOff
        ? state.removedParts.filter((d) => d && d.kind === 'glass') : [];
      syncWorkshopUi(); update(true); }
  } catch (e) {
    toast(t('workshop') + ': ' + t('errorGeneric'), 'bad');
  }
}

// ---------- pc 3d webgl (pc3d.js / three.js) + fallback canvas ----------
let pc3dMounted = false, pc3dTimer = null, pc3dFailedAt = 0, pc3dFallbackAnnounced = false;
function pc3dAvailable() { return !!(window.RatioPC3D && typeof RatioPC3D.mount === 'function'); }
function announceFallback3d() {
  if (pc3dFallbackAnnounced) return;
  pc3dFallbackAnnounced = true;
  toast('3D avanzato (three.js) non caricato in questa anteprima: attivo il modello canvas animato', 'warn');
}
function sync3dSoon() {
  if (state.mode !== 'advanced') return;
  if (!state.pro && demoExpired()) { syncDemoUi(); return; }
  if (pc3dFailedAt && Date.now() - pc3dFailedAt < 20000) return; // niente retry a raffica
  clearTimeout(pc3dTimer); pc3dTimer = setTimeout(sync3d, 250);
}
async function sync3d() {
  if (state.mode !== 'advanced') return false;
  await loadDemoUsage();
  if (!state.pro && demoExpired()) { syncDemoUi(); syncPaywallUi(); stopViewerLoop(); return false; }
  if (!state.pro) { state.airflow = false; state.exploded = 0; }
  const el = document.getElementById('viewer3d'); if (!el) return false;
  if (!pc3dAvailable()) { announceFallback3d(); drawViewer(analyze()); return false; }
  if (pc3dFailedAt && Date.now() - pc3dFailedAt < 20000) { drawViewer(analyze()); return false; }
  try {
    if (!pc3dMounted) {
      await RatioPC3D.mount(el, currentBuildData(), { airflow: state.airflow, exploded: state.exploded, rgb: state.rgb, ui: false,
        onWorkshopChange,
        onStatus: (m) => { const n = $('#exportNotice'); if (n) n.textContent = m; } });
      pc3dMounted = true; pc3dFailedAt = 0;
      const fb = $('#viewer'); if (fb) fb.remove();
      stopViewerLoop();
    } else await RatioPC3D.update(currentBuildData());
    RatioPC3D.setAirflow(state.airflow); RatioPC3D.setExploded(state.exploded); if (RatioPC3D.setRGB) RatioPC3D.setRGB(state.rgb);
    // officina attiva (es. build caricata): riapplicala al 3D appena montato.
    // Se pc3d chiama onWorkshopChange, applyWorkshopState deduplica via firma.
    if (state.workshopOn && RatioPC3D.setWorkshop) {
      try { if (applyWorkshopState(RatioPC3D.setWorkshop(true))) update(true); } catch (e) { /* officina resta flag UI */ }
    }
    return true;
  } catch (e) {
    pc3dMounted = false; pc3dFailedAt = Date.now();
    announceFallback3d();
    drawViewer(analyze());
    return false;
  }
}

// ---------- viewer 3D legacy (fallback) ----------
const view = { yaw: -0.6, pitch: 0.42, zoom: 1, dragging: false, lx: 0, ly: 0, particles: [] };
function project(p, w, h) {
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  let [x, y, z] = p;
  [x, z] = [x * cy - z * sy, x * sy + z * cy];
  [y, z] = [y * cp - z * sp, y * sp + z * cp];
  const s = Math.min(w, h) * 0.92 * view.zoom / (1 + z * 0.0016);
  return [w / 2 + x * s / 300, h / 2 - y * s / 300, z];
}
function boxFaces(cx, cy, cz, dx, dy, dz, color, label) {
  const x0 = cx - dx / 2, x1 = cx + dx / 2, y0 = cy - dy / 2, y1 = cy + dy / 2, z0 = cz - dz / 2, z1 = cz + dz / 2;
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]];
  const shades = [0.55, 1, 0.75, 0.9, 0.82, 0.62];
  return faces.map((f, i) => ({ pts: f.map((j) => v[j]), color, shade: shades[i], label: i === 1 ? label : null }));
}
function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, (n >> 16) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function sceneBoxes(a) {
  const ex = state.exploded / 100 * 90;
  const boxes = [];
  const kase = a.kase || { grilles: {} };
  // telaio case: pannelli (griglie solo se reali)
  boxes.push(...boxFaces(0, 0, -95 - ex, 210, 440, 6, '#161c25', kase.name || 'case')); // fondo
  boxes.push(...boxFaces(0, -222, 0, 210, 6, 200, '#11161f')); // base
  boxes.push(...boxFaces(0, 222 + ex * 0.4, 0, 210, 6, 200, kase.grilles && kase.grilles.top ? '#1d2733' : '#11161f'));
  boxes.push(...boxFaces(108 + ex, 0, 0, 5, 440, 200, kase.grilles && kase.grilles.front ? '#1d2733' : '#18202b')); // frontale
  boxes.push(...boxFaces(-108 - ex, 0, 0, 5, 440, 200, kase.grilles && kase.grilles.rear ? '#1d2733' : '#11161f')); // posteriore
  // scheda madre
  boxes.push(...boxFaces(-20, 10, -86, 300, 330, 6, '#1b2a3a', a.mobo ? a.mobo.name : ''));
  // RAM
  const sticks = Math.min(8, a.ramSticks || 2);
  for (let i = 0; i < sticks; i++) {
    boxes.push(...boxFaces(58 + i * 16, 120, -70 + ex * 0.5, 8, 150, 34, i % 2 ? '#27364a' : '#31455e'));
  }
  // dissipatore CPU
  if (a.cooler && a.cooler.type === 'aio') {
    boxes.push(...boxFaces(-30, 95, -72, 70, 70, 26, '#222b38', a.cooler.name));
    boxes.push(...boxFaces(0, 205 + ex * 0.3, -40, Math.min(360, a.cooler.radiator || 240) * 0.8, 26, 120, '#1a222e'));
  } else {
    boxes.push(...boxFaces(-30, 95, -45 + ex * 0.4, 95, 150, 80, '#2a3442', a.cooler ? a.cooler.name : ''));
  }
  // GPU orizzontale / verticale
  const gpuLen = a.gpu ? a.gpu.length * 0.82 : 240;
  if (state.mount === 'vertical') {
    boxes.push(...boxFaces(-5, -55, 38 + ex * 0.7, gpuLen, 125, 42, '#3a2b4d', a.gpu ? a.gpu.name : 'GPU'));
    boxes.push(...boxFaces(-5, -128, 10, gpuLen * 0.7, 10, 60, '#222b38')); // riser/supporto
  } else {
    boxes.push(...boxFaces(-5, -38, -30 + ex * 0.5, gpuLen, 42, 128, '#3a2b4d', a.gpu ? a.gpu.name : 'GPU'));
  }
  // alimentatore
  boxes.push(...boxFaces(-30, -185, -30, 170, 72, 150, '#1c242f', a.psu ? a.psu.name : ''));
  // storage
  a.storages.slice(0, 3).forEach((d, i) => {
    if (d.type === 'nvme') boxes.push(...boxFaces(20, 20 - i * 26, -80, 80, 8, 22, '#14532d'));
    else boxes.push(...boxFaces(72, -150 + i * 30, 30, 70, 24, 100, '#243040'));
  });
  return boxes;
}
function fanCircles(a) {
  const circles = [];
  const posMap = {
    front: (i, n) => [104, -140 + i * (280 / Math.max(1, n - 1 || 1)), 0, 'x'],
    rear: (i) => [-104, 130 - i * 130, 0, 'x'],
    top: (i, n) => [-90 + i * (180 / Math.max(1, n - 1 || 1)), 216, 0, 'y'],
    bottom: (i, n) => [-90 + i * (180 / Math.max(1, n - 1 || 1)), -216, 0, 'y'],
    side: (i, n) => [-60 + i * (120 / Math.max(1, n - 1 || 1)), 40, -88, 'z'],
  };
  for (const g of state.fanGroups) {
    const f = byId('fans', g.fanId); if (!f) continue;
    for (let i = 0; i < g.qty; i++) {
      const [x, y, z, axis] = posMap[g.position](i, g.qty);
      circles.push({ x, y, z, r: f.size * 0.42, axis, dir: g.direction, cfm: f.cfm });
    }
  }
  // ventole GPU
  const n = a.gpu ? a.gpu.fans : 2;
  for (let i = 0; i < n; i++) {
    if (state.mount === 'vertical') circles.push({ x: -70 + i * 70, y: -55, z: 62, r: 34, axis: 'z', dir: 'gpu', cfm: 40 });
    else circles.push({ x: -70 + i * 70, y: -62, z: -30, r: 34, axis: 'y', dir: 'gpu', cfm: 40 });
  }
  return circles;
}
function drawScene(ctx, w, h, a) {
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(w / 2, h * 0.35, 60, w / 2, h / 2, w * 0.7);
  grad.addColorStop(0, '#14202c'); grad.addColorStop(1, '#080b0f');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

  const faces = sceneBoxes(a).map((f) => {
    const pts = f.pts.map((p) => project(p, w, h));
    return { ...f, pts, depth: pts.reduce((s, p) => s + p[2], 0) / pts.length };
  }).sort((p, q) => q.depth - p.depth);

  for (const f of faces) {
    ctx.beginPath();
    f.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.closePath();
    ctx.fillStyle = shadeColor(f.color, f.shade);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.stroke();
    if (f.label) {
      const cx = f.pts.reduce((s, p) => s + p[0], 0) / 4, cy = f.pts.reduce((s, p) => s + p[1], 0) / 4;
      ctx.fillStyle = 'rgba(242,245,247,.85)'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(f.label).slice(0, 34), cx, cy);
    }
  }
  // ventole: anelli + pale
  const time = performance.now() / 90;
  for (const c of fanCircles(a)) {
    const [cx, cy] = project([c.x, c.y, c.z], w, h);
    const r = c.r * Math.min(w, h) * 0.92 * view.zoom / 300;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = c.dir === 'intake' ? 'rgba(34,211,238,.9)' : c.dir === 'exhaust' ? 'rgba(245,158,11,.9)' : 'rgba(182,240,156,.9)';
    ctx.lineWidth = 2.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2); ctx.fillStyle = 'rgba(20,26,34,.9)'; ctx.fill();
    for (let b = 0; b < 7; b++) {
      const ang = time + b * Math.PI * 2 / 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + Math.cos(ang + 0.5) * r * 0.6, cy + Math.sin(ang + 0.5) * r * 0.6,
        cx + Math.cos(ang) * r * 0.92, cy + Math.sin(ang) * r * 0.92);
      ctx.strokeStyle = 'rgba(220,230,240,.35)'; ctx.lineWidth = Math.max(2, r * 0.16); ctx.stroke();
    }
  }
  if (state.airflow) drawAirflow(ctx, w, h, a);
  if (a.errors.length) {
    ctx.fillStyle = 'rgba(255,122,122,.95)'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(t('incompatible'), w / 2, 36);
  }
}
let viewerVisible = true, viewerObs = null;
function ensureViewerCanvas() {
  let canvas = $('#viewer');
  if (canvas) return canvas;
  const host = document.getElementById('viewer3d');
  if (!host) return null;
  canvas = document.createElement('canvas');
  canvas.id = 'viewer'; canvas.width = 960; canvas.height = 600;
  canvas.style.width = '100%'; canvas.style.height = '100%';
  canvas.setAttribute('aria-label', 'anteprima 3d della build (canvas)');
  host.appendChild(canvas);
  bindViewerCanvas(canvas);
  if ('IntersectionObserver' in window && !viewerObs) {
    viewerObs = new IntersectionObserver((en) => { viewerVisible = en[0].isIntersecting; }, { threshold: 0.05 });
    viewerObs.observe(host);
  }
  return canvas;
}
function bindViewerCanvas(canvas) {
  if (canvas.dataset.bound) return;
  canvas.dataset.bound = '1';
  const pointers = new Map(); let pinchDist = 0;
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
    view.dragging = true; view.lx = e.clientX; view.ly = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) view.zoom = Math.max(0.5, Math.min(2.4, view.zoom * (d / pinchDist)));
      pinchDist = d; drawViewer(analyze()); return;
    }
    if (!view.dragging) return;
    view.yaw += (e.clientX - view.lx) * 0.008;
    view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + (e.clientY - view.ly) * 0.006));
    view.lx = e.clientX; view.ly = e.clientY;
    drawViewer(analyze());
  });
  const end = (e) => { if (e) pointers.delete(e.pointerId); if (!pointers.size) view.dragging = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoom = Math.max(0.5, Math.min(2.4, view.zoom * (e.deltaY < 0 ? 1.08 : 0.92)));
    drawViewer(analyze());
  }, { passive: false });
  canvas.addEventListener('dblclick', () => {
    view.yaw = -0.6; view.pitch = 0.42; view.zoom = 1;
    drawViewer(analyze()); toast('vista 3d reimpostata');
  });
}
function drawViewer(a) {
  if (pc3dMounted) { sync3dSoon(); return; }
  const canvas = ensureViewerCanvas(); if (!canvas) return;
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  drawScene(ctx, canvas.width, canvas.height, a || analyze());
  startViewerLoop();
}
function drawAirflow(ctx, w, h, a) {
  if (!view.particles.length) {
    for (let i = 0; i < 260; i++) view.particles.push({ x: 150, y: -180 + Math.random() * 360, z: -60 + Math.random() * 120, s: 0.6 + Math.random() });
  }
  const speed = 1 + (a.intakeCfm + a.exhaustCfm) / 160;
  for (const p of view.particles) {
    p.x -= 2.2 * speed * p.s;
    p.y += Math.sin((p.x + p.z) / 40) * 0.7 + (p.x < -40 ? 1.1 : 0); // l'aria calda sale verso l'uscita
    if (p.x < -190) { p.x = 150; p.y = -180 + Math.random() * 360; p.z = -60 + Math.random() * 120; }
    const hot = p.x < 10;
    const [sx, sy] = project([p.x, p.y, p.z], w, h);
    const [tx, ty] = project([p.x + 16 * p.s, p.y, p.z], w, h);
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(sx, sy);
    ctx.strokeStyle = hot ? 'rgba(245,158,11,.75)' : 'rgba(34,211,238,.8)';
    ctx.lineWidth = 2.6; ctx.stroke();
  }
}
let rafId = null;
function startViewerLoop() {
  if (rafId || pc3dMounted || FX_REDUCED) return;
  const loop = () => {
    rafId = null;
    if (pc3dMounted) return;
    if (viewerVisible && !document.hidden) {
      if (!view.dragging) view.yaw += state.airflow ? 0.0035 : 0.0016;
      const canvas = $('#viewer');
      if (canvas) { const ctx = canvas.getContext('2d'); if (ctx) drawScene(ctx, canvas.width, canvas.height, analyze()); }
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}
function stopViewerLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = null; }
function animateViewer() { startViewerLoop(); }

// ---------- API (mai eccezioni: in anteprima si passa al demo locale) ----------
// api() non lancia mai: rete assente / server statico / risposta non-JSON
// diventano { status:0|404.., unavailable:true } e i tasti usano il
// fallback locale invece di restare muti.
async function api(path, opts = {}) {
  if (location.protocol === 'file:' || /(^|\.)github\.io$/.test(location.hostname) || /(^|\.)ratiopc\.it$/.test(location.hostname)) {
    return { status: 0, data: {}, unavailable: true };
  }
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
    const r = await fetch(path, {
      headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    }).finally(() => { if (timer) clearTimeout(timer); });
    const text = await r.text().catch(() => '');
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = {}; }
    const unavailable = [404, 405, 501].includes(r.status) || (text && !text.trim().startsWith('{'));
    return { status: r.status, data, unavailable: !!unavailable };
  } catch (e) {
    return { status: 0, data: {}, unavailable: true };
  }
}


// ---------- licenza Pro: verifica Gumroad diretta dal browser ----------
// ratiopc.it è statico (GitHub Pages): niente server licenze. La chiave viene
// verificata con POST a api.gumroad.com/v2/licenses/verify (CORS *).
// Flusso: prima increment_uses_count=false (controllo senza consumare un
// dispositivo), poi — solo alla prima attivazione su questo dispositivo —
// increment_uses_count=true. Massimo 3 dispositivi (uses). Abbonamento
// mensile cancellato/fallito/terminato o acquisto rimborsato/contestato:
// Pro non si attiva (e si disattiva alla riverifica).
const GUMROAD_PRODUCTS = [
  { plan: 'lifetime', productId: 'ij_vYt9SeAzdRMhzqNafMg==' },
  { plan: 'mensile', productId: '4fDlVf_v2rTmVcA_YaVdkg==' },
];
const GUMROAD_VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
const PRO_MAX_DEVICES = 3;
// Codice proprietario: MAI in chiaro nel repo pubblico, solo hash SHA-256
// (hex minuscolo) del codice normalizzato (trim + maiuscolo, senza spazi).
// Da riempire: sostituire il placeholder con l'hash reale.
const OWNER_HASH = '240ca1c9266e4a60e15bda620f255d6d206bb9cb1dd99ca3af52dc44a577e9f6';

function normalizeLicenseKey(key) {
  return String(key || '').trim().toUpperCase().replace(/\s+/g, '');
}
async function sha256Hex(text) {
  try {
    if (!window.crypto || !crypto.subtle || !crypto.subtle.digest) return null;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { return null; }
}
async function isOwnerKey(normalizedKey) {
  if (!/^[0-9a-f]{64}$/.test(OWNER_HASH)) return false; // placeholder: disattivato
  const h = await sha256Hex(normalizedKey);
  return !!h && h === OWNER_HASH;
}
function storedLicense() {
  try { return JSON.parse(store.get('ratio_pro_license') || 'null'); } catch (e) { return null; }
}
function saveLicenseRecord(rec) { store.set('ratio_pro_license', JSON.stringify(rec)); }
function clearLicenseRecord() { store.remove('ratio_pro_license'); }

async function gumroadVerify(productId, licenseKey, incrementUses) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
  try {
    const body = new URLSearchParams({
      product_id: productId,
      license_key: licenseKey,
      increment_uses_count: incrementUses ? 'true' : 'false',
    });
    const r = await fetch(GUMROAD_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: ctrl ? ctrl.signal : undefined,
    });
    let data = {};
    try { data = await r.json(); } catch (e) { data = {}; }
    return { status: r.status, data, networkError: false };
  } catch (e) {
    return { status: 0, data: {}, networkError: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
// null = acquisto valido; stringa = motivo di rifiuto
function purchaseRejection(plan, purchase) {
  const p = purchase || {};
  if (p.refunded) return 'acquisto rimborsato: Pro non attivo';
  if (p.disputed || p.chargebacked) return 'acquisto contestato: Pro non attivo';
  if (plan === 'mensile') {
    if (p.subscription_cancelled_at) return 'abbonamento mensile cancellato: Pro non attivo';
    if (p.subscription_failed_at) return 'pagamento mensile fallito: Pro non attivo';
    if (p.subscription_ended_at) return 'abbonamento mensile terminato: Pro non attivo';
  }
  return null;
}
// Ritorna { ok, plan, uses, already } oppure { ok:false, reason, networkError }
async function activateProLicense(rawKey) {
  const key = normalizeLicenseKey(rawKey);
  if (!key) return { ok: false, reason: 'incolla prima la chiave licenza Gumroad' };
  if (await isOwnerKey(key)) {
    saveLicenseRecord({ plan: 'lifetime', owner: true, keyHash: await sha256Hex(key), activatedAt: Date.now(), deviceId });
    return { ok: true, plan: 'lifetime', owner: true };
  }
  const keyHash = await sha256Hex(key);
  const existing = storedLicense();
  const sameDevice = !!(existing && keyHash && existing.keyHash === keyHash && !existing.owner);
  let sawNetworkError = false;
  for (const { plan, productId } of GUMROAD_PRODUCTS) {
    const check = await gumroadVerify(productId, key, false);
    if (check.networkError) { sawNetworkError = true; continue; }
    if (!check.data || check.data.success !== true) continue; // chiave di altro prodotto / inesistente
    const rejection = purchaseRejection(plan, check.data.purchase);
    if (rejection) return { ok: false, reason: rejection };
    let uses = Number(check.data.uses || 0);
    if (sameDevice) {
      saveLicenseRecord({ ...existing, plan, uses, checkedAt: Date.now() });
      return { ok: true, plan, uses, already: true };
    }
    if (uses >= PRO_MAX_DEVICES) {
      return { ok: false, reason: `chiave già attiva su ${PRO_MAX_DEVICES} dispositivi (massimo raggiunto)` };
    }
    const inc = await gumroadVerify(productId, key, true);
    if (inc.networkError) return { ok: false, networkError: true, reason: 'connessione a Gumroad non riuscita: riprova tra poco' };
    if (!inc.data || inc.data.success !== true) return { ok: false, reason: 'verifica Gumroad non riuscita: riprova' };
    const rejection2 = purchaseRejection(plan, inc.data.purchase);
    if (rejection2) return { ok: false, reason: rejection2 };
    uses = Number(inc.data.uses || uses + 1);
    if (uses > PRO_MAX_DEVICES) {
      return { ok: false, reason: `chiave già attiva su ${PRO_MAX_DEVICES} dispositivi (massimo raggiunto)` };
    }
    // La chiave resta solo su questo dispositivo: serve a riverificare
    // l'abbonamento mensile (cancellato/fallito disattiva Pro).
    saveLicenseRecord({ plan, key, keyHash, uses, activatedAt: Date.now(), deviceId });
    return { ok: true, plan, uses };
  }
  if (sawNetworkError) return { ok: false, networkError: true, reason: 'connessione a Gumroad non riuscita: controlla la rete e riprova' };
  return { ok: false, reason: 'chiave non valida — controlla di averla copiata intera da Gumroad' };
}
// Riverifica silenziosa all'avvio: mensile cancellato/fallito o rimborso
// disattivano Pro; un errore di rete non disattiva nulla.
async function revalidateProLicense() {
  const rec = storedLicense();
  if (!rec || rec.owner || !rec.key) return;
  const prod = GUMROAD_PRODUCTS.find((x) => x.plan === rec.plan) || GUMROAD_PRODUCTS[0];
  const check = await gumroadVerify(prod.productId, rec.key, false);
  if (check.networkError) return;
  const invalid = !check.data || check.data.success !== true;
  const rejection = invalid ? 'chiave non più valida' : purchaseRejection(rec.plan, check.data.purchase);
  if (rejection) {
    state.pro = false;
    clearLicenseRecord();
    refreshProUi(); renderAccount();
    notice($('#licenseNotice'), rejection, 'warn');
  } else {
    saveLicenseRecord({ ...rec, uses: Number(check.data.uses || rec.uses || 0), checkedAt: Date.now() });
  }
}
window.RatioLicense = { activateProLicense, gumroadVerify, purchaseRejection, normalizeLicenseKey, sha256Hex, OWNER_HASH, GUMROAD_PRODUCTS, PRO_MAX_DEVICES };

// --- account locale (solo questo browser, dichiarato in UI) ---
const demoHash = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return 'h' + (h >>> 0).toString(36); };
function demoUsers() { try { return JSON.parse(store.get('ratio_demo_users') || '{}'); } catch (e) { return {}; } }
function demoSaveUsers(u) { store.set('ratio_demo_users', JSON.stringify(u)); }
function demoSessionEmail() { return store.get('ratio_demo_session') || null; }
function demoSetSession(email) {
  if (email) store.set('ratio_demo_session', email); else store.remove('ratio_demo_session');
}
function demoUser(email) {
  const u = demoUsers()[email];
  return u ? { email, pro: !!u.pro, plan: u.plan || 'demo', demo: true } : null;
}
function demoRegister(email, password) {
  const users = demoUsers();
  if (users[email]) return { ok: false, msg: 'account locale già esistente: accedi con la stessa email' };
  users[email] = { pass: demoHash(password), pro: false, builds: [] };
  demoSaveUsers(users); demoSetSession(email);
  return { ok: true };
}
function demoLogin(email, password) {
  const u = demoUsers()[email];
  if (!u) return { ok: false, msg: 'nessun account locale con questa email: registrati prima' };
  if (u.pass !== demoHash(password)) return { ok: false, msg: 'password non corretta' };
  demoSetSession(email);
  return { ok: true };
}
function ensureDemoBanner() {
  const panel = $('#accountPanel');
  if (!panel || document.getElementById('ratioDemoBanner')) return;
  const div = document.createElement('div');
  div.className = 'ratio-demo-banner'; div.id = 'ratioDemoBanner';
  div.innerHTML = `<span><b>account locale:</b> registrazione, accesso, recupero password e
    build salvate restano <b>solo su questo browser/dispositivo</b> (niente sincronizzazione
    tra dispositivi, niente email reali). La chiave Pro invece viene verificata
    direttamente con Gumroad.</span>`;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'pill small'; btn.textContent = 'entra con account locale';
  btn.addEventListener('click', () => {
    const email = 'demo@ratio.local';
    const users = demoUsers();
    if (!users[email]) { users[email] = { pass: demoHash('demo-ratio'), pro: false, builds: [] }; demoSaveUsers(users); }
    demoSetSession(email);
    state.user = demoUser(email);
    renderAccount();
    notice($('#authNotice'), 'account locale attivo: salva una build qui sotto');
    const name = $('#buildName'); if (name) name.focus();
  });
  div.appendChild(btn);
  const forms = $('#authForms');
  panel.insertBefore(div, forms || null);
}
function renderAccount() {
  ensureDemoBanner();
  $('#authForms').hidden = !!state.user;
  $('#accountArea').hidden = !state.user;
  if (state.user) {
    $('#accountEmail').textContent = state.user.email + (state.user.demo ? ' · locale' : '');
    $('#accountPro').textContent = (state.pro || state.user.pro)
      ? t('proActive') + (state.user.plan ? ' (' + state.user.plan + ')' : '')
      : t('proInactive');
    loadBuilds();
  }
  refreshProUi();
}
function refreshProUi() {
  document.body.classList.toggle('pro-active', !!state.pro);
  syncCsvGate(); // senza Pro: gate CSV, risultato import cancellato
  if (!state.pro && state.workshopOn) {
    if (pc3dMounted && pc3dAvailable() && RatioPC3D.resetWorkshop) {
      try { RatioPC3D.resetWorkshop(); } catch (e) { /* stato locale sotto */ }
    }
    if (pc3dMounted && pc3dAvailable() && RatioPC3D.setWorkshop) {
      try { RatioPC3D.setWorkshop(false); } catch (e) { /* idem */ }
    }
    state.workshopOn = false; state.glassOff = false; state.removedParts = [];
    syncWorkshopUi();
  }
  if (window.__ratioSyncCustomUI) window.__ratioSyncCustomUI();
  const btn = $('#proBtnLabel'); if (btn) btn.textContent = state.pro ? t('proActive') : 'Pro';
  store.set('ratio_pro', state.pro ? '1' : '0');
  syncPaywallUi(); syncDemoUi();
  if (state.mode === 'advanced' && (state.pro || !demoExpired())) sync3dSoon();
  else if (!state.pro && demoExpired()) stopViewerLoop();
}
async function refreshMe() {
  // prima il demo locale (esito immediato), poi il server se risponde
  const demoEmail = demoSessionEmail();
  if (demoEmail && demoUser(demoEmail)) state.user = demoUser(demoEmail);
  renderAccount();
  const { data, unavailable } = await api('api/me');
  if (!unavailable && data && 'user' in data) {
    if (data.user) { state.user = data.user; if (data.user.pro) state.pro = true; }
    else if (!state.user || !state.user.demo) state.user = null;
    renderAccount();
  }
}
async function loadBuilds() {
  const list = $('#buildList'); if (!list) return;
  list.innerHTML = '';
  const render = (builds) => {
    list.innerHTML = '';
    if (!builds.length) { list.innerHTML = `<li>${t('noBuilds')} — salva la build attuale qui sopra</li>`; return; }
    for (const b of builds) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${esc(b.name)}</b><span class="muted">${new Date(b.updatedAt).toLocaleString()}</span>`;
      const open = document.createElement('button'); open.type = 'button'; open.className = 'pill small'; open.textContent = 'apri ↗';
      open.addEventListener('click', () => {
        applyBuild(b.data);
        notice($('#buildNotice'), `build “${b.name}” caricata ✓`);
        const v = document.getElementById('verdetto'); if (v) v.scrollIntoView({ behavior: 'smooth' });
      });
      const del = document.createElement('button'); del.type = 'button'; del.className = 'pill small danger'; del.textContent = t('remove');
      del.addEventListener('click', async () => {
        if (state.user && state.user.demo) {
          const users = demoUsers(); const u = users[state.user.email];
          if (u) { u.builds = (u.builds || []).filter((x) => x.id !== b.id); demoSaveUsers(users); }
        } else {
          const r = await api('api/builds/' + b.id, { method: 'DELETE' });
          if (r.unavailable) { notice($('#buildNotice'), 'server non raggiungibile: build non eliminata', 'warn'); return; }
        }
        toast(`build “${b.name}” eliminata`);
        loadBuilds();
      });
      li.append(open, del); list.appendChild(li); addReveal(li);
    }
    observeReveals(list);
  };
  if (state.user && state.user.demo) {
    const u = demoUsers()[state.user.email];
    render((u && u.builds) || []);
    return;
  }
  const { status, data, unavailable } = await api('api/builds');
  if (unavailable) { list.innerHTML = '<li>build salvate solo in locale: usa l’account locale qui sopra</li>'; return; }
  if (status === 403) { list.innerHTML = `<li>${t('exportProOnly')}</li>`; return; }
  render(data.builds || []);
}
function currentBuildData() {
  return { sel: state.sel, extras: state.extras, ramConfig: state.ramConfig, mount: state.mount, fanGroups: state.fanGroups, wear: state.wear, game: $('#gameSelect').value, rgb: state.rgb, custom: state.custom,
    workshop: { on: !!state.workshopOn, glassOff: !!state.glassOff,
      removed: (state.removedParts || []).map((d) => d && d.id).filter(Boolean) } };
}
function applyBuild(d) {
  if (!d) return;
  state.sel = { ...state.sel, ...(d.sel || {}) };
  state.extras = d.extras || {};
  state.mount = d.mount || 'horizontal';
  state.fanGroups = d.fanGroups || state.fanGroups;
  state.wear = d.wear || {};
  state.ramConfig = Array.isArray(d.ramConfig) ? d.ramConfig : [];
  if (d.rgb) state.rgb = { ...state.rgb, ...d.rgb, zones: { ...state.rgb.zones, ...(d.rgb.zones || {}) } };
  if (d.custom) state.custom = { ...state.custom, ...d.custom };
  if (window.__ratioSyncCustomUI) window.__ratioSyncCustomUI();
  $$('#mountSeg button').forEach((b) => b.classList.toggle('active', b.dataset.mount === state.mount));
  buildPickers(); buildFanConfig();
  validateSelections(); buildPickers(); buildFanConfig();
  if (d.game && byId('games',d.game)) $('#gameSelect').value = d.game;
  // officina salvata: ripristina solo il flag UI (se Pro). Le rimozioni NON
  // vengono forzate: i pezzi salvati vanno tolti di nuovo a mano in officina
  // (il 3D potrebbe non essere montato / la build potrebbe essere cambiata).
  const wsSaved = d.workshop || {};
  state.workshopOn = !!(wsSaved.on && state.pro);
  state.glassOff = false;
  state.removedParts = [];
  syncWorkshopUi();
  update();
  if (state.workshopOn && Array.isArray(wsSaved.removed) && wsSaved.removed.length) {
    toast(t('workshop') + ': ' + wsSaved.removed.length
      + ' pezzi erano sul tappetino: toglili di nuovo a mano', 'warn');
  }
}


// ---------- export fallback (three.js assente: file veri dal canvas) ----------
// GLB minimo valido dalle stesse scatole della scena canvas.
function buildGlbBlob(a) {
  const faces = sceneBoxes(a);
  const pos = [], nor = [], col = [], idx = [];
  const hexRgb = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    return [Math.min(1, (n >> 16) / 255 * f), Math.min(1, ((n >> 8) & 255) / 255 * f), Math.min(1, (n & 255) / 255 * f)];
  };
  for (const f of faces) {
    const base = pos.length / 3;
    const [p0, p1, p2] = f.pts;
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...nrm) || 1; nrm = nrm.map((x) => x / len);
    const c = hexRgb(f.color, f.shade);
    for (const pt of f.pts) {
      pos.push(pt[0] * 0.01, pt[1] * 0.01, pt[2] * 0.01);
      nor.push(...nrm); col.push(...c);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const posArr = new Float32Array(pos), norArr = new Float32Array(nor),
    colArr = new Float32Array(col), idxArr = new Uint32Array(idx);
  const bin = new Uint8Array(posArr.byteLength + norArr.byteLength + colArr.byteLength + idxArr.byteLength);
  let off = 0;
  for (const arr of [posArr, norArr, colArr, idxArr]) {
    bin.set(new Uint8Array(arr.buffer), off); off += arr.byteLength;
  }
  const min = [0, 1, 2].map((i) => Math.min(...pos.filter((_, j) => j % 3 === i)));
  const max = [0, 1, 2].map((i) => Math.max(...pos.filter((_, j) => j % 3 === i)));
  const gltf = {
    asset: { version: '2.0', generator: 'ratio. canvas fallback' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'ratio-pc' }],
    meshes: [{ name: 'ratio-pc', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.1, roughnessFactor: 0.8 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count: norArr.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: colArr.length / 3, type: 'VEC3' },
      { bufferView: 3, componentType: 5125, count: idxArr.length, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posArr.byteLength },
      { buffer: 0, byteOffset: posArr.byteLength, byteLength: norArr.byteLength },
      { buffer: 0, byteOffset: posArr.byteLength + norArr.byteLength, byteLength: colArr.byteLength },
      { buffer: 0, byteOffset: posArr.byteLength + norArr.byteLength + colArr.byteLength, byteLength: idxArr.byteLength },
    ],
    buffers: [{ byteLength: bin.byteLength }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const pad4 = (n) => (4 - (n % 4)) % 4;
  const total = 12 + 8 + jsonBytes.length + pad4(jsonBytes.length) + 8 + bin.length + pad4(bin.length);
  const out = new DataView(new ArrayBuffer(total));
  const bytes = new Uint8Array(out.buffer);
  out.setUint32(0, 0x46546C67, true); out.setUint32(4, 2, true); out.setUint32(8, total, true);
  let o = 12;
  out.setUint32(o, jsonBytes.length + pad4(jsonBytes.length), true); out.setUint32(o + 4, 0x4E4F534A, true); o += 8;
  bytes.set(jsonBytes, o); bytes.fill(0x20, o + jsonBytes.length, o + jsonBytes.length + pad4(jsonBytes.length));
  o += jsonBytes.length + pad4(jsonBytes.length);
  out.setUint32(o, bin.length + pad4(bin.length), true); out.setUint32(o + 4, 0x004E4942, true); o += 8;
  bytes.set(bin, o);
  return new Blob([bytes], { type: 'model/gltf-binary' });
}
// USDZ: zip "stored" con USDA (cubi colorati) — apribile in AR su iOS.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data);
    // allinea i dati a 64 byte (requisito USDZ) con extra field
    const headerLen = 30 + name.length;
    const pad = (64 - ((offset + headerLen + 4) % 64)) % 64;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true); local.setUint16(28, pad + 4, true);
    const extra = new Uint8Array(pad + 4);
    new DataView(extra.buffer).setUint16(0, 0x1986, true);
    new DataView(extra.buffer).setUint16(2, pad, true);
    chunks.push(new Uint8Array(local.buffer), name, extra, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + extra.length + data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'model/vnd.usdz+zip' });
}
function buildUsdzBlob(a) {
  const cube = (name, tx, ty, tz, sx, sy, sz, color) => `
    def Cube "${name}" {
        double size = 1
        color3f[] primvars:displayColor = [(${color})]
        double3 xformOp:translate = (${tx}, ${ty}, ${tz})
        float3 xformOp:scale = (${sx}, ${sy}, ${sz})
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:scale"]
    }`;
  const gpu = state.mount === 'vertical'
    ? cube('gpu', 0, 0.55, 0.38, 2.6, 1.25, 0.42, '0.35, 0.2, 0.55')
    : cube('gpu', 0, 0.72, -0.3, 2.6, 0.42, 1.28, '0.35, 0.2, 0.55');
  const usda = `#usda 1.0
(
    defaultPrim = "ratioPC"
    metersPerUnit = 0.1
    upAxis = "Y"
)
def Xform "ratioPC" {
${cube('case', 0, 1.1, -0.95, 2.1, 4.4, 0.08, '0.09, 0.11, 0.15')}
${cube('motherboard', -0.2, 1.2, -0.86, 3.0, 3.3, 0.06, '0.11, 0.2, 0.3')}
${cube('cooler', -0.3, 2.05, -0.45, 0.95, 1.5, 0.8, '0.2, 0.25, 0.32')}
${gpu}
${cube('psu', -0.3, 0.25, -0.3, 1.7, 0.72, 1.5, '0.12, 0.15, 0.19')}
${cube('ram', 0.7, 2.3, -0.7, 0.5, 1.5, 0.34, '0.15, 0.85, 0.65')}
}
`;
  return zipStore([{ name: 'ratio-pc.usda', data: new TextEncoder().encode(usda) }]);
}
// GIF89a minimo: palette fissa 3-3-2 + LZW.
function encodeGif(frames, w, h, delayCs) {
  const out = [];
  const push = (...b) => out.push(...b);
  const push16 = (v) => push(v & 255, (v >> 8) & 255);
  push(...new TextEncoder().encode('GIF89a'));
  push16(w); push16(h); push(0xF7, 0, 0);
  for (let i = 0; i < 256; i++) {
    push(((i >> 5) & 7) * 36, ((i >> 2) & 7) * 36, (i & 3) * 85);
  }
  push(0x21, 0xFF, 11, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  for (const frame of frames) {
    push(0x21, 0xF9, 4, 0); push16(delayCs); push(0, 0);
    push(0x2C); push16(0); push16(0); push16(w); push16(h); push(0);
    const idx = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      idx[i] = ((frame[i * 4] >> 5) << 5) | ((frame[i * 4 + 1] >> 5) << 2) | (frame[i * 4 + 2] >> 6);
    }
    // LZW, min code size 8
    const bytes = [];
    let bitBuf = 0, bitLen = 0, codeSize = 9, nextCode = 258;
    let dict = new Map();
    const emit = (code) => {
      bitBuf |= code << bitLen; bitLen += codeSize;
      while (bitLen >= 8) { bytes.push(bitBuf & 255); bitBuf >>= 8; bitLen -= 8; }
    };
    emit(256);
    let prefix = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = prefix * 256 + k;
      if (dict.has(key)) { prefix = dict.get(key); continue; }
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(256); dict = new Map(); nextCode = 258; codeSize = 9;
      }
      prefix = k;
    }
    emit(prefix); emit(257);
    if (bitLen > 0) bytes.push(bitBuf & 255);
    push(8);
    for (let i = 0; i < bytes.length; i += 255) {
      const chunk = bytes.slice(i, i + 255);
      push(chunk.length, ...chunk);
    }
    push(0);
  }
  push(0x3B);
  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}
function renderSceneCanvas(w, h, a, zoomBoost) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d non disponibile');
  const oldZoom = view.zoom;
  view.zoom = Math.min(2.4, oldZoom * (zoomBoost || 1));
  drawScene(ctx, w, h, a);
  view.zoom = oldZoom;
  return c;
}
async function exportFallback(kind) {
  const a = analyze();
  const noticeEl = $('#exportNotice');
  if (kind === 'glb') return saveFile('ratio-pc.glb', buildGlbBlob(a), noticeEl, 'modello semplificato da anteprima canvas');
  if (kind === 'usdz') return saveFile('ratio-pc.usdz', buildUsdzBlob(a), noticeEl, 'modello semplificato da anteprima canvas');
  if (kind === 'wall' || kind === 'wallV') {
    const vert = kind === 'wallV';
    const c = renderSceneCanvas(vert ? 1080 : 1920, vert ? 1920 : 1080, a, vert ? 1.7 : 1.2);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#b6f09c'; ctx.font = `bold ${vert ? 72 : 64}px sans-serif`;
    ctx.fillText('ratio.', 60, vert ? 140 : 110);
    ctx.fillStyle = '#f2f5f7'; ctx.font = `${vert ? 44 : 38}px sans-serif`;
    ctx.fillText(`${Math.round(a.fps)} fps · ${a.game.name}`, 60, vert ? 215 : 175);
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    return saveFile(vert ? 'ratio-sfondo-smartphone.png' : 'ratio-sfondo-pc.png', blob, noticeEl, 'png statico da anteprima: lo sfondo animato arriva col 3D completo');
  }
  if (kind === 'gif') {
    const w = 480, h = 270, frames = [], oldYaw = view.yaw, wasAirflow = state.airflow;
    state.airflow = true;
    for (let i = 0; i < 14; i++) {
      view.yaw = oldYaw + i * (Math.PI * 2 / 14);
      const c = renderSceneCanvas(w, h, a, 1.05);
      frames.push(c.getContext('2d').getImageData(0, 0, w, h).data);
    }
    view.yaw = oldYaw; state.airflow = wasAirflow;
    drawViewer(a);
    return saveFile('ratio-pc.gif', encodeGif(frames, w, h, 9), noticeEl, 'gif da anteprima canvas');
  }
  return false;
}

// ---------- CSV ----------
function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3) return null;
  const header = lines[0].split(/[,;\t]/).map((s) => s.trim().toLowerCase());
  let col = header.findIndex((h) => /frametime|frame time|msbetweenpresents|frame_time/.test(h));
  if (col < 0) col = header.findIndex((h) => /fps/.test(h));
  const isFps = col >= 0 && /fps/.test(header[col]);
  if (col < 0) col = 0;
  const vals = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(/[,;\t]/);
    const v = parseFloat(String(parts[col]).replace(',', '.'));
    if (isFinite(v) && v > 0) vals.push(isFps ? 1000 / v : v);
  }
  if (vals.length < 10) return null;
  const series = vals.slice(); // ordine originale, per export normalizzato
  vals.sort((x, y) => x - y);
  const pct = (p) => vals[Math.min(vals.length - 1, Math.floor(vals.length * p))];
  const avgMs = vals.reduce((s, v) => s + v, 0) / vals.length;
  return {
    frames: vals.length, avgFps: 1000 / avgMs,
    p50: 1000 / pct(0.5), low1: 1000 / pct(0.99), low01: 1000 / pct(0.999),
    series,
  };
}

// Log CSV import/export: SOLO Pro. Senza Pro niente parsing, niente
// percentili, niente download: gate visibile + tasto verso sezione Pro.
function syncCsvGate() {
  const gate = document.getElementById('csvGate');
  const drop = document.getElementById('csvDrop');
  const input = document.getElementById('csvInput');
  const example = document.getElementById('csvExampleBtn');
  const exp = document.getElementById('csvExportBtn');
  if (gate) gate.hidden = !!state.pro;
  if (drop) drop.classList.toggle('csv-locked', !state.pro);
  if (input) input.disabled = !state.pro;
  if (example) example.disabled = !state.pro;
  if (exp) { exp.classList.toggle('csv-locked-btn', !state.pro);
    exp.setAttribute('aria-disabled', String(!state.pro)); }
  if (!state.pro) {
    state.csvLog = null;
    const res = document.getElementById('csvResult');
    if (res) res.innerHTML = '';
  }
}
function csvGateBlock() {
  syncCsvGate();
  notice(document.getElementById('csvNotice'), t('csvProOnly'), 'warn');
  goPro(t('csvProOnly'));
  return false;
}
const csvCell = (v) => {
  const str = String(v == null ? '' : v);
  return /[",\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
};
function buildCsvExport() {
  if (state.csvLog && Array.isArray(state.csvLog.series) && state.csvLog.series.length) {
    const rows = ['frame,frametime_ms,fps'];
    state.csvLog.series.forEach((ms, i) => {
      rows.push((i + 1) + ',' + ms.toFixed(3) + ',' + (1000 / ms).toFixed(2));
    });
    return { name: 'ratio-log.csv', text: rows.join('\n') + '\n' };
  }
  // nessun import: analisi corrente, dichiarata stima nel nome e nel contenuto
  const a = analyze();
  const rows = [
    ['metrica', 'valore'].map((x) => translatePhrase(x)),
    ['tipo', 'stima ratio. (nessun log importato)'].map((x) => translatePhrase(x)),
    [translatePhrase('gioco'), a.game ? a.game.name : ''],
    ['fps_stimati', Math.round(a.fps)],
    ['intervallo_fps', Math.round(a.fps * (1 - a.uncertainty)) + '-' + Math.round(a.fps * (1 + a.uncertainty))],
    ['low_1pct_fps', Math.round(a.low1)],
    ['low_0_1pct_fps', Math.round(a.low01)],
    ['frame_time_cpu_ms', a.cpuFt.toFixed(2)],
    ['frame_time_gpu_ms', a.gpuFt.toFixed(2)],
    ['bottleneck', a.bound],
    ['temp_cpu_c', a.cpuTemp],
    ['temp_gpu_c', a.gpuTemp],
    ['airflow_score', a.airflowScore],
    ['intake_cfm', a.intakeCfm],
    ['exhaust_cfm', a.exhaustCfm],
    ['cpu', a.cpu ? a.cpu.name : ''],
    ['gpu', a.gpu ? a.gpu.name : ''],
    ['ram_gb', a.ramGB],
    ['ram_banchi', a.ramSticks],
  ];
  return { name: 'ratio-analisi-stima.csv',
    text: rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n' };
}

// ---------- legale (8 lingue, legal.js) ----------
function legalHtml(key){
  const L = (window.RatioLegal || {})[state.lang] || (window.RatioLegal || {}).it || {};
  const d = L[key];
  if (d) return '<h3>' + d.title + '</h3>' + d.body;
  const titles = { privacy: 'privacy', cookies: 'cookie', terms: 'termini', withdrawal: 'recesso e rimborsi' };
  return `<h3>${titles[key] || key}</h3>
    <p>testo legale completo non caricato in questa anteprima file singolo.</p>
    <p>in sintesi: ratio. usa solo cookie tecnici (sessione e preferenze), le build e
    l’account locale restano in questo browser, Pro è un contenuto digitale fruibile subito
    dopo l’attivazione. versione ufficiale su <b>ratiopc.it</b>.</p>`;
}

// ---------- avvio ----------
let initDone = false;
function goPro(msg) {
  const pro = document.getElementById('pro');
  if (pro) { pro.scrollIntoView({ behavior: 'smooth' }); pulseTarget(pro); }
  toast(msg || (state.pro ? 'ratio. Pro è già attivo ✓' : 'ratio. Pro: lifetime €29.99 o mensile €5.99 su Gumroad, poi attiva la chiave qui sotto'));
}
function busy(form, on) {
  if (!form) return;
  $$('button[type="submit"], button:not([type])', form).forEach((b) => {
    if (on) { b.dataset.label = b.textContent; b.disabled = true; b.textContent = '…'; }
    else { b.disabled = false; if (b.dataset.label) b.textContent = b.dataset.label; }
  });
}
function init() {
  if (initDone) return;
  initDone = true;
  initWave();
  initPhraseObserver();
  initDemo3d();
  defaults();
  ensureViewerCanvas();
  ensureDemoBanner();
  $('#heroStats').innerHTML = [
    `${(CAT.cpus || []).length} CPU`, `${(CAT.gpus || []).length} GPU`,
    `${(CAT.cases || []).length} case`, `${(CAT.games || []).length} giochi`,
    `${(CAT.fans || []).length} ventole`, '8 lingue',
  ].map((x) => `<span role="button" tabindex="0" title="vai ai componenti">${x}</span>`).join('');
  $$('#heroStats span').forEach((el) => {
    el.style.cursor = 'pointer';
    const go = () => {
      document.getElementById('componenti').scrollIntoView({ behavior: 'smooth' });
      toast(`catalogo: ${el.textContent} — scegli i componenti qui sotto`);
    };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });

  initLanguageMenu();
  $('#langSelect').addEventListener('change', (e) => {
    state.lang = e.target.value; applyLang(); refreshProUi(); renderAccount();
  });
  // cambio modalità: nessuna notifica a schermo
  $('#modeBasicBtn').addEventListener('click', () => setMode('basic'));
  const navPc3d = $('#navPc3d'), navLog = $('#navLog'), calcBtn = $('#calcBtn');
  if (navPc3d) navPc3d.addEventListener('click', () => { if (state.mode === 'basic') setMode('advanced'); });
  if (navLog) navLog.addEventListener('click', () => { if (state.mode === 'basic') setMode('advanced'); });
  if (calcBtn) calcBtn.addEventListener('click', () => {
    update();
    const v = $('#verdetto'); if (v) v.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#modeAdvancedBtn').addEventListener('click', () => setMode('advanced'));
  initModeDrag();
  initBrandTop();
  $$('#mountSeg button').forEach((b) => b.addEventListener('click', () => {
    state.mount = b.dataset.mount;
    $$('#mountSeg button').forEach((x) => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    const a = update();
    toast(state.mount === 'vertical'
      ? `GPU verticale: pannello a ~${a.gap}mm · temp. GPU ~${a.gpuTemp}°C${a.gpuTempDelta ? ' (+' + a.gpuTempDelta + '°C)' : ''}`
      : `GPU orizzontale: temp. GPU ~${a.gpuTemp}°C · airflow ${a.airflowScore}/100`);
  }));
  const scenarioLabels = { gameSelect: 'gioco', resSelect: 'risoluzione', refreshSelect: 'refresh', presetSelect: 'preset', upscaleSelect: 'upscaling', rtSelect: 'ray tracing' };
  ['gameSelect', 'resSelect', 'refreshSelect', 'presetSelect', 'upscaleSelect', 'rtSelect'].forEach((id) =>
    document.getElementById(id).addEventListener('change', (e) => {
      const a = update();
      const label = e.target.selectedOptions[0] ? e.target.selectedOptions[0].textContent : e.target.value;
      toast(`${scenarioLabels[id]}: ${label} → ${Math.round(a.fps)} fps stimati`);
    }));

  $('#shareBtn').addEventListener('click', async () => {
    const text = profileText(analyze());
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ratio.', text });
        notice($('#actionNotice'), 'profilo condiviso ✓');
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('condivisione annullata'); return; }
        // share fallito: si prosegue con copia/modale
      }
    }
    if (await copyText(text)) { notice($('#actionNotice'), t('copied')); return; }
    openModal({
      title: 'condividi profilo',
      bodyHtml: `<p>copia automatica bloccata in questa anteprima: seleziona il testo o scaricalo.</p>
        <textarea readonly id="shareText">${esc(text)}</textarea>`,
      actions: [
        { label: 'chiudi' },
        { label: 'scarica .txt', onClick: () => saveFile('ratio-profilo.txt', new Blob([text], { type: 'text/plain' }), $('#actionNotice')) },
        { label: 'seleziona testo', accent: true, keepOpen: true, onClick: (ov) => {
          const ta = ov.querySelector('#shareText'); ta.focus(); ta.select();
          toast('testo selezionato: copia con Ctrl/Cmd+C');
        } },
      ],
    });
  });
  $('#txtBtn').addEventListener('click', () =>
    saveFile('ratio-profilo.txt', new Blob([profileText(analyze())], { type: 'text/plain' }), $('#actionNotice')));
  $('#jsonBtn').addEventListener('click', () =>
    saveFile('ratio-profilo.json', new Blob([JSON.stringify({ build: currentBuildData(), analysis: analyze() }, null, 2)], { type: 'application/json' }), $('#actionNotice')));
  $('#pngBtn').addEventListener('click', async () =>
    saveFile('ratio-card.png', await cardPng(analyze()), $('#actionNotice')));

  const showCsv = (r, name) => {
    if (!state.pro) { csvGateBlock(); return; }
    state.csvLog = r ? { name, ...r } : null;
    $('#csvResult').innerHTML = r ? [
      [t('csvFrames'), r.frames], [t('csvAvg'), r.avgFps.toFixed(1) + ' fps'],
      ['p50', r.p50.toFixed(1) + ' fps'], [t('low1'), r.low1.toFixed(1) + ' fps'], [t('low01'), r.low01.toFixed(1) + ' fps'],
    ].map(([k, v]) => `<div class="diag"><span>${k}</span><b>${v}</b></div>`).join('')
      : `<div class="diag"><span>CSV non riconosciuto: serve una colonna frametime/fps con almeno 10 frame</span></div>`;
    if (r) waveSetAnalysis({ fps: r.avgFps, low1: r.low1, low01: r.low01, bound: 'balanced' }, true);
    toast(r ? `log ${name}: ${r.frames} frame · media ${r.avgFps.toFixed(1)} fps · 1% low ${r.low1.toFixed(1)}`
            : 'CSV non riconosciuto: controlla la colonna frametime/fps', r ? '' : 'warn');
  };
  const readCsvFile = async (f) => {
    if (!f) return;
    if (!state.pro) { csvGateBlock(); return; } // niente parsing senza Pro
    try { showCsv(parseCsv(await f.text()), f.name); }
    catch (e) { showCsv(null, f.name); }
  };
  $('#csvInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = ''; // stesso file riselezionabile
    if (!state.pro) { csvGateBlock(); return; }
    if (f) toast(`leggo ${f.name}…`);
    readCsvFile(f);
  });
  const csvDrop = document.querySelector('.csv-drop');
  if (csvDrop) {
    const sample = document.createElement('button');
    sample.type = 'button'; sample.id = 'csvExampleBtn';
    sample.className = 'pill small'; sample.style.marginTop = '.7rem';
    sample.textContent = 'prova con un log di esempio';
    sample.addEventListener('click', () => {
      if (!state.pro) { csvGateBlock(); return; }
      let csv = 'FrameTime\n';
      for (let i = 0; i < 600; i++) csv += (6.9 + Math.sin(i / 23) * 1.4 + (i % 97 === 0 ? 9 : 0)).toFixed(3) + '\n';
      showCsv(parseCsv(csv), 'esempio');
    });
    csvDrop.appendChild(document.createElement('br'));
    csvDrop.appendChild(sample);
    ['dragenter', 'dragover'].forEach((ev) => csvDrop.addEventListener(ev, (e) => { e.preventDefault(); csvDrop.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach((ev) => csvDrop.addEventListener(ev, (e) => { e.preventDefault(); csvDrop.classList.remove('drag'); }));
    csvDrop.addEventListener('drop', (e) => {
      if (!state.pro) { csvGateBlock(); return; }
      readCsvFile(e.dataTransfer && e.dataTransfer.files[0]);
    });
  }

  // viewer: canvas fallback già collegato da ensureViewerCanvas()
  let airflowProToastAt = 0;
  $('#airflowBtn').addEventListener('click', () => {
    if (!state.pro) { goPro(t('exportProOnly')); return; }
    state.airflow = !state.airflow;
    $('#airflowBtn').setAttribute('aria-pressed', String(state.airflow));
    $('#airflowBtn').classList.toggle('active', state.airflow);
    $('#airflowLegend').hidden = !state.airflow;
    if (pc3dMounted && pc3dAvailable()) RatioPC3D.setAirflow(state.airflow);
    else { drawViewer(analyze()); startViewerLoop(); }
    if (!state.pro && Date.now() - airflowProToastAt > 8000) {
      airflowProToastAt = Date.now();
      toast(`airflow ${state.airflow ? 'attivo' : 'spento'} in anteprima canvas — il 3D completo è ratio. Pro`, 'warn');
    } else {
      const a = analyze();
      toast(`airflow ${state.airflow ? 'attivo' : 'spento'} · intake ${a.intakeCfm} / exhaust ${a.exhaustCfm} CFM`);
    }
  });
  $('#explodedRange').addEventListener('input', (e) => {
    if (!state.pro) { e.target.value = '0'; state.exploded = 0; return; }
    state.exploded = Number(e.target.value);
    $('#explodedVal').textContent = state.exploded + '%';
    if (pc3dMounted && pc3dAvailable()) RatioPC3D.setExploded(state.exploded);
    else drawViewer(analyze());
  });
  $('#explodedRange').addEventListener('change', () =>
    toast(`vista esplosa ${state.exploded}%${state.pro ? '' : ' (anteprima canvas — 3D completo con Pro)'}`));
  // officina 3D (advanced + Pro)
  const workshopBtn = document.getElementById('workshopBtn');
  if (workshopBtn) workshopBtn.addEventListener('click', () => toggleWorkshop());
  const glassBtn = document.getElementById('glassBtn');
  if (glassBtn) glassBtn.addEventListener('click', async () => {
    if (!workshopGate()) return; // advanced + Pro, ma officina non richiesta
    if (!pc3dMounted) {
      pc3dFailedAt = 0;
      const mounted = await sync3d();
      if (!mounted || !pc3dAvailable() || !RatioPC3D.toggleGlass) {
        toast(t('removeGlass') + ': 3D non disponibile in questa anteprima', 'warn');
        return;
      }
    }
    if (!pc3dAvailable() || !RatioPC3D.toggleGlass) return;
    try {
      if (applyWorkshopState(RatioPC3D.toggleGlass())) update(true);
      else syncWorkshopUi();
    } catch (e) { toast(t('workshop') + ': ' + t('errorGeneric'), 'bad'); }
  });
  const workshopResetBtn = document.getElementById('workshopResetBtn');
  if (workshopResetBtn) workshopResetBtn.addEventListener('click', () => {
    if (!state.workshopOn || !pc3dMounted || !pc3dAvailable() || !RatioPC3D.resetWorkshop) return;
    try {
      if (applyWorkshopState(RatioPC3D.resetWorkshop())) update(true);
      else syncWorkshopUi();
    } catch (e) { toast(t('workshop') + ': ' + t('errorGeneric'), 'bad'); }
  });
  syncWorkshopUi();
  // CSV: export + tasto Pro del gate (import gia gated sopra)
  const csvExportBtn = document.getElementById('csvExportBtn');
  if (csvExportBtn) csvExportBtn.addEventListener('click', async () => {
    if (!state.pro) { csvGateBlock(); return; } // niente download senza Pro
    const out = buildCsvExport();
    await saveFile(out.name, new Blob([out.text], { type: 'text/csv' }),
      document.getElementById('csvNotice'));
  });
  const csvProBtn = document.getElementById('csvProBtn');
  if (csvProBtn) csvProBtn.addEventListener('click', () => goPro(t('csvProOnly')));
  syncCsvGate();
  // Fullscreen vero anche iPhone Safari: overlay fixed 100dvh sempre,
  // Fullscreen API solo come extra dove esiste.
  const fsWrap = $('#viewerWrap');
  let fsClose = document.getElementById('fsCloseBtn');
  if (!fsClose && fsWrap) {
    fsClose = document.createElement('button');
    fsClose.type = 'button'; fsClose.id = 'fsCloseBtn'; fsClose.className = 'fs-close';
    fsClose.setAttribute('aria-label', 'chiudi schermo intero'); fsClose.textContent = '✕';
    fsWrap.appendChild(fsClose);
  }
  const resizeViewerCanvas = () => {
    const host = document.getElementById('viewer3d');
    const canvas = document.getElementById('viewer');
    if (host && canvas && !pc3dMounted) {
      const r = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (r.width > 10 && r.height > 10) {
        canvas.width = Math.round(r.width * dpr);
        canvas.height = Math.round(r.height * dpr);
      }
      drawViewer(analyze());
    }
    if (pc3dMounted && pc3dAvailable() && RatioPC3D.resize) RatioPC3D.resize();
    window.dispatchEvent(new Event('resize'));
  };
  const setFsOverlay = async (on) => {
    if (!fsWrap || (on && state.mode !== 'advanced')) return; // fullscreen solo advanced
    fsWrap.classList.toggle('fs-overlay', on);
    document.body.classList.toggle('fs-open', on);
    if (on) {
      try { if (fsWrap.requestFullscreen && !document.fullscreenElement) await fsWrap.requestFullscreen(); } catch (e) { /* iPhone: overlay basta */ }
    } else if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch (e) { /* ok */ }
    }
    requestAnimationFrame(() => setTimeout(resizeViewerCanvas, 60));
    setTimeout(resizeViewerCanvas, 320);
  };
  window.__ratioFs = { set: setFsOverlay, isOpen: () => !!(fsWrap && fsWrap.classList.contains('fs-overlay')) };
  $('#fullscreenBtn').addEventListener('click', () => { if (!state.pro) { goPro(t('exportProOnly')); return; } setFsOverlay(!(fsWrap && fsWrap.classList.contains('fs-overlay'))); });
  if (fsClose) fsClose.addEventListener('click', () => setFsOverlay(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && fsWrap && fsWrap.classList.contains('fs-overlay')) setFsOverlay(false);
  });
  document.addEventListener('webkitfullscreenchange', () => { if (!document.webkitFullscreenElement) setFsOverlay(false); }); document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && fsWrap && fsWrap.classList.contains('fs-overlay') && !/iPhone|iPad/.test(navigator.userAgent)) {
      // uscita nativa (Esc desktop): chiudi anche overlay
      fsWrap.classList.remove('fs-overlay'); document.body.classList.remove('fs-open');
      setTimeout(resizeViewerCanvas, 80);
    }
  });
  window.addEventListener('orientationchange', () => setTimeout(resizeViewerCanvas, 250));

  // slider coerenti: --fill sempre sincronizzato col valore reale
  const syncRangeFill = (el) => {
    if (!el || el.type !== 'range') return;
    const min = Number(el.min || 0), max = Number(el.max || 100), v = Number(el.value);
    const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--fill', pct.toFixed(1) + '%');
  };
  const syncAllRangeFills = () => $$('input[type="range"]').forEach(syncRangeFill);
  document.addEventListener('input', (e) => { if (e.target && e.target.type === 'range') syncRangeFill(e.target); }, true);
  const syncRgbRangeLabels = () => {
    const sp = document.getElementById('rgbSpeedVal');
    const br = document.getElementById('rgbBrightVal');
    if (sp) sp.textContent = Number(state.rgb.speed).toFixed(1) + '×';
    if (br) br.textContent = Math.round(Number(state.rgb.brightness) * 100) + '%';
  };
  // ---- RGB + personalizzazione componenti (advanced/Pro, anteprima immediata) ----
  const syncCustomUI = () => {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const chk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };
    chk('rgbOn', state.rgb.on); set('rgbColor', state.rgb.color);
    set('gpuLogoColor', state.rgb.gpuLogoColor || '#ff1a1a');
    set('rgbEffect', state.rgb.effect); set('rgbSpeed', state.rgb.speed); set('rgbBright', state.rgb.brightness);
    $$('[data-rgb-zone]').forEach((el) => { el.checked = state.rgb.zones[el.dataset.rgbZone] !== false; });
    set('ramColor', state.custom.ramColor); set('ramFinish', state.custom.ramFinish);
    chk('ramRgb', state.custom.ramRgb); chk('fansRgb', state.custom.fansRgb);
    set('coolerColor', state.custom.coolerColor || ''); set('caseColor', state.custom.caseColor || '');
    set('moboAccent', state.custom.moboAccent || ''); set('cableColor', state.custom.cableColor);
    const lock = document.getElementById('customLock');
    if (lock) lock.textContent = state.pro
      ? 'anteprima 3d in tempo reale · salvato nella build'
      : 'personalizzazione completa con ratio. Pro · anteprima salvata nella build';
    $$('#customPanel input, #customPanel select, #customPanel button').forEach((el) => { el.disabled = !state.pro; });
    syncRgbRangeLabels(); syncAllRangeFills();
  };
  window.__ratioSyncCustomUI = syncCustomUI;
  const applyCustom = (rebuild) => {
    store.set('ratio_rgb', JSON.stringify(state.rgb));
    store.set('ratio_custom', JSON.stringify(state.custom));
    if (pc3dMounted && pc3dAvailable() && RatioPC3D.setRGB) RatioPC3D.setRGB(state.rgb);
    if (rebuild) sync3dSoon();
  };
  const onRgb = () => {
    state.rgb.on = $('#rgbOn').checked;
    state.rgb.color = $('#rgbColor').value;
    state.rgb.gpuLogoColor = $('#gpuLogoColor').value;
    state.rgb.effect = $('#rgbEffect').value;
    state.rgb.speed = Number($('#rgbSpeed').value);
    state.rgb.brightness = Number($('#rgbBright').value);
    $$('[data-rgb-zone]').forEach((el) => { state.rgb.zones[el.dataset.rgbZone] = el.checked; });
    syncRgbRangeLabels();
    applyCustom(false);
  };
  ['rgbOn','rgbColor','gpuLogoColor','rgbEffect','rgbSpeed','rgbBright'].forEach((id) => {
    const el = document.getElementById(id); if (el) el.addEventListener('input', onRgb);
  });
  $$('[data-rgb-zone]').forEach((el) => el.addEventListener('change', onRgb));
  $$('[data-swatch]').forEach((el) => el.addEventListener('click', () => {
    state.rgb.color = el.dataset.swatch; state.rgb.gpuLogoColor = el.dataset.swatch;
    if (state.rgb.effect === 'rainbow' || state.rgb.effect === 'wave') state.rgb.effect = 'static';
    syncCustomUI(); applyCustom(false);
  }));
  const onCustom = () => {
    state.custom.ramColor = $('#ramColor').value;
    state.custom.ramFinish = $('#ramFinish').value;
    state.custom.ramRgb = $('#ramRgb').checked;
    state.custom.fansRgb = $('#fansRgb').checked;
    state.custom.coolerColor = $('#coolerColor').value;
    state.custom.caseColor = $('#caseColor').value;
    state.custom.moboAccent = $('#moboAccent').value;
    state.custom.cableColor = $('#cableColor').value;
    applyCustom(true);
  };
  ['ramColor','ramFinish','ramRgb','fansRgb','coolerColor','caseColor','moboAccent','cableColor']
    .forEach((id) => { const el = document.getElementById(id); if (el) el.addEventListener('change', onCustom); });
  syncCustomUI();

  $('#unlockBtn').addEventListener('click', () => goPro());
  $('#proBtn').addEventListener('click', () => {
    if (state.pro) {
      goToSection('pc3d');
      toast('ratio. Pro attivo ✓ — pc 3d ed export sbloccati');
    } else goPro();
  });

  const cartBtn = $('#cartBtn');
  if (cartBtn) cartBtn.addEventListener('click', () => {
    if (state.pro) {
      openModal({ title: t('cart'), bodyHtml: `<p>${esc(t('cartPro'))}</p>`,
        actions: [{ label: 'ok', accent: true }] });
      return;
    }
    openModal({
      title: t('cart'),
      bodyHtml: `<p>${esc(t('cartEmpty'))}</p><p><b>lifetime €29.99</b> · <b>mensile €5.99/mese</b></p>`,
      actions: [
        { label: 'chiudi' },
        { label: 'lifetime €29.99', href: 'https://angelini4.gumroad.com/l/ratio-pro-lifetime', target: '_blank' },
        { label: 'mensile €5.99', accent: true, href: 'https://angelini4.gumroad.com/l/ratio-pro-mensile', target: '_blank' },
      ],
    });
  });
  const exportRun = async (kind, btn, fn) => {
    if (!state.pro) {
      notice($('#exportNotice'), t('exportProOnly'), 'warn');
      openModal({
        title: 'export 3d · ratio. Pro',
        bodyHtml: `<p>glb, usdz, sfondi animati e gif sono funzioni Pro. intanto puoi
          scaricare subito la card png o il profilo della build, gratis.</p>`,
        actions: [
          { label: 'card png gratis', onClick: async () => saveFile('ratio-card.png', await cardPng(analyze()), $('#actionNotice')) },
          { label: 'profilo .txt gratis', onClick: () => saveFile('ratio-profilo.txt', new Blob([profileText(analyze())], { type: 'text/plain' }), $('#actionNotice')) },
          { label: 'lifetime €29.99', href: 'https://angelini4.gumroad.com/l/ratio-pro-lifetime', target: '_blank' },
          { label: 'mensile €5.99', accent: true, href: 'https://angelini4.gumroad.com/l/ratio-pro-mensile', target: '_blank' },
        ],
      });
      return;
    }
    if (btn) btn.disabled = true;
    notice($('#exportNotice'), 'preparo il file…');
    try {
      pc3dFailedAt = 0; // tentativo esplicito: riprova three.js
      const mounted = pc3dAvailable() ? await sync3d() : false;
      if (mounted) {
        await fn();
        notice($('#exportNotice'), `${t('saved')} ✓`);
      } else {
        await exportFallback(kind);
      }
    } catch (e) {
      try { await exportFallback(kind); }
      catch (e2) { notice($('#exportNotice'), t('errorGeneric'), 'bad'); }
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  $('#glbBtn').addEventListener('click', (e) => exportRun('glb', e.currentTarget, () => RatioPC3D.exportGLB()));
  $('#usdzBtn').addEventListener('click', (e) => exportRun('usdz', e.currentTarget, () => RatioPC3D.exportUSDZ()));
  $('#wallBtn').addEventListener('click', (e) => exportRun('wall', e.currentTarget, () => RatioPC3D.exportWallpaper('horizontal')));
  $('#wallVBtn').addEventListener('click', (e) => exportRun('wallV', e.currentTarget, () => RatioPC3D.exportWallpaper('vertical')));
  $('#gifBtn').addEventListener('click', (e) => exportRun('gif', e.currentTarget, () => RatioPC3D.exportGIF()));

  // licenza: verifica Gumroad diretta dal browser (niente server)
  $('#licenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#licenseKey');
    const key = input.value.trim();
    if (!key) { shake(input); input.focus(); notice($('#licenseNotice'), 'incolla prima la chiave licenza Gumroad', 'warn'); return; }
    busy(e.target, true);
    notice($('#licenseNotice'), 'verifico la chiave con Gumroad…');
    const result = await activateProLicense(key);
    busy(e.target, false);
    if (result.ok) {
      state.pro = true; pc3dFailedAt = 0; refreshProUi(); renderAccount();
      input.value = '';
      notice($('#licenseNotice'), t('proActive') + ' (' + result.plan + ') ✓');
      goToSection('pc3d');
    } else {
      shake(input);
      notice($('#licenseNotice'), result.reason || t('invalidKey'), result.networkError ? 'warn' : 'bad');
    }
  });

  // account locale (solo questo browser, dichiarato nel banner)
  $('#accountBtn').addEventListener('click', () => {
    const p = $('#accountPanel'); p.hidden = !p.hidden;
    $('#accountBtn').setAttribute('aria-expanded', String(!p.hidden));
    if (!p.hidden) {
      p.classList.add('in-view');
      ensureDemoBanner();
      p.scrollIntoView({ behavior: 'smooth' });
      toast(state.user ? `account: ${state.user.email}${state.user.demo ? ' (locale)' : ''}` : 'account: accedi, registrati o usa l’account locale');
    } else toast('pannello account chiuso');
  });
  const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const authInvalid = (form, input, msg) => { shake(form); if (input) input.focus(); notice($('#authNotice'), msg, 'warn'); };
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim().toLowerCase(), password = $('#loginPassword').value;
    if (!validEmail(email)) return authInvalid(e.target, $('#loginEmail'), 'scrivi una email valida per accedere');
    if (!password) return authInvalid(e.target, $('#loginPassword'), 'scrivi la password per accedere');
    busy(e.target, true);
    const { status, unavailable } = await api('api/login', { method: 'POST', body: { email, password, deviceId } });
    busy(e.target, false);
    if (status === 200) { notice($('#authNotice'), 'accesso riuscito ✓'); refreshMe(); return; }
    if (unavailable) {
      const r = demoLogin(email, password);
      if (r.ok) { state.user = demoUser(email); renderAccount(); notice($('#authNotice'), 'accesso locale riuscito ✓'); }
      else { shake(e.target); notice($('#authNotice'), r.msg, 'warn'); }
      return;
    }
    shake(e.target);
    notice($('#authNotice'), 'email o password non corretti', 'bad');
  });
  $('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#regEmail').value.trim().toLowerCase(), password = $('#regPassword').value;
    if (!validEmail(email)) return authInvalid(e.target, $('#regEmail'), 'scrivi una email valida per registrarti');
    if (password.length < 8) return authInvalid(e.target, $('#regPassword'), 'password di almeno 8 caratteri');
    busy(e.target, true);
    const { status, unavailable } = await api('api/register', { method: 'POST', body: { email, password, deviceId } });
    busy(e.target, false);
    if (status === 201) { notice($('#authNotice'), 'account creato ✓'); refreshMe(); return; }
    if (unavailable) {
      const r = demoRegister(email, password);
      if (r.ok) { state.user = demoUser(email); renderAccount(); notice($('#authNotice'), 'account locale creato ✓ (solo questo browser)'); }
      else { shake(e.target); notice($('#authNotice'), r.msg, 'warn'); }
      return;
    }
    shake(e.target);
    notice($('#authNotice'), status === 409 ? 'email già registrata: accedi' : t('errorGeneric'), 'bad');
  });
  $('#forgotForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#forgotEmail').value.trim().toLowerCase();
    if (!validEmail(email)) return authInvalid(e.target, $('#forgotEmail'), 'scrivi la email dell’account per il recupero');
    busy(e.target, true);
    const { unavailable } = await api('api/password/forgot', { method: 'POST', body: { email } });
    busy(e.target, false);
    $('#resetEmail').value = email;
    if (unavailable) {
      const users = demoUsers();
      if (!users[email]) { notice($('#authNotice'), 'nessun account locale con questa email: registrati o usa “entra con account locale”', 'warn'); return; }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      users[email].resetCode = code; demoSaveUsers(users);
      $('#resetCode').value = code;
      notice($('#authNotice'), `account locale: il tuo codice di recupero è ${code} (già inserito qui sotto)`);
      return;
    }
    notice($('#authNotice'), t('resetSent'));
  });
  $('#resetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#resetEmail').value.trim().toLowerCase();
    const code = $('#resetCode').value.trim(), newPassword = $('#resetPassword').value;
    if (!validEmail(email)) return authInvalid(e.target, $('#resetEmail'), 'scrivi la email dell’account');
    if (!code) return authInvalid(e.target, $('#resetCode'), 'inserisci il codice di recupero');
    if (newPassword.length < 8) return authInvalid(e.target, $('#resetPassword'), 'nuova password di almeno 8 caratteri');
    busy(e.target, true);
    const { status, unavailable } = await api('api/password/reset', {
      method: 'POST', body: { email, code, newPassword },
    });
    busy(e.target, false);
    if (status === 200) { notice($('#authNotice'), 'password aggiornata ✓ ora accedi'); return; }
    if (unavailable) {
      const users = demoUsers(); const u = users[email];
      if (u && u.resetCode && u.resetCode === code) {
        u.pass = demoHash(newPassword); delete u.resetCode; demoSaveUsers(users);
        notice($('#authNotice'), 'password aggiornata ✓ ora accedi con la nuova');
      } else { shake(e.target); notice($('#authNotice'), 'codice di recupero non corretto: richiedilo di nuovo qui sopra', 'bad'); }
      return;
    }
    shake(e.target);
    notice($('#authNotice'), 'codice non valido o scaduto', 'bad');
  });
  $('#logoutBtn').addEventListener('click', async () => {
    const wasDemo = state.user && state.user.demo;
    if (wasDemo) demoSetSession(null);
    else await api('api/logout', { method: 'POST' });
    state.user = null; renderAccount();
    notice($('#authNotice'), wasDemo ? 'uscito dall’account locale' : 'uscito ✓');
  });
  $('#deleteAccountBtn').addEventListener('click', () => {
    openModal({
      title: t('deleteAccount'),
      bodyHtml: `<p>eliminare davvero l’account <b>${esc(state.user ? state.user.email : '')}</b>
        ${state.user && state.user.demo ? '(account locale: build salvate incluse)' : ''}? operazione irreversibile.</p>`,
      actions: [
        { label: 'annulla' },
        { label: 'sì, elimina', accent: true, onClick: async () => {
          if (state.user && state.user.demo) {
            const users = demoUsers(); delete users[state.user.email]; demoSaveUsers(users);
            demoSetSession(null); state.user = null; renderAccount();
            notice($('#authNotice'), 'account locale eliminato da questo browser');
            return;
          }
          const { status, unavailable } = await api('api/account', { method: 'DELETE' });
          if (unavailable) { notice($('#buildNotice'), 'server non raggiungibile: account non eliminato', 'warn'); return; }
          if (status < 300) { state.user = null; state.pro = false; renderAccount(); toast('account eliminato'); }
          else notice($('#buildNotice'), t('errorGeneric'), 'bad');
        } },
      ],
    });
  });
  $('#buildName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('#saveBuildBtn').click(); }
  });
  $('#saveBuildBtn').addEventListener('click', async () => {
    const name = $('#buildName').value.trim() || (analyze().gpu ? analyze().gpu.name : 'build');
    if (!state.user) {
      notice($('#buildNotice'), 'accedi prima (o usa l’account locale)', 'warn');
      $('#accountPanel').hidden = false;
      $('#accountPanel').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (state.user.demo) {
      const users = demoUsers(); const u = users[state.user.email] || (users[state.user.email] = { builds: [] });
      u.builds = u.builds || [];
      u.builds.unshift({ id: 'demo-' + Date.now().toString(36), name, data: currentBuildData(), updatedAt: Date.now() });
      demoSaveUsers(users);
      $('#buildName').value = '';
      notice($('#buildNotice'), `build “${name}” salvata in locale ✓`);
      loadBuilds();
      return;
    }
    const { status, unavailable } = await api('api/builds', {
      method: 'POST', body: { name, data: currentBuildData() },
    });
    if (unavailable) {
      notice($('#buildNotice'), 'server non raggiungibile: build non salvata online', 'warn');
      openModal({
        title: 'salva build',
        bodyHtml: '<p>le build si salvano in locale: la salvo nell’account locale di questo browser.</p>',
        actions: [
          { label: 'annulla' },
          { label: 'salva in locale', accent: true, onClick: () => {
            const email = 'demo@ratio.local'; const users = demoUsers();
            if (!users[email]) users[email] = { pass: demoHash('demo-ratio'), builds: [] };
            users[email].builds = users[email].builds || [];
            users[email].builds.unshift({ id: 'demo-' + Date.now().toString(36), name, data: currentBuildData(), updatedAt: Date.now() });
            demoSaveUsers(users); demoSetSession(email);
            state.user = demoUser(email); renderAccount();
            notice($('#buildNotice'), `build “${name}” salvata in locale ✓`);
          } },
        ],
      });
      return;
    }
    notice($('#buildNotice'), status < 300 ? `build “${name}” salvata ✓` : t('exportProOnly'), status < 300 ? '' : 'warn');
    if (status < 300) { $('#buildName').value = ''; loadBuilds(); }
  });

  // compatibilità + diagnostica: tocchi con esito
  const compat = $('#compatBox');
  compat.style.cursor = 'pointer';
  compat.title = 'tocca per il riepilogo compatibilità';
  compat.addEventListener('click', () => {
    const a = analyze();
    const cn = document.getElementById('compatNotice');
    const msg = a.errors.length
      ? `incompatibile: ${a.errors[0]}${a.errors.length > 1 ? ` (+${a.errors.length - 1} altri problemi sopra)` : ''}`
      : a.warns.length
        ? `compatibile, con ${a.warns.length} avvisi: ${a.warns[0]}`
        : 'compatibile ✓ socket, RAM, case e alimentatore coerenti';
    if (cn) { cn.textContent = msg; cn.className = 'compat-notice show ' + (a.errors.length ? 'bad' : a.warns.length ? 'warn' : 'ok'); popNotice(cn); }
    else toast(msg, a.errors.length ? 'bad' : a.warns.length ? 'warn' : '');
  });
  $('#diagGrid').addEventListener('click', (e) => {
    const tile = e.target.closest && e.target.closest('.diag');
    if (tile) toast(tile.textContent.replace(/\s+/g, ' ').trim());
  });

  // ancore interne + Gumroad: mai clic a vuoto
  $$('a[href^="#"]').forEach((a) => {
    if (a.hasAttribute('data-legal') || a.hasAttribute('data-contacts')) return;
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      if (!id) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      if (!document.getElementById(id)) return;
      e.preventDefault();
      goToSection(id);
    });
  });
  $$('a[href*="gumroad.com"]').forEach((a) => {
    a.target = '_blank'; a.rel = 'noopener';
    a.addEventListener('click', (e) => { e.preventDefault(); openExternal(a.href); });
  });

  // legale + cookie
  $$('[data-legal]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    $('#legalBody').innerHTML = legalHtml(a.dataset.legal);
    $('#legalBody').dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    $('#legalModal').hidden = false;
    $('#legalClose').focus();
  }));
  const closeLegal = () => { $('#legalModal').hidden = true; };
  // contatti (footer chi siamo): pagina a schermo intero, header nascosto
  const contactsModal = $('#contactsModal');
  let contactsReturnFocus = null;
  $$('[data-contacts]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    contactsReturnFocus = a;
    contactsModal.hidden = false;
    $('#contactsClose').focus();
  }));
  const closeContacts = () => {
    if (contactsModal.hidden) return;
    contactsModal.hidden = true;
    if (contactsReturnFocus && contactsReturnFocus.focus) contactsReturnFocus.focus();
  };
  $('#contactsClose').addEventListener('click', closeContacts);
  contactsModal.addEventListener('click', (e) => { if (e.target === contactsModal) closeContacts(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeContacts(); });
  $('#legalClose').addEventListener('click', closeLegal);
  $('#legalModal').addEventListener('click', (e) => { if (e.target === $('#legalModal')) closeLegal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLegal(); });
  // chiave v12: il banner ricompare una volta a tutti all'ingresso, anche a
  // chi aveva già accettato con la v9; poi resta salvata la scelta.
  const COOKIE_KEY = 'ratio_cookie_ok_v12';
  if (!store.get(COOKIE_KEY)) $('#cookieBanner').hidden = false;
  const cookieChoice = (v) => { store.set(COOKIE_KEY, v); $('#cookieBanner').hidden = true; };
  $('#cookieAccept').addEventListener('click', () => cookieChoice('accept'));
  const cookieReject = $('#cookieReject');
  if (cookieReject) cookieReject.addEventListener('click', () => cookieChoice('reject'));
  const cookiePrefs = $('#cookiePrefs');
  if (cookiePrefs) cookiePrefs.addEventListener('click', () => {
    $('#legalBody').innerHTML = legalHtml('cookies');
    $('#legalBody').dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    $('#legalModal').hidden = false;
    $('#legalClose').focus();
  });

  // nessun errore silenzioso che blocchi i tasti
  let lastErrorToast = 0;
  const reportError = (err) => {
    console.error('[ratio.]', err);
    if (Date.now() - lastErrorToast > 10000 && document.body) {
      lastErrorToast = Date.now();
      toast('qualcosa non ha risposto: riprova, gli altri tasti restano attivi', 'warn');
    }
  };
  window.addEventListener('error', (e) => reportError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));

  initFx();
  initModalHeader();
  applyLang();
  setMode('basic');
  if (location.hash === '#pc3d') { setMode('advanced'); revealPc3d(); }
  requestAnimationFrame(() => { setMode(state.mode); document.body.classList.add('fx-ready'); observeReveals(document); });
  refreshMe();
  revalidateProLicense();
  if (catalogFallbackUsed) {
    setTimeout(() => toast('anteprima file singolo: catalogo ridotto di riserva attivo, tutto il resto funziona', 'warn'), 600);
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
