/* © 2026 Sitio. All rights reserved. Not open source: see LICENSE. */
/* Sitio – web app (v0). Plain JS, no build step.
   Data lives in this browser (localStorage + IndexedDB for photos) until Supabase is connected. */
(() => {
'use strict';
const CFG = window.SITIO_CONFIG || {};
const { CATS, CUISINES, PRICE_WORDS, ICON, ART, SAMPLE } = window.SITIO;
const STORE_KEY = 'sitio.v1';
const APP_VERSION = '0.7.24'; // also in version.txt: bump both
// One-time things (tour, recaps, level ups, notification asks) are remembered in the account, not just on this
// phone, so removing and re-adding the app doesn't show them again. Pop-ups wait until the account has loaded.
const seenOnce = k => !!((db.settings && db.settings.seen) || {})[k];
function markOnce(k) { db.settings.seen = Object.assign({}, db.settings.seen, { [k]: 1 }); save(); }
let syncedOnce = false;
const popReady = () => !auth || syncedOnce;
const LOC = () => window.SITIO_LANG === 'es' ? 'es-ES' : 'en-GB';
const DEFAULT_ME = { lat: 40.4168, lng: -3.7038 }; // Puerta del Sol, used until location is allowed

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'p-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const catOf = (id) => CATS.find(c => c.id === id) || CATS[0];
const icon = (name, fill = 'none', stroke = 'currentColor') => ICON[name].replace(/FILL/g, fill).replace(/STROKE/g, stroke);
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return (h % 24) * 60 + (m || 0); };
const fmtMin = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

/* ---------- storage ---------- */
// Starters carry updatedAt 1 ("never edited"), so a fresh phone's copies never overwrite edits saved in the account
const starters = () => SAMPLE.places.map(p => Object.assign({}, p, { sample: true, hours: null, hoursSrc: 'osm', hoursAt: 0, addedAt: Date.now(), updatedAt: 1 }));
function loadDb() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* storage unavailable */ }
  return {
    user: { name: '', photo: null },
    settings: { hours: true, darkMap: true, dirApp: 'google' },
    cities: SAMPLE.cities.slice(),
    currentCityId: SAMPLE.cities[0].id,
    places: starters(),
    sample: true,
    v: 12,
    tourDone: false
  };
}
let snap = null; // id -> place JSON, used to notice edits/deletes for syncing
let db = loadDb();
// v2: older installs had 18 sample places; swap them for the single example spot
if (!db.v || db.v < 2) {
  const hadSample = db.places.some(x => x.sample);
  db.places = db.places.filter(x => !x.sample);
  if (hadSample) db.places.unshift(...starters());
  db.v = 2; save();
}
// v3: one-off clean-up for the very first test install
if (db.v < 3) {
  if (false) {
    const now = Date.now();
    db.places = [
      { id: 'p-pez-tortilla', cityId: 'c-madrid', name: 'Pez Tortilla', cat: 'bar', cuisine: '', lat: 40.41085, lng: -3.70945, area: 'La Latina', status: 'spot', price: 1, note: 'Tapas bar. Tortilla and croquetas.', photos: [], hours: null, hoursSrc: 'osm', hoursAt: 0, googleId: null, addedAt: now },
      { id: 'p-leinerhaus', cityId: 'c-madrid', name: 'Leinerhaus', cat: 'bar', cuisine: '', lat: 40.42175, lng: -3.70395, area: 'Centro', status: 'totry', price: 1, note: 'La Casa Alemana.', photos: [], hours: null, hoursSrc: 'osm', hoursAt: 0, googleId: null, addedAt: now - 1 }
    ];
    db.sample = false;
  }
  db.v = 3; save();
}
// v4: Leinerhaus is a bar, €
if (db.v < 4) {
  const l = db.places.find(x => x.id === 'p-leinerhaus');
  if (l) Object.assign(l, { cat: 'bar', cuisine: '', price: 1 });
  db.v = 4; save();
}
// v5: anyone still on the old example spot gets the two starter places instead
if (db.v < 5) {
  if (db.places.some(x => x.sample)) db.places = db.places.filter(x => !x.sample).concat(starters());
  db.v = 5; save();
}
// v6: early test installs had a default name; clear it so everyone sets their own
if (db.v < 6) {
  // (default name no longer used)
  db.v = 6; save();
}
// v7: "Start fresh" removed from settings; bring the starter places back if they were cleared
if (db.v < 7) {
  const st = starters().filter(s => !db.places.some(p => p.id === s.id || p.name === s.name));
  if (st.length) { db.places = db.places.concat(st); if (db.deleted) st.forEach(s => delete db.deleted[s.id]); }
  db.v = 7; save();
}
// v8: cities get map coordinates; cuisine list simplified
if (db.v < 8) {
  db.cities.forEach(c => { if (c.id === 'c-madrid' && c.lat == null) Object.assign(c, { lat: 40.4168, lng: -3.7038, cc: 'ES' }); });
  const map = { Japanese: 'Asian', Chinese: 'Asian', Korean: 'Asian', Thai: 'Asian', Vietnamese: 'Asian', Lebanese: 'Eastern', Peruvian: 'Other' };
  db.places.forEach(p => { if (map[p.cuisine]) p.cuisine = map[p.cuisine]; });
  db.v = 8; save();
}
if (db.v < 10) { db.cities.forEach(c => { if (/^(City of Westminster|City of London|Westminster)$/i.test(c.name)) c.name = 'London'; }); if (db.v >= 9) { db.v = 10; save(); } }
if (db.v < 12) { db.places.forEach(p => { if (p.photos && p.photos.length) { p.memories = (p.memories || []).concat(p.photos.map(id => ({ id, at: p.addedAt || Date.now() }))); p.photos = []; } }); if (db.v >= 11) { db.v = 12; save(); } }
if (db.v < 11) { if (db.tourDone === undefined) db.tourDone = db.places.some(x => !x.sample) || !!localStorage.getItem('sitio.auth'); if (db.v >= 10) { db.v = 11; save(); } }
if (db.v < 9) { db.places.forEach(p => { if (p.cuisine) p.cuisine = cuisList(p).map(q => q === 'Eastern' ? 'Middle Eastern' : q).join(', '); }); db.v = 9; save(); }
// Notification types: recaps and friends on, events (promotional) off until switched on
db.settings = db.settings || {};
// Carry over what this phone has already shown into the account (so other phones and re-installs know too)
try { const m = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || '';
  if (k.startsWith('sitio.recap.')) m[k] = 1; else if (k === 'sitio.tourSeen') m.tour = 1; else if (k.startsWith('sitio.pushAsk.')) m.pushAsk = 1; else if (k === 'sitio.askedFriend') m.askedFriend = 1; }
  if (Object.keys(m).some(k => !(db.settings.seen || {})[k])) db.settings.seen = Object.assign({}, db.settings.seen, m); } catch (e) { } if (db.settings.nRecaps === undefined) db.settings.nRecaps = true; if (db.settings.nFriends === undefined) db.settings.nFriends = true; if (db.settings.nEvents === undefined) db.settings.nEvents = false; if (db.settings.shareMems === undefined) db.settings.shareMems = true;
// Language: English unless the phone is set to Spanish (until the person picks one in Settings)
if (db.settings.lang === undefined) { try { const L = (navigator.languages && navigator.languages[0]) || navigator.language || ''; if (/^es\b/i.test(L)) db.settings.lang = 'es'; } catch (e) { } }
const hasSample = () => db.places.some(x => x.sample);
function save() { if (snap) stamp(); try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) { flash('Couldn’t save on this device. Storage may be full.'); } if (snap) queuePush(); }
const pj = p => { const { updatedAt, ...r } = p; return JSON.stringify(r); };
let metaSnap = '';
const metaJson = () => JSON.stringify([db.user, db.settings, db.cities, db.currentCityId]);
function resnap() { snap = {}; db.places.forEach(p => { snap[p.id] = pj(p); }); metaSnap = metaJson(); }
// Stamp edited places with a time, remember deleted ones, so two phones can be merged correctly
function stamp() {
  const now = Date.now(), seen = {}; db.deleted = db.deleted || {};
  db.places.forEach(p => { let j = pj(p); if (p.sample && snap[p.id] !== undefined && snap[p.id] !== j) { delete p.sample; j = pj(p); } seen[p.id] = j; if (snap[p.id] !== j || !p.updatedAt) p.updatedAt = snap[p.id] === undefined ? (p.updatedAt || now) : now; });
  Object.keys(snap).forEach(id => { if (!seen[id]) db.deleted[id] = now; });
  Object.keys(db.deleted).forEach(id => { if (now - db.deleted[id] > 120 * 864e5) delete db.deleted[id]; });
  snap = seen;
  const m = metaJson(); if (m !== metaSnap) { db.metaAt = now; metaSnap = m; }
}

// Photos in IndexedDB (blobs), referenced by id from place.photos / user.photo
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('sitio-photos', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }));
  const tx = (mode, fn) => open().then(d => new Promise((res, rej) => { const t = d.transaction('photos', mode); const s = t.objectStore('photos'); const out = fn(s); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); }));
  return {
    put: (id, blob) => tx('readwrite', s => s.put(blob, id)),
    get: (id) => tx('readonly', s => s.get(id)),
    del: (id) => tx('readwrite', s => s.delete(id))
  };
})();
const photoUrls = {};
function photoUrl(id) {
  if (photoUrls[id]) return photoUrls[id];
  photoUrls[id] = '';
  idb.get(id).then(b => { if (b) { photoUrls[id] = URL.createObjectURL(b); render(); } else if (typeof cloudPhoto === 'function') cloudPhoto(id); }).catch(() => {});
  return '';
}
function thumbUrl(blob, size = 160) {
  return new Promise(res => { const img = new Image(); const u = URL.createObjectURL(blob);
    img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; const s = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = () => res(null); img.src = u; });
}
function compress(file, max = 1000) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? res(b) : rej(new Error('compress failed')), 'image/jpeg', 0.78);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

/* ---------- hours ---------- */
function weekFrom(open, close) { const r = [[toMin(open), toMin(close)]]; return [r, r, r, r, r, r, r]; }
// Parses common OpenStreetMap opening_hours ("Mo-Fr 09:00-20:00; Sa,Su 10:00-01:00", "24/7", "13:00-23:30")
function parseOH(str) {
  if (!str) return null;
  str = String(str).trim();
  if (str === '24/7') { const r = [[0, 1440]]; return [r, r, r, r, r, r, r]; }
  const D = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
  const week = [[], [], [], [], [], [], []];
  let any = false;
  for (let part of str.split(';')) {
    part = part.trim(); if (!part) continue;
    const m = part.match(/^([A-Za-z,\- ]+?)?\s*((?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*,?\s*)+|off|closed)$/i);
    if (!m) continue;
    let days = [0, 1, 2, 3, 4, 5, 6];
    if (m[1] && m[1].trim()) {
      days = [];
      for (const seg of m[1].toLowerCase().replace(/\s/g, '').split(',')) {
        const [a, b] = seg.split('-'); const ia = D.indexOf(a.slice(0, 2)); const ib = b ? D.indexOf(b.slice(0, 2)) : ia;
        if (ia < 0 || ib < 0) continue;
        for (let i = ia; ; i = (i + 1) % 7) { days.push(i); if (i === ib) break; }
      }
    }
    const spec = m[2].toLowerCase();
    const ranges = (spec === 'off' || spec === 'closed') ? [] : spec.split(',').map(r => r.trim()).filter(Boolean).map(r => { const [a, b] = r.split('-').map(s => s.trim()); return [toMin(a), toMin(b)]; });
    days.forEach(d => { week[d] = ranges; }); any = true;
  }
  return any ? week : null;
}
// Opening hours are switched off for now (hours from Google were unreliable, e.g. open places shown as closed)
const HOURS_ON = false;
// Azulejo look: light by default; dark is a setting (azDark)
const AZ_LIGHT_ONLY = false;
// Returns { open: bool, text } or null when unknown
function status(p, now = new Date()) {
  if (!HOURS_ON || !db.settings.hours || !p.hours) return null;
  const day = (now.getDay() + 6) % 7, prev = (day + 6) % 7, t = now.getHours() * 60 + now.getMinutes();
  for (const [o, c] of p.hours[day] || []) {
    if (c > o ? (t >= o && t < c) : (t >= o)) return { open: true, text: 'Open · until ' + fmtMin(c) };
  }
  for (const [o, c] of p.hours[prev] || []) {
    if (c <= o && t < c) return { open: true, text: 'Open · until ' + fmtMin(c) };
  }
  const later = (p.hours[day] || []).map(r => r[0]).filter(o => o > t).sort((a, b) => a - b)[0];
  if (later != null) return { open: false, text: 'Closed · opens ' + fmtMin(later) };
  for (let i = 1; i <= 7; i++) { const r = p.hours[(day + i) % 7]; if (r && r.length) return { open: false, text: 'Closed · opens ' + (i === 1 ? 'tomorrow ' : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(day + i) % 7] + ' ') + fmtMin(r[0][0]) }; }
  return { open: false, text: 'Closed' };
}

/* ---------- geography ---------- */
let me = Object.assign({}, DEFAULT_ME), haveLocation = false, liveLocation = false;
const hasCoords = p => typeof p.lat === 'number' && typeof p.lng === 'number';
function dist(p) {
  if (!hasCoords(p)) return 1e12;
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (p.lat - me.lat) * toR, dLng = (p.lng - me.lng) * toR;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(me.lat * toR) * Math.cos(p.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const fmtDist = (m) => m >= 1e11 ? '' : m < 1000 ? Math.round(m / 10) * 10 + '\u00a0m' : (m / 1000).toFixed(1) + '\u00a0km';
const AT = (() => { const m = (location.search.match(/[?&]at=(-?[\d.]+),(-?[\d.]+)/) || []); return m[1] ? { lat: +m[1], lng: +m[2] } : null; })();
function locate(center) {
  if (AT) { const first = !haveLocation; me = Object.assign({}, AT); haveLocation = true; liveLocation = true; if (center || (first && nearCity())) mapApi.center(me); if (first) whereAmI(); render(); return; }
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(pos => {
    const first = !liveLocation;
    me = { lat: pos.coords.latitude, lng: pos.coords.longitude }; haveLocation = true; liveLocation = true;
    try { localStorage.setItem('sitio.lastLoc', JSON.stringify({ lat: me.lat, lng: me.lng, at: Date.now() })); localStorage.setItem('sitio.locAsked', '1'); } catch (e) { }
    if (center || (first && nearCity())) mapApi.center(me);
    if (first) whereAmI();
    render();
  }, () => { if (center) flash('Location is off. Allow it in Settings to see spots near you.'); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
}
// On launch, never pop the phone's location question again: use where you were last time, and only ask the phone
// quietly if it already says yes. The ask happens the very first time, and whenever you tap the locate button.
function startLocation() {
  if (AT) { locate(false); return; }
  try { const L = JSON.parse(localStorage.getItem('sitio.lastLoc')); if (L && typeof L.lat === 'number' && Date.now() - L.at < 30 * 864e5) { me = { lat: L.lat, lng: L.lng }; haveLocation = true; } } catch (e) { }
  let asked = false; try { asked = localStorage.getItem('sitio.locAsked') === '1' || !!localStorage.getItem('sitio.lastLoc'); } catch (e) { }
  if (!asked) { try { localStorage.setItem('sitio.locAsked', '1'); } catch (e) { } locate(false); return; }
  try { navigator.permissions.query({ name: 'geolocation' }).then(r => { if (r.state === 'granted') locate(false); }).catch(() => { }); } catch (e) { }
}

/* ---------- install (add to home screen) ---------- */
const UA = navigator.userAgent || '';
const PREVIEW = (location.search.match(/[?&]preview=([\w-]+)/) || [])[1] || '';
const IS_IOS = PREVIEW ? PREVIEW.startsWith('ios') : (/iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const IS_ANDROID = PREVIEW ? PREVIEW.startsWith('android') : /Android/i.test(UA);
const IN_APP = !PREVIEW && /FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|LinkedInApp|GSA\//.test(UA);
const IOS26 = PREVIEW === 'ios' ? true : PREVIEW === 'ios-old' ? false : +((UA.match(/Version\/(\d+)/) || [])[1] || 0) >= 26;
const IOS_OTHER = !PREVIEW && IS_IOS && /CriOS|FxiOS|EdgiOS/.test(UA);
let STANDALONE = false; try { STANDALONE = !PREVIEW && (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true); } catch (e) { }
let installPrompt = PREVIEW === 'android' ? { prompt() { flash('Preview: on a real Android phone, Chrome now asks “Install Sitio?”'); }, userChoice: new Promise(() => {}) } : null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); if (!PREVIEW) { installPrompt = e; render(); } });
window.addEventListener('appinstalled', () => { ui.installed = true; installPrompt = null; render(); });
const appUrl = () => location.origin + location.pathname;
function skipInstallStored() { try { return sessionStorage.getItem('sitio.skipInstall') === '1'; } catch (e) { return false; } }

/* ---------- UI state ---------- */
const ui = {
  tab: 'home', filter: [], menu: null, cuisineOpen: false, selected: null,
  sheet: null, page: null, dialog: null, toast: null,
  spotsOpenNow: true, spotsSearch: '', tryNewest: false, expand: {}, add: null,
  install: !!PREVIEW || (!STANDALONE && !skipInstallStored()), installed: false
};
const city = () => db.cities.find(c => c.id === db.currentCityId) || db.cities[0];
const cur = () => (city() && city().currency) || '€';
// Centre of a city: where it was found, else the middle of its places
function cityCentre(c) {
  c = c || city(); if (!c) return null;
  if (c.lat != null) return { lat: c.lat, lng: c.lng };
  const ps = db.places.filter(p => p.cityId === c.id && hasCoords(p)); if (!ps.length) return null;
  return { lat: ps.reduce((s, x) => s + x.lat, 0) / ps.length, lng: ps.reduce((s, x) => s + x.lng, 0) / ps.length };
}
// Filter cities by city or country name; sorted by country then city so same-named towns stay apart
function cityFilter(list, q) {
  q = (q || '').trim().toLowerCase(); const out = !q ? list.slice() : list.filter(c => (c.name || '').toLowerCase().includes(q) || (c.country || '').toLowerCase().includes(q) || (c.cc || '').toLowerCase() === q);
  return q ? out.sort((a, b) => (a.country || '').localeCompare(b.country || '') || a.name.localeCompare(b.name)) : out;
}
const nearCity = () => { const cc = cityCentre(); return !cc || !haveLocation || dist(cc) < 50000; };
const cityPlaces = () => ui.globe ? db.places.slice() : db.places.filter(p => p.cityId === db.currentCityId);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
const cityLabel = () => ui.globe ? 'Worldwide' : city().name;
const cityOf = p => db.cities.find(c => c.id === p.cityId);
const placeCur = p => (p && ui.globe && cityOf(p) && cityOf(p).currency) || cur();
const byId = (id) => db.places.find(p => p.id === id);

function matches(p, filter) {
  const lt = filter.filter(f => f.startsWith('list:'));
  if (lt.length) return lt.some(t => { const l = listOf(t.slice(5)); return l && l.ids.includes(p.id); });
  // Which places: My spots (default), To try, or All (both); categories and cuisines then narrow them down
  const st = filter.includes('everything') ? 'all' : filter.includes('totry') ? 'totry' : 'spot';
  if (st !== 'all' && p.status !== st) return false;
  if (filter.includes('favs') && !p.fav) return false;
  const cats = filter.filter(f => !f.startsWith('cuisine:') && !STATUS_F.includes(f) && f !== 'favs');
  const cuis = filter.filter(f => f.startsWith('cuisine:')).map(f => f.slice(8));
  if (!cats.length && !cuis.length) return true;
  if (cuis.length && cuis.some(q => cuisList(p).includes(q))) return true;
  return catsOf(p).some(c => cats.includes(c));
}
const myLists = () => db.lists || (db.lists = []);
if (ui.spotsView === 'friends') ui.spotsView = 'places';
if (ui.tab === 'account') ui.tab = 'friends';
const listOf = id => myLists().find(l => l.id === id);
// Everyone has one built-in list that can't be deleted: spots in it stay on your own map but won't be shown to friends
const HIDDEN = 'l-hidden', isHidden = l => l && l.id === HIDDEN;
function ensureHidden() {
  if (!myLists().some(isHidden)) db.lists.unshift({ id: HIDDEN, name: 'Hidden from friends', emoji: '🔒', ids: [], createdAt: Date.now(), updatedAt: 1, system: true });
  else { const h = listOf(HIDDEN), i = db.lists.indexOf(h); if (i > 0) { db.lists.splice(i, 1); db.lists.unshift(h); } }
  if (db.deleted) delete db.deleted[HIDDEN];
}
ensureHidden();
const LIST_EMOJI = ['❤️', '🍷', '☀️', '🌧️', '🎉', '🧳', '🍝', '🌮', '☕', '🍸', '🌿', '🏖️', '🎶', '💸', '⭐', '👀'];
function touchList(l) { l.updatedAt = Date.now(); save(); }
// A place can be several categories at once (e.g. a restaurant and a cocktail bar); p.cat stays the main one
function catsOf(p) { return p.cats && p.cats.length ? p.cats : (p.cat ? [p.cat] : []); }
const catNames = p => catsOf(p).map(c => catOf(c).name).join(' & ');
// The second choice after category depends on it: cuisine for restaurants, ambience for bars, cafés and clubs, sport, or vibe
const DETAIL = {
  restaurant: { label: 'Cuisine', opts: CUISINES },
  bar: { label: 'Ambience', opts: ['Calm', 'Energetic', 'Crowded', 'Private', 'Cosy', 'Live music', 'Big', 'Small'] },
  cafe: { label: 'Ambience', opts: ['Calm', 'Energetic', 'Crowded', 'Private', 'Cosy', 'Live music', 'Big', 'Small'] },
  club: { label: 'Ambience', opts: ['Calm', 'Energetic', 'Crowded', 'Private', 'Cosy', 'Live music', 'Big', 'Small'] },
  padel: { label: 'Sport', opts: ['Football', 'Padel', 'Tennis', 'Running', 'Gym', 'Basketball', 'Climbing', 'Swimming', 'Yoga', 'Cycling'] },
  chill: { label: 'Vibe', opts: ['Scenic', 'Social', 'Quiet', 'Nature'] }
};
const detailOpts = cats => [...new Set(cats.flatMap(c => (DETAIL[c] || { opts: [] }).opts))];
function detailChips(cats, picked, act) {
  const seen = new Set(); let h = '';
  cats.forEach(c => { const d = DETAIL[c]; if (!d || seen.has(d.label)) return; seen.add(d.label);
    h += `<label class="field-label">${d.label} <span style="text-transform:none;letter-spacing:0;font-weight:600;opacity:.7">· optional, pick any</span></label><div class="chips">${d.opts.map(o => `<button class="chip ${picked.includes(o) ? 'on' : ''}" data-act="${act}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`; });
  return h;
}
// One category by default; "Select more than one" lets a place be several (e.g. a restaurant that's also a bar)
function pickCat(cur, v, multi) { const n = !multi ? [v] : cur.includes(v) ? (cur.length > 1 ? cur.filter(x => x !== v) : cur) : cur.concat(v); return n; }
const keepDetail = (cats, list) => list.filter(x => detailOpts(cats).includes(x) || !Object.values(DETAIL).some(d => d.opts.includes(x)));
const STATUS_F = ['everything', 'totry', 'spots'];
// Favourites: one polished gold star used everywhere (map pins, menu, buttons); the gradient lives once in the page
const GOLD_STAR = '<svg class="gstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.5l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
function cuisList(p) { return (p.cuisine || '').split(',').map(s => s.trim()).filter(Boolean); }
function catMatch(p, cats) {
  const lt = cats.filter(f => f.startsWith('list:'));
  if (lt.length && !lt.some(t => { const l = listOf(t.slice(5)); return l && l.ids.includes(p.id); })) return false;
  cats = cats.filter(f => !STATUS_F.includes(f) && f !== 'favs' && !f.startsWith('list:')); if (!cats.length) return true;
  const cuis = cats.filter(f => f.startsWith('cuisine:')).map(f => f.slice(8));
  if (cuis.length && cuis.some(q => cuisList(p).includes(q))) return true;
  return catsOf(p).some(c => cats.includes(c));
}
function filterLabel(filter, inTab) {
  if (inTab) { filter = filter.filter(f => !STATUS_F.includes(f) && f !== 'favs'); if (!filter.length) return 'All'; }
  if (!filter.length) return 'My spots';
  const cuis = filter.filter(f => f.startsWith('cuisine:')).map(f => f.slice(8));
  const parts = [];
  if (!inTab && !filter.some(f => f.startsWith('list:'))) parts.push(filter.includes('everything') ? 'All' : filter.includes('totry') ? 'To try' : 'My spots');
  if (!inTab && filter.includes('favs')) parts.push('Favourites');
  CATS.forEach(c => {
    if (c.id === 'restaurant' && cuis.length) parts.push(cuis.length === 1 ? 'Restaurants · ' + cuis[0] : 'Restaurants · ' + cuis.length + ' cuisines');
    else if (filter.includes(c.id)) parts.push(c.plural);
  });
  filter.filter(f => f.startsWith('list:')).forEach(t => { const l = listOf(t.slice(5)); if (l) parts.push(l.emoji + ' ' + l.name); });
  return parts.join(', ');
}
function toggleFilter(token) {
  let f = ui.filter.slice();
  if (token === 'reset') f = [];
  else if (token === 'cats-all') f = f.filter(x => STATUS_F.includes(x) || x === 'favs');
  else if (STATUS_F.includes(token)) { f = f.filter(x => !STATUS_F.includes(x) && !x.startsWith('list:')); if (token !== 'spots') f.push(token); return (ui.filter = f); }
  else if (f.includes(token)) f = f.filter(x => x !== token);
  else f.push(token);
  if (token.startsWith('cuisine:')) f = f.filter(x => x !== 'restaurant');
  if (token === 'restaurant') f = f.filter(x => !x.startsWith('cuisine:'));
  if (token.startsWith('list:') && f.includes(token)) f = f.filter(x => x === token || x.startsWith('list:'));
  else if (!token.startsWith('list:') && token !== 'reset' && token !== 'cats-all') f = f.filter(x => !x.startsWith('list:'));
  ui.filter = f;
}

/* ---------- small renderers ---------- */
// Thumbnail: the one you picked, else the most recently uploaded memory
function coverOf(p) {
  const ms = p.memories || [];
  if (p.thumb && ms.some(m => m.id === p.thumb.id)) return p.thumb.id;
  return (ms.length && ms[ms.length - 1].id) || (p.photos && p.photos[0]) || null;
}
// No photo yet: a soft tile pattern with the category icon
const tileArt = (p, pin) => `<div class="ph-tile ph-fill"><span>${pin ? ICON.pin : (ICON.cat[catsOf(p)[0]] || ICON.cat[p.cat] || ICON.cat.restaurant)}</span></div>`;
const art = (p) => {
  const id = coverOf(p);
  if (id) { const u = photoUrl(id); if (u) return `<img src="${esc(u)}" alt="">`; }
  return tileArt(p);
};
const priceHtml = (n, p) => { const c = placeCur(p); return `<span class="price"><span class="on">${c.repeat(n)}</span><span class="off">${c.repeat(3 - n)}</span></span>`; };
const metaLine = (p, withDist = true) => [catNames(p), p.cuisine || '', p.area, ui.globe && cityOf(p) ? cityOf(p).name : '', withDist ? fmtDist(dist(p)) : ''].filter(Boolean).join(' · ');
const gLink = (p) => p.googleId ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${encodeURIComponent(p.googleId)}` : `https://www.google.com/maps/dir/?api=1&destination=${+p.lat},${+p.lng}`;
const aLink = (p) => hasCoords(p) ? `https://maps.apple.com/?daddr=${+p.lat},${+p.lng}&q=${encodeURIComponent(p.name)}` : `https://maps.apple.com/?q=${encodeURIComponent(p.name)}`;
const dirButtons = (p) => {
  // One button: opens your chosen maps app (Settings → Directions open in)
  return `<a class="big-btn primary-btn dir-one" href="${db.settings.dirApp === 'apple' ? aLink(p) : gLink(p)}" target="_blank" rel="noopener">${ICON.nav}Directions</a>`;
};
// To try and friends' spots: look at it on Sitio's map first; Directions hands off to your maps app
const mapDirButtons = (p, act, extra = '') => `<div class="btn-grid"><button class="big-btn primary-btn" data-act="${act}" ${extra}>${ICON.map}View on map</button><a class="big-btn sec-btn" href="${db.settings.dirApp === 'apple' ? aLink(p) : gLink(p)}" target="_blank" rel="noopener">${ICON.nav}Directions</a></div>`;
const hoursLine = (p) => {
  const s = status(p);
  if (!HOURS_ON || !db.settings.hours) return '';
  if (!s) return `<button class="link-btn muted" data-act="hours" data-id="${esc(p.id)}" style="font-weight:700;font-size:13px">+ Add opening hours</button>`;
  return `<div class="hours ${s.open ? '' : 'closed'}"><span class="dot"></span>${esc(s.text)}</div>`;
};

/* ---------- map (sample map, or Google Maps when a key is set) ---------- */
const mapApi = (() => {
  const el = document.createElement('div'); el.className = 'map';
  let mode = 'mock', gmap = null, overlay = null, center = Object.assign({}, cityCentre() || DEFAULT_ME), k = 0.13; // px per metre
  const pinsEl = document.createElement('div'); pinsEl.className = 'pins';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'streets');
  const meEl = document.createElement('div'); meEl.className = 'me-dot';

  // Deterministic fake streets around Madrid for the sample map
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const streets = []; for (let i = 0; i < 90; i++) { const lat = 40.395 + rnd() * 0.05, lng = -3.73 + rnd() * 0.06, ang = rnd() * Math.PI, len = 0.003 + rnd() * 0.012; streets.push([lat, lng, lat + Math.sin(ang) * len, lng + Math.cos(ang) * len * 1.3, rnd() < 0.18]); }
  const labels = [['MALASAÑA', 40.4265, -3.7045], ['CHUECA', 40.4228, -3.6975], ['SOL', 40.4172, -3.7035], ['LA LATINA', 40.4115, -3.7100], ['LAVAPIÉS', 40.4092, -3.7015], ['RETIRO', 40.4150, -3.6840], ['SALAMANCA', 40.4290, -3.6800], ['CHAMBERÍ', 40.4340, -3.7030]];
  const proj = (lat, lng) => { const w = el.clientWidth || 390, h = el.clientHeight || 844; return [w / 2 + (lng - center.lng) * Math.cos(center.lat * Math.PI / 180) * 111320 * k, h / 2 - (lat - center.lat) * 110540 * k]; };

  function drawMock() {
    const P = (a, b) => proj(a, b).map(n => n.toFixed(1)).join(',');
    let s = `<rect width="100%" height="100%" fill="${document.body.classList.contains('light') ? '#EFE7DA' : '#141418'}"/>`;
    const park = [[40.4195, -3.6880], [40.4195, -3.6795], [40.4085, -3.6800], [40.4090, -3.6895]].map(q => P(q[0], q[1])).join(' ');
    const LT = document.body.classList.contains('light');
    s += `<polygon points="${park}" fill="${LT ? '#D9E6C8' : '#1A2620'}"/>`;
    const river = [[40.44, -3.7215], [40.425, -3.7225], [40.41, -3.7195], [40.40, -3.7150], [40.39, -3.7080]].map(q => P(q[0], q[1])).join(' ');
    s += `<polyline points="${river}" fill="none" stroke="${LT ? '#C9DBEA' : '#182434'}" stroke-width="${Math.max(8, 140 * k)}" stroke-linecap="round"/>`;
    streets.forEach(([a, b, c, d, major]) => { const [x1, y1] = proj(a, b), [x2, y2] = proj(c, d); s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${major ? (LT ? '#FFFFFF' : '#2A2A33') : (LT ? '#F8F2E8' : '#202027')}" stroke-width="${major ? 6 : 2.5}" stroke-linecap="round"/>`; });
    labels.forEach(([t, a, b]) => { const [x, y] = proj(a, b); s += `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" font-family="Manrope,sans-serif" font-size="10" font-weight="700" letter-spacing="1.6" fill="${LT ? '#B8AA98' : '#8A8A94'}" text-anchor="middle">${t}</text>`; });
    svg.innerHTML = s;
  }
  let pinMap = new Map();
  function placePins(list, selected) {
    pinMap = new Map(list.map(p => [p.id, p]));
    pinsEl.innerHTML = list.map(p => {
      const st = status(p); const closed = p.status === 'spot' && st && !st.open;
      if (p._friend) return `<div class="pin friend" data-pin="${esc(p.id)}"><button class="ring" data-act="pin" data-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${esc(p._friend.ownerName || 'a friend')}’s spot"><span class="fr-pin">${esc(((p._friend.ownerName || '?')[0] || '?').toUpperCase())}</span></button><div class="label">${esc(p.name)}</div></div>`;
      return `<div class="pin ${p.status === 'totry' ? 'totry' : ''} ${closed ? 'closed' : ''} ${selected === p.id ? 'selected' : ''}" data-pin="${esc(p.id)}">
        <button class="ring" data-act="pin" data-id="${esc(p.id)}" aria-label="${esc(p.name)}${p.fav ? ', favourite' : ''}">${p.status === 'totry' && !(p.photos && p.photos.length) ? ART.totry : art(p)}</button>
        <div class="label ${p.name.length > 28 ? 'wide' : ''}"><span class="lt">${p.fav ? `<span class="lbl-star">${GOLD_STAR}</span>` : ''}${esc(p.name)}</span></div>${closed && selected === p.id ? `<div class="sub">${esc(st.text)}</div>` : ''}</div>`;
    }).join('');
    fitLabels(); if (document.fonts && !fitLabels.fontHook) { fitLabels.fontHook = 1; document.fonts.ready.then(() => { fitLabels(); positionPins(); }); }
    positionPins();
  }
  // Two-line names: shrink the pill to the longest line so there's no empty space either side
  function fitLabels() {
    pinsEl.querySelectorAll('.pin .label').forEach(l => {
      const t = l.querySelector('.lt'); l.style.width = ''; l.style.maxWidth = ''; if (!t || t.offsetHeight < 17) return;
      // Names that would need three lines get a wider pill so they fit on two
      if (t.scrollHeight > (parseFloat(getComputedStyle(t).lineHeight) || 13) * 2 + 2) { l.style.maxWidth = '185px'; t.style.textWrap = 'wrap'; if (t.scrollHeight > (parseFloat(getComputedStyle(t).lineHeight) || 13) * 2 + 2) return; }
      try { const r = document.createRange(); r.selectNodeContents(t); const top = t.getBoundingClientRect().top, lh = parseFloat(getComputedStyle(t).lineHeight) || 13; const lines = {};
        for (const b of r.getClientRects()) { const k = Math.floor((b.top - top) / lh); if (k > 1 || b.width < 1) continue; lines[k] = Math.max(lines[k] || 0, b.right) - 0; lines['l' + k] = Math.min(lines['l' + k] == null ? 1e9 : lines['l' + k], b.left); }
        let w = 0; [0, 1].forEach(k => { if (lines[k] != null) w = Math.max(w, lines[k] - lines['l' + k]); }); if (w) l.style.width = Math.ceil(w + 23) + 'px'; } catch (e) { }
    });
  }
  function positionPins() {
    if (mode === 'mock') {
      pinsEl.querySelectorAll('.pin').forEach(n => { const p = pinMap.get(n.dataset.pin); if (!p) return; const [x, y] = proj(p.lat, p.lng); n.style.left = x + 'px'; n.style.top = y + 'px'; });
      const [mx, my] = proj(me.lat, me.lng); meEl.style.left = mx + 'px'; meEl.style.top = my + 'px';
    } else if (overlay && overlay.getProjection()) {
      const pr = overlay.getProjection();
      pinsEl.querySelectorAll('.pin').forEach(n => { const p = pinMap.get(n.dataset.pin); if (!p) return; const pt = pr.fromLatLngToDivPixel(new google.maps.LatLng(p.lat, p.lng)); n.style.left = pt.x + 'px'; n.style.top = pt.y + 'px'; });
      const m = pr.fromLatLngToDivPixel(new google.maps.LatLng(me.lat, me.lng)); meEl.style.left = m.x + 'px'; meEl.style.top = m.y + 'px';
    }
  }
  let pinClickAt = 0;
  // Remember a pin tap as soon as the finger lands, so Google's map tap (which can fire first) doesn't close the open place
  ['pointerdown', 'touchstart'].forEach(ev => pinsEl.addEventListener(ev, e => { if (e.target.closest('.ring')) pinClickAt = Date.now(); }, { capture: true, passive: true }));
  pinsEl.addEventListener('click', e => {
    const r = e.target.closest('.ring'); if (!r) return;
    e.stopPropagation(); pinClickAt = Date.now();
    if (gated()) return;
    if (ui.world) { ui.wSel = r.dataset.id; ui.menu = null; const wp = pinMap.get(ui.wSel); if (wp) api.focus(wp); render(); return; }
    const fp = pinMap.get(r.dataset.id); if (fp && fp._friend) { ui.fspot = fp._friend; ui.sheet = 'friendspot'; ui.selected = null; ui.menu = null; render(); return; }
    ui.selected = r.dataset.id; ui.sheet = 'spot'; ui.menu = null; const sp = byId(ui.selected); if (sp) api.focus(sp); render();
  });
  function initMock() {
    el.appendChild(svg); el.appendChild(pinsEl); el.appendChild(meEl);
    let drag = null, pinchD = 0; const pts = new Map();
    el.addEventListener('pointerdown', e => { if (e.target.closest('.ring')) return; pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, c: Object.assign({}, center), moved: false }; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinchD = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    el.addEventListener('pointermove', e => {
      if (!drag || !pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinchD) { k = Math.min(0.6, Math.max(0.03, k * d / pinchD)); pinchD = d; redraw(); } return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      center = { lat: drag.c.lat + dy / (110540 * k), lng: drag.c.lng - dx / (111320 * k * Math.cos(drag.c.lat * Math.PI / 180)) }; redraw();
    });
    const end = e => { pts.delete(e.pointerId); if (drag && !drag.moved && !e.target.closest('.ring') && (ui.selected || ui.menu)) { ui.selected = null; ui.sheet = null; ui.menu = null; render(); } if (!pts.size) drag = null; pinchD = 0; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', e => { e.preventDefault(); k = Math.min(0.6, Math.max(0.03, k * (e.deltaY < 0 ? 1.1 : 0.9))); redraw(); }, { passive: false });
    window.addEventListener('resize', redraw);
  }
  function redraw() { if (mode === 'mock') drawMock(); positionPins(); }
  const LIGHT = [{ elementType: 'geometry', stylers: [{ color: '#EFE7DA' }] }, { elementType: 'labels.text.fill', stylers: [{ color: '#A99A8A' }] }, { elementType: 'labels.text.stroke', stylers: [{ color: '#EFE7DA' }] }, { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] }, { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] }, { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#F6DCC4' }] }, { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#C9DBEA' }] }, { featureType: 'poi', stylers: [{ visibility: 'off' }] }, { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#D9E6C8' }] }, { featureType: 'transit', stylers: [{ visibility: 'off' }] }, { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] }];
  const DARK = [{ elementType: 'geometry', stylers: [{ color: '#171B23' }] }, { elementType: 'labels.text.fill', stylers: [{ color: '#8A8A94' }] }, { elementType: 'labels.text.stroke', stylers: [{ color: '#141418' }] }, { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#24242B' }] }, { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#2A2A33' }] }, { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#33333C' }] }, { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#182434' }] }, { featureType: 'poi', stylers: [{ visibility: 'off' }] }, { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#1A2620' }] }, { featureType: 'transit', stylers: [{ visibility: 'off' }] }, { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] }];
  function initGoogle() {
    window.__sitioGmapsReady = () => {
      mode = 'google';
      const gEl = document.createElement('div'); gEl.style.cssText = 'position:absolute;inset:0'; el.appendChild(gEl);
      gmap = new google.maps.Map(gEl, { center: haveLocation && nearCity() ? me : center, zoom: haveLocation && nearCity() ? 15 : 13, disableDefaultUI: true, keyboardShortcuts: false, clickableIcons: false, gestureHandling: 'greedy', styles: db.settings.azDark ? DARK : LIGHT, backgroundColor: db.settings.azDark ? '#171B23' : '#EFE7DA' });
      overlay = new google.maps.OverlayView();
      overlay.onAdd = function () { this.getPanes().overlayMouseTarget.appendChild(pinsEl); this.getPanes().overlayMouseTarget.appendChild(meEl); pinsEl.style.pointerEvents = 'none'; };
      overlay.draw = positionPins; overlay.onRemove = () => {};
      overlay.setMap(gmap);
      gmap.addListener('click', () => { if (Date.now() - pinClickAt < 700) return; if (ui.selected || ui.menu) { ui.selected = null; ui.sheet = null; ui.menu = null; render(); } });
      render();
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CFG.googleMapsKey)}&v=weekly&libraries=places&loading=async&callback=__sitioGmapsReady`;
    s.async = true; s.onerror = () => { flash('Google Maps didn’t load. Showing the sample map.'); initMock(); redraw(); };
    document.head.appendChild(s);
  }
  const api = {
    el,
    init() { if (CFG.googleMapsKey) initGoogle(); else { initMock(); } },
    update(list, selected) { if (mode === 'mock') drawMock(); placePins(list, selected); },
    center(c) { center = { lat: c.lat, lng: c.lng }; if (gmap) { gmap.panTo(center); if (gmap.getZoom() < 14) gmap.setZoom(15); } else redraw(); },
    fit(list) {
      list = list.filter(hasCoords); if (!list.length) return;
      if (gmap) { const b = new google.maps.LatLngBounds(); list.forEach(p => b.extend({ lat: p.lat, lng: p.lng })); gmap.fitBounds(b, 60); if (list.length === 1) gmap.setZoom(14); }
      else { center = { lat: list.reduce((s, p) => s + p.lat, 0) / list.length, lng: list.reduce((s, p) => s + p.lng, 0) / list.length }; redraw(); }
    },
    getCenter() { if (gmap) { const c = gmap.getCenter(); return { lat: c.lat(), lng: c.lng() }; } return Object.assign({}, center); },
    flyOut(c, z) { center = { lat: c.lat, lng: c.lng }; if (!gmap) return redraw(); const step = () => { const cz = gmap.getZoom(); if (cz <= z) return; gmap.setZoom(Math.max(z, cz - 2)); setTimeout(step, 260); }; gmap.panTo(center); setTimeout(step, 150); },
    view(c, z) { center = { lat: c.lat, lng: c.lng }; if (gmap) { gmap.setCenter(center); gmap.setZoom(z); } else redraw(); },
    // Puts a place in the upper part of the screen so it stays visible above a bottom sheet
    focus(c) { const h = el.clientHeight || 844; if (gmap) { gmap.panTo(c); gmap.panBy(0, h * 0.22); } else { center = { lat: c.lat - (h * 0.22) / (110540 * k), lng: c.lng }; redraw(); } },
    setStyle() { const dk = !!db.settings.azDark; if (gmap) gmap.setOptions({ styles: dk ? DARK : LIGHT, backgroundColor: dk ? '#171B23' : '#EFE7DA' }); },
    get google() { return mode === 'google'; }
  };
  return api;
})();

/* ---------- views ---------- */
function tabbar() {
  const n = cityPlaces().filter(p => p.status === 'totry').length;
  const t = (id, label, iconName, extra = '') => {
    const on = ui.tab === id;
    const ic = iconName === 'totry' ? icon('totry', on ? '#FF5A4E' : 'none', on ? '#FF5A4E' : 'currentColor') : icon(iconName, on ? 'currentColor' : 'none');
    return `<button class="${on ? 'on' : ''}" data-act="tab" data-tab="${id}" aria-label="${label}">${ic}${label}${extra}</button>`;
  };
  return `<nav class="tabbar glass" aria-label="Main">${t('home', 'Home', 'home')}${t('spots', 'Spots', 'spots')}${t('totry', 'To try', 'totry', n && ui.tab !== 'totry' ? `<span class="badge">${n}</span>` : '')}${t('friends', 'Friends', 'friendsTab', (friendsTodo() || recapNew()) && ui.tab !== 'friends' ? '<span class="badge dot" aria-label="Something new in Friends"></span>' : '')}</nav>`;
}

function homeView() {
  const list = cityPlaces().filter(p => matches(p, ui.filter));
  const spots = list.filter(p => p.status === 'spot');
  const openN = spots.filter(p => { const s = status(p); return !s || s.open; }).length;
  const onlyTry = ui.filter.includes('totry') && !ui.filter.includes('spots');
  const pillCls = onlyTry ? 'totry' : (ui.menu === 'home' ? 'active' : '');
  return `
  <div class="top">
    <button class="city-title" data-act="cities" aria-label="Change city"><span>${esc(cityLabel())}</span>${ICON.chevDown}</button>
    <div class="filter-wrap"><button class="filter-pill ${pillCls} ${pillCls ? '' : 'glass'}" data-act="menu" data-menu="home">${ICON.filter}<span class="txt">${esc(filterLabel(ui.filter))}</span>${ICON.chevDown}</button>${ui.filter.length ? `<button class="filter-x round glass" data-act="filt" data-f="reset" aria-label="Back to My spots">${ICON.close}</button>` : ''}</div>
    <div class="top-right">
      <button class="round glass" data-act="search" aria-label="Search your spots">${ICON.search}</button>
      <button class="round primary-btn" data-act="add" aria-label="Add a spot" style="box-shadow:0 8px 24px rgba(0,0,0,.5)">${ICON.plus}</button>
    </div>
  </div>
  ${hereMemoryChip()}
  <div class="map-bottom">
    ${ui.friendsLayer && !ui.world ? `<button class="open-chip glass fr-exit" data-act="friendlayeroff" aria-label="Back to your spots"><span class="dot" style="background:#7FD8C6"></span>${ui.friendOnly ? esc(fname(((ui.friends && ui.friends.friends || []).find(f => f.id === ui.friendOnly) || {}).name)) + '’s spots' : 'Friends’ spots'}${ICON.close}</button>` : onlyTry ? `<div class="open-chip glass"><span class="dot" style="background:var(--coral)"></span>${list.length} to try</div>` : (list.length ? `<div class="open-chip glass"><span class="dot"></span>${ui.filter.includes('everything') ? plural(spots.length, 'spot') + ' · ' + (list.length - spots.length) + ' to try' : plural(spots.length, 'spot')}</div>` : '<span></span>')}
    <button class="locate round glass" data-act="locate" aria-label="Centre on my location" style="color:var(--blue)">${ICON.nav}</button>
  </div>
  ${ui.menu === 'home' ? filterMenu() : ''}`;
}

function filterMenu() {
  const f = ui.filter; const cuis = f.filter(x => x.startsWith('cuisine:')).map(x => x.slice(8));
  const used = [...new Set(CUISINES.concat((ui.world ? worldList() : cityPlaces()).filter(p => catsOf(p).includes('restaurant')).flatMap(cuisList).filter(x => !detailOpts(['bar', 'padel', 'chill']).includes(x))))];
  let h = `<div class="menu" role="menu" aria-label="Show on map">`;
  const isList = f.some(x => x.startsWith('list:')), sAll = !isList && f.includes('everything'), sTry = !isList && f.includes('totry'), sSpots = !isList && !sAll && !sTry;
  const inTab = ui.menu === 'spots' || ui.menu === 'try';
  if (inTab) { const none = !f.some(x => !STATUS_F.includes(x) && x !== 'favs'); h += `<button class="${none ? 'on' : ''}" data-act="filt" data-f="cats-all">All${none ? ICON.check : ''}</button><div class="sep"></div>`; }
  else {
  h += `<button class="${sAll ? 'on' : ''}" data-act="filt" data-f="everything">All${sAll ? ICON.check : ''}</button>`;
  h += `<button class="${sSpots ? 'on' : ''}" data-act="filt" data-f="spots" style="font-weight:800;color:var(--text)"><span style="display:flex;align-items:center;gap:8px"><span class="dot" style="background:var(--text)"></span>My spots</span>${sSpots ? ICON.check : ''}</button>`;
  h += `<button class="${sTry ? 'on' : ''}" data-act="filt" data-f="totry" style="color:var(--coral-soft)"><span style="display:flex;align-items:center;gap:8px"><span class="dot" style="background:var(--coral)"></span>To try</span>${sTry ? ICON.check : ''}</button>`;
  if (!isList) { const fv = f.includes('favs'); h += `<button class="${fv ? 'on' : ''} menu-fav" data-act="filt" data-f="favs"><span style="display:flex;align-items:center;gap:8px"><span class="mf-star">${GOLD_STAR}</span>Favourites</span>${fv ? ICON.check : ''}</button>`; }
  h += `<div class="sep"></div>`;
  }
  CATS.forEach(c => {
    const on = f.includes(c.id) || (c.id === 'restaurant' && cuis.length);
    if (c.id === 'restaurant') {
      h += `<button class="${on ? 'on' : ''}" data-act="filt" data-f="restaurant">Restaurants<span style="display:flex;align-items:center;gap:6px">${cuis.length ? `<span class="sub">${cuis.length === 1 ? esc(cuis[0]) : cuis.length + ' cuisines'}</span>` : ''}${f.includes('restaurant') ? ICON.check : ''}<span data-act="cuisines" style="display:flex;padding:8px;margin:-8px">${ui.cuisineOpen ? ICON.chevDown : ICON.chevRight}</span></span></button>`;
      if (ui.cuisineOpen) used.forEach(q => { const o = cuis.includes(q); h += `<button class="indent ${o ? 'on' : ''}" data-act="filt" data-f="cuisine:${esc(q)}">${esc(q)}${o ? ICON.check : ''}</button>`; });
      if (ui.cuisineOpen && !used.length) h += `<button class="indent" disabled><span class="sub">No cuisines saved yet</span></button>`;
    } else h += `<button class="${on ? 'on' : ''}" data-act="filt" data-f="${esc(c.id)}">${c.plural}${on ? ICON.check : ''}</button>`;
  });
  if (myLists().length && !ui.world && ui.menu !== 'try') { h += `<div class="sep"></div><div class="menu-head">My lists</div>`; myLists().forEach(l => { const on = f.includes('list:' + l.id); h += `<button class="${on ? 'on' : ''}" data-act="filt" data-f="list:${esc(l.id)}"><span style="display:flex;align-items:center;gap:8px"><span>${esc(l.emoji)}</span>${esc(l.name)}</span>${on ? ICON.check : ''}</button>`; }); }
  return h + `</div>`;
}

// Admin world map: everyone's places, ids made unique per person
function worldList() {
  const out = [];
  (ui.adminData || []).forEach(u => { const d = u.data || {}; const who = (d.user && d.user.name) || u.email || 'Someone';
    (d.places || []).forEach(p => { if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return; const c = (d.cities || []).find(x => x.id === p.cityId);
      out.push(Object.assign({}, p, { id: u.user_id + ':' + p.id, photos: [], _src: p, _city: c, _cur: (c && c.currency) || '€', _who: who })); }); });
  return out;
}
function worldView() {
  const all = worldList(), users = (ui.adminData || []).length;
  const spots = all.filter(p => p.status === 'spot').length, tries = all.filter(p => p.status === 'totry').length;
  const shown = all.filter(p => matches(p, ui.filter)).length;
  const pillCls = ui.menu === 'world' ? 'active' : '';
  return `<div class="top">
    <div class="world-head glass"><button class="round sec-btn" style="width:40px;height:40px;flex:none" data-act="worldexit" aria-label="Back to admin">${ICON.back}</button>
      <div style="min-width:0"><div style="font-size:17px;font-weight:800">World map</div><div style="font-size:12px;font-weight:700;color:var(--text-2)">${users} ${users === 1 ? 'user' : 'users'} · ${spots} spots · ${tries} to try</div></div></div>
    <div class="filter-wrap" style="top:72px"><button class="filter-pill ${pillCls} ${pillCls ? '' : 'glass'}" data-act="menu" data-menu="world">${ICON.filter}<span class="txt">${esc(filterLabel(ui.filter))}</span>${ICON.chevDown}</button>${ui.filter.length ? `<button class="filter-x round glass" data-act="filt" data-f="reset" aria-label="Back to My spots">${ICON.close}</button>` : ''}</div>
  </div>
  <div class="map-bottom"><div class="open-chip glass"><span class="dot" style="background:#F5B83D"></span>${shown} shown</div><button class="locate round glass" data-act="worldfit" aria-label="Show everything" style="color:var(--blue)">${ICON.map}</button></div>
  ${ui.menu === 'world' ? filterMenu().replace('class="menu"', 'class="menu" style="top:calc(var(--safe-top) + 126px)"') : ''}`;
}
// Memories: photos of you at the place, kept with the date they were taken
const toLocalInput = t => { const d = new Date(t || Date.now()); const z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()); };
const fromLocalInput = v => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(v || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() : null; };
const fmtWhen = t => { const d = new Date(t); return d.toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }); };
// Top of a place: your memories first, with a big "add" tile; the place's illustration only until you add one
function memoryStrip(p) {
  const ms = (p.memories || []).slice().sort((a, b) => b.at - a.at);
  const old = (p.photos || []).map(id => ({ id, at: 0 }));
  const input = `<input type="file" accept="image/*" multiple hidden data-memory="${esc(p.id)}">`;
  const add = `<label class="ms-add ${ms.length ? '' : 'first'}"><span class="ms-cam">📸</span><span class="ms-txt"><b>${ms.length ? 'Add another' : (p.status === 'totry' ? 'Went? Add a memory' : 'Add a memory')}</b><span>${ms.length ? 'Photo of you here' : 'A photo of you here, saved with the date'}</span></span>${input}</label>`;
  const cov = coverOf(p);
  const tiles = ms.concat(old).map(m => { const u = photoUrl(m.id); return `<button class="ms-item" data-act="memview" data-id="${esc(p.id)}" data-m="${esc(m.id)}">${m.id === cov && ms.length > 1 ? '<span class="ms-cov">Thumbnail</span>' : ''}${u ? `<img src="${esc(u)}" alt="">` : (m.cloud ? '<span class="mem-gone">Loading…</span>' : '<span class="mem-gone">On another phone</span>')}${m.at ? `<span class="mem-date">${esc(new Date(m.at).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: '2-digit' }))}</span>` : ''}</button>`; }).join('');
  const blank = '';
  return `<div class="ms-wrap"><div class="ms-head"><span>📸 Memories${ms.length ? ' · ' + ms.length : ''}</span>${ms.length ? `<span class="ms-last">Last: ${esc(new Date(ms[0].at).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }))}</span>` : ''}</div><div class="ms-strip">${ms.length || old.length ? '' : add}${tiles}${blank}</div></div>`;
}
function memoriesHtml(p) {
  const ms = (p.memories || []).slice().sort((a, b) => b.at - a.at);
  const input = `<input type="file" accept="image/*" multiple hidden data-memory="${esc(p.id)}">`;
  if (!ms.length) return `<label class="mem-cta card"><span class="mem-ic">📸</span><span style="display:flex;flex-direction:column;gap:2px"><b>${p.status === 'totry' ? 'Went here? Add a memory' : 'Been here? Add a memory'}</b><span>A photo of you there, saved with the date and time it was taken.</span></span>${input}</label>`;
  return `<div class="mem"><div class="mem-head"><span>📸 Memories · ${ms.length}</span><label class="link-btn" style="color:var(--blue);cursor:pointer">${ICON.plus}Add${input}</label></div>
    <div class="mem-strip">${ms.map(m => { const u = photoUrl(m.id); return `<button class="mem-item" data-act="memview" data-id="${esc(p.id)}" data-m="${esc(m.id)}">${u ? `<img src="${esc(u)}" alt="">` : '<span class="mem-gone">Photo on another phone</span>'}<span class="mem-date">${esc(new Date(m.at).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: '2-digit' }))}</span></button>`; }).join('')}</div></div>`;
}
// Read when a photo was actually taken (EXIF), so old photos get the right date
async function photoDate(file) {
  try {
    const buf = new DataView(await file.slice(0, 131072).arrayBuffer());
    if (buf.getUint16(0) !== 0xFFD8) throw 0;
    let o = 2;
    while (o < buf.byteLength - 4) {
      const marker = buf.getUint16(o), len = buf.getUint16(o + 2);
      if (marker === 0xFFE1 && buf.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = buf.getUint16(t) === 0x4949; const u16 = x => buf.getUint16(x, le), u32 = x => buf.getUint32(x, le);
        const readIfd = (off, want) => { const n = u16(t + off); for (let k = 0; k < n; k++) { const e = t + off + 2 + k * 12; if (u16(e) === want) return e; } return 0; };
        const str = e => { let s = ''; const at = t + u32(e + 8); for (let k = 0; k < 19; k++) s += String.fromCharCode(buf.getUint8(at + k)); return s; };
        const ifd0 = u32(t + 4); let e = 0; const ex = readIfd(ifd0, 0x8769);
        if (ex) e = readIfd(u32(ex + 8), 0x9003); if (!e) e = readIfd(ifd0, 0x0132);
        if (e) { const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(str(e)); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(); }
        break;
      }
      if ((marker & 0xFF00) !== 0xFF00) break; o += 2 + len;
    }
  } catch (e) { }
  return file.lastModified && Math.abs(Date.now() - file.lastModified) > 60000 ? file.lastModified : Date.now();
}
// Small hint on Home when you're standing at one of your places
function hereMemoryChip() {
  if (!liveLocation || ui.sheet || ui.menu) return '';
  const near = cityPlaces().filter(p => p.status === 'spot' && dist(p) < 80).sort((a, b) => dist(a) - dist(b))[0];
  if (!near) return '';
  const key = 'sitio.memAsk.' + near.id + '.' + new Date().toDateString(); try { if (localStorage.getItem(key)) return ''; } catch (e) { }
  return `<div class="mem-chip glass"><label style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer"><span style="font-size:18px">📸</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">At <b>${esc(near.name)}</b>? Add a memory</span><input type="file" accept="image/*" multiple hidden data-memory="${esc(near.id)}"></label><button class="round" data-act="memchipx" data-id="${esc(near.id)}" aria-label="Not now">${ICON.close}</button></div>`;
}
function roSheet(p, ro) {
  return `<div class="sheet" role="dialog" aria-label="${esc(p.name)}" data-swipeclose="closeadmin">
    <div class="grab"></div>
    <div class="sheet-photos"><div>${ART[p.cat] || ART.restaurant}</div><div style="background:var(--surface)"></div><div style="background:var(--surface)"></div></div>
    <div class="name-row"><div style="display:flex;align-items:center;gap:10px;min-width:0"><h2 class="big-name">${esc(p.name)}</h2>${p.status === 'totry' ? '<span class="tag">TO TRY</span>' : ''}${p.fav ? `<span class="star-btn on" style="display:flex">${ICON.star}</span>` : ''}</div></div>
    <div class="meta">${esc(metaLine(p))}</div>
    ${status(p) ? hoursLine(p) : ''}
    ${p.status === 'spot' && p.price ? `<div class="price-line"><span class="price"><span class="on">${esc(ro.cur.repeat(p.price))}</span><span class="off">${esc(ro.cur.repeat(3 - p.price))}</span></span>${PRICE_WORDS[p.price] || ''}</div>` : ''}
    ${p.note ? `<div class="note card">${esc(p.note)}</div>` : '<div style="height:14px"></div>'}
    <div class="btn-grid" style="margin-bottom:8px"><button class="big-btn primary-btn" data-act="copyspot">${ICON.check}Add to my Spots</button><button class="big-btn coral-btn" data-act="copytry">${ICON.plus}Add to my To try</button></div>
    ${dirButtons(p)}
    <p class="page-sub" style="font-size:12px;margin:10px 0 0">Saved by ${esc(ro.who)}${agoOf(p, true) ? ' · ' + esc(agoOf(p, true)) : ''}. Their photos are private.</p>
  </div>`;
}
function spotSheet(p) {
  const isTry = p.status === 'totry';
  const more = `<button class="act-more" data-act="more" data-id="${esc(p.id)}" aria-label="More">${ICON.dots}</button>`;
  const tryBtns = isTry && (ui.tab !== 'home' || ui.page);
  const first = tryBtns ? '<span></span>' : isTry
    ? `<button class="act act-save" data-act="savetry" data-id="${esc(p.id)}">${ICON.plus}<span>Save to Spots</span></button>`
    : `<button class="act ${p.fav ? 'fav-on' : ''}" data-act="fav" data-id="${esc(p.id)}" aria-pressed="${!!p.fav}">${p.fav ? GOLD_STAR : ICON.star}<span>Favourite</span></button>`;
  const cov = coverOf(p), cu = cov && photoUrl(cov);
  const fromMap = ui.tab === 'home' && !ui.page;
  const artBox = cls => `<div class="${cls} ph-tile"><span>${(ICON.cat[catsOf(p)[0]] || ICON.cat.restaurant)}</span></div>`;
  const metaRow = `<div class="meta meta-edit">${esc(metaLine(p))}<button class="pen" data-act="editcat" data-id="${esc(p.id)}" aria-label="Change category">${ICON.pen}</button></div>`;
  const priceRow = `<div class="price-line">${priceHtml(p.price, p)}${PRICE_WORDS[p.price] || (catsOf(p).includes('chill') ? 'Free' : '')}<button class="pen" data-act="editprice" data-id="${esc(p.id)}" aria-label="Edit price">${ICON.pen}</button></div>`;
  const head = fromMap
    ? `<div class="grab"></div><div class="sp-top">${cu ? `<div class="sp-thumb" role="button" data-act="memview" data-id="${esc(p.id)}" data-m="${esc(cov)}"><img src="${esc(cu)}" alt=""></div>` : artBox('sp-thumb')}<div class="sp-tt"><h2 class="big-name">${esc(p.name)}</h2>${metaRow}${priceRow}</div></div>`
    : `<div class="sp-hero2">${cu ? `<div class="sp-img" role="button" data-act="memview" data-id="${esc(p.id)}" data-m="${esc(cov)}"><img src="${esc(cu)}" alt=""></div>` : artBox('sp-img')}<button class="round sp-hb back" data-act="closesheet" aria-label="Back">${ICON.back}</button><button class="round sp-hb x" data-act="closesheet" aria-label="Close">${ICON.close}</button><h2 class="big-name sp-hn">${esc(p.name)}</h2></div><div class="sp-lip"></div>`;
  return `<div class="sheet ${isTry ? '' : fromMap ? 'sp-sheet sp-map' : 'sp-sheet sp-page'}" role="dialog" aria-label="${esc(p.name)}" ${isTry ? '' : 'data-swipeclose="closesheet"'}>
    ${isTry ? '<div class="grab"></div>' + tryCover(p) : head}
    ${isTry ? `<div class="name-row sheet-name"><h2 class="big-name">${esc(p.name)}</h2>${isTry ? '<span class="tag">TO TRY</span>' : ''}${isTry ? `<span style="margin-left:auto;flex:none;display:flex;gap:8px;align-items:center"><button class="round sec-btn mini star-btn ${p.fav ? 'on' : ''}" style="width:40px;height:40px" data-act="fav" data-id="${esc(p.id)}" aria-pressed="${!!p.fav}" aria-label="${p.fav ? 'Remove from favourites' : 'Add to favourites'}">${p.fav ? GOLD_STAR : ICON.star}</button>${more}</span>` : ''}</div>` : ''}
    ${isTry ? '' : `<div class="act-row">${first}${more}</div>`}
    ${isTry || !fromMap ? metaRow : ''}
    ${p.via ? `<div class="via-line">${ICON.friends}${p.via.id && auth ? `<button class="via-btn" data-act="openfriend" data-id="${esc(p.via.id)}">via <b>${esc(firstOf(p.via.id, p.via.name))}</b>${ICON.chevRight}</button>` : `<span>via <b>${esc(p.via.name)}</b></span>`}${reportLink('Spot from ' + p.via.name + ': ' + p.name)}</div>` : ''}
    ${hoursLine(p)}
    ${isTry || fromMap ? '' : priceRow}
    ${p.note ? `<button class="note card note-short ${ui.noteOpen === p.id ? 'open' : ''}" data-act="notetoggle" data-id="${esc(p.id)}">${esc(p.note)}</button><button class="note-priv" data-act="notepriv" data-id="${esc(p.id)}">${p.notePrivate ? ICON.lock + 'Only you can see this note · share with friends' : ICON.friends + 'Friends can see this note · make it private'}</button>` : '<div style="height:12px"></div>'}
    ${isTry ? '' : memoryStrip(p)}
    ${tryBtns ? `<div class="btn-grid"><button class="big-btn primary-btn" data-act="savetry" data-id="${esc(p.id)}">${ICON.plus}Save to Spots</button>${hasCoords(p) ? `<button class="big-btn sec-btn" data-act="trymapone" data-id="${esc(p.id)}">${ICON.map}View on map</button>` : ''}</div>` : isTry ? dirButtons(p) : `<div class="sp-bar"><div class="btn-grid dir-mem">${dirButtons(p)}<label class="big-btn sec-btn mem-btn">📸 Add memory<input type="file" accept="image/*" multiple hidden data-memory="${esc(p.id)}"></label></div></div>`}
  </div>`;
}
// To try places: same layout as Spots, with the place's picture where memories would be
function tryCover(p) {
  return `<div class="ms-wrap"><div class="ms-head"><span>📍 On your To try list</span>${p.addedAt ? `<span class="ms-last">Added ${esc(new Date(p.addedAt).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }))}</span>` : ''}</div>
    <div class="try-cover">${tileArt(p)}<span class="ms-hint">Been? Tap Save to Spots, then add a memory</span></div></div>`;
}
// Filters as a swipeable row: the filter button (all options, incl. cuisines), Favourites, All, then every category
function catChips(cats, menu, favOn, favAct) {
  const extra = cats.some(x => x.startsWith('cuisine:') || x.startsWith('detail:'));
  return `<div class="cat-chips" role="toolbar" aria-label="Filter"><button class="chip ${ui.menu === menu || extra ? 'on' : ''}" data-act="menu" data-menu="${menu}" aria-label="More filters">${ICON.filter}${ICON.chevDown}</button><button class="chip fav-chip ${favOn ? 'on' : ''}" data-act="${favAct}" aria-pressed="${!!favOn}">${favOn ? GOLD_STAR : ICON.star}Favourites</button><button class="chip ${cats.filter(x => x !== 'favs').length ? '' : 'on'}" data-act="filt" data-f="cats-all">All</button>${CATS.map(c => `<button class="chip ${cats.includes(c.id) ? 'on' : ''}" data-act="filt" data-f="${esc(c.id)}">${esc(c.plural)}</button>`).join('')}</div>`;
}
function spotsView() {
  const q = ui.spotsSearch.trim().toLowerCase();
  const cats = ui.filter.filter(f => f !== 'totry');
  let list = cityPlaces().filter(p => p.status === 'spot' && catMatch(p, cats));
  if (ui.spotsFav) list = list.filter(p => p.fav);
  if (q) list = list.filter(p => (p.name + ' ' + p.area + ' ' + p.cuisine + ' ' + p.note).toLowerCase().includes(q));
  list.sort((a, b) => dist(a) - dist(b));
  let body = '';
  if (!list.length) body = `<div class="empty card" style="border-radius:20px">${cityPlaces().some(p => p.status === 'spot') ? (ui.spotsFav && !cityPlaces().some(p => p.fav && p.status === 'spot') ? 'No favourites yet.<br>Tap the star on a spot to add it.' : 'Nothing matches right now.' + (ui.spotsOpenNow || ui.spotsFav ? '<br>Try turning off Open now or Favourites.' : '')) : (ui.globe ? 'No spots yet' : 'No spots in ' + esc(city().name) + ' yet') + '.<br>Tap + to add your first.'}</div>`;
  else if (!cats.length) {
    CATS.forEach(c => {
      const g = list.filter(p => catsOf(p).includes(c.id)); if (!g.length) return;
      body += `<div class="group"><div class="group-head"><span class="section-label">${c.plural} · ${g.length}</span></div><div class="list card">${g.map(rowSpot).join('')}</div></div>`;
    });
    const other = list.filter(p => !catsOf(p).some(id => CATS.some(c => c.id === id)));
    if (other.length) body += `<div class="group"><div class="group-head"><span class="section-label">Other · ${other.length}</span></div><div class="list card">${other.map(rowSpot).join('')}</div></div>`;
  } else {
    body = `<div class="group"><div class="group-head"><span class="section-label">${list.length} ${esc(filterLabel(cats, true).toLowerCase())} · nearest first</span></div><div class="list card">${list.map(rowSpot).join('')}</div></div>`;
  }
  return `<div class="page">
    <div class="page-head head2"><div><h1 class="page-title">Spots</h1><div class="page-sub">${cityPlaces().filter(p => p.status === 'spot').length} ${cityPlaces().filter(p => p.status === 'spot').length === 1 ? 'spot' : 'spots'} ${ui.globe ? 'worldwide' : 'in ' + esc(city().name)}</div></div><div style="display:flex;gap:8px;align-items:center"><button class="pill sec-btn" style="height:44px" data-act="cities">${esc(cityLabel())}${ICON.chevDown}</button><button class="pill primary-btn" style="height:44px;font-weight:800" data-act="add">${ICON.plus}Add</button></div></div>
    <div class="seg" role="tablist"><button class="${!ui.spotsView || ui.spotsView === 'places' ? 'on' : ''}" data-act="spview" data-v="places" role="tab">Places</button><button class="${ui.spotsView === 'lists' ? 'on' : ''}" data-act="spview" data-v="lists" role="tab">Lists${myLists().length + myGroups().length ? ` <span class="seg-n">${myLists().length + myGroups().length}</span>` : ''}</button></div>
    ${ui.spotsView === 'lists' ? listsBody() : `<label class="search card">${ICON.search}<input type="search" placeholder="Search your spots" aria-label="Search your spots" value="${esc(ui.spotsSearch)}" data-input="spotsSearch"></label>
    ${catChips(cats, 'spots', ui.spotsFav, 'favfilter')}
    ${body}`}
  </div>${ui.menu === 'spots' && (!ui.spotsView || ui.spotsView === 'places') ? filterMenu() : ''}`;
}
function listsBody() {
  const ls = myLists();
  return `<div class="list-grid">${ls.map(l => { const n = l.ids.filter(id => byId(id)).length; return `<button class="list-card card ${isHidden(l) ? 'lc-hidden' : ''}" data-act="openlist" data-id="${esc(l.id)}"><span class="lc-emoji">${isHidden(l) ? `<span class="lc-lock">${ICON.lock}</span>` : l.emoji}</span><span class="lc-name">${esc(l.name)}</span><span class="lc-n">${n} ${n === 1 ? 'place' : 'places'}${l.share ? ' · Shared' : ''}</span></button>`; }).join('')}
    ${myGroups().map(g => `<button class="list-card card lc-group" data-act="opengroup" data-id="${esc(g.id)}"><span class="lc-emoji">${esc(g.emoji)}</span><span class="lc-name">${esc(g.name)}</span><span class="lc-n">${plural((g.items || []).length, 'place')} · ${plural((g.members || []).length, 'person', 'people')}</span><span class="g-stack sm">${(g.members || []).slice(0, 4).map(m => gAv(m, 20)).join('')}</span></button>`).join('')}
    <button class="list-card new" data-act="newlist"><span class="lc-emoji">${ICON.plus}</span><span class="lc-name">New list</span><span class="lc-n">Date spots, rainy days…</span></button></div>
    ${ls.length > 1 ? '' : '<p class="page-sub" style="font-size:13px;line-height:1.45;margin-top:12px">Group places your way. Add any spot or To try place to a list from its page with the ' + ICON.list + ' button.</p>'}`;
}
function listAddRows(l, q) {
  const all = db.places.filter(p => !q || (p.name + ' ' + (p.area || '') + ' ' + (db.cities.find(c => c.id === p.cityId) || {}).name).toLowerCase().includes(q));
  const group = (title, ps) => ps.length ? `<div class="section-label" style="margin:8px 0 6px">${title} · ${ps.length}</div><div class="settings card">${ps.map(p => { const on = l.ids.includes(p.id), c = db.cities.find(x => x.id === p.cityId); return `<button class="set-row" data-act="listaddtoggle" data-id="${esc(p.id)}" style="min-height:54px"><span style="display:flex;flex-direction:column;gap:2px;text-align:left;min-width:0"><span style="font-weight:800">${esc(p.name)}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${esc([catNames(p), c && c.name].filter(Boolean).join(' · '))}</span></span><span class="check-box ${on ? 'on' : ''}">${on ? ICON.check : ''}</span></button>`; }).join('')}</div>` : '';
  const html = group('Spots', all.filter(p => p.status === 'spot')) + (isHidden(l) ? group('To try', all.filter(p => p.status === 'totry')) : '');
  return `<div style="max-height:52vh;overflow-y:auto">${html || '<p style="margin:8px 0">No places match.</p>'}</div>`;
}
function listPage(l) {
  const ps = l.ids.map(byId).filter(Boolean);
  const byCity = db.cities.map(c => ({ c, ps: ps.filter(p => p.cityId === c.id) })).filter(g => g.ps.length);
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button>${isHidden(l) ? `<span class="lc-lock sm" style="margin-left:4px">${ICON.lock}</span>` : `<span style="font-size:24px;margin-left:4px">${esc(l.emoji)}</span>`}<span style="font-size:22px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.name)}</span></div>
    <div class="row-btns" style="flex-wrap:nowrap;align-items:center"><button class="pill primary-btn" style="font-weight:800" data-act="listadd" data-id="${esc(l.id)}">${ICON.plus}Add</button><button class="pill sec-btn" data-act="listmap" data-id="${esc(l.id)}">${ICON.map}Show on map</button>${isHidden(l) ? '' : `<button class="act-more" style="margin-left:auto" data-act="more" data-list="${esc(l.id)}" aria-label="More">${ICON.dots}</button>`}</div>
    ${isHidden(l) ? `<div class="card note" style="margin:12px 0 4px;display:flex;gap:10px;align-items:flex-start"><span class="lc-lock sm">${ICON.lock}</span><span>Spots here stay on your map and in your lists. Only you can see them: when friends arrive on Sitio, they won’t see anything in this list. Remove a spot from here to unhide it.</span></div>` : ''}
    ${byCity.length ? byCity.map(g => `<div class="section-label" style="margin:12px 0 8px">${esc(g.c.name)} · ${g.ps.length}</div><div class="list card">${g.ps.map(rowSpot).join('')}</div>`).join('') : `<div class="empty card" style="border-radius:20px">${isHidden(l) ? 'Nothing hidden yet.<br>Open a spot, tap ••• → Add to a list, and choose Hidden from friends.' : 'This list is empty.<br>Open any place and tap ' + ICON.list + ' to add it here.'}</div>`}
  </div>`;
}
// Group lists live on the server: you and up to 9 friends add places together, and each place says who added it
const meId = () => auth && auth.user && auth.user.id;
const gKey = () => 'sitio.groups.' + (meId() || '');
function myGroups() { if (!auth) return []; if (!ui.groups) { try { ui.groups = JSON.parse(localStorage.getItem(gKey())) || null; } catch (e) { } } return ui.groups || []; }
const groupOf = id => myGroups().find(g => g.id === id);
let groupsBusy = null;
function loadGroups() {
  if (!auth || !cloudOn()) return Promise.resolve();
  if (groupsBusy) return groupsBusy;
  groupsBusy = sbFetch('/rest/v1/rpc/sitio_my_groups', { method: 'POST', body: '{}' }, true).then(r => {
    ui.groups = Array.isArray(r) ? r : []; ui.groupsOff = false; try { localStorage.setItem(gKey(), JSON.stringify(ui.groups)); } catch (e) { }
    if (ui.page && ui.page.group && !groupOf(ui.page.group)) ui.page = null;
    if (!ui.dialog || ui.dialog.type === 'listpick') render();
  }).catch(e => { if (!ui.groups) ui.groups = []; ui.groupsOff = e.status === 404; }).finally(() => { groupsBusy = null; });
  return groupsBusy;
}
function groupCall(fn, args) { return sbFetch('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args) }, true); }
// What a group list keeps of a place: the basics, never private notes, photos or memories
function groupSnap(p) {
  const c = db.cities.find(x => x.id === p.cityId) || {};
  return { name: p.name, cat: p.cat, cats: catsOf(p), cuisine: p.cuisine || '', area: p.area || '', lat: p.lat, lng: p.lng, googleId: p.googleId || null,
    price: p.status === 'spot' ? p.price || null : null, cityName: c.name || '', currency: c.currency || '', note: p.notePrivate ? '' : (p.note || ''), srcId: p.id };
}
const gMatch = (it, p) => it.p.srcId === p.id || (p.googleId && it.p.googleId === p.googleId) || (it.p.name === p.name && Math.abs((it.p.lat || 0) - (p.lat || 0)) < 0.0005);
const isHiddenPlace = p => ((listOf(HIDDEN) || { ids: [] }).ids || []).includes(p.id);
const gAv = (m, sz = 26) => `<span class="avatar g-av" style="width:${sz}px;height:${sz}px;font-size:${Math.round(sz * .45)}px">${m && m.avatar ? `<img src="${esc(m.avatar)}" alt="">` : esc((fname(m && m.name)[0] || '?').toUpperCase())}</span>`;
const gWho = (g, id) => id === meId() ? 'you' : fname(((g.members || []).find(m => m.id === id) || {}).name);
function groupToggle(g, p) {
  const it = (g.items || []).find(x => gMatch(x, p));
  if (it) {
    if (it.by !== meId() && g.owner !== meId()) { flash(fname(it.byName) + ' added it, so only they can take it out.'); return; }
    g.items = g.items.filter(x => x !== it); render();
    groupCall('sitio_group_remove_item', { item: it.id }).then(loadGroups).catch(e => { flash(friendly(e)); loadGroups(); });
    return;
  }
  if (isHiddenPlace(p)) { flash('This spot is hidden from friends. Take it out of Hidden from friends first.'); return; }
  g.items = [{ id: 'tmp', by: meId(), byName: db.user.name, at: Date.now(), p: groupSnap(p) }].concat(g.items || []); render();
  groupCall('sitio_group_add', { g: g.id, p: groupSnap(p) }).then(loadGroups).catch(e => { flash(friendly(e)); loadGroups(); });
}
function groupPage(g) {
  const mine = g.owner === meId(), its = g.items || [];
  const by = {}; its.forEach(it => { const k = it.p.cityName || 'Other'; (by[k] = by[k] || []).push(it); });
  const row = it => `<button class="set-row fr-spot" data-act="groupspot" data-id="${esc(g.id)}" data-item="${esc(it.id)}"><span style="display:flex;flex-direction:column;gap:2px;text-align:left;min-width:0;flex:1"><b>${esc(it.p.name)}</b><span>${esc([catNames(it.p), it.p.area].filter(Boolean).join(' · '))}</span><span class="g-by">${gAv((g.members || []).find(m => m.id === it.by) || { name: it.byName }, 18)}Added by ${esc(gWho(g, it.by))}</span></span>${ICON.chevRight}</button>`;
  const ms = g.members || [];
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:24px;margin-left:4px">${esc(g.emoji)}</span><span style="font-size:22px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:6px">${esc(g.name)}</span></div>
    <button class="g-members card" data-act="groupinvite" data-id="${esc(g.id)}"><span class="g-stack">${ms.slice(0, 5).map(m => gAv(m, 30)).join('')}</span><span style="display:flex;flex-direction:column;gap:2px;text-align:left;min-width:0;flex:1"><b>Group list · ${plural(ms.length, 'person', 'people')}</b><span>${esc(ms.slice().sort((x, y) => (y.id === meId()) - (x.id === meId())).map(m => m.id === meId() ? 'You' : fname(m.name)).join(', '))}</span></span>${ms.length < 10 ? `<span class="pill sec-btn g-addp">${ICON.plus}Add</span>` : ''}</button>
    <div class="row-btns" style="flex-wrap:nowrap;align-items:center"><button class="pill primary-btn" style="font-weight:800" data-act="groupadd" data-id="${esc(g.id)}">${ICON.plus}Add a place</button><button class="act-more" style="margin-left:auto" data-act="more" data-group="${esc(g.id)}" aria-label="More">${ICON.dots}</button></div>
    ${its.length ? Object.keys(by).map(k => `<div class="section-label" style="margin:12px 0 8px">${esc(k)} · ${by[k].length}</div><div class="settings card">${by[k].map(row).join('')}</div>`).join('')
      : `<div class="empty card" style="border-radius:20px">Nothing here yet.<br>Tap Add a place, or open any spot and tap ${ICON.list} to add it.</div>`}
    <p class="page-sub" style="font-size:12px;line-height:1.45;margin-top:14px">Everyone in this list can add places and see who added what. ${mine ? 'You made this list, so you can rename it, take places out and remove people.' : 'You can take out the places you added. Leaving takes them with you.'}</p>
  </div>`;
}
function groupAddRows(g, q) {
  const all = db.places.filter(p => !isHiddenPlace(p) && (!q || (p.name + ' ' + (p.area || '') + ' ' + (db.cities.find(c => c.id === p.cityId) || {}).name).toLowerCase().includes(q)));
  const sec = (title, ps) => ps.length ? `<div class="section-label" style="margin:8px 0 6px">${title} · ${ps.length}</div><div class="settings card">${ps.map(p => { const on = (g.items || []).some(x => gMatch(x, p)), c = db.cities.find(x => x.id === p.cityId); return `<button class="set-row" data-act="groupaddtoggle" data-id="${esc(p.id)}" style="min-height:54px"><span style="display:flex;flex-direction:column;gap:2px;text-align:left;min-width:0"><span style="font-weight:800">${esc(p.name)}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${esc([catNames(p), c && c.name].filter(Boolean).join(' · '))}</span></span><span class="check-box ${on ? 'on' : ''}">${on ? ICON.check : ''}</span></button>`; }).join('')}</div>` : '';
  const html = sec('Spots', all.filter(p => p.status === 'spot')) + sec('To try', all.filter(p => p.status === 'totry'));
  return `<div style="max-height:52vh;overflow-y:auto">${html || '<p style="margin:8px 0">No places match.</p>'}</div>`;
}
// Friends you can pick for a group list
function friendPicks(sel, skip) {
  const F = ui.friends; if (!F) return '<p class="page-sub" style="font-size:13px">Loading your friends…</p>';
  const mates = (F.friends || []).filter(f => f.status === 'accepted' && !(skip || []).includes(f.id));
  if (!mates.length) return `<p class="page-sub" style="font-size:13px;line-height:1.45">${(skip || []).length ? 'All your friends are already in this list.' : 'Add friends first, then you can make group lists with them.'}</p>`;
  return `<div class="settings card" style="max-height:34vh;overflow-y:auto">${mates.map(f => { const on = sel.includes(f.id); return `<button class="set-row" data-act="gmember" data-id="${esc(f.id)}" style="min-height:52px"><span class="fr-who">${gAv(f, 32)}<span><b>${esc(fname(f.name))}</b></span></span><span class="check-box ${on ? 'on' : ''}">${on ? ICON.check : ''}</span></button>`; }).join('')}</div>`;
}
function openListsTab() { ui.tab = 'spots'; ui.spotsView = 'lists'; ui.page = null; ui.sheet = null; ui.dialog = null; render(); loadGroups(); }
function rowSpot(p) {
  const s = status(p);
  return `<div class="swipe" data-swipe="${esc(p.id)}"><div class="acts"><div class="save"></div><div class="del">Delete${ICON.bin}</div></div>
    <div class="fg"><div class="thumb" data-act="open" data-id="${esc(p.id)}">${art(p)}</div>
      <div class="row-main" data-act="open" data-id="${esc(p.id)}"><span class="row-name">${esc(p.name)}${p.status === 'totry' ? ' <span class="tag" style="font-size:9px;padding:2px 6px;vertical-align:middle">TO TRY</span>' : ''}</span><span class="row-meta">${esc([p.cuisine || '', p.area, ui.globe && cityOf(p) ? cityOf(p).name : '', fmtDist(dist(p))].filter(Boolean).join(' · '))}</span>
        <span class="row-line ${s && !s.open ? 'closed' : ''}">${s ? `<span class="dot"></span>${esc(s.text.replace('Open · until', 'Until').replace('Closed · opens', 'Opens'))}<span style="color:#6A6A72">·</span>` : ''}${priceHtml(p.price, p)}</span></div>
      <div class="mini-btns"><button class="round sec-btn mini star-btn ${p.fav ? 'on' : ''}" data-act="fav" data-id="${esc(p.id)}" aria-pressed="${!!p.fav}" aria-label="${p.fav ? 'Remove from favourites' : 'Add to favourites'}">${p.fav ? GOLD_STAR : ICON.star}</button><a class="round sec-btn mini" href="${db.settings.dirApp === 'apple' ? aLink(p) : gLink(p)}" target="_blank" rel="noopener" aria-label="Directions to ${esc(p.name)}">${ICON.nav}</a></div></div></div>`;
}

function tryView() {
  const tcats = ui.filter.filter(f => !STATUS_F.includes(f) && !f.startsWith('list:'));
  let list = cityPlaces().filter(p => p.status === 'totry' && catMatch(p, tcats) && (!ui.tryFav || p.fav));
  const isNew = p => p.sentNew && Date.now() - p.sentNew < 7 * 864e5;
  list.sort(ui.tryNewest ? (a, b) => b.addedAt - a.addedAt : (a, b) => dist(a) - dist(b));
  list.sort((a, b) => (isNew(b) ? b.sentNew : 0) - (isNew(a) ? a.sentNew : 0));
  const rows = list.map(p => `<div class="swipe" data-swipe="${esc(p.id)}" data-try="1"><div class="acts"><div class="save">${ICON.check}Save</div><div class="del">Delete${ICON.bin}</div></div>
    <div class="fg"><div class="thumb" data-act="showtry" data-id="${esc(p.id)}" style="width:58px;height:58px">${p.photos && p.photos.length ? art(p) : tileArt(p)}</div>
      <div class="row-main" data-act="showtry" data-id="${esc(p.id)}"><span class="row-name">${esc(p.name)}${isNew(p) && p.via ? ` <span class="new-pill">From ${esc(firstOf(p.via.id, p.via.name))}</span>` : ''}</span><span class="row-meta">${esc(metaLine(p))}</span>${p.note ? `<span class="row-note">${esc(p.note)}</span>` : ''}</div>
      <div class="mini-btns"><button class="round sec-btn mini star-btn ${p.fav ? 'on' : ''}" data-act="fav" data-id="${esc(p.id)}" aria-pressed="${!!p.fav}" aria-label="${p.fav ? 'Remove from favourites' : 'Add to favourites'}">${p.fav ? GOLD_STAR : ICON.star}</button><a class="round sec-btn mini" href="${db.settings.dirApp === 'apple' ? aLink(p) : gLink(p)}" target="_blank" rel="noopener" aria-label="Directions to ${esc(p.name)}">${ICON.nav}</a><button class="round x-btn mini" data-act="del" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}" style="color:var(--coral-soft)">${ICON.close}</button></div></div></div>`).join('');
  return `<div class="page">
    <div class="page-head head2"><div><h1 class="page-title">To try</h1><div class="page-sub">${list.length} ${list.length === 1 ? 'place' : 'places'} ${ui.globe ? 'worldwide' : 'in ' + esc(city().name)}</div></div>
      <div style="display:flex;gap:8px;align-items:center"><button class="pill sec-btn" style="height:44px" data-act="cities">${esc(cityLabel())}${ICON.chevDown}</button><button class="pill coral-btn" style="height:44px;font-weight:800" data-act="add">${ICON.plus}Add</button></div></div>
    ${catChips(tcats, 'try', ui.tryFav, 'tryfav')}<div class="row-btns" style="position:relative;flex-wrap:nowrap;align-items:center;margin-top:8px"><button class="pill sec-btn" data-act="trysort">${ui.tryNewest ? 'Newest' : 'Nearest'}${ICON.chevDown}</button><button class="pill sec-btn" style="flex:none" data-act="trymap">${ICON.map}Map</button></div>
    ${list.length ? `<div class="list card">${rows}</div>` : `<div class="empty card" style="border-radius:20px">${ui.tryFav && cityPlaces().some(p => p.status === 'totry') ? 'No favourites here yet.<br>Tap the star on a place to add it.' : tcats.length && cityPlaces().some(p => p.status === 'totry') ? 'Nothing to try in ' + esc(filterLabel(tcats, true)) + '.' : 'Nothing to try yet.<br>Found somewhere that looks good? Tap Add.'}</div>`}
  </div>${ui.menu === 'try' ? filterMenu() : ''}`;
}

function youCard() {
  const all = db.places, u = db.user, nS = all.filter(p => p.status === 'spot').length, nT = all.filter(p => p.status === 'totry').length;
  const src = u.photo && photoUrl(u.photo) ? photoUrl(u.photo) : u.avatar;
  const li = levelOf(spotCount()), lvl = li >= 0 ? `<button class="you-lvl" data-act="levels"><span>${LEVELS[li].badge}</span>Level ${li + 1} · ${esc(LEVELS[li].name)}${ICON.chevRight}</button>` : `<button class="you-lvl start" data-act="levels"><span>🌱</span>Add a spot to level up${ICON.chevRight}</button>`;
  const rc = recapLine();
  return `<div class="you-card card">
    <div class="you-top"><button class="you-av" data-act="${auth ? 'profile' : 'openauth'}" aria-label="${auth ? 'Account details' : 'Log in or create account'}">${auth ? (src ? `<img src="${esc(src)}" alt="">` : esc((u.name || 'You')[0].toUpperCase())) : '?'}</button>
      <div class="you-id"><button class="you-name" data-act="${auth ? 'profile' : 'openauth'}">${auth ? esc(u.name || 'You') : 'Not logged in'}</button>${lvl}</div></div>
    ${cloudOn() && !auth ? `<button class="card acct-cta glow" data-act="openauth"><span style="display:flex;flex-direction:column;gap:3px;text-align:left"><b>Create an account</b><span>Save your spots online and use them on any phone</span></span>${ICON.chevRight}</button>` : ''}
    ${auth && !(u.first || '').trim() ? `<div class="you-first"><span>Add your first name so friends can find and tag you</span><div><input class="input card" data-input="firstDraft" maxlength="30" autocapitalize="words" autocomplete="given-name" placeholder="First name" value="${esc(ui.firstDraft || '')}"><button class="pill primary-btn" data-act="savefirst">Save</button></div></div>` : ''}
    <div class="stats"><button class="stat card" data-act="gostat" data-v="spots"><b>${nS}</b><span>${nS === 1 ? 'Spot' : 'Spots'}</span></button><button class="stat card" data-act="gostat" data-v="totry"><b style="color:var(--coral-soft)">${nT}</b><span>To try</span></button><button class="stat card" data-act="allrecaps"><b>${memCount()}</b><span>${memCount() === 1 ? 'Memory' : 'Memories'}</span></button></div>
    ${rc}
  </div>`;
}
// Memory recaps live on your card: what's ready, what's next, "New" until you've watched it
function inDays(d) { const n = Math.max(0, Math.ceil((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days'; }
function recapNew() { if (!auth) return false; try { return recapList().some(p => !recapSeen(p) && Date.now() - releaseAt(p) < 30 * 864e5); } catch (e) { return false; } }
function recapLine() {
  if (!auth) return '';
  const ready = recapList(), now = new Date(), cur = recapPer(now.getFullYear(), Math.floor(now.getMonth() / 2)), next = releaseAt(cur) > Date.now() ? cur : null;
  const unseen = ready.filter(p => !recapSeen(p) && Date.now() - releaseAt(p) < 30 * 864e5)[0];
  const r = next && new Date(releaseAt(next));
  const sub = unseen ? recapName(unseen) + ' is ready' : ready.length ? (next ? 'New recap ' + inDays(r) : plural(ready.length, 'recap') + ' to watch again') : next ? 'Your first recap ' + inDays(r) : 'Add photo memories to get one';
  return `<button class="you-recap ${unseen ? 'new' : ''}" data-act="${unseen ? 'recapshow' : 'allrecaps'}" ${unseen ? `data-y="${unseen.y}" data-k="${esc(unseen.k)}" data-loc=""` : ''}><span class="yr-ic">📸</span><span class="yr-txt"><b>Memory recaps</b><span>${esc(sub)}</span></span>${unseen ? '<span class="yr-new">New</span>' : ''}${ICON.chevRight}</button>`;
}
function settingsPage() {
  const all = db.places; const u = db.user;
  const av = u.photo && photoUrl(u.photo) ? `<img src="${esc(photoUrl(u.photo))}" alt="">` : (u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc((u.name || 'You')[0].toUpperCase()));
  const row = (label, val, act) => `<button class="set-row" data-act="${act}"><span>${label}</span><span class="val">${val}${ICON.chevRight}</span></button>`;
  const tog = (label, sub, key) => `<div class="set-row"><span style="display:flex;flex-direction:column;gap:2px"><span>${label}</span>${sub ? `<span style="font-size:12px;font-weight:600;color:var(--text-2)">${sub}</span>` : ''}</span><button class="toggle ${db.settings[key] ? 'on' : ''}" data-act="toggle" data-key="${key}" aria-pressed="${!!db.settings[key]}" aria-label="${label}"></button></div>`;
  return `<div class="page" style="z-index:14">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Settings</span></div>
    <div class="section-label" style="margin-bottom:8px">Settings</div>
    <div class="settings card">
      ${row('Quick tour', 'See how Sitio works', 'tourreplay')}
      ${auth ? row('Account details', 'username, photo, email', 'profile') : row('Log in or create account', '', 'openauth')}
      ${HOURS_ON ? tog('Opening hours', 'Greys out closed spots on the map', 'hours') : ''}
      ${auth ? tog('Share memories with friends', 'Your photos at spots friends can see. Never ones in Hidden from friends', 'shareMems') : ''}
      ${tog('Dark mode', 'A darker app and map, for night time', 'azDark')}
      ${row('Directions open in', db.settings.dirApp === 'apple' ? 'Apple Maps' : 'Google Maps', 'dirapp')}
      ${STANDALONE ? '' : row('Add Sitio to your home screen', '', 'openinstall')}
      ${row('Backup & import', importQ().length ? importQ().length + ' to add' : '', 'backuppage')}
      ${row('Privacy policy', '', 'privacy')}
      ${row('Terms of use', '', 'terms')}
      ${row('Notifications', pushOn ? 'On' : 'Off', 'notifs')}
      ${row('Report a problem', '', 'report')}
      ${row('Language / Idioma', db.settings.lang === 'es' ? 'Español' : 'English', 'langpage')}
    </div>
    ${isAdmin && auth ? `<div class="section-label" style="margin:18px 0 8px">Admin</div><div class="settings card">${row('Admin', 'Users, world map, activity', 'adminhub')}</div>` : ''}
    <p class="page-sub" style="font-size:11px;margin-top:16px;opacity:.6" id="diag">${diag()}</p>
    <p class="page-sub" style="font-size:12px;margin-top:8px;line-height:1.5">${auth ? 'Logged in as ' + esc(auth.user.email) + ' · ' + (/^error/.test(syncState) ? 'Couldn’t reach your account just now. Your changes are safe on this phone and will sync when you’re back online.' : 'Your spots are saved to your account.') : 'Your spots are only on this phone until you create an account.'}</p>
  </div>`;
}


function memCount(online) { let n = 0; db.places.forEach(p => (p.memories || []).forEach(m => { if (!online || m.cloud) n++; })); return n; }
function diag() {
  let safe = 0; try { const p = document.createElement('div'); p.style.cssText = 'position:fixed;bottom:0;height:env(safe-area-inset-bottom);'; document.body.appendChild(p); safe = Math.round(p.getBoundingClientRect().height); p.remove(); } catch (e) { }
  return `v${APP_VERSION} \u00b7 ${STANDALONE ? 'app' : 'browser'} \u00b7 window ${innerWidth}\u00d7${innerHeight} \u00b7 screen ${screen.width}\u00d7${screen.height} \u00b7 frame ${Math.round(root.getBoundingClientRect().height)} \u00b7 safe ${safe} \u00b7 ${auth ? esc(auth.user.email) + ' \u00b7 admin: ' + (isAdmin ? 'yes' : esc(adminErr || 'checking')) + ' \u00b7 sync: ' + (syncState || '–') + ' \u00b7 photos online: ' + memCount(true) + '/' + memCount() + (upErr ? ' \u00b7 photo error: ' + esc(upErr) : '') : 'logged out'}`;
}
// City photos from Wikipedia (free licence images from Wikimedia Commons), fetched by the phone and cached on it
let cityPics = (() => { try { return JSON.parse(localStorage.getItem('sitio.cityPics') || '{}'); } catch (e) { return {}; } })();
const cityPicBusy = {};
const stripHtml = s => { const d = document.createElement('div'); d.innerHTML = s || ''; return (d.textContent || '').trim(); };
function cityPic(c) {
  const k = (c.name || '') + '|' + (c.cc || ''), v = cityPics[k];
  if (v && (v.u || Date.now() - (v.at || 0) < 30 * 864e5)) return v.u ? v : null;
  if (!cityPicBusy[k]) { cityPicBusy[k] = 1; loadCityPic(c, k); }
  return null;
}
async function loadCityPic(c, k) {
  const wiki = t => fetch('https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages|pageprops&piprop=thumbnail|name&pithumbsize=200&ppprop=disambiguation&titles=' + encodeURIComponent(t)).then(r => r.json()).then(j => { const p = Object.values((j.query || {}).pages || {})[0]; return p && !p.missing && !(p.pageprops && 'disambiguation' in p.pageprops) && p.thumbnail ? p : null; });
  let country = ''; try { country = c.cc ? new Intl.DisplayNames(['en'], { type: 'region' }).of(c.cc) : ''; } catch (e) { }
  let out = { at: Date.now() };
  try {
    const p = await wiki(c.name).catch(() => null) || (country ? await wiki(c.name + ', ' + country).catch(() => null) : null);
    if (p) {
      out = { at: Date.now(), u: p.thumbnail.source, f: p.pageimage || '' };
      if (p.pageimage) {
        const j = await fetch('https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=extmetadata&titles=File:' + encodeURIComponent(p.pageimage)).then(r => r.json()).catch(() => null);
        const ii = j && Object.values((j.query || {}).pages || {})[0], md = ii && ii.imageinfo && ii.imageinfo[0] && ii.imageinfo[0].extmetadata;
        if (md) { out.a = stripHtml(md.Artist && md.Artist.value).slice(0, 80); out.l = stripHtml(md.LicenseShortName && md.LicenseShortName.value).slice(0, 40); }
      }
    }
  } catch (e) { }
  cityPics[k] = out; try { localStorage.setItem('sitio.cityPics', JSON.stringify(cityPics)); } catch (e) { }
  if (ui.page === 'cities') render();
}
const cityAv = c => { const pic = cityPic(c); return `<span class="avatar city-av" style="width:48px;height:48px;border-radius:14px;font-size:18px">${pic ? `<img src="${esc(pic.u)}" alt="" loading="lazy">` : esc((c.name || '?')[0])}</span>`; };
function cityCredits() {
  const rows = db.cities.map(c => { const v = cityPics[(c.name || '') + '|' + (c.cc || '')]; return v && v.u ? `<div>${esc(c.name)}: ${v.f ? `<a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(v.f)}" target="_blank" rel="noopener">${esc(v.a || 'Wikimedia Commons')}</a>` : 'Wikipedia'}${v.l ? ', ' + esc(v.l) : ''}</div>` : ''; }).join('');
  return rows ? `<details class="city-credits"><summary>City photos from Wikipedia</summary>${rows}</details>` : '';
}
function citiesPage() {
  return `<div class="page" style="z-index:15">
    <div class="page-head"><h1 class="page-title">Cities</h1><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Close">${ICON.close}</button></div>
    ${db.cities.length > 3 || ui.cityQ ? `<label class="search card" style="margin-bottom:12px">${ICON.search}<input type="search" placeholder="Search your cities or a country" data-input="cityQf" value="${esc(ui.cityQ || '')}"></label>` : ''}
    ${ui.cityQ ? '' : `<div class="settings card" style="margin-bottom:16px"><button class="set-row" data-act="pickworld" style="min-height:72px;${ui.globe ? 'background:rgba(var(--fg),0.05)' : ''}"><span style="display:flex;align-items:center;gap:14px"><span class="avatar globe-av">${ICON.globe}</span><span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:17px;font-weight:800">Worldwide</span><span style="font-size:13px;font-weight:600;color:var(--text-2)">${plural(db.places.filter(p => p.status === 'spot').length, 'spot')} · ${db.places.filter(p => p.status === 'totry').length} to try · ${plural(db.cities.filter(c => db.places.some(p => p.cityId === c.id)).length, 'city', 'cities')}</span></span></span>${ui.globe ? `<span style="color:var(--green);display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800">Current${ICON.check}</span>` : ''}</button></div>`}
    <div class="section-label" style="margin-bottom:8px">Your cities</div>
    <div class="settings card">${(ui.cityQ ? cityFilter(db.cities, ui.cityQ) : db.cities.slice().sort((x, y) => (y.id === db.currentCityId ? 1 : 0) - (x.id === db.currentCityId ? 1 : 0) || (y.usedAt || 0) - (x.usedAt || 0))).map(c => { const n = db.places.filter(p => p.cityId === c.id); const curr = !ui.globe && c.id === db.currentCityId;
      return `<button class="set-row" data-act="pickcity" data-id="${esc(c.id)}" style="min-height:72px;${curr ? 'background:rgba(var(--fg),0.05)' : ''}"><span style="display:flex;align-items:center;gap:14px">${cityAv(c)}<span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:17px;font-weight:800">${esc(c.name)}</span><span style="font-size:13px;font-weight:600;color:var(--text-2)">${esc(c.country || '')} · ${plural(n.filter(p => p.status === 'spot').length, 'spot')} · ${n.filter(p => p.status === 'totry').length} to try · ${esc(c.currency)}</span></span></span>${curr ? `<span style="color:var(--green);display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800">Current${ICON.check}</span>` : ''}</button>`; }).join('')}
      <button class="set-row" data-act="addcity" style="min-height:64px"><span style="display:flex;align-items:center;gap:14px"><span class="avatar" style="width:48px;height:48px;border-radius:14px;background:transparent;border:1.5px dashed rgba(var(--fg),0.28)">${ICON.plus}</span><span style="font-size:16px;font-weight:800">Add a city or town</span></span></button></div>
    <p class="page-sub" style="font-size:13px;line-height:1.45;margin-top:10px">Each city keeps its own Spots and To try lists. Prices use that city's currency.</p>
    ${cityCredits()}
  </div>`;
}

function profilePage() {
  if (!auth) return authPage();
  const u = db.user; const av = u.photo && photoUrl(u.photo) ? `<img src="${esc(photoUrl(u.photo))}" alt="">` : (u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc((u.name || 'You')[0].toUpperCase()));
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Account details</span></div>
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;margin:18px 0 22px">${zoomAv(u.photo && photoUrl(u.photo) ? photoUrl(u.photo) : u.avatar, u.name || 'You', 104, 'border-radius:52px;font-size:42px')}
      <label class="link-btn" style="text-decoration:underline;cursor:pointer">Change photo<input type="file" accept="image/*" hidden data-userphoto="1"></label></div>
    <label class="field-label" for="fn">First name</label>
    <div style="display:flex;gap:8px;margin-bottom:6px"><input id="fn" class="input card" style="flex:1" value="${esc(ui.firstDraft != null ? ui.firstDraft : (u.first || ''))}" data-input="firstDraft" maxlength="30" autocapitalize="words" autocomplete="given-name" placeholder="e.g. Lucía"><button class="big-btn primary-btn" style="width:auto;padding:0 18px;height:52px" data-act="savefirst">Save</button></div>
    <label class="field-label" for="nm">Username</label>
    <div style="display:flex;gap:8px"><input id="nm" class="input card" style="flex:1" value="${esc(ui.unameDraft != null ? ui.unameDraft : (u.name || ''))}" data-input="unameDraft" maxlength="20" autocapitalize="off" autocomplete="username" spellcheck="false"><button class="big-btn primary-btn" style="width:auto;padding:0 18px;height:52px" data-act="saveuname">Save</button></div>
    <div class="page-sub" style="font-size:12px;margin-top:6px">${USER_HINT}</div>
    ${auth ? `<label class="field-label">Email</label><div class="input card" style="display:flex;align-items:center;color:var(--text-2)">${esc(auth.user.email)}</div>${ui.inviter && ui.inviter.member ? `<div class="invited-by">${ICON.lock}<span>${ui.inviter.invited ? 'Invited by <b>' + esc(ui.inviter.by || 'a friend') + '</b>' : isAdmin ? '<b>Founder</b> of Sitio' : '<b>De los primeros</b> · one of the first'}${ui.inviter.invited && ui.inviter.joined ? ' · joined ' + fmtDate(Date.parse(ui.inviter.joined)) : ''}</span></div>` : ''}
    <div class="settings card" style="margin-top:18px"><button class="set-row" data-act="chemail"><span>Change email</span><span class="val">${ICON.chevRight}</span></button><button class="set-row" data-act="chpass"><span>Change password</span><span class="val">${ICON.chevRight}</span></button><button class="set-row" data-act="resetmail"><span>Forgot password</span><span class="val" style="font-size:12px">Email me a reset link${ICON.chevRight}</span></button><button class="set-row" data-act="logout"><span style="color:var(--coral-soft)">Log out</span><span class="val"></span></button><button class="set-row" data-act="delacct"><span style="color:var(--coral-soft)">Delete account</span><span class="val"></span></button></div>`
    : `<label class="field-label">Account</label><button class="card acct-cta" data-act="openauth" style="width:100%"><span style="display:flex;flex-direction:column;gap:3px;text-align:left"><b>Create an account or log in</b><span>Save your spots online and use them on any phone</span></span>${ICON.chevRight}</button>`}
  </div>`;
}

function authPage() {
  const m = ui.authMode || 'signup', f = ui.authF || (ui.authF = {});
  const title = m === 'signup' ? 'Create your account' : m === 'login' ? 'Log in' : 'Reset password';
  const btn = ui.authBusy ? 'One moment…' : m === 'signup' ? 'Create account' : m === 'login' ? 'Log in' : 'Send reset link';
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">${title}</span></div>
    <p class="page-sub" style="margin:4px 0 18px;line-height:1.45">${m === 'reset' ? 'Enter your email and we’ll send you a link to choose a new password.' : 'Your spots are saved online, so they’re safe and show up on any phone you log in on.'}</p>
    ${m === 'signup' ? `<label class="field-label" for="ac">Invite${ui.inviteFrom ? ' from ' + esc(ui.inviteFrom) : ''}</label><input id="ac" class="input card" data-input="authCode" value="${esc(f.code || pendingInvite())}" autocapitalize="off" spellcheck="false" placeholder="Paste your invite link or code">` : ''}
    ${m === 'signup' ? `<label class="field-label" for="af">First name</label><input id="af" class="input card" data-input="authFirst" value="${esc(f.first || '')}" autocomplete="given-name" autocapitalize="words" maxlength="30" placeholder="e.g. Lucía"><div class="page-sub" style="font-size:12px;margin-top:6px">Shown to friends so they can find you. It doesn’t have to be unique.</div>` : ''}
    ${m === 'signup' ? `<label class="field-label" for="an">Username</label><input id="an" class="input card" data-input="authName" value="${esc(f.name || '')}" autocapitalize="off" spellcheck="false" autocomplete="username" maxlength="20" placeholder="e.g. liaa"><div id="unameState">${unameStateHtml()}</div>` : ''}
    <label class="field-label" for="ae">Email</label><input id="ae" class="input card" type="email" inputmode="email" autocapitalize="off" autocomplete="email" data-input="authEmail" value="${esc(f.email || '')}" placeholder="you@example.com">
    ${m !== 'reset' ? `<label class="field-label" for="ap">Password</label><input id="ap" class="input card" type="password" autocomplete="${m === 'signup' ? 'new-password' : 'current-password'}" data-input="authPass" value="${esc(f.pass || '')}" placeholder="${m === 'signup' ? 'At least 8 characters' : ''}">` : ''}
    ${ui.authMsg ? `<div class="card note" style="margin:14px 0 0;${ui.authMsg.ok ? '' : 'color:var(--coral-soft)'}">${esc(ui.authMsg.text)}</div>` : ''}
    ${m === 'signup' ? `<div class="agree-row" data-act="agreetoggle" role="checkbox" aria-checked="${!!f.agree}" tabindex="0"><span class="check-box ${f.agree ? 'on' : ''}">${f.agree ? ICON.check : ''}</span><span>I’m 16 or over and agree to the <button class="link-btn" style="display:inline;padding:0;font-size:inherit;text-decoration:underline;color:inherit" data-act="terms">Terms of use</button> and <button class="link-btn" style="display:inline;padding:0;font-size:inherit;text-decoration:underline;color:inherit" data-act="privacy">Privacy policy</button></span></div>` : ''}
    <button class="big-btn primary-btn" style="width:100%;margin-top:18px" data-act="authgo" ${ui.authBusy ? 'disabled' : ''}>${btn}</button>
    <div style="display:flex;flex-direction:column;align-items:center;gap:12px;margin-top:18px">
      ${m === 'signup' ? '<button class="link-btn" data-act="authmode" data-v="login">Already have an account? Log in</button>' : '<button class="link-btn" data-act="authmode" data-v="signup">New here? Create an account</button>'}
      ${m === 'login' ? '<button class="link-btn" data-act="authmode" data-v="reset">Forgot password?</button>' : ''}
      ${m === 'reset' ? '<button class="link-btn" data-act="authmode" data-v="login">Back to log in</button>' : ''}
    </div>
    <p class="page-sub" style="font-size:11px;line-height:1.5;text-align:center;margin-top:18px;opacity:.8">${m === 'signup' ? 'Sitio stores your email and saved places to run your account.' : 'By logging in you agree to the <button class="link-btn" style="display:inline;padding:0;font-size:inherit;text-decoration:underline;color:inherit" data-act="terms">Terms of use</button> and that Sitio stores your email and saved places to run your account, as explained in the <button class="link-btn" style="display:inline;padding:0;font-size:inherit;text-decoration:underline;color:inherit" data-act="privacy">Privacy policy</button>.'} You can delete your account at any time.</p>
    <p class="page-sub" style="font-size:12px;text-align:center;margin-top:14px;opacity:.7">Google and Apple sign-in coming soon.</p>
  </div>`;
}

const CONTACT = 'sitio.contact@gmail.com';
const USER_RE = /^[A-Za-z0-9._]{3,20}$/;
// Sign-up: check the username while you type, and suggest close ones that are free
let unameCheck = { name: '', state: '', sugg: [] }, unameTimer = null;
function unameStateHtml() {
  const u = unameCheck, f = ui.authF || {};
  if (u.state === 'taken' && u.name === (f.name || '').trim()) return `<div class="uname-bad">“${esc(u.name)}” is taken</div>${u.sugg.length ? `<div class="uname-sugg"><span>Try</span>${u.sugg.map(x => `<button class="pill sec-btn" data-act="unamepick" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}`;
  if (u.state === 'free' && u.name === (f.name || '').trim()) return `<div class="uname-ok">${ICON.check}<span>“${esc(u.name)}” is free</span></div>`;
  return `<div class="page-sub" style="font-size:12px;margin-top:6px">${USER_HINT}</div>`;
}
const unameFree = n => sbFetch('/rest/v1/rpc/sitio_username_available', { method: 'POST', body: JSON.stringify({ name: n }) }).then(r => r !== false).catch(() => null);
function unameSuggest(base) {
  base = base.replace(/[^A-Za-z0-9._]/g, '').slice(0, 16); const city = ((db.cities.find(c => c.id === db.currentCityId) || {}).name || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 3);
  const yy = String(new Date().getFullYear()).slice(2), r2 = () => String(10 + Math.floor(Math.random() * 89));
  return [...new Set([base + '_', base + '.' + (city || 'xo'), base + yy, base + r2(), '_' + base, base + '.' + r2()])].filter(x => USER_RE.test(x));
}
function checkUnameLive() {
  clearTimeout(unameTimer); const n = ((ui.authF || {}).name || '').trim();
  const paint = () => { const box = document.getElementById('unameState'); if (box) box.innerHTML = unameStateHtml(); };
  if (!USER_RE.test(n)) { unameCheck = { name: n, state: '', sugg: [] }; paint(); return; }
  unameTimer = setTimeout(async () => {
    const ok = await unameFree(n); if (((ui.authF || {}).name || '').trim() !== n) return;
    if (ok === null) { unameCheck = { name: n, state: '', sugg: [] }; paint(); return; }
    if (ok) { unameCheck = { name: n, state: 'free', sugg: [] }; paint(); return; }
    unameCheck = { name: n, state: 'taken', sugg: [] }; paint();
    const c = unameSuggest(n), res = await Promise.all(c.map(x => unameFree(x).then(v => v ? x : null)));
    if (((ui.authF || {}).name || '').trim() !== n) return; unameCheck.sugg = res.filter(Boolean).slice(0, 3); paint();
  }, 450);
}
const USER_HINT = '3–20 letters, numbers, dots or underscores. No spaces.';
const delWord = () => (db.user.name || '').trim() || 'delete';
const LEVELS = [
  { min: 2, name: 'Exploring spots', badge: '🧭' },
  { min: 5, name: 'Local amateur', badge: '🗺️', perk: 'Unlocks 2 more invites for friends' },
  { min: 10, name: 'Local guide', badge: '📍' },
  { min: 20, name: 'Professional gatekeeper', badge: '🔑' },
  { min: 50, name: 'Spot connoisseur', badge: '👑', perk: 'Unlocks 3 more invites for friends' }
];
const spotCount = () => db.places.filter(p => p.status === 'spot').length;
function levelOf(n) { let i = -1; LEVELS.forEach((l, k) => { if (n >= l.min) i = k; }); return i; }
/* ---------- Two-month recap ---------- */
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function recapPer(y, k) { return { y, k, start: new Date(y, k * 2, 1).getTime(), end: new Date(y, k * 2 + 2, 1).getTime(), label: MONTH_NAMES[k * 2] + ' / ' + MONTH_NAMES[k * 2 + 1] }; }
// A memory's photo: yours from this phone or your account, or a friend's (when they tagged you)
const memUrl = m => m._owner ? friendPhoto(m._owner, m.id) : photoUrl(m.id);
let taggedCache = null;
function taggedMems() {
  if (!auth || !ui.tagged) return [];
  if (taggedCache && taggedCache.src === ui.tagged) return taggedCache.list;
  const list = ui.tagged.filter(t => t.mid && +t.at).map(t => { const c = db.cities.find(x => x.name.toLowerCase() === (t.city || '').toLowerCase());
    return { m: { id: t.mid, at: +t.at, _owner: t.owner }, p: { id: 't:' + t.owner + ':' + t.mid, name: t.place || 'A place', area: t.area || '', cat: t.cat, cityId: c ? c.id : null, _cityName: t.city || '' }, cc: t.cc || (c && c.cc) || '', from: t.ownerFirst || t.ownerName || 'A friend', owner: t.owner }; });
  taggedCache = { src: ui.tagged, list }; return list;
}
async function loadTagged() {
  if (!auth || !cloudOn()) return;
  try { ui.tagged = await sbFetch('/rest/v1/rpc/sitio_tagged_memories', { method: 'POST', body: '{}' }, true) || []; try { localStorage.setItem('sitio.tagged', JSON.stringify(ui.tagged)); } catch (e) { } } catch (e) { if (!ui.tagged) ui.tagged = []; }
  try { ui.untags = await sbFetch('/rest/v1/rpc/sitio_my_untags', { method: 'POST', body: '{}' }, true) || []; } catch (e) { ui.untags = ui.untags || []; }
}
try { ui.tagged = JSON.parse(localStorage.getItem('sitio.tagged')) || null; } catch (e) { }
ui.rcView = 'stacks';
// Who you tagged in a memory, minus anyone who untagged themselves
const memWith = m => (m.with || []).filter(id => !(ui.untags || []).some(u => u.mid === m.id && u.uid === id));
const withText = ids => { const n = ids.map(id => firstOf(id, 'a friend')); return n.length <= 2 ? n.join(' and ') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
// Memory viewer: the people tagged, one per row, or "Tag friends" when nobody is
function mwPeople(m) {
  const ids = m.id ? memWith(m) : (m.with || []);
  if (!ids.length) return `<button class="mw-tagbtn" data-act="memtag">👥 Tag friends ${ICON.pen}</button>`;
  const row = id => { const f = friendById(id) || {}; return `<div class="mw-person"><span class="avatar fr-av">${f.avatar ? `<img src="${esc(f.avatar)}" alt="">` : esc((firstOf(id, '?')[0] || '?').toUpperCase())}</span><span>${esc(firstOf(id))}${f.first && f.name ? ` <small>@${esc(f.name)}</small>` : ''}</span></div>`; };
  return `<button class="mw-plabel" data-act="memtag">👥 Tagged ${ICON.pen}</button><div class="mw-people">${ids.map(row).join('')}</div>`;
}
const canTagAt = p => auth && db.settings.shareMems !== false && !isHiddenPlace(p);
const locMatch = (p, loc) => !loc || (loc.startsWith('cc:') ? ((cityOf(p) || {}).cc || '').toUpperCase() === loc.slice(3) : 'city:' + p.cityId === loc);
function recapItems(per, loc) {
  const out = []; db.places.filter(p => locMatch(p, loc)).forEach(p => (p.memories || []).forEach(m => { if (m.at >= per.start && m.at < per.end) out.push({ m, p }); }));
  // Memories friends tagged you in count too
  taggedMems().forEach(t => { if (t.m.at >= per.start && t.m.at < per.end && (!loc || (loc.startsWith('cc:') ? (t.cc || '').toUpperCase() === loc.slice(3) : 'city:' + t.p.cityId === loc))) out.push(t); });
  return out.sort((x, y) => x.m.at - y.m.at);
}
function recapYear(y) { return { y, k: 'y', year: true, start: new Date(y, 0, 1).getTime(), end: new Date(y + 1, 0, 1).getTime(), label: String(y) }; }
const recapKey = per => 'sitio.recap.' + per.y + '-' + per.k;
const recapSeen = per => { try { if (localStorage.getItem(recapKey(per))) return true; } catch (e) { } return seenOnce(recapKey(per)); };
// Which recaps are due: the year one from 30 Dec (or in January if missed); a two-month one on its last day (or later if missed)
function dueRecaps(now = new Date()) {
  const y = now.getFullYear(), mo = now.getMonth(), k = Math.floor(mo / 2), out = [];
  if (mo === 11 && now.getDate() >= 30) out.push(recapYear(y));
  if (mo === 0) out.push(recapYear(y - 1));
  if (now.getTime() >= releaseAt(recapPer(y, k))) out.push(recapPer(y, k));
  out.push(k ? recapPer(y, k - 1) : recapPer(y - 1, 5));
  return out;
}
function tryRecap(demo, tries = 0) {
  let per;
  if (demo) {
    if (demo === 'year') per = recapYear(new Date().getFullYear());
    else { const now = new Date(); per = recapPer(now.getFullYear(), Math.floor(now.getMonth() / 2)); for (let n = 0; n < 12 && !recapItems(per).length; n++) per = per.k ? recapPer(per.y, per.k - 1) : recapPer(per.y - 1, 5); }
    if (!per) return;
  }
  else { if (!popReady()) { if (tries < 160) setTimeout(() => tryRecap(demo, tries + 1), 500); return; } per = dueRecaps().find(p => { if (seenOnce(recapKey(p))) return false; try { if (localStorage.getItem(recapKey(p))) return false; } catch (e) { } return recapItems(p).length; }); }
  if (!per) return;
  const items = recapItems(per); if (!items.length) return;
  const ready = items.filter(x => memUrl(x.m)).length;
  if ((ready < items.length && tries < 10) || ui.dialog || ui.install || ui.sheet || ui.page || ui.tour != null) { if (tries < 160) setTimeout(() => tryRecap(demo, tries + 1), 500); return; }
  if (!ready) return;
  if (!demo) { try { localStorage.setItem(recapKey(per), '1'); } catch (e) { } markOnce(recapKey(per)); }
  if (!demo) ui.tab = 'home';
  ui.dialog = { type: 'recap', per, open: false, intro: true, introAt: Date.now() }; render();
}
const releaseAt = per => per.year || per.k === 5 ? new Date(per.y, 11, 30).getTime() : new Date(per.y, per.k * 2 + 2, 0).getTime();
const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const recapName = per => per.year ? '✨ ' + per.y : per.label.replace(/([A-Z][a-z]{2})[a-z]+/g, '$1');
// Every released recap with memories (optionally for one city or country), newest first
function recapList(loc, year) {
  const now = Date.now(), ats = db.places.flatMap(p => (p.memories || []).map(m => m.at)).filter(Boolean); if (!ats.length) return [];
  const y0 = new Date().getFullYear(), y1 = new Date(Math.min(...ats)).getFullYear(), out = [];
  for (let y = y0; y >= y1; y--) {
    if (year && y !== year) continue;
    const yr = recapYear(y); if (releaseAt(yr) <= now && recapItems(yr, loc).length) out.push(yr);
    for (let k = 5; k >= 0; k--) { const p = recapPer(y, k); if (releaseAt(p) <= now && recapItems(p, loc).length) out.push(p); }
  }
  return out;
}
function recapSoonRows() {
  const now = new Date(), cur = recapPer(now.getFullYear(), Math.floor(now.getMonth() / 2)), yr = recapYear(now.getFullYear());
  return [cur, yr].filter(p => releaseAt(p) > Date.now()).map(p => { const r = new Date(releaseAt(p)); const label = `<span>${esc(recapName(p))}</span><span class="val">Releasing ${ordinal(r.getDate())} ${MONTH_NAMES[r.getMonth()].slice(0, 3)}</span>`; return isAdmin && recapItems(p).length ? `<button class="set-row rc-soon admin" data-act="recapshow" data-y="${p.y}" data-k="${esc(p.k)}">${label}</button>` : `<div class="set-row rc-soon">${label}</div>`; }).join('');
}
// Festive background behind a recap: fireworks + sparkles for the year, soft seasonal glow for two-month ones
const SEASON = [['#9CC8FF', '#FFE2A8'], ['#FF9EC4', '#9BE3A8'], ['#FFD66B', '#FFB36B'], ['#FFB44D', '#3FC6D9'], ['#F5A03D', '#C2582E'], ['#8FD8FF', '#D9F2FF']];
function recapBg(per, el = 0) {
  const r = n => { const x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); };
  const sparks = Array.from({ length: per.year ? 60 : 18 }, (_, i) => `<b style="left:${(r(i + 1) * 100).toFixed(1)}%;top:${(r(i + 50) * 100).toFixed(1)}%;--s:${(2 + r(i + 90) * 3).toFixed(1)}px;--t:${(1.8 + r(i + 7) * 2.6).toFixed(2)}s;--dl:${(r(i + 3) * 3).toFixed(2)}s"></b>`).join('');
  if (per.year) {
    const cols = ['#FFD23F', '#FF5E5B', '#FF4FB8', '#3FA7FF', '#7CFF6B', '#B07CFF', '#FF9F1C', '#4DF2E0'];
    // 14 bursts spread over the whole screen in a loose grid, each on its own rhythm
    const bursts = Array.from({ length: 14 }, (_, b) => {
      const c = cols[b % cols.length], size = 54 + r(b + 50) * 50, n = 20, parts = Array.from({ length: n }, (_, k) => { const ang = k / n * Math.PI * 2, d = size * (k % 2 ? 1 : .78); return `<i style="--dx:${Math.round(Math.cos(ang) * d)}px;--dy:${Math.round(Math.sin(ang) * d)}px"></i>`; }).join('');
      const col = b % 2, row = Math.floor(b / 2);
      return `<div class="fw" style="left:${(8 + col * 46 + r(b + 200) * 38).toFixed(1)}%;top:${(2 + row * 14 + r(b + 300) * 10).toFixed(1)}%;--c:${c};--dl:${(r(b + 77) * 5).toFixed(2)}s;--ft:${(3.6 + r(b + 88) * 2).toFixed(2)}s">${parts}</div>`;
    }).join('');
    return `<div class="rc-bg year" aria-hidden="true" style="--el:${el}ms">${bursts}<div class="spk">${sparks}</div></div>`;
  }
  const [c1, c2] = SEASON[per.k] || SEASON[0];
  // things that drift down (snow, petals, leaves) or float up (beach bits)
  const fall = (n, glyphs, o = {}) => Array.from({ length: n }, (_, i) => `<s class="${o.up ? 'rise' : 'fall'}" style="left:${(r(i + (o.seed || 0) + 800) * 100).toFixed(1)}%;--fs:${Math.round((o.min || 12) + r(i + 900) * ((o.max || 22) - (o.min || 12)))}px;--t:${((o.t || 12) + r(i + 950) * (o.t || 12) * .8).toFixed(1)}s;--dl:${(-r(i + 990) * 24).toFixed(1)}s;--sw:${Math.round(20 + r(i + 1100) * 40)}px;--o:${o.o || .4}">${glyphs[i % glyphs.length]}</s>`).join('');
  const dots = n => fall(n, ['<i></i>'], { min: 3, max: 8, t: 9, o: .7, seed: 40 });
  const sun = cls => `<div class="sun ${cls || ''}"></div>`;
  const waves = '<svg class="waves" viewBox="0 0 1200 120" preserveAspectRatio="none"><path class="w1" d="M0 60 Q150 20 300 60 T600 60 T900 60 T1200 60 V120 H0Z"/><path class="w2" d="M0 75 Q150 40 300 75 T600 75 T900 75 T1200 75 V120 H0Z"/></svg>';
  const theme = [
    { cls: 'winter', html: sun('pale') + dots(26) + fall(5, ['❄'], { min: 12, max: 18, t: 16, o: .3, seed: 7 }) },              // Jan / Feb: snow and low winter sun
    { cls: 'spring', html: fall(16, ['🌸', '🌸', '🌼', '🍃'], { min: 12, max: 20, t: 13, o: .45, seed: 3 }) },                    // Mar / Apr: blossom
    { cls: 'summer', html: sun() + fall(14, ['<i></i>'], { min: 3, max: 6, t: 14, o: .5, up: true, seed: 11 }) },                // May / Jun: sunshine
    { cls: 'beach', html: sun('low') + waves + fall(9, ['🍹', '🌴', '🍉', '🐚', '🏖️', '🥥'], { min: 18, max: 26, t: 16, o: .32, up: true, seed: 5 }) }, // Jul / Aug: beach days
    { cls: 'autumn', html: fall(16, ['🍂', '🍁', '🍂', '🍃'], { min: 14, max: 22, t: 12, o: .45, seed: 9 }) },                    // Sep / Oct: falling leaves
    { cls: 'icy', html: dots(40) + fall(8, ['❄', '❅', '❆'], { min: 12, max: 22, t: 14, o: .4, seed: 2 }) }                        // Nov / Dec: snow and ice
  ][per.k] || { cls: '', html: '' };
  return `<div class="rc-bg ${theme.cls}" aria-hidden="true" style="--c1:${c1};--c2:${c2};--el:${el}ms">${theme.html}<div class="spk">${sparks}</div></div>`;
}
const recapRow = (p, loc) => `<button class="set-row" data-act="recapshow" data-y="${p.y}" data-k="${esc(p.k)}" data-loc="${esc(loc || '')}"><span>${esc(recapName(p))}</span><span class="val">${plural(recapItems(p, loc).length, 'memory', 'memories')}${ICON.chevRight}</span></button>`;
function recapsPage() {
  const f = ui.recapF || (ui.recapF = { y: String(new Date().getFullYear()), loc: '' });
  const ats = db.places.flatMap(p => (p.memories || []).map(m => m.at)).filter(Boolean);
  const years = []; if (ats.length) for (let y = new Date().getFullYear(); y >= new Date(Math.min(...ats)).getFullYear(); y--) years.push(y);
  const withMem = db.cities.filter(c => db.places.some(p => p.cityId === c.id && (p.memories || []).length));
  const countries = [...new Map(withMem.filter(c => c.cc).map(c => [c.cc.toUpperCase(), c.country || c.cc.toUpperCase()])).entries()];
  if (f.y && years.length && !years.includes(+f.y)) f.y = String(years[0]);
  const list = recapList(f.loc, f.y ? +f.y : 0);
  const locName = !f.loc ? 'All places' : f.loc.startsWith('cc:') ? ((countries.find(x => x[0] === f.loc.slice(3)) || [])[1] || 'Country') : ((db.cities.find(c => 'city:' + c.id === f.loc) || {}).name || 'City');
  const opt = (k, v, label) => { const on = (f[k] || '') === v; return `<button class="${on ? 'on' : ''}" data-act="rcpick" data-k="${k}" data-v="${esc(v)}">${esc(label)}${on ? ICON.check : ''}</button>`; };
  const byYear = {}; list.forEach(p => { (byYear[p.y] = byYear[p.y] || []).push(p); });
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start;gap:10px"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button><h1 class="page-title" style="font-size:28px">All recaps</h1></div>
    <div class="rc-seg" role="tablist"><button class="${ui.rcView === 'cal' ? '' : 'on'}" data-act="rcview" data-v="stacks" role="tab">Stacks</button><button class="${ui.rcView === 'cal' ? 'on' : ''}" data-act="rcview" data-v="cal" role="tab">Calendar</button></div>
    <div class="row-btns" style="position:relative;flex-wrap:nowrap"><button class="pill sec-btn ${ui.rcMenu === 'y' ? 'active' : ''}" data-act="rcmenu" data-v="y">${esc(f.y || 'All years')}${ICON.chevDown}</button><button class="pill sec-btn ${ui.rcMenu === 'loc' ? 'active' : ''}" data-act="rcmenu" data-v="loc">${esc(locName)}${ICON.chevDown}</button>
      ${ui.rcMenu === 'y' ? `<div class="menu rc-menu" role="menu">${opt('y', '', 'All years')}${years.map(y => opt('y', String(y), String(y))).join('')}</div>` : ''}
      ${ui.rcMenu === 'loc' ? `<div class="menu rc-menu" role="menu" style="left:auto;right:0">${opt('loc', '', 'All places')}${countries.length ? `<div class="sep"></div><div class="menu-head">Countries</div>${countries.map(([cc, n]) => opt('loc', 'cc:' + cc, n)).join('')}` : ''}${withMem.length ? `<div class="sep"></div><div class="menu-head">Cities</div>${withMem.map(c => opt('loc', 'city:' + c.id, c.name)).join('')}` : ''}</div>` : ''}</div>
    ${ui.rcView === 'cal' ? recapCal(f, years) : recapGrid(f, years)}
  </div>`;
}
// All recaps as photo stacks: the year on top, then each two months; ones still to come are greyed with a countdown
function recapStack(per, loc, big) {
  const now = Date.now(), out = releaseAt(per) <= now, items = recapItems(per, loc), pics = items.map(x => memUrl(x.m)).filter(Boolean).slice(0, 4);
  const label = per.year ? String(per.y) : esc(per.label.replace(/([A-Z][a-z]{2})[a-z]+/g, '$1')).replace(' / ', '<br>');
  const isNew = out && items.length && !recapSeen(per) && now - releaseAt(per) < 30 * 864e5;
  const card = (src, k, front) => `<div class="rc-card ${front ? 'front' : 'back'}" ${front ? '' : `style="--r:${[-9, 9, -4][k]}deg;--x:${[-30, 30, 0][k] * (big ? 1.2 : 1)}px;--y:${[8, 12, 18][k]}px;--d:${.05 + k * .05}s"`}>${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}</div>`;
  const backs = (pics.length > 1 ? pics.slice(1) : [null, null]).slice(0, 3).map((u, k) => card(u, k)).reverse().join('');
  const sub = !out ? (per.year ? 'Your year · ' : '') + 'Coming ' + inDays(releaseAt(per)) : plural(items.length, 'memory', 'memories');
  return `<div class="gx ${big ? 'year' : ''} ${out ? '' : 'soon'}"><button class="gx-stack" ${out && items.length ? `data-act="recapshow" data-y="${per.y}" data-k="${esc(per.k)}" data-loc="${esc(loc || '')}"` : `data-act="recapsoon" data-v="${esc(sub)}"`} aria-label="${esc(per.label)}">${backs}${card(pics[0], 0, true)}<span class="gx-label">${label}</span>${isNew ? '<span class="gx-new">New</span>' : ''}</button><span class="gx-sub">${esc(sub)}</span></div>`;
}
function recapGrid(f, years) {
  const now = Date.now(), ys = f.y ? [+f.y] : years;
  if (!ys.length) return `<div class="empty card" style="border-radius:20px;margin-top:12px">No recaps yet.<br>Add photo memories to your spots and every two months you’ll get a recap.</div>`;
  return ys.map(y => {
    const pers = []; for (let k = 5; k >= 0; k--) { const p = recapPer(y, k); const items = recapItems(p, f.loc).length; if (items || (releaseAt(p) > now && p.start <= now)) pers.push(p); }
    const yr = recapYear(y), showYr = recapItems(yr, f.loc).length || releaseAt(yr) > now;
    if (!pers.length && !showYr) return '';
    return `${ys.length > 1 ? `<div class="section-label" style="margin:22px 0 0">${y}</div>` : ''}${showYr ? `<div class="gx-top">${recapStack(yr, f.loc, true)}</div>` : ''}<div class="gx-grid">${pers.map(p => recapStack(p, f.loc)).join('')}</div>`;
  }).join('') || `<div class="empty card" style="border-radius:20px;margin-top:12px">No recaps here yet.</div>`;
}
// All recaps as a calendar: released months only, each day with a memory is a photo bubble
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function recapCal(f, years) {
  const now = new Date(), ys = f.y ? [+f.y] : years;
  if (!ys.length) return `<div class="empty card" style="border-radius:20px;margin-top:12px">No recaps yet.<br>Add photo memories to your spots and every two months you’ll get a recap.</div>`;
  const cur = recapPer(now.getFullYear(), Math.floor(now.getMonth() / 2));
  let h = '';
  if (releaseAt(cur) > +now && (!f.y || +f.y === cur.y)) h += `<div class="rcal-lock">🔒 ${esc(cur.label.replace(' / ', ' & '))}<b>Unlocks with your recap ${esc(inDays(releaseAt(cur)))}</b></div>`;
  const wk = [...Array(7)].map((_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(LOC(), { weekday: 'short' }).replace('.', ''));
  ys.forEach(y => { for (let mo = 11; mo >= 0; mo--) {
    const per = recapPer(y, Math.floor(mo / 2)); if (releaseAt(per) > +now) continue;
    const items = recapItems({ start: new Date(y, mo, 1).getTime(), end: new Date(y, mo + 1, 1).getTime() }, f.loc); if (!items.length) continue;
    const byDay = {}; items.forEach(x => { const d = new Date(x.m.at).getDate(); (byDay[d] = byDay[d] || []).push(x); });
    const first = (new Date(y, mo, 1).getDay() + 6) % 7, n = new Date(y, mo + 1, 0).getDate();
    let g = ''; for (let i = 0; i < first; i++) g += '<span></span>';
    for (let d = 1; d <= n; d++) { const list = byDay[d]; const u = list && list.map(x => memUrl(x.m)).find(Boolean);
      g += list ? `<button class="rcal-d on" data-act="rcday" data-y="${y}" data-mo="${mo}" data-d="${d}" aria-label="${esc(plural(list.length, 'memory', 'memories'))}">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : ''}<span>${d}</span>${list.length > 1 ? `<i>${list.length}</i>` : ''}</button>` : `<span class="rcal-d">${d}</span>`; }
    const name = new Date(y, mo, 1).toLocaleDateString(LOC(), { month: 'long', year: 'numeric' });
    h += `<div class="rcal-mo">${esc(name.charAt(0).toUpperCase() + name.slice(1))}</div><div class="rcal-grid rcal-wk">${wk.map(w => `<span>${esc(w)}</span>`).join('')}</div><div class="rcal-grid">${g}</div>`;
  } });
  return h || `<div class="empty card" style="border-radius:20px;margin-top:12px">No recaps here yet.</div>`;
}
// Calendar day: that day's photos straight away, swipe through them, swipe down to close
function dayPhotos(d) {
  const start = new Date(d.y, d.mo, d.d).getTime(), items = recapItems({ start, end: start + 864e5 }, d.loc); if (!items.length) return '';
  const meta = x => { const c = x.p._cityName || (cityOf(x.p) || {}).name || '', w = x.owner ? 'from ' + firstOf(x.owner, x.from) : (memWith(x.m).length ? 'with ' + withText(memWith(x.m)) : '');
    return { name: x.p.name, sub: [c, fmtWhen(x.m.at)].filter(Boolean).join(' · '), w: w ? '👥 ' + w : '' }; };
  const k = Math.min(d.k || 0, items.length - 1), m0 = meta(items[k]);
  return `<div class="dialog-scrim" data-act="closedialog" style="background:rgba(0,0,0,0.9)"></div><div class="mem-view" role="dialog" aria-label="Memories" data-swipedown="1">
    <div class="mv-strip dp-strip" data-start="${k}">${items.map(x => { const u = memUrl(x.m), mt = meta(x); return `<div class="mv-slide" data-name="${esc(mt.name)}" data-sub="${esc(mt.sub)}" data-w="${esc(mt.w)}">${u ? `<img src="${esc(u)}" alt="">` : `<div class="mem-gone" style="height:260px;width:100%">${x.m.cloud || x.owner ? 'Loading…' : 'This photo is on another phone'}</div>`}</div>`; }).join('')}</div>
    ${items.length > 1 ? `<div class="mv-count">${items.map((x, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>` : ''}
    <div class="mem-meta"><div><b class="dp-name">${esc(m0.name)}</b><span class="dp-sub">${esc(m0.sub)}</span><em class="dp-w">${esc(m0.w)}</em></div></div></div><button class="round sec-btn mv-x" data-act="closedialog" aria-label="Close">${ICON.close}</button>`;
}
function rcDaySheet(d) {
  const start = new Date(d.y, d.mo, d.d).getTime(), items = recapItems({ start, end: start + 864e5 }, d.loc);
  const title = new Date(start).toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' });
  const row = (x, i) => { const u = memUrl(x.m), c = x.p._cityName || (cityOf(x.p) || {}).name || '', time = new Date(x.m.at).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' });
    const w = x.owner ? `from ${firstOf(x.owner, x.from)}` : (memWith(x.m).length ? 'with ' + withText(memWith(x.m)) : '');
    return `<button class="rcd-row" ${x.owner ? (u ? `data-act="frphoto" data-src="${esc(u)}"` : '') : `data-act="rcdopen" data-id="${esc(x.p.id)}" data-m="${esc(x.m.id)}"`}><span class="rcd-th">${u ? `<img src="${esc(u)}" alt="">` : '📸'}</span><span><b>${esc(x.p.name)}</b><small>${esc([c, time].filter(Boolean).join(' · '))}</small>${w ? `<em>👥 ${esc(w)}</em>` : ''}</span></button>`; };
  return `<div class="dialog-scrim" data-act="closedialog"></div><div class="sheet rcd-sheet" role="dialog" aria-label="${esc(title)}" data-swipeclose="closedialog"><div class="grab"></div><button class="round sec-btn sheet-x right" data-act="closedialog" aria-label="Close">${ICON.close}</button><div class="rcd-day">${esc(title.toUpperCase())}</div><div class="rcd-n">${esc(plural(items.length, 'memory', 'memories'))}</div>${items.map(row).join('')}</div>`;
}
function showLevelUp(i, demo) {
  const d = { type: 'levelup', i, demo }; ui.dialog = d; render();
  setTimeout(() => { if (ui.dialog === d) { const el = uiEl.querySelector('.levelup'); if (el) el.classList.add('out'); setTimeout(() => { if (ui.dialog === d) { ui.dialog = null; render(); } }, 300); } }, 4000);
}
function checkLevel() {
  if (!popReady()) return;
  const i = levelOf(spotCount()), s = db.settings;
  if (s.levelSeen === undefined) { s.levelSeen = Math.max(i, db.levelSeen === undefined ? -9 : db.levelSeen); save(); return; }
  if (i > s.levelSeen) { s.levelSeen = i; save(); setTimeout(() => { if (!ui.dialog) showLevelUp(i); }, 900); }
  else if (i < s.levelSeen) { s.levelSeen = i; save(); }
}
function levelsPage() {
  const n = spotCount(), i = levelOf(n), next = LEVELS[i + 1];
  const pct = next ? Math.max(4, Math.min(100, Math.round(n / next.min * 100))) : 100;
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Your level</span></div>
    <div class="card lvl-hero"><div class="lvl-badge big">${i >= 0 ? LEVELS[i].badge : '🌱'}</div>
      <div class="${i >= 0 ? 'lvl-shine' : ''}" style="font-size:24px;font-weight:800;margin-top:10px">${i >= 0 ? LEVELS[i].name : 'Just getting started'}</div>
      <div class="page-sub" style="margin-top:4px">${n} ${n === 1 ? 'spot' : 'spots'} saved</div>
      ${next ? `<div class="lvl-bar"><span style="width:${pct}%"></span></div><div class="lvl-count">${n} / ${next.min} spots</div><div class="page-sub" style="font-size:13px">${next.min - n} more ${next.min - n === 1 ? 'spot' : 'spots'} to <b style="color:var(--text)">${next.name}</b> ${next.badge}</div>` : '<div class="page-sub" style="margin-top:12px;font-size:13px">Top level reached. You know every spot worth knowing.</div>'}
    </div>
    <div class="section-label" style="margin:20px 0 8px">All levels</div>
    <div class="settings card lvl-list">${LEVELS.map((l, k) => { const done = k <= i; const to = LEVELS[k + 1] ? LEVELS[k + 1].min - 1 : null;
      return `<div class="set-row" style="min-height:66px;${k === i ? 'background:rgba(var(--fg),0.06)' : ''}"><span style="display:flex;align-items:center;gap:14px"><span class="lvl-badge ${done ? '' : 'locked'}">${l.badge}</span><span style="display:flex;flex-direction:column;gap:2px"><span style="font-weight:800">${l.name}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${to ? l.min + '–' + to : l.min + '+'} spots</span>${l.perk ? `<span class="lvl-perk">🎟️ ${l.perk}</span>` : ''}</span></span><span class="tl ${k === 0 ? 'first' : ''} ${k === LEVELS.length - 1 ? 'last' : ''} ${k < i ? 'past' : ''} ${k === i ? 'here' : ''} ${k > i ? 'future' : ''} ${k <= i ? 'up-gold' : ''}" aria-label="${k === i ? 'You are here' : done ? 'Reached' : 'Not reached yet'}"><i class="tl-up"></i><i class="tl-dot"></i><i class="tl-down"></i></span></div>`; }).join('')}</div>
    <p class="page-sub" style="font-size:12px;margin-top:10px">Every place in Spots counts, in every city.</p>
  </div>`;
}
const EURO = 'AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES AD MC SM VA ME XK BG'.split(' ');
const CUR_BY_CC = { GB: '£', GI: '£', IM: '£', JE: '£', GG: '£', US: '$', CA: '$', AU: 'A$', NZ: '$', MX: '$', AR: '$', CL: '$', CO: '$', SG: '$', HK: '$', CH: 'CHF', LI: 'CHF', SE: 'kr', NO: 'kr', DK: 'kr', IS: 'kr', PL: 'zł', CZ: 'Kč', HU: 'Ft', JP: '¥', CN: '¥', KR: '₩', TH: '฿', IN: '₹', BR: 'R$', TR: '₺', AE: 'د.إ', ZA: 'R', MA: 'DH', RO: 'lei', IL: '₪', ID: 'Rp', VN: '₫', PH: '₱', MY: 'RM', EG: 'E£', PE: 'S/', UA: '₴', RS: 'din', GE: '₾' };
// Every other country's currency by ISO code; the phone gives us its short symbol (US$ → $, Ecuador → $, Peru → S/)
const ISO_BY_CC = Object.fromEntries('AF:AFN AL:ALL DZ:DZD AO:AOA AG:XCD AM:AMD AW:AWG AZ:AZN BS:BSD BH:BHD BD:BDT BB:BBD BY:BYN BZ:BZD BJ:XOF BM:BMD BT:BTN BO:BOB BA:BAM BW:BWP BN:BND BF:XOF BI:BIF KH:KHR CM:XAF CV:CVE KY:KYD CF:XAF TD:XAF KM:KMF CG:XAF CD:CDF CR:CRC CI:XOF CU:CUP DJ:DJF DM:XCD DO:DOP EC:USD SV:USD GQ:XAF ER:ERN SZ:SZL ET:ETB FJ:FJD GA:XAF GM:GMD GH:GHS GD:XCD GT:GTQ GN:GNF GW:XOF GY:GYD HT:HTG HN:HNL IQ:IQD IR:IRR JM:JMD JO:JOD KZ:KZT KE:KES KW:KWD KG:KGS LA:LAK LB:LBP LS:LSL LR:LRD LY:LYD MO:MOP MG:MGA MW:MWK MV:MVR ML:XOF MR:MRU MU:MUR MD:MDL MN:MNT MZ:MZN MM:MMK NA:NAD NP:NPR NI:NIO NE:XOF NG:NGN MK:MKD OM:OMR PK:PKR PA:PAB PG:PGK PY:PYG QA:QAR RU:RUB RW:RWF KN:XCD LC:XCD VC:XCD WS:WST ST:STN SA:SAR SN:XOF SC:SCR SL:SLE SB:SBD SO:SOS SS:SSP LK:LKR SD:SDG SR:SRD SY:SYP TW:TWD TJ:TJS TZ:TZS TL:USD TG:XOF TO:TOP TT:TTD TN:TND TM:TMT UG:UGX UY:UYU UZ:UZS VU:VUV VE:VES YE:YER ZM:ZMW ZW:ZWG PR:USD GU:USD VI:USD PF:XPF NC:XPF CW:ANG SX:ANG FO:DKK GL:DKK'.split(' ').map(x => x.split(':')));
function isoSymbol(code) { try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find(p => p.type === 'currency').value; } catch (e) { return code; } }
const currencyFor = cc => !cc ? '€' : EURO.includes(cc) ? '€' : CUR_BY_CC[cc] || (ISO_BY_CC[cc] ? isoSymbol(ISO_BY_CC[cc]) : '€');
// Prices always use the currency of the city's country (no setting): keep every city in line
function fixCityCurrencies() { let ch = false; (db.cities || []).forEach(c => { if (c.cc && c.currency !== currencyFor(c.cc)) { c.currency = currencyFor(c.cc); ch = true; } }); if (ch) save(); }
fixCityCurrencies();
function notifsPage() {
  const sw = (label, sub, key, dis) => `<div class="set-row" ${dis ? 'style="opacity:.45"' : ''}><span style="display:flex;flex-direction:column;gap:2px"><span>${label}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${sub}</span></span><button class="toggle ${db.settings[key] ? 'on' : ''}" data-act="toggle" data-key="${key}" aria-pressed="${!!db.settings[key]}" aria-label="${label}" ${dis ? 'disabled' : ''}></button></div>`;
  const blocked = 'Notification' in window && Notification.permission === 'denied';
  const status = !pushSupported() ? (IS_IOS && !STANDALONE ? 'Add Sitio to your Home Screen to get notifications. iPhone only allows them there.' : 'This phone or browser doesn’t support notifications.')
    : !auth ? 'Log in to turn on notifications.' : blocked ? 'Notifications are blocked for Sitio. Turn them on in your phone’s Settings → Notifications → Sitio.' : '';
  const s = (h, t) => `<div class="section-label" style="margin:18px 0 6px">${h}</div><p class="page-sub" style="line-height:1.55;font-size:14px">${t}</p>`;
  return `<div class="page" style="z-index:16">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Notifications</span></div>
    ${status ? `<div class="card note" style="margin-bottom:14px">${esc(status)}</div>` : ''}
    <div class="settings card" style="margin-bottom:18px"><div class="set-row"><span style="display:flex;flex-direction:column;gap:2px"><span>Notifications on this phone</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${pushOn ? 'On' : 'Off'}</span></span><button class="toggle ${pushOn ? 'on' : ''}" data-act="pushtoggle" aria-pressed="${pushOn}" aria-label="Notifications on this phone" ${status ? 'disabled' : ''}></button></div></div>
    <div class="section-label" style="margin-bottom:8px">What you get</div>
    <div class="settings card">
      ${sw('Memory recaps', 'Every two months, and your year in December', 'nRecaps', !pushOn)}
      ${sw('Spots and friends', 'When someone adds you, you become friends, or a friend sends you a spot', 'nFriends', !pushOn)}
      ${sw('Group lists', 'When a friend adds you to a group list or adds a place to one. Off unless you turn it on', 'nLists', !pushOn)}
      ${sw('Events in my city', 'Off unless you turn it on', 'nEvents', !pushOn)}
    </div>
    ${s('How we use notifications', 'We only send the types you switch on above. Group lists and events stay off unless you choose them. We never sell or share your details, and there are no ads from other companies.')}
    ${s('What we keep', 'When you turn notifications on, your phone gives Sitio a private notification address. We keep it with your account only to send the notifications you chose, and delete it when you turn them off, block them on your phone, or delete your account.')}
    ${s('Changing your mind', 'Switch any type off here, or turn notifications off completely here or in your phone’s Settings. It takes effect straight away. Questions: ' + CONTACT + '.')}
  </div>`;
}
// Legal pages: plain-language privacy policy and terms of use (UK and EU)
const LEGAL_UPDATED = '19 November 2026';
function legalPage(title, intro, parts) {
  const s = ([h, t]) => `<div class="section-label" style="margin:18px 0 6px">${h}</div>${(Array.isArray(t) ? t : [t]).map(x => `<p class="page-sub" style="line-height:1.55;font-size:14px;margin:0 0 8px">${x}</p>`).join('')}`;
  return `<div class="page" style="z-index:16">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">${title}</span></div>
    <p class="page-sub" style="line-height:1.55;font-size:14px">${intro}</p>
    ${parts.map(s).join('')}
    <p class="page-sub" style="font-size:12px;margin-top:18px;opacity:.7">Last updated ${LEGAL_UPDATED}</p>
  </div>`;
}
const reportLink = what => `<button class="link-btn rep-link" data-act="report" data-what="${esc(what)}">Report</button>`;
const mail = `<a href="mailto:${CONTACT}" style="color:inherit">${CONTACT}</a>`;
function privacyPage() {
  return legalPage('Privacy policy', 'Sitio is a small, independent app run from Spain. This explains what we keep about you, why, who helps us run it, and your rights under the UK and EU GDPR.', [
    ['Who we are', `Sitio is run by Sam Cliffe as an individual, who is responsible for your data (the data controller). Contact: ${mail}.`],
    ['What we collect', [
      '<b>Account:</b> your email, username, display name and optional profile photo. Your password is stored encrypted and nobody can read it.',
      '<b>Your places and lists:</b> the places you save (names, locations, notes, prices, categories, cities), your lists and your settings.',
      '<b>Memories:</b> the photos you add and the date you give them, stored privately in your account and shown to your friends unless you turn off Share memories with friends in Settings.',
      '<b>Friends:</b> who you’re friends with. Friends can see your Spots and To try (names, places, notes, prices), roughly when you added them (for example “added 2 weeks ago”, or “recently added” for a new spot) and your memory photos there with their dates. They never see spots in Hidden from friends or notes you mark private, and you can stop sharing memories any time in Settings.',
      '<b>First name and tags:</b> the first name you give is shown to your friends and helps people find you when adding friends. When you tag friends in a memory, they see that photo in their recaps (only at spots they can already see, and only while memory sharing is on). Anyone tagged can remove themselves at any time.',
      '<b>Shared and group lists:</b> a list you mark Shared is shown to your friends with only the places they can already see. A group list is shared by you and the friends in it: each person in it sees the list, who is in it and, for each place, who added it and a copy of its basics (name, category, area, location, price, city and the note, never private notes, photos or memories). Leaving a group list removes the places you added.',
      '<b>Spots friends send you:</b> when a friend sends you a spot in Sitio, we briefly keep who sent it, to whom and the place (name, category, area, location, city, never notes or photos) so it can reach your To try. It is deleted 2 days after it arrives on your phone, or after 30 days if it never does. Each person can send a friend up to 3 spots a day.',
      '<b>Notifications:</b> only if you turn them on, a private notification address from your phone and which types you chose (memory recaps; when a friend adds you, you become friends or sends you a spot; group lists; events).',
      '<b>Your location:</b> used on your phone to show distances, centre the map and suggest your city. It is not stored on our servers. When you search or the app works out your city, your rough location is sent to Google or OpenStreetMap to answer that request.',
      '<b>Technical data:</b> like any website, our hosts see your IP address and device type when you open Sitio.'
    ]],
    ['Why, and the legal basis', [
      '<b>To run your account and the app</b> (keeping your places, memories and lists, syncing your phones, sharing links you create): this is needed to provide the service you signed up for (contract).',
      '<b>Notifications:</b> only with your consent, per type. Events are promotional and stay off unless you switch them on. You can withdraw consent any time.',
      '<b>Keeping Sitio safe and working</b> (fixing problems, preventing misuse, the admin view used to support users): our legitimate interest in running a reliable service.',
      'We do not sell your data, use it for advertising, or build profiles about you.'
    ]],
    ['Who helps us run Sitio', [
      '<b>Supabase</b> stores accounts, lists, memories and notification settings on servers in the EU, under a data processing agreement.',
      '<b>Google</b> provides the map and place search (Google Maps Platform, Google’s privacy policy applies). Google may set its own cookies.',
      '<b>GitHub</b> hosts the app’s files (GitHub Pages).',
      '<b>OpenStreetMap</b> services (Nominatim, Overpass) help find your city and opening hours.',
      '<b>Wikipedia</b> (Wikimedia Foundation) provides the city photos. Your phone asks Wikipedia for them directly, so Wikipedia sees your IP address and the city name, nothing else.',
      '<b>Apple, Google or Mozilla</b> deliver notifications to your phone if you turn them on.'
    ]],
    ['International transfers', 'Google and GitHub are based in the US. Transfers are covered by the EU–US Data Privacy Framework (and the UK extension) and by standard contractual clauses.'],
    ['Who can see your data', 'You, and the friends you accept (as described above). Places, lists and recaps you share by link are visible to anyone with that link. The person who runs Sitio can see account emails and saved data, only to keep the app working, fix problems and help if you ask.'],
    ['How long we keep it', [
      'Your account data is kept until you delete your account. Deleting it removes your email, places, lists and memory photos for good.',
      'Notification addresses are deleted when you turn notifications off, block them on your phone or delete your account.',
      'Photo links inside shared recaps stop working after 14 days. Email us to remove any other shared link.',
      'Without an account, everything stays only on your phone.'
    ]],
    ['Cookies and storage', 'Sitio itself uses no tracking or advertising cookies. It stores your places, settings and login on your phone (local storage) so the app works, which is strictly necessary. Google Maps may set its own cookies when the map loads.'],
    ['Your rights', [
      'You can access, correct, download (Back up my spots), and delete your data (Account details → Delete account) in the app.',
      `You can also ask us to restrict or object to how we use it, or withdraw any consent, by emailing ${mail}. We reply within one month.`,
      'You can complain to a data protection authority: the AEPD in Spain (aepd.es), the ICO in the UK (ico.org.uk), or the authority where you live.'
    ]],
    ['Age', 'Sitio is for people aged 16 and over. We do not knowingly keep data about anyone younger; if you think we do, email us and we will delete it.'],
    ['Security', 'Data is encrypted in transit, passwords are encrypted, memory photos are private to your account, and access to our systems is limited to the person who runs Sitio.'],
    ['Changes', 'If we change this policy in a way that matters, we will tell you in the app before it applies.']
  ]);
}
function termsPage() {
  return legalPage('Terms of use', 'These terms are the agreement between you and Sitio. They are written to be short and plain. By creating an account you agree to them.', [
    ['Who can use Sitio', 'You need to be 16 or over. Keep your login details to yourself; you are responsible for what happens in your account.'],
    ['What Sitio is', 'A free app for keeping your own map of places you vouch for, your memories there, and sharing them with people you choose. We may change, pause or stop features, and will try to give notice of anything big.'],
    ['Your content', [
      'What you add (places, notes, lists, photos) stays yours. You give Sitio permission to store it and show it to you and to the people you share it with, only to run the app.',
      'Only add photos and content you have the right to use. Memory photos are shown to your friends, so only add photos of other people if they are happy for your friends to see them, and remove any photo if someone in it asks you to.'
    ]],
    ['Please don’t', 'Use Sitio for anything illegal; post someone else’s private information; add content that is hateful, harassing, sexual or violent; try to break, overload or access parts of Sitio that aren’t yours; or use it to send spam or advertising.'],
    ['Reporting content', `If you see something on Sitio that is illegal or breaks these terms, use Report a problem in Settings, the Report link on anything shared with you, or email ${mail}. We will look at every report, act quickly where needed, and let you know what we decided.`],
    ['If something goes wrong', 'We can remove content or suspend accounts that break these terms. If we do, we will tell you why unless the law or safety stops us, and you can reply to ask us to look again.'],
    ['Places and information', 'Place details, opening hours and maps come from you, your friends, Google and OpenStreetMap. They may be out of date, so check before you go. Recommendations are personal opinions.'],
    ['Our responsibility', 'Sitio is provided free and as it is. We do our best to keep it running and your data safe, but we can’t promise it will always be available or error-free. Nothing in these terms limits liability that can’t be limited by law, or takes away your rights as a consumer where you live.'],
    ['Ending', 'You can stop using Sitio and delete your account at any time in Account details. We may close accounts that seriously or repeatedly break these terms.'],
    ['Changes', 'If we update these terms in a way that matters, we will tell you in the app before the change applies.'],
    ['Law', 'These terms are governed by Spanish law. If you live in the UK or elsewhere in the EU, you keep the protections of your local consumer law and can bring a claim where you live.'],
    ['Contact', mail]
  ]);
}
const fmtDate = t => t ? new Date(t).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }) : '–';
function adminHubPage() {
  const row = (icon, label, sub, act) => `<button class="set-row" data-act="${act}" style="min-height:64px"><span style="display:flex;align-items:center;gap:12px"><span style="font-size:22px">${icon}</span><span style="display:flex;flex-direction:column;gap:2px;text-align:left"><span>${label}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${sub}</span></span></span><span class="val">${ICON.chevRight}</span></button>`;
  return `<div class="page" style="z-index:14"><div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="settingspage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Admin</span></div>
    <p class="page-sub" style="margin-bottom:14px">Only admins can see this.</p>
    <div class="settings card">${row('👥', 'All users', 'Accounts, their places and invites', 'admin')}${row('🌍', 'World map', 'Every place saved by everyone', 'adminworld')}${row('⚡', 'Recent activity', 'Spots, friendships, levels and invites', 'adminact')}</div></div>`;
}
// Admin: what's been happening across Sitio, newest first (level-ups worked out from each person's running spot count)
const ACT_KINDS = [['all', 'All'], ['spot', 'Spots'], ['friends', 'Friends'], ['level', 'Levels'], ['invite', 'Invites sent'], ['joined', 'Joined'], ['sent', 'Spots sent']];
function relAgo(t) { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); if (h < 24) return h + ' h ago'; const d = Math.round(h / 24); if (d < 7) return d + (d === 1 ? ' day ago' : ' days ago'); return fmtDate(t); }
function adminActPage() {
  const head = `<div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Recent activity</span></div>`;
  if (ui.actErr) return `<div class="page" style="z-index:15">${head}<div class="card note">${esc(ui.actErr)}</div></div>`;
  if (!ui.actData) return `<div class="page" style="z-index:15">${head}<p class="page-sub">Loading…</p></div>`;
  const ev = [];
  ui.actData.forEach(e => { const at = Date.parse(e.at); if (!at) return; ev.push(Object.assign({}, e, { t: at }));
    if (e.kind === 'spot') { const li = LEVELS.findIndex(l => l.min === e.total); if (li >= 0) ev.push({ kind: 'level', t: at + 1, a_name: e.a_name, li }); } });
  ev.sort((x, y) => y.t - x.t);
  const f = ui.actF || 'all', shown = ev.filter(e => f === 'all' || e.kind === f).slice(0, 200);
  const nm = n => `<b>${esc(n || 'Someone')}</b>`;
  const line = e => e.kind === 'spot' ? ['📍', `${nm(e.a_name)} saved ${esc(e.place || 'a spot')}${e.city ? ' in ' + esc(e.city) : ''}`]
    : e.kind === 'friends' ? ['🤝', `${nm(e.a_name)} and ${nm(e.b_name)} became friends`]
    : e.kind === 'level' ? [LEVELS[e.li].badge, `${nm(e.a_name)} reached Level ${e.li + 1} · ${esc(LEVELS[e.li].name)}`]
    : e.kind === 'invite' ? ['✉️', `${nm(e.a_name)} created an invite link`]
    : e.kind === 'joined' ? ['🎉', `${nm(e.a_name)} joined from ${nm(e.b_name)}’s invite`]
    : ['📨', `${nm(e.a_name)} sent ${nm(e.b_name)} ${esc(e.place || 'a spot')}`];
  return `<div class="page" style="z-index:15">${head}
    <div class="row-btns" style="position:relative;margin-bottom:12px"><button class="pill sec-btn ${ui.actMenu ? 'active' : ''}" data-act="actmenu">${ICON.filter}${esc((ACT_KINDS.find(x => x[0] === f) || ACT_KINDS[0])[1])}${ICON.chevDown}</button>
      ${ui.actMenu ? `<div class="menu rc-menu" role="menu">${ACT_KINDS.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="actfilter" data-v="${k}"><span>${l}${k !== 'all' ? ` <span class="sub">${ev.filter(e => e.kind === k).length}</span>` : ''}</span>${f === k ? ICON.check : ''}</button>`).join('')}</div>` : ''}</div>
    ${shown.length ? `<div class="settings card">${shown.map(e => { const [ic, txt] = line(e); return `<div class="set-row act-row"><span class="act-ic">${ic}</span><span class="act-txt"><span>${txt}</span><span class="act-at">${esc(relAgo(e.t))}</span></span></div>`; }).join('')}</div>` : '<div class="empty card" style="border-radius:20px">Nothing here yet.</div>'}
  </div>`;
}
async function loadActivity() {
  try { ui.actData = await sbFetch('/rest/v1/rpc/sitio_admin_activity', { method: 'POST', body: JSON.stringify({ lim: 300 }) }, true); ui.actErr = null; }
  catch (e) { ui.actErr = e.status === 404 ? 'Run admin-activity.sql in Supabase to switch this on.' : friendly(e); }
  render();
}
function adminPage() {
  const users = ui.adminData;
  const head = `<div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">All users</span></div>`;
  if (ui.adminErr) return `<div class="page" style="z-index:15">${head}<div class="card note">${esc(ui.adminErr)}</div></div>`;
  if (!users) return `<div class="page" style="z-index:15">${head}<p class="page-sub">Loading…</p></div>`;
  const cnt = (d, st) => ((d && d.places) || []).filter(p => p.status === st).length;
  return `<div class="page" style="z-index:15">${head}
    <p class="page-sub" style="margin-bottom:14px">${users.length} ${users.length === 1 ? 'account' : 'accounts'} · only you can see this</p>
    <div class="settings card">${users.map(u => `<button class="set-row" data-act="adminuser" data-id="${esc(u.user_id)}" style="min-height:72px"><span style="display:flex;align-items:center;gap:12px;min-width:0"><span class="avatar" style="width:44px;height:44px;border-radius:22px;font-size:17px;flex:none">${u.data && u.data.user && u.data.user.avatar && /^data:image\//.test(u.data.user.avatar) ? `<img src="${esc(u.data.user.avatar)}" alt="">` : esc(((u.data && u.data.user && u.data.user.name) || u.email || '?')[0].toUpperCase())}</span><span style="display:flex;flex-direction:column;gap:3px;text-align:left;min-width:0"><span style="font-weight:800;font-size:16px;overflow:hidden;text-overflow:ellipsis">${esc((u.data && u.data.user && u.data.user.name) || 'No username yet')}</span><span style="font-size:12px;font-weight:600;color:var(--text-2);overflow:hidden;text-overflow:ellipsis">${esc(u.email || '(no email)')}</span><span style="font-size:12px;font-weight:600;color:var(--text-3)">Joined ${fmtDate(u.created_at)} · ${u.data ? cnt(u.data, 'spot') + (cnt(u.data, 'spot') === 1 ? ' spot · ' : ' spots · ') + cnt(u.data, 'totry') + ' to try · ' + ((u.data.cities || []).length) + ((u.data.cities || []).length === 1 ? ' city' : ' cities') : 'nothing synced yet'}</span></span></span><span class="val">${ICON.chevRight}</span></button>`).join('')}</div>
  </div>`;
}
function adminUserPage(id, cityId) {
  const u = (ui.adminData || []).find(x => x.user_id === id); if (!u) return '';
  const d = u.data || {}, places = d.places || [], cities = (d.cities || []).slice();
  places.forEach(p => { if (!cities.some(c => c.id === p.cityId)) cities.push({ id: p.cityId, name: 'Other' }); });
  const name = (d.user && d.user.name) || 'No username yet';
  const back = `<button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button>`;
  if (!cityId) {
    return `<div class="page" style="z-index:16">
      <div class="page-head" style="justify-content:flex-start;gap:10px">${back}${zoomAv(d.user && d.user.avatar, name, 44)}<span style="font-size:22px;font-weight:800;overflow:hidden;text-overflow:ellipsis">${esc(name)}</span></div>
      <p class="page-sub" style="margin:0 0 2px">${esc(u.email || '')}</p>
      ${d.user && d.user.avatar ? `<button class="link-btn" style="color:var(--coral-soft);font-size:13px;margin:4px 0 8px" data-act="adminrmpfp" data-id="${esc(u.user_id)}">Remove profile photo</button>` : ''}
      <p class="page-sub" style="font-size:12px;margin:0 0 10px">Joined ${fmtDate(u.created_at)} · last login ${fmtDate(u.last_sign_in_at)}${(() => { const iv = (ui.adminInv || {})[u.user_id]; if (!iv || !('by_id' in iv)) return ''; return iv.by_id ? ` · invited by <button class="link-btn" style="display:inline;padding:0;font-size:12px;text-decoration:underline" data-act="adminuser" data-id="${esc(iv.by_id)}">${esc(iv.by || 'someone')}</button>` : ' · de los primeros'; })()}</p>
      ${(() => { const n = places.filter(p => p.status === 'spot').length, li = levelOf(n); return `<div class="lvl-chip ${li < 0 ? 'start' : ''}" style="margin:0 0 16px;cursor:default"><span class="lvl-ico">${li >= 0 ? LEVELS[li].badge : '🌱'}</span><span class="lvl-txt"><span class="lvl-lv">Level ${li + 1}</span><span class="lvl-nm">${li >= 0 ? LEVELS[li].name : 'Just getting started'} · ${plural(n, 'spot')}</span></span></div>`; })()}
      ${(() => { const iv = (ui.adminInv || {})[u.user_id]; return `<div class="settings card" style="margin-bottom:16px"><div class="set-row"><span style="display:flex;flex-direction:column;gap:2px"><span>Invites</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${iv ? (iv.allowance >= 100000 ? 'Unlimited' : iv.used + ' of ' + iv.allowance + ' used') + ' · ' + plural(iv.joined, 'friend') + ' joined' + (iv.extra ? ' · ' + (iv.extra >= 100000 ? 'unlimited' : (iv.extra > 0 ? '+' : '−') + Math.abs(iv.extra)) + ' from you' : '') : (ui.adminInvErr || 'Loading…')}</span></span><button class="pill primary-btn" style="height:36px;font-weight:800" data-act="giveinv" data-id="${esc(u.user_id)}">${ICON.plus}Change</button></div>${iv && iv.people ? `<div class="inv-tree"><div class="section-label" style="margin:2px 0 6px">${iv.people.length ? 'Joined through their links (' + iv.people.length + ')' : 'Nobody has joined through their links yet'}${iv.pending ? ' · ' + plural(iv.pending, 'link') + ' waiting' : ''}</div>${iv.people.map(p => { const known = (ui.adminData || []).some(x => x.user_id === p.id); return `<${known ? 'button' : 'div'} class="inv-person" ${known ? `data-act="adminuser" data-id="${esc(p.id)}"` : ''}><span class="avatar" style="width:30px;height:30px;font-size:13px">${esc(((p.name || '?')[0] || '?').toUpperCase())}</span><span style="flex:1;min-width:0;text-align:left"><b>${esc(p.name || 'No username yet')}</b><span>${p.at ? 'joined ' + fmtDate(Date.parse(p.at)) : ''}</span></span>${known ? ICON.chevRight : ''}</${known ? 'button' : 'div'}>`; }).join('')}</div>` : ''}${iv && iv.extra ? `<button class="set-row" data-act="givereset2" data-id="${esc(u.user_id)}" style="min-height:48px;color:var(--coral-soft)"><span>${iv.extra > 0 ? 'Take back the ' + (iv.extra >= 100000 ? 'unlimited invites' : plural(iv.extra, 'extra invite')) + ' you gave' : 'Give back the ' + plural(-iv.extra, 'invite') + ' you removed'}</span></button>` : ''}</div>`; })()}
      ${(() => { const iv = (ui.adminInv || {})[u.user_id]; if (!iv || iv.is_admin || (auth && u.user_id === auth.user.id) || !('suspended' in iv)) return ''; return iv.suspended
        ? `<div class="card note susp-note">${ICON.lock}<span><b>Suspended.</b> They’re logged out and can’t log back in or see their spots.</span></div><div class="settings card" style="margin-bottom:16px"><button class="set-row" data-act="suspend" data-id="${esc(u.user_id)}" data-on="0" style="color:var(--green)"><span>Reinstate account</span></button></div>`
        : `<div class="settings card" style="margin-bottom:16px"><button class="set-row" data-act="suspendask" data-id="${esc(u.user_id)}" style="color:var(--coral-soft)"><span>Suspend account</span></button></div>`; })()}
      ${!u.data ? '<div class="card note">Nothing has synced to this account yet. It appears once they open Sitio while logged in and online.</div>'
      : `${cities.length > 3 || ui.adminCityQ ? `<label class="search card" style="margin-bottom:12px">${ICON.search}<input type="search" placeholder="Search a city or country" data-input="adminCityQ" value="${esc(ui.adminCityQ || '')}"></label>` : ''}<div class="section-label" style="margin-bottom:8px">Cities</div><div class="settings card">${cityFilter(cities, ui.adminCityQ).map(c => { const ps = places.filter(p => p.cityId === c.id);
          return `<button class="set-row" data-act="admincity" data-id="${esc(u.user_id)}" data-city="${esc(c.id)}" style="min-height:64px"><span style="display:flex;flex-direction:column;gap:3px;text-align:left"><span style="font-weight:800;font-size:16px">${esc(c.name)}${c.country ? `<span style="font-weight:600;color:var(--text-2)"> · ${esc(c.country)}</span>` : ''}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${ps.filter(p => p.status === 'spot').length} ${ps.filter(p => p.status === 'spot').length === 1 ? 'spot' : 'spots'} · ${ps.filter(p => p.status === 'totry').length} to try</span></span><span class="val">${ICON.chevRight}</span></button>`; }).join('')}</div>`}
    </div>`;
  }
  const c = cities.find(x => x.id === cityId) || { name: 'City' }, cur = c.currency || '€';
  const ps = places.filter(p => p.cityId === cityId), sp = ps.filter(p => p.status === 'spot'), tt = ps.filter(p => p.status === 'totry');
  const catName = k => (CATS.find(x => x.id === k) || {}).name || k;
  const line = p => `<button class="set-row" data-act="adminplace" data-id="${esc(u.user_id)}" data-city="${esc(cityId)}" data-place="${esc(p.id)}" style="min-height:56px"><span style="display:flex;flex-direction:column;gap:2px;text-align:left"><span style="font-weight:800">${esc(p.name)}${p.fav ? ' ★' : ''}${p.sample ? ' <span style="font-size:11px;font-weight:700;color:var(--text-2)">starter</span>' : ''}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${esc([catNames(p), p.cuisine, p.area].filter(Boolean).join(' · '))}${p.note ? ' — ' + esc(p.note) : ''}</span>${agoOf(p, true) ? `<span class="adm-ago">${esc(agoOf(p, true))}</span>` : ''}</span><span class="val">${p.price ? esc(cur.repeat(p.price)) : ''}${ICON.chevRight}</span></button>`;
  return `<div class="page" style="z-index:17">
    <div class="page-head" style="justify-content:flex-start">${back}<span style="display:flex;flex-direction:column;min-width:0"><span style="font-size:22px;font-weight:800">${esc(c.name)}</span><span style="font-size:12px;font-weight:600;color:var(--text-2);overflow:hidden;text-overflow:ellipsis">${esc(name)} · ${esc(u.email || '')}</span></span></div>
    <div class="section-label" style="margin:10px 0 8px">Spots (${sp.length})</div>${sp.length ? `<div class="settings card">${sp.map(line).join('')}</div>` : '<div class="card note" style="margin:0">No spots here yet.</div>'}
    <div class="section-label" style="margin:18px 0 8px">To try (${tt.length})</div>${tt.length ? `<div class="settings card">${tt.map(line).join('')}</div>` : '<div class="card note" style="margin:0">Nothing to try here yet.</div>'}
  </div>`;
}

function spotPage(p, ro) {
  if (ro) return `<div class="page" style="z-index:18;padding-bottom:calc(var(--safe-bottom) + 30px)">
    <div class="hero">${art(p)}<div class="hero-btns"><button class="round glass" data-act="closepage" aria-label="Back">${ICON.back}</button><div></div></div></div>
    <div class="spot-body">
      <div style="display:flex;align-items:center;gap:10px"><h1 class="big-name" style="font-size:30px">${esc(p.name)}</h1>${p.status === 'totry' ? '<span class="tag">TO TRY</span>' : ''}${p.fav ? `<span class="star-btn on" style="display:flex">${ICON.star}</span>` : ''}</div>
      <div class="meta">${esc(metaLine(p))}</div>
      ${status(p) ? hoursLine(p) : ''}
      ${p.status === 'spot' && p.price ? `<div class="price-line"><span class="price"><span class="on">${esc(ro.cur.repeat(p.price))}</span><span class="off">${esc(ro.cur.repeat(3 - p.price))}</span></span>${PRICE_WORDS[p.price] || ''}</div>` : ''}
      ${p.note ? `<div class="note card">${esc(p.note)}</div>` : '<div style="height:16px"></div>'}
      <div class="btn-grid" style="margin-bottom:10px"><button class="big-btn primary-btn" data-act="copyspot">${ICON.check}Add to my Spots</button><button class="big-btn coral-btn" data-act="copytry">${ICON.plus}Add to my To try</button></div>
      <p class="page-sub" style="font-size:12px;margin:0 0 14px">Saved by ${esc(ro.who)}${agoOf(p, true) ? ' · ' + esc(agoOf(p, true)) : ''}. Their photos stay on their phone.</p>
      ${dirButtons(p)}
    </div></div>`;
  const photos = (p.photos || []);
  const strip = photos.map((id, i) => { const u = photoUrl(id); return `<div style="height:72px;border-radius:12px;overflow:hidden;background:var(--surface)">${u ? `<img src="${esc(u)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ''}</div>`; }).join('');
  return `<div class="page" style="z-index:15;padding-bottom:calc(var(--safe-bottom) + 30px)">
    <div class="hero">${art(p)}<div class="hero-btns"><button class="round glass" data-act="closepage" aria-label="Back">${ICON.back}</button><div><button class="round glass" data-act="share" data-id="${esc(p.id)}" aria-label="Share">${ICON.share}</button><button class="round glass" data-act="del" data-id="${esc(p.id)}" aria-label="Delete" style="color:var(--coral-soft)">${ICON.bin}</button></div></div></div>
    <div class="spot-body">
      <h1 class="big-name" style="font-size:30px">${esc(p.name)}</h1>
      <div class="meta meta-edit">${esc(metaLine(p))}<button class="pen" data-act="editcat" data-id="${esc(p.id)}" aria-label="Change category">${ICON.pen}</button></div>
      ${hoursLine(p)}
      <div class="price-line">${priceHtml(p.price, p)}${PRICE_WORDS[p.price] || (catsOf(p).includes('chill') ? 'Free' : '')}<button class="pen" data-act="editprice" data-id="${esc(p.id)}" aria-label="Edit price">${ICON.pen}</button></div>
      ${p.note ? `<div class="note card">${esc(p.note)}</div>` : '<div style="height:16px"></div>'}
      ${memoriesHtml(p)}
      <div class="section-label" style="margin-bottom:8px">Photos</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:18px">${strip}<label class="add-photo" style="height:72px;border-radius:12px;cursor:pointer">${ICON.plus}<input type="file" accept="image/*" hidden data-photo="${esc(p.id)}"></label></div>
      ${dirButtons(p)}
    </div></div>`;
}

function addSheet() {
  const a = ui.add;
  const cuisineChips = detailChips(catsOf(a), cuisList(a), 'addcuisine');
  const pics = a.photos.map((id, i) => `<div style="height:76px;border-radius:14px;overflow:hidden;position:relative"><img src="${esc(photoUrl(id))}" alt="" style="width:100%;height:100%;object-fit:cover"><button class="round" data-act="addrmphoto" data-i="${i}" aria-label="Remove photo" style="position:absolute;top:4px;right:4px;width:28px;height:28px;background:rgba(0,0,0,.6);border:0">${ICON.close}</button></div>`).join('');
  return `<div class="sheet" role="dialog" aria-label="Add a spot" style="max-height:94%">
    <div class="grab"></div>
    <div class="name-row"><div><div class="muted" style="font-size:13px;font-weight:700">Add a spot</div><div style="font-size:22px;font-weight:800">${esc(a.name || 'New place')}</div></div><button class="round sec-btn" style="width:44px;height:44px" data-act="closesheet" aria-label="Close">${ICON.close}</button></div>
    <label class="field-label" for="a-name">${a.custom ? 'Spot name' : 'Place'}</label>
    <div style="position:relative;${a.custom ? 'display:flex;gap:8px;align-items:center' : ''}"><input id="a-name" class="input card" ${a.custom ? 'style="flex:1;min-width:0"' : ''} placeholder="${a.custom ? 'Give the spot a name' : (mapApi.google ? 'Search for a place' : 'Name of the place')}" value="${esc(a.name)}" data-input="addName" autocomplete="off" maxlength="80">${a.custom ? `<button class="round sec-btn unpin-x" data-act="unpin" aria-label="Remove the pin and search for a place instead">${ICON.close}</button>` : ''}
      <div id="suggest"></div></div>
    <div class="loc-line">${a.googleId ? `<span class="muted">✓ Location from Google</span><button class="link-btn" data-act="droppin">${ICON.pin}Move pin</button>` : a.custom ? `<span style="color:var(--green)">✓ Pin dropped</span><button class="link-btn" data-act="droppin">${ICON.pin}Move pin</button></div><div class="muted" style="font-size:12px;font-weight:600;margin-top:2px">Tap × to remove the pin and search Google instead` : `<span class="muted">Not on Google Maps?</span><button class="link-btn" data-act="droppin">${ICON.pin}Drop a pin</button>`}</div>
    <label class="field-label">Category</label>
    <div class="cat-grid">${CATS.map(c => `<button class="sec-btn ${catsOf(a).includes(c.id) ? 'on' : ''}" data-act="addcat" data-v="${esc(c.id)}" aria-pressed="${catsOf(a).includes(c.id)}">${ICON.cat[c.id]}${c.name}</button>`).join('')}</div>
    <button class="cat-multi ck ${a.multi || catsOf(a).length > 1 ? 'on' : ''}" data-act="addmulti" role="checkbox" aria-checked="${a.multi || catsOf(a).length > 1 ? 'true' : 'false'}"><b>${ICON.check}</b>Select multiple</button>
    ${cuisineChips}
    <label class="field-label">Memories</label>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${pics}<label class="add-photo" style="height:76px;border-radius:14px;cursor:pointer">${ICON.plus}Add your photos<input type="file" accept="image/*" hidden data-addphoto="1"></label></div>
    <label class="field-label" for="a-note">Your note</label>
    <textarea id="a-note" class="input card" rows="1" placeholder="What to order, when to go…" data-input="addNote" maxlength="500">${esc(a.note)}</textarea>
    <div class="add-actions"><button class="big-btn primary-btn" data-act="addsave">Save to Spots</button><button class="big-btn coral-btn cta-glow" data-act="addtry">Add to To try</button></div>
  </div>`;
}

function dialogView() {
  const d = ui.dialog; if (!d) return '';
  if (d.type === 'price') {
    const p = d.place; const n = d.free ? 0 : (d.value || 0); const ok = n || d.free;
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">${d.edit ? 'Edit price for ' + esc(p.name) : 'How expensive is ' + esc(p.name) + '?'}</h3><p>${d.edit ? 'Currently ' + (PRICE_WORDS[p.price] || (d.allowFree ? 'free' : 'not set')) : (d.hint ? esc(d.hint) : 'Tap to rate the price')}</p>
      <div class="euro-bar" role="radiogroup" aria-label="Price">${[1, 2, 3].map(i => `<button class="${i <= n ? 'on' : ''}" role="radio" aria-checked="${i === n}" aria-label="${PRICE_WORDS[i]}" data-act="setprice" data-v="${i}">${esc(cur())}</button>`).join('')}</div>
      <span class="price-word">${d.free ? 'Free' : (PRICE_WORDS[n] || '')}</span>
      ${d.allowFree ? `<button class="pill ${d.free ? 'green-on' : 'sec-btn'}" style="margin:0 auto 14px" data-act="setfree" aria-pressed="${!!d.free}">${d.free ? ICON.check : ''}Free · no price</button>` : ''}
      <div class="stack"><button class="big-btn primary-btn" data-act="pricesave" ${ok ? '' : 'style="opacity:.45"'}>${d.edit ? 'Save' : 'Save to Spots'}</button><button class="big-btn" style="background:none;border:0;height:44px;color:var(--text-soft)" data-act="closedialog">Cancel</button></div></div>`;
  }
  if (d.type === 'confirm') {
    const p = d.place; const isTry = p.status === 'totry';
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">${isTry ? 'Remove ' + esc(p.name) + '?' : 'Delete ' + esc(p.name) + ' from Spots?'}</h3><p>${isTry ? 'It’ll be deleted from To try.' : 'It’ll come off your map and list, with its photos and note.'} You can’t undo this.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="confirmdel">${isTry ? 'Remove' : 'Delete'}</button></div></div>`;
  }
  if (d.type === 'more') {
    const it = (act, id, icon, label, cls = '') => `<button class="pm-item ${cls}" data-act="${act}" data-id="${id}"><span>${label}</span>${icon}</button>`;
    let items;
    if (d.group) {
      const g = groupOf(d.group); if (!g) return ''; const mine = g.owner === meId();
      items = (mine ? it('editgroup', g.id, ICON.pen, 'Edit list') : '') + it('groupinvite', g.id, ICON.friends, 'People') + '<div class="pm-sep"></div>' + it('groupleave', g.id, ICON.close, 'Leave list', 'pm-danger') + (mine ? it('groupdel', g.id, ICON.bin, 'Delete list', 'pm-danger') : '');
    } else if (d.list) {
      const l = listOf(d.list); if (!l) return '';
      items = it('editlist', l.id, ICON.pen, 'Edit list') + it('sharelist', l.id, ICON.share, 'Share list');
    } else {
      const p = byId(d.id); if (!p) return ''; const isTry = p.status === 'totry';
      items = (isTry ? it('savetry', p.id, ICON.plus, 'Save to Spots') : it('listpick', p.id, ICON.list, 'Add to a list')) + it('share', p.id, ICON.share, 'Share') + (isTry && ui.tab !== 'home' ? it('trymapone', p.id, ICON.map, 'Show on map') : '') + '<div class="pm-sep"></div>' + it('del', p.id, ICON.bin, isTry ? 'Remove from To try' : 'Delete from Spots', 'pm-danger');
    }
    const pos = d.up ? `bottom:${d.y}px` : `top:${d.y}px`;
    return `<div class="dialog-scrim pm-scrim" data-act="closedialog"></div><div class="popmenu ${d.up ? 'up' : ''}" role="menu" style="right:${d.x}px;${pos}">${items}</div>`;
  }
  if (d.type === 'dirs') {
    const p = d.place;
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="action-sheet" role="dialog" aria-label="Directions"><div class="group-box"><div class="head"><div style="font-size:15px;font-weight:800">Directions to ${esc(p.name)}</div><div class="muted" style="font-size:13px;font-weight:600">${esc([p.area, fmtDist(dist(p))].filter(Boolean).join(' · '))}</div></div>
      <a class="big-btn" style="height:58px;border-radius:0;font-size:17px" href="${aLink(p)}" target="_blank" rel="noopener" data-act="closedialog">${ICON.nav}Apple Maps</a><a class="big-btn" style="height:58px;border-radius:0;font-size:17px;border-top:1px solid rgba(var(--fg),.1)" href="${gLink(p)}" target="_blank" rel="noopener" data-act="closedialog">${ICON.pin}Google Maps</a></div>
      <button class="group-box" data-act="closedialog" style="border-radius:20px;font-weight:700">Cancel</button></div>`;
  }
  if (d.type === 'nudge') {
    const n = d.own;
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <div style="width:56px;height:56px;border-radius:28px;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;background:rgba(var(--fg),0.08)">${ICON.check}</div>
      <h3 id="dlg-t">${n ? 'Don’t lose your spots' : 'Save your spots to an account'}</h3>
      <p>${n ? 'You’ve saved ' + n + (n === 1 ? ' place' : ' places') + ', but right now ' + (n === 1 ? 'it only lives' : 'they only live') + ' on this phone. ' : ''}Create a free account to save your spots. Log in from any device to access them anywhere!</p>
      <button class="big-btn primary-btn" style="width:100%" data-act="nudgeyes">Create account</button>
      <button class="big-btn sec-btn" style="width:100%;margin-top:8px" data-act="nudgelogin">I already have an account</button>
      <button class="link-btn" style="margin:12px auto 0;color:var(--text-2)" data-act="closedialog">Not now</button></div>`;
  }
  if (d.type === 'delacct') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Delete your account?</h3><p>Your email and all your saved places are removed for good. This can’t be undone. Tip: use Back up my spots first if you want a copy.</p>
      <p style="margin:0 0 8px;color:var(--text)">To confirm, type <b>${esc(delWord())}</b> below.</p>
      <input class="input card" style="margin-bottom:12px;text-align:center" data-input="delConfirm" autocomplete="off" autocapitalize="off" placeholder="${esc(delWord())}">
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="dodelacct">Yes, delete</button></div></div>`;
  }
  if (d.type === 'addcity') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left;top:calc(var(--safe-top) + 24px);transform:translateX(-50%)">
      <h3 id="dlg-t">Add a city or town</h3><p>Its spots and To try list stay separate from other places.</p>
      <input class="input card" placeholder="${mapApi.google ? 'Search, e.g. London or Sitges' : 'Name, e.g. London'}" data-input="cityQ" autocomplete="off" autocapitalize="words">
      <div id="citysug" style="margin-top:8px"></div>
      <div class="btn-grid" style="margin-top:8px"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button>${mapApi.google ? '' : '<button class="big-btn primary-btn" data-act="citymanual">Add</button>'}</div></div>`;
  }
  if (d.type === 'giveinv') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Change ${esc(d.name)}’s invites</h3><p>Type a number, then give them that many more or take that many away.</p>
      <input class="input card" type="number" inputmode="numeric" min="1" max="99999" data-input="giveN" placeholder="e.g. 5" value="${esc(d.n || '')}">
      <button class="link-btn" style="margin:12px 0 0" data-act="giveunl">♾️ Give unlimited invites</button>
      <div class="btn-grid" style="margin-top:14px"><button class="big-btn coral-btn" data-act="takeok">Remove</button><button class="big-btn primary-btn" data-act="giveok">Give</button></div>
      ${d.extra ? `<button class="link-btn" style="margin:12px auto 0;color:var(--coral-soft)" data-act="givereset">${d.extra > 0 ? 'Undo the ' + (d.extra >= 100000 ? 'unlimited invites' : plural(d.extra, 'extra invite')) + ' you gave' : 'Give back the ' + plural(-d.extra, 'invite') + ' you removed'}</button>` : ''}
      <button class="link-btn" style="margin:10px auto 0" data-act="closedialog">Cancel</button></div>`;
  }
  if (d.type === 'suspend') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Suspend ${esc(d.name)}?</h3><p>They’ll be logged out on every phone and can’t log back in or see their spots until you reinstate them. Nothing is deleted.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="suspend" data-id="${esc(d.uid)}" data-on="1">Suspend</button></div></div>`;
  }
  if (d.type === 'addfriend') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Add a friend</h3><p>Search their Sitio username. They’ll see that you added them, and you’re friends once they add you back.</p>
      <label class="search card" style="margin:4px 0 0">${ICON.search}<input type="search" name="sitio-friend-search" data-input="frName" placeholder="Search friends" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-form-type="other" enterkeyhint="search" value="${esc(d.v || '')}"></label>
      <div id="frres">${frResults(d)}</div>
      <button class="big-btn sec-btn" style="width:100%;margin-top:12px" data-act="closedialog">Done</button></div>`;
  }
  if (d.type === 'sendspot') {
    const p = db.places.find(x => x.id === d.pid); if (!p) return '';
    const mates = ((ui.friends && ui.friends.friends) || []).filter(f => f.status === 'accepted');
    const hid = (db.lists.find(l => l.id === 'l-hidden') || { ids: [] }).ids.includes(p.id);
    const face = f => { const left = sendLeft(d, f.id), on = d.sel.includes(f.id), off = d.today && left === 0;
      return `<button class="send-face ${on ? 'on' : ''}" data-act="sendpick" data-id="${esc(f.id)}" ${off ? 'disabled' : ''}><span class="avatar fr-av">${f.avatar ? `<img src="${esc(f.avatar)}" alt="">` : esc((fname(f.name)[0] || '?').toUpperCase())}${on ? `<span class="send-tick">${ICON.check}</span>` : ''}</span><b>${esc(fname(f.name))}</b><span>${off ? 'Tomorrow' : left === Infinity || !d.today ? '' : left + ' left today'}</span></button>`; };
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Send ${esc(p.name)}</h3><p>It goes to the top of their To try, with your name on it.</p>
      ${hid ? '<div class="card note" style="margin:0 0 10px;font-size:13px">This spot is in Hidden from friends. Sending it shows it to the people you pick.</div>' : ''}
      ${mates.length ? `<div class="send-faces">${mates.map(face).join('')}</div>
      <button class="big-btn primary-btn" style="width:100%;margin-top:14px" data-act="sendgo" ${d.sel.length && !d.busy ? '' : 'disabled'}>${d.busy ? 'Sending…' : d.sel.length ? 'Send to ' + d.sel.length + (d.sel.length === 1 ? ' friend' : ' friends') : 'Pick friends'}</button>`
        : `<div class="card note" style="margin:0;font-size:13px">${ui.friends ? 'You don’t have any friends on Sitio yet. Once you and someone have added each other, they’ll show up here.' : 'Loading your friends…'}</div>
      <button class="big-btn primary-btn" style="width:100%;margin-top:14px" data-act="addfriend">${ICON.plus}Add a friend</button>`}
      <button class="big-btn sec-btn" style="width:100%;margin-top:8px" data-act="shareother" data-id="${esc(p.id)}">${ICON.share}Other apps</button></div>`;
  }
  if (d.type === 'rcday') return rcDaySheet(d);
  if (d.type === 'dayphotos') return dayPhotos(d);
  if (d.type === 'frphoto') return d.letter ? `<div class="dialog-scrim zoom-scrim" data-act="closedialog" style="background:rgba(0,0,0,.92)"></div><div class="zoom-img zoom-letter" data-act="closedialog">${esc(d.letter)}</div>` : `<div class="dialog-scrim zoom-scrim" data-act="closedialog" style="background:rgba(0,0,0,.92)"></div><img class="zoom-img" src="${esc(d.src)}" alt="" data-act="closedialog" style="position:fixed;inset:0;margin:auto;z-index:61;${d.round ? 'width:min(78vw,340px);height:min(78vw,340px);border-radius:50%;object-fit:cover' : 'max-width:100%;max-height:100%;object-fit:contain'}">`;
  if (d.type === 'adminrmpfp') return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t"><h3 id="dlg-t">Remove their profile photo?</h3><p>It disappears for everyone straight away and they go back to their letter. They can add a new photo later. Use this for inappropriate photos.</p><div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="adminrmpfpgo">Remove</button></div></div>`;
  if (d.type === 'memsnotice') {
    return `<div class="dialog-scrim"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <div style="font-size:38px;margin-bottom:6px">📸</div><h3 id="dlg-t">Your friends can see your memories</h3><p>The photos and dates of your memories show to your friends, at spots they can already see. Spots in Hidden from friends stay private.</p>
      <button class="big-btn primary-btn" style="width:100%" data-act="memsok">Continue</button>
      <p class="page-sub" style="font-size:12px;margin:10px 0 0">You can turn this off any time in Settings → Share memories with friends.</p></div>`;
  }
  if (d.type === 'friendinviter') {
    return `<div class="dialog-scrim"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <div style="font-size:38px;margin-bottom:6px">🤝</div><h3 id="dlg-t">Add ${esc(d.name)} as a friend?</h3><p>${esc(d.name)} invited you to Sitio. As friends you’ll see each other’s spots, and can save theirs to try.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Not now</button><button class="big-btn primary-btn" data-act="frinviter">Add friend</button></div></div>`;
  }
  if (d.type === 'unfriend') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Remove ${esc(d.name)}?</h3><p>You’ll stop seeing each other’s spots. They won’t be told. Spots you saved from them stay in your To try.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="unfriend" data-id="${esc(d.id)}">Remove</button></div></div>`;
  }
  if (d.type === 'pushask') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <div class="push-bell">🔔</div><h3 id="dlg-t">Know when your memories are ready to relive</h3><p>Get notified about your memory recaps, spots and friends. You can change what you get in Settings.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Not now</button><button class="big-btn primary-btn" data-act="pushon">Turn on</button></div></div>`;
  }
  if (d.type === 'recap') {
    const items = d.shared ? d.shared.items : recapItems(d.per, d.loc).filter(x => memUrl(x.m)).map(x => ({ src: memUrl(x.m), name: x.p.name, where: [x.p.area, (cityOf(x.p) && cityOf(x.p).name) || x.p._cityName].filter(Boolean).join(', '), at: x.m.at, pid: x.p.id, mid: x.m.id, from: x.from, owner: x.owner, with: x.owner ? [] : memWith(x.m) }));
    if (!items.length) return '';
    const nPlaces = new Set(items.map(x => x.pid || x.name)).size;
    const cap = x => `<div class="rc-cap"><b>${esc(x.name)}</b><span>${esc(x.where)}</span><span class="rc-when">${esc(fmtWhen(x.at))}</span>${x.from ? `<span class="rc-with">👥 with ${esc(x.from)} · <button class="link-btn" data-act="untagme" data-owner="${esc(x.owner)}" data-m="${esc(x.mid)}">Remove me</button></span>` : x.with && x.with.length ? `<span class="rc-with">👥 with ${esc(withText(x.with))}</span>` : ''}</div>`;
    const who = d.shared ? (d.shared.f ? esc(d.shared.f) + '’s ' : 'A friend’s ') : '';
    const head = `<div class="rc-head"><div class="rc-k">${d.shared ? who + (d.per.year ? 'year in Sitio' : 'recap') : d.per.year ? 'Your year in Sitio' : 'Your recap'}</div><div class="rc-t ${d.per.year ? 'big' : ''}" id="rc-t">${esc(d.per.label + (!d.per.year && d.per.y !== new Date().getFullYear() ? ' ' + d.per.y : ''))}</div><div class="rc-sub">${plural(items.length, 'memory', 'memories')} · ${plural(nPlaces, 'place')}</div></div>`;
    if (!d.open) {
      const back = items.slice(1, 4).map((x, k) => `<div class="rc-card back" style="--r:${[-9, 9, -4][k]}deg;--x:${[-38, 38, 0][k]}px;--y:${[10, 14, 22][k]}px;--d:${.08 + k * .06}s"><img src="${esc(x.src)}" alt=""></div>`).reverse().join('');
      return `<div class="dialog-scrim rc-scrim" data-act="closedialog" style="--el:${d.introAt ? Date.now() - d.introAt : 0}ms"></div>${recapBg(d.per, d.introAt ? Date.now() - d.introAt : 0)}<div class="recap ${d.intro ? 'intro' : ''}" style="--el:${d.introAt ? Date.now() - d.introAt : 0}ms" role="dialog" aria-labelledby="rc-t">${head}
        <button class="rc-stack" data-act="recapopen" aria-label="Open recap">${back}<div class="rc-card front"><img src="${esc(items[0].src)}" alt=""></div></button>
        ${cap(items[0])}
        <div class="rc-btns"><button class="big-btn sec-btn" data-act="closedialog">Skip</button><button class="big-btn primary-btn" data-act="recapopen">See all ${items.length}</button></div></div>`;
    }
    return `<div class="dialog-scrim rc-scrim" data-act="closedialog" style="--el:${d.introAt ? Date.now() - d.introAt : 0}ms"></div>${recapBg(d.per, d.introAt ? Date.now() - d.introAt : 0)}<div class="recap open" role="dialog" aria-labelledby="rc-t">${head}
      <div class="rc-strip">${items.map(x => `<div class="rc-slide"><div class="rc-photo"><img src="${esc(x.src)}" alt=""></div>${cap(x)}</div>`).join('')}</div>
      ${items.length > 1 ? `<div class="mv-count rc-dots">${items.map((x, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>` : ''}
      ${d.shared ? `<div style="text-align:center;margin-top:-6px">${reportLink('Shared recap from ' + (d.shared.f || 'someone'))}</div>` : ''}${!d.shared ? `<button class="link-btn" style="margin:-4px auto 0;color:rgba(255,255,255,.75)" data-act="recapsend">${ICON.share} Share this recap</button>` : ''}
      <button class="big-btn primary-btn" style="width:100%" data-act="closedialog">Done</button></div>`;
  }
  if (d.type === 'levelup') {
    const l = LEVELS[d.i], old = d.i > 0 ? LEVELS[d.i - 1].badge : '🌱';
    const conf = Array.from({ length: 18 }, (_, k) => { const ang = k / 18 * 360, dx = Math.round(Math.cos(ang * Math.PI / 180) * (90 + (k % 3) * 22)), dy = Math.round(Math.sin(ang * Math.PI / 180) * (90 + (k % 3) * 22)); return `<i style="--dx:${dx}px;--dy:${dy}px;--c:${['#FFD166', '#FF8A5C', '#F5B83D', '#8FD99A', '#FF5A4E', '#FFFFFF'][k % 6]};--r:${k * 37}deg"></i>`; }).join('');
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="levelup" role="dialog" aria-labelledby="lu-t" data-act="closedialog">
      <div class="lu-stage"><div class="lu-rays"></div><div class="lu-conf">${conf}</div><div class="lu-b lu-old">${old}</div><div class="lu-b lu-new">${l.badge}</div></div>
      <div class="lu-text"><div class="lu-k">Level ${d.i + 1} unlocked</div><div class="lu-name" id="lu-t">${esc(l.name)}</div><div class="lu-sub">${d.i === 1 ? 'You’ve earned 2 more invites. ' : d.i === 4 ? 'You’ve earned 3 more invites. ' : ''}Congratulations! You’ve saved ${d.demo ? l.min : spotCount()} spots.</div></div>
    </div>`;
  }
  if (d.type === 'editcat') {
    const p = byId(d.id); if (!p) return '';
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Categories for ${esc(p.name)}</h3>
      <div class="cat-grid" style="margin-top:10px">${CATS.map(c => `<button class="sec-btn ${d.cats.includes(c.id) ? 'on' : ''}" data-act="ecat" data-v="${esc(c.id)}" aria-pressed="${d.cats.includes(c.id)}">${ICON.cat[c.id]}${c.name}</button>`).join('')}</div>
      <button class="cat-multi ck ${d.multi || d.cats.length > 1 ? 'on' : ''}" data-act="emulti" role="checkbox" aria-checked="${d.multi || d.cats.length > 1 ? 'true' : 'false'}"><b>${ICON.check}</b>Select multiple</button>
      ${detailChips(d.cats, cuisList(d), 'ecuis')}
      <div class="btn-grid" style="margin-top:16px"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn primary-btn" data-act="ecatsave">Save</button></div></div>`;
  }
  if (d.type === 'here') {
    const h = d.h, nm = h.city ? h.city.name : h.name;
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <div style="font-size:40px;margin-bottom:6px">📍</div>
      <h3 id="dlg-t">Looks like you’re in ${esc(nm)}</h3><p>Sitio is showing ${esc(city().name)}. Switch to ${esc(nm)} to save spots there?${h.city ? '' : ' Prices will be in ' + esc(currencyFor(h.cc)) + '.'}</p>
      <button class="big-btn primary-btn" style="width:100%" data-act="hereyes">Switch to ${esc(nm)}</button>
      <button class="big-btn sec-btn" style="width:100%;margin-top:8px" data-act="addcity">Pick another city or town</button>
      <button class="link-btn" style="margin:12px auto 0;color:var(--text-2)" data-act="hereno">Stay in ${esc(city().name)}</button></div>`;
  }
  if (d.type === 'uname') {
    return `<div class="dialog-scrim"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">${d.taken ? 'Pick a new username' : 'Choose a username'}</h3><p>${d.taken ? '“' + esc(d.cur) + '” is already taken or not allowed. ' : ''}Usernames are unique on Sitio. ${USER_HINT}</p>
      <input class="input card" data-input="unameDraft" maxlength="20" autocapitalize="off" spellcheck="false" placeholder="e.g. liaa" value="${esc(ui.unameDraft || '')}">
      <div class="btn-grid" style="margin-top:12px"><button class="big-btn sec-btn" data-act="closedialog">Later</button><button class="big-btn primary-btn" data-act="unamedlg">Save</button></div></div>`;
  }
  if (d.type === 'chemail') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Change email</h3><p>${d.sent ? 'Almost done. We’ve sent a confirmation link to <b>' + esc(d.sent) + '</b> (and a note to your current email). Your email changes once you tap the link.' : 'Enter your new email and your current password.'}</p>
      ${d.sent ? '' : `<input class="input card" style="margin-bottom:8px" type="email" inputmode="email" autocapitalize="off" autocomplete="email" placeholder="New email" data-dlgfield="0" value="${esc((d.v || [])[0] || '')}">
      <input class="input card" style="margin-bottom:8px" type="password" autocomplete="current-password" placeholder="Current password" data-dlgfield="1" value="${esc((d.v || [])[1] || '')}">`}
      ${d.err ? `<p style="color:var(--coral-soft);margin:4px 0 8px">${esc(d.err)}</p>` : ''}
      ${d.sent ? '<button class="big-btn primary-btn" style="width:100%" data-act="closedialog">OK</button>' : `<div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn primary-btn" data-act="chemailgo" ${d.busy ? 'disabled' : ''}>${d.busy ? 'Checking…' : 'Save'}</button></div>`}</div>`;
  }
  if (d.type === 'chpass') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Change password</h3><p>Enter your current password, then your new one (at least 8 characters).</p>
      <input class="input card" style="margin-bottom:8px" type="password" autocomplete="current-password" placeholder="Current password" data-dlgfield="0" value="${esc((d.v || [])[0] || '')}">
      <input class="input card" style="margin-bottom:8px" type="password" autocomplete="new-password" placeholder="New password" data-dlgfield="1" value="${esc((d.v || [])[1] || '')}">
      ${d.err ? `<p style="color:var(--coral-soft);margin:4px 0 8px">${esc(d.err)}</p>` : ''}
      <button class="link-btn" style="margin:2px 0 12px;color:var(--blue)" data-act="resetmail">Forgot your current password? Email me a reset link</button>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn primary-btn" data-act="chpassgo" ${d.busy ? 'disabled' : ''}>${d.busy ? 'Checking…' : 'Save'}</button></div></div>`;
  }
  if (d.type === 'listpick') {
    const p = byId(d.id); if (!p) return '';
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">Add ${esc(p.name)} to…</h3>
      ${myLists().length ? `<div class="settings card" style="max-height:46vh;overflow-y:auto">${myLists().filter(l => !isHidden(l)).concat(myLists().filter(isHidden)).map(l => { const on = l.ids.includes(p.id); return `<button class="set-row" data-act="listtoggle" data-id="${esc(l.id)}" style="min-height:54px"><span style="display:flex;align-items:center;gap:10px">${isHidden(l) ? `<span class="lc-lock sm">${ICON.lock}</span>` : `<span style="font-size:20px">${esc(l.emoji)}</span>`}<span style="display:flex;flex-direction:column;gap:1px;text-align:left"><span style="font-weight:800">${esc(l.name)}</span>${isHidden(l) ? '<span style="font-size:12px;font-weight:600;color:var(--text-2)">Stays on your map. Friends won’t see it.</span>' : ''}</span></span><span class="check-box ${on ? 'on' : ''}">${on ? ICON.check : ''}</span></button>`; }).join('')}</div>` : '<p>You don’t have any lists yet.</p>'}
      ${myGroups().length ? `<div class="section-label" style="margin:12px 0 6px">Group lists</div><div class="settings card" style="max-height:30vh;overflow-y:auto">${myGroups().map(g => { const on = (g.items || []).some(x => gMatch(x, p)); return `<button class="set-row" data-act="grouptoggle" data-id="${esc(g.id)}" style="min-height:54px"><span style="display:flex;align-items:center;gap:10px"><span style="font-size:20px">${esc(g.emoji)}</span><span style="display:flex;flex-direction:column;gap:1px;text-align:left"><span style="font-weight:800">${esc(g.name)}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">With ${esc((g.members || []).filter(m => m.id !== meId()).map(m => fname(m.name)).join(', ') || 'no one yet')}</span></span></span><span class="check-box ${on ? 'on' : ''}">${on ? ICON.check : ''}</span></button>`; }).join('')}</div>` : ''}
      <div class="btn-grid" style="margin-top:12px"><button class="big-btn sec-btn" data-act="newlist" data-id="${esc(p.id)}">${ICON.plus}New list</button><button class="big-btn primary-btn" data-act="closedialog">Done</button></div></div>`;
  }
  if (d.type === 'listadd') {
    const l = listOf(d.listId); if (!l) return '';
    const q = (d.q || '').trim().toLowerCase();
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left;top:calc(var(--safe-top) + 20px);transform:translateX(-50%)">
      <h3 id="dlg-t">Add to ${esc(l.emoji)} ${esc(l.name)}</h3>
      <label class="search card" style="margin:10px 0">${ICON.search}<input type="search" placeholder="Search your places" data-input="listAddQ" value="${esc(d.q || '')}"></label>
      <div id="listaddres">${listAddRows(l, q)}</div>
      <button class="big-btn primary-btn" style="width:100%;margin-top:12px" data-act="closedialog">Done</button></div>`;
  }
  if (d.type === 'listedit') {
    const kinds = [['private', 'Private', 'Only you see this list. The places in it still show on your map for friends, as usual.'], ['shared', 'Shared', 'Your friends see this list on your profile, with the places they can already see.'], ['group', 'Group', 'You and up to 9 friends add places together. Everyone sees who added what.']];
    const kind = d.kind || 'private', editing = d.listId || d.groupId, opts = d.listId ? kinds.slice(0, 2) : kinds;
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left${kind === 'group' && !editing ? ';top:calc(var(--safe-top) + 20px);transform:translateX(-50%)' : ''}">
      <h3 id="dlg-t">${editing ? 'Edit list' : 'New list'}</h3>
      ${d.groupId ? '' : `<div class="seg lk-seg" role="tablist">${opts.map(k => `<button class="${kind === k[0] ? 'on' : ''}" data-act="listkind" data-v="${k[0]}" role="tab">${k[1]}</button>`).join('')}</div>
      <p class="page-sub lk-sub">${(kinds.find(k => k[0] === kind) || kinds[0])[2]}</p>`}
      <input class="input card" data-input="listName" maxlength="40" placeholder="${kind === 'group' ? 'e.g. Weekend plans' : 'e.g. Date spots'}" value="${esc(d.name || '')}">
      <div class="emoji-grid">${LIST_EMOJI.map(e => `<button class="${d.emoji === e ? 'on' : ''}" data-act="listemoji" data-v="${e}">${e}</button>`).join('')}</div>
      ${kind === 'group' && !editing ? `<div class="section-label" style="margin:12px 0 6px">Who’s in it${(d.members || []).length ? ' · ' + (d.members.length + 1) : ''}</div>${friendPicks(d.members || [])}` : ''}
      <div class="btn-grid" style="margin-top:12px"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn primary-btn" data-act="listsave" ${d.busy ? 'disabled' : ''}>${d.busy ? 'Saving…' : editing ? 'Save' : 'Create'}</button></div>
      ${d.listId ? `<button class="link-btn" style="margin:14px auto 0;color:var(--coral-soft)" data-act="dellist" data-id="${d.listId}">${ICON.bin}Delete this list</button>` : ''}</div>`;
  }
  if (d.type === 'groupadd') {
    const g = groupOf(d.groupId); if (!g) return '';
    const q = (d.q || '').trim().toLowerCase();
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left;top:calc(var(--safe-top) + 20px);transform:translateX(-50%)">
      <h3 id="dlg-t">Add to ${esc(g.emoji)} ${esc(g.name)}</h3>
      <label class="search card" style="margin:10px 0">${ICON.search}<input type="search" placeholder="Search your places" data-input="groupAddQ" value="${esc(d.q || '')}"></label>
      <div id="groupaddres">${groupAddRows(g, q)}</div>
      <p class="page-sub" style="font-size:12px;margin:8px 0 0">Spots in Hidden from friends can’t be added.</p>
      <button class="big-btn primary-btn" style="width:100%;margin-top:12px" data-act="closedialog">Done</button></div>`;
  }
  if (d.type === 'groupinvite') {
    const g = groupOf(d.groupId); if (!g) return '';
    const mine = g.owner === meId(), others = (g.members || []).filter(m => m.id !== meId());
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left;top:calc(var(--safe-top) + 20px);transform:translateX(-50%)">
      <h3 id="dlg-t">People in ${esc(g.emoji)} ${esc(g.name)}</h3>
      <div class="settings card" style="max-height:28vh;overflow-y:auto"><div class="set-row" style="min-height:52px"><span class="fr-who">${gAv((g.members || []).find(m => m.id === meId()) || { name: db.user.name }, 32)}<span><b>You</b><span>${mine ? 'made this list' : ''}</span></span></span></div>${others.map(m => `<div class="set-row" style="min-height:52px"><span class="fr-who">${gAv(m, 32)}<span><b>${esc(fname(m.name))}</b><span>${m.id === g.owner ? 'made this list' : ''}</span></span></span>${mine ? `<button class="link-btn" style="font-size:13px;color:var(--coral-soft)" data-act="gkick" data-id="${esc(m.id)}">Remove</button>` : ''}</div>`).join('')}</div>
      ${(g.members || []).length < 10 ? `<div class="section-label" style="margin:14px 0 6px">Add friends</div>${friendPicks(d.members || [], (g.members || []).map(m => m.id))}` : '<p class="page-sub" style="font-size:13px">This list has 10 people, the most a group list can have.</p>'}
      <div class="btn-grid" style="margin-top:12px"><button class="big-btn sec-btn" data-act="closedialog">${(d.members || []).length ? 'Cancel' : 'Done'}</button><button class="big-btn primary-btn" data-act="ginvitego" ${(d.members || []).length && !d.busy ? '' : 'disabled'}>${d.busy ? 'Adding…' : 'Add' + ((d.members || []).length ? ' ' + d.members.length : '')}</button></div></div>`;
  }
  if (d.type === 'groupleave' || d.type === 'groupdel' || d.type === 'gkick') {
    const g = groupOf(d.groupId); if (!g) return '';
    const who = d.type === 'gkick' ? fname(((g.members || []).find(m => m.id === d.who) || {}).name) : '';
    const t = d.type === 'groupdel' ? ['Delete “' + g.name + '”?', 'The list goes for everyone in it. Your own Spots and To try aren’t touched.', 'Delete']
      : d.type === 'gkick' ? ['Remove ' + who + '?', 'The places ' + who + ' added go with them.', 'Remove']
      : ['Leave “' + g.name + '”?', 'The places you added leave with you.' + (g.owner === meId() && (g.members || []).length > 1 ? ' Someone else in the list will take it over.' : ''), 'Leave'];
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">${esc(t[0])}</h3><p>${esc(t[1])}</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="${d.type}ok">${t[2]}</button></div></div>`;
  }
  if (d.type === 'dellist') {
    const l = listOf(d.listId); if (!l) return '';
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Delete “${esc(l.name)}”?</h3><p>Only the list goes. The places stay in your Spots and To try.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="dellistok">Delete</button></div></div>`;
  }
  if (d.type === 'memdate') {
    const q = byId(d.id); if (!q) return '';
    const ms = d.ms.map(id => (q.memories || []).find(m => m.id === id)).filter(Boolean);
    return `<div class="dialog-scrim"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">${ms.length === 1 ? 'When was this?' : 'When were these?'}</h3><p>We used the date the photo was taken. Change it if you went another time.</p>
      <div style="display:flex;flex-direction:column;gap:10px;max-height:52vh;overflow-y:auto">${ms.map(m => { const u = photoUrl(m.id); return `<div class="md-row">${u ? `<img src="${esc(u)}" alt="">` : '<span class="md-ph"></span>'}<input class="input card" type="datetime-local" data-memdate="${esc(m.id)}" value="${toLocalInput(m.at)}" max="${toLocalInput(Date.now() + 864e5)}"></div>`; }).join('')}</div>
      <button class="big-btn primary-btn" style="width:100%;margin-top:14px" data-act="memdatesave">Save ${ms.length === 1 ? 'memory' : ms.length + ' memories'}</button></div>`;
  }
  if (d.type === 'memtag') {
    const q = byId(d.id); if (!q) return '';
    const m0 = (q.memories || []).find(x => x.id === d.ms[0]), u0 = m0 && photoUrl(m0.id);
    const mates = ((ui.friends && ui.friends.friends) || []).filter(f => f.status === 'accepted');
    const qq = (d.q || '').trim().toLowerCase(), shown = mates.filter(f => !qq || (f.first || '').toLowerCase().includes(qq) || (f.name || '').toLowerCase().includes(qq));
    const row = f => { const on = d.sel.includes(f.id); return `<button class="set-row" data-act="memtagpick" data-id="${esc(f.id)}" style="min-height:52px"><span class="fr-who"><span class="avatar fr-av">${f.avatar ? `<img src="${esc(f.avatar)}" alt="">` : esc(((f.first || f.name || '?')[0] || '?').toUpperCase())}</span><span><b>${esc(f.first || f.name)}</b>${f.first ? `<span>${esc(f.name)}</span>` : ''}</span></span><span class="check-box ${on ? 'on' : ''}">${on ? ICON.check : ''}</span></button>`; };
    return `<div class="dialog-scrim"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left;top:calc(var(--safe-top) + 16px);transform:translateX(-50%)">
      ${u0 ? `<div class="mt-thumb"><img src="${esc(u0)}" alt="">${d.ms.length > 1 ? `<span>+${d.ms.length - 1}</span>` : ''}</div>` : ''}
      <h3 id="dlg-t" style="margin:0 0 4px">Who were you with?</h3><p style="margin:0 0 10px;font-size:13px">They’ll get ${d.ms.length > 1 ? 'these memories' : 'this memory'} in their recap too, even if they’re not in the photo.</p>
      ${d.sel.length ? `<div class="mt-chips">${d.sel.map(id => `<button class="tagchip" data-act="memtagpick" data-id="${esc(id)}"><span class="avatar fr-av">${esc((firstOf(id, '?')[0] || '?').toUpperCase())}</span>${esc(firstOf(id))} ✕</button>`).join('')}</div>` : ''}
      ${mates.length ? `<label class="search card" style="margin:4px 0 8px">${ICON.search}<input type="search" placeholder="Search friends by name" data-input="memtagQ" value="${esc(d.q || '')}"></label>
      <div class="settings card" id="memtagres" style="max-height:30vh;overflow-y:auto">${shown.map(row).join('') || '<p style="margin:10px 14px">No friends match.</p>'}</div>` : `<div class="card note">Add friends first, then you can tag them in memories.</div>`}
      <div class="btn-grid" style="margin-top:12px"><button class="big-btn sec-btn" data-act="memtagskip">${d.fromViewer ? 'Cancel' : 'Skip'}</button><button class="big-btn primary-btn" data-act="memtagdone">Done</button></div></div>`;
  }
  if (d.type === 'memconfirm') {
    return `<div class="dialog-scrim" data-act="memdelno"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Delete this memory?</h3><p>The photo will be removed from this place and from your account. You can’t undo this.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="memdelno">Cancel</button><button class="big-btn coral-btn" data-act="memdelok">Delete</button></div></div>`;
  }
  if (d.type === 'memory') {
    const q = byId(d.id); if (!q) return '';
    const all = (q.memories || []).slice().sort((x, y) => y.at - x.at); const k = Math.max(0, all.findIndex(x => x.id === d.m)); const m = all[k]; if (!m) return '';
    return `<div class="dialog-scrim" data-act="closedialog" style="background:rgba(0,0,0,0.9)"></div><div class="mem-view" role="dialog" aria-label="Memory" data-swipedown="1">
      <div class="mv-strip" data-start="${k}">${all.map(x => { const u = photoUrl(x.id); return `<div class="mv-slide" data-m="${esc(x.id)}" data-when="${esc(x.at ? fmtWhen(x.at) : 'No date')}" data-with="${esc(memWith(x).join(','))}">${u ? `<img src="${esc(u)}" alt="">` : `<div class="mem-gone" style="height:260px;width:100%">${x.cloud ? 'Loading…' : 'This photo is on another phone'}</div>`}</div>`; }).join('')}</div>
      ${(q.memories || []).length > 1 ? `<button class="mv-thumb ${coverOf(q) === m.id ? 'on' : ''}" data-act="memcover">${coverOf(q) === m.id ? ICON.check + 'Thumbnail' : 'Set as thumbnail'}</button>` : ''}
      ${all.length > 1 ? `<div class="mv-count">${all.map((x, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>` : ''}
      <div class="mem-meta"><div><b>${esc(q.name)}</b><button class="mem-when" ${(q.memories || []).some(x => x.id === m.id) ? 'data-act="memredate"' : 'disabled'}><span class="mw-t">${m.at ? esc(fmtWhen(m.at)) : 'No date'}</span> ${(q.memories || []).some(x => x.id === m.id) ? ICON.pen : ''}</button><div class="mw-people-wrap">${canTagAt(q) && (q.memories || []).some(x => x.id === m.id) ? mwPeople(m) : ''}</div></div>${(q.memories || []).some(x => x.id === m.id) ? `<button class="round sec-btn mv-del" data-act="memdel" aria-label="Delete memory">${ICON.bin}</button>` : ''}</div></div><button class="round sec-btn mv-x" data-act="closedialog" aria-label="Close">${ICON.close}</button>`;
  }
  if (d.type === 'sharedlist') {
    const s = d.data, shown = s.p.slice(0, 6);
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t">
      <div style="font-size:40px;line-height:1;margin-bottom:8px">${s.e}</div>
      <h3 id="dlg-t">${esc(s.f || 'A friend')} shared “${esc(s.n)}”</h3><p>${s.p.length} ${s.p.length === 1 ? 'place' : 'places'}. Saving adds the list, and puts any places you don’t have yet into To try.</p>
      <div class="settings card" style="text-align:left;margin-bottom:14px">${shown.map(x => `<div class="set-row" style="min-height:46px"><span style="display:flex;flex-direction:column;gap:1px"><span style="font-weight:800">${esc(x.n)}</span><span style="font-size:11px;font-weight:600;color:var(--text-2)">${esc([catOf(x.c).name, x.ci.n].filter(Boolean).join(' · '))}</span></span></div>`).join('')}${s.p.length > 6 ? `<div class="set-row" style="min-height:40px;color:var(--text-2);font-size:13px">+ ${s.p.length - 6} more</div>` : ''}</div>
      <div class="stack"><button class="big-btn primary-btn" data-act="sharedlistsave">Save list</button><button class="big-btn" style="background:none;border:0;height:44px;color:var(--text-soft)" data-act="closedialog">Not now</button></div>${reportLink('Shared list "' + s.n + '" from ' + (s.f || 'someone'))}</div>`;
  }
  if (d.type === 'logout') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="alertdialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Log out?</h3><p>Your spots stay safe in your account. This phone goes back to the starter spots until you log in again.</p>
      <div class="btn-grid"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn coral-btn" data-act="dologout">Log out</button></div></div>`;
  }
  if (d.type === 'text') {
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="text-align:left">
      <h3 id="dlg-t">${esc(d.title)}</h3><p>${esc(d.text)}</p>${d.fields.map((f, i) => `<input class="input card" style="margin-bottom:8px" type="${f.type || 'text'}" ${f.type === 'password' ? 'autocomplete="new-password"' : ''} placeholder="${esc(f.ph)}" value="${esc(f.value || '')}" data-dlgfield="${i}">`).join('')}
      <div class="btn-grid" style="margin-top:8px"><button class="big-btn sec-btn" data-act="closedialog">Cancel</button><button class="big-btn primary-btn" data-act="dlgok">Save</button></div></div>`;
  }
  if (d.type === 'shared') {
    const s = d.data;
    return `<div class="dialog-scrim" data-act="closedialog"></div><div class="dialog" role="dialog" aria-labelledby="dlg-t" style="padding:0;overflow:hidden;text-align:left">
      <div style="height:150px">${ART[s.c] || ART.restaurant}</div><div style="padding:16px 18px 12px">
      <div class="section-label">${esc(s.f || 'A friend')} shared a spot with you</div><h3 id="dlg-t" style="font-size:24px;margin:4px 0">${esc(s.n)}</h3>
      <div class="meta" style="margin:0">${esc([catOf(s.c).name, s.q, s.a].filter(Boolean).join(' · '))}</div>
      ${s.p ? `<div class="price-line">${priceHtml(s.p)}${PRICE_WORDS[s.p]}, says ${esc(s.f || 'your friend')}</div>` : ''}
      ${s.o ? `<div class="note card" style="margin:10px 0"><b>${esc(s.f || 'Note')}:</b> ${esc(s.o)}</div>` : ''}
      ${gated() ? `<div style="margin-top:12px">${mapDirButtons(guestPlace(s), 'guestmap')}</div>
      <p class="page-sub guest-inv">${ICON.lock}<span>Sitio is invite-only. To save it to your own map, ask ${esc(s.f || 'your friend')} for an invite.</span></p>
      <div class="stack"><button class="big-btn" style="background:none;border:0;height:40px;color:var(--text-soft)" data-act="closedialog">Not now</button></div>${reportLink('Shared spot "' + s.n + '" from ' + (s.f || 'someone'))}</div></div>` : ''}
      ${gated() ? '' : `<div class="stack" style="margin-top:10px"><button class="big-btn primary-btn" data-act="sharedspot">Add to Spots</button><button class="big-btn coral-btn" data-act="sharedtry">Add to To try</button><button class="big-btn" style="background:none;border:0;height:40px;color:var(--text-soft)" data-act="closedialog">Not now</button></div>${reportLink('Shared spot "' + s.n + '" from ' + (s.f || 'someone'))}</div></div>`}`;
  }
  return '';
}

// Animated how-to for iPhone Safari: a looping mock of the real taps, including scrolling the share sheet
function iosHowTo(newSafari) {
  const SH = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/></svg>`;
  const PL = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`;
  const page = `<div class="hw-page"><div class="hw-logo"><img src="icons/icon-192.png" alt=""></div><i style="width:60%"></i><i style="width:80%"></i><i style="width:70%"></i></div>`;
  const bar = newSafari
    ? `<div class="hw-bar"><span class="hw-b">‹</span><span class="hw-url"><span class="hw-menu">≡</span>${esc(location.host || 'sitio')}</span><span class="hw-b">•••</span></div>`
    : `<div class="hw-bar old"><span class="hw-b">‹</span><span class="hw-b">›</span><span class="hw-b">${SH}</span><span class="hw-b">▢</span><span class="hw-b">⧉</span></div>`;
  const rows = ['⧉ Copy', '☷ Add to Reading List', '☆ Add to Bookmarks', '♡ Add to Favourites', '✐ Add to Quick Note', '⌕ Find on Page'].map(r => `<div class="hw-row"><span class="hw-ri">${r.slice(0, 1)}</span><span>${r.slice(2)}</span></div>`).join('')
    + `<div class="hw-row hw-target"><span class="hw-ri">${PL}</span><span>Add to Home Screen</span></div>` + ['✎ Markup', '⎙ Print', '⚙ Edit Actions…'].map(r => `<div class="hw-row"><span class="hw-ri">${r.slice(0, 1)}</span><span>${r.slice(2)}</span></div>`).join('');
  const sheet = (scrolled, mark) => `<div class="hw-sheet"><div class="hw-sh-head"><img src="icons/icon-192.png" alt=""><span><b>Sitio</b><em>${esc(location.host || 'sitio')}</em></span><span class="hw-x">✕</span></div>
    <div class="hw-people"><i></i><i></i><i></i><i></i></div><div class="hw-apps"><i style="background:#34C759"></i><i style="background:#0A84FF"></i><i style="background:#25D366"></i><i style="background:#8E8E93"></i></div>
    <div class="hw-listwrap"><div class="hw-list ${scrolled ? 'is-scrolled' : 'scrolls'} ${mark ? 'mark' : ''}">${rows}</div></div></div>`;
  const sc = [];
  sc.push({ html: `${page}${bar}${newSafari ? '<span class="hw-ring r-menu"></span><span class="hw-ring r-more"></span><span class="hw-finger tap f-more"></span>' : '<span class="hw-ring r-share"></span><span class="hw-finger tap f-share"></span>'}`, cap: newSafari ? 'Tap <b>•••</b> (or <b>≡</b> in the address bar)' : 'Tap the <b>Share</b> button' });
  if (newSafari) sc.push({ html: `${page}<div class="hw-pop"><div class="hw-row hw-target"><span class="hw-ri">${SH}</span><span>Share</span></div><div class="hw-row"><span class="hw-ri">☆</span><span>Add to Bookmarks</span></div><div class="hw-row"><span class="hw-ri">⌕</span><span>Find on Page</span></div></div>${bar}<span class="hw-finger tap f-pop"></span>`, cap: 'Tap <b>Share</b>' });
  sc.push({ html: `${sheet(false)}<span class="hw-finger swipe f-swipe"></span>`, cap: 'Swipe up to see more options' });
  sc.push({ html: `${sheet(true, true)}<span class="hw-finger tap f-add"></span>`, cap: 'Tap <b>Add to Home Screen</b>' });
  sc.push({ html: `<div class="hw-confirm"><div class="hw-top"><span>Cancel</span><b>Add to Home Screen</b><span class="hw-addbtn">Add</span></div><div class="hw-app"><img src="icons/icon-192.png" alt=""><span>Sitio</span></div><div class="hw-toggle"><span>Open as Web App</span><i></i></div></div><span class="hw-finger tap f-confirm"></span>`, cap: 'Tap <b>Add</b> in the top corner' });
  sc.push({ html: `<div class="hw-home"><div class="hw-grid">${'<i></i>'.repeat(5)}<span class="hw-new"><img src="icons/icon-192.png" alt=""><em>Sitio</em></span>${'<i></i>'.repeat(6)}</div><div class="hw-dock"><i></i><i></i><i></i><i></i></div></div>`, cap: 'Done! Open Sitio from your home screen' });
  const n = sc.length, step = 3.2, dur = n * step, w = 100 / n, p = x => (w * x).toFixed(2) + '%';
  const css = `<style>
    .hw .hw-sc, .hw .hw-cap { animation: hwS ${dur}s linear infinite; }
    @keyframes hwS { 0% { opacity: 0; } ${p(.06)} { opacity: 1; } ${p(.94)} { opacity: 1; } ${p(1)}, 100% { opacity: 0; } }
    .hw .tap { animation: hwT ${dur}s ease-out infinite; }
    @keyframes hwT { 0% { opacity: 0; transform: translate(26px, 34px) scale(1); } ${p(.28)} { opacity: .95; transform: translate(0, 0) scale(1); } ${p(.42)} { transform: scale(.72); } ${p(.52)} { transform: scale(1); } ${p(.85)} { opacity: .95; } ${p(.93)}, 100% { opacity: 0; } }
    .hw .swipe { animation: hwW ${dur}s ease-in-out infinite; }
    @keyframes hwW { 0% { opacity: 0; transform: translateY(0); } ${p(.2)} { opacity: .95; transform: translateY(0); } ${p(.7)} { opacity: .95; transform: translateY(-110px); } ${p(.8)}, 100% { opacity: 0; transform: translateY(-110px); } }
    .hw .scrolls { animation: hwL ${dur}s ease-in-out infinite; }
    @keyframes hwL { 0%, ${p(.2)} { transform: translateY(0); } ${p(.7)}, 100% { transform: translateY(-140px); } }
    .hw .hw-ring { animation: hwR ${dur}s ease-out infinite; }
    @keyframes hwR { 0%, ${p(.2)} { opacity: 0; transform: scale(.7); } ${p(.35)} { opacity: 1; transform: scale(1.12); } ${p(.6)} { opacity: .9; transform: scale(1); } ${p(.9)}, 100% { opacity: 0; } }
    .hw .hw-new { animation: hwP ${dur}s ease-out infinite; }
    @keyframes hwP { 0%, ${p(.12)} { transform: scale(0); } ${p(.3)} { transform: scale(1.25); } ${p(.42)}, 100% { transform: scale(1); } }
  </style>`;
  const d = k => `animation-delay:${(k * step).toFixed(1)}s`;
  return `<div class="i-card card hw">${css}
    <div class="i-h" style="text-align:center">Add Sitio to your home screen</div>
    <div class="hw-phone">${sc.map((s, k) => `<div class="hw-sc" style="${d(k)}">${s.html.replace(/class="hw-(finger|ring|list|new)/g, m => `style="${d(k)}" ${m}`)}</div>`).join('')}</div>
    <div class="hw-caps">${sc.map((s, k) => `<div class="hw-cap" style="${d(k)}"><span class="hw-n">${k + 1}</span><span>${s.cap}</span></div>`).join('')}</div>
    <div class="muted" style="font-size:12px;font-weight:600;margin-top:10px;line-height:1.4;text-align:center">iPhones don’t let websites add themselves, so it takes these taps. You only do it once.${auth ? ' Then open Sitio from your home screen. You’ll already be logged in (if not, just log in with the same email).' : ''}${ui.handoff === 'ready' ? '<br><span style="color:var(--green)">✓ Your login will carry over</span>' : ui.handoff && ui.handoff.startsWith('failed') ? '<br><span style="opacity:.6">Automatic login unavailable (' + esc(ui.handoff.slice(8)) + ')</span>' : ''}</div></div>`;
}
function installView() {
  const step = (n, html) => `<li class="i-step"><span class="i-num">${n}</span><span>${html}</span></li>`;
  const shareIc = `<span class="i-ic">${ICON.share}</span>`;
  const plusIc = `<span class="i-ic"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg></span>`;
  const dots = `<span class="i-ic" style="font-weight:800;letter-spacing:1px">•••</span>`;
  const kebab = `<span class="i-ic" style="font-weight:800">⋮</span>`;
  let body = '', arrow = '';
  if (ui.installed) {
    body = `<div class="i-card card"><div style="font-size:18px;font-weight:800;margin-bottom:6px">Sitio is on your home screen</div><div class="muted" style="font-size:14px;font-weight:600;line-height:1.45">Open it from there from now on. It works like a normal app.</div></div>`;
  } else if (IS_IOS && (IN_APP || IOS_OTHER && !/CriOS/.test(UA))) {
    body = `<div class="i-card card"><div class="i-h">First, open this page in Safari</div><ol class="i-steps">${step(1, `Tap ${dots} or the menu in this screen`)}${step(2, 'Choose <b>Open in Safari</b> (or Open in browser)')}${step(3, 'Then follow the steps shown there')}</ol>
      <button class="big-btn sec-btn" style="width:100%;margin-top:10px" data-act="copylink">Copy link instead</button></div>`;
  } else if (IS_IOS && (PREVIEW || !/CriOS/.test(UA))) {
    body = iosHowTo(IOS26);
  } else if (IS_IOS) {
    body = `<div class="i-card card"><div class="i-h">Add Sitio to your home screen</div><ol class="i-steps">
      ${step(1, `Tap the Share button ${shareIc} ${/CriOS/.test(UA) ? 'next to the address bar' : 'at the bottom of the screen'}`)}
      ${step(2, `Scroll down and tap <b>Add to Home Screen</b> ${plusIc}`)}
      ${step(3, 'Tap <b>Add</b> in the top corner')}</ol></div>`;
    if (!/CriOS/.test(UA)) arrow = `<div class="i-arrow" aria-hidden="true">${ICON.chevDown}</div>`;
  } else if (IS_ANDROID && installPrompt) {
    body = `<button class="big-btn primary-btn" style="width:100%;height:58px;font-size:17px" data-act="installnow">Install Sitio</button>
      <div class="muted" style="text-align:center;font-size:13px;font-weight:600;margin-top:10px">Free. Takes a second. No app store needed.</div>`;
  } else if (IS_ANDROID) {
    body = `<div class="i-card card"><div class="i-h">Add Sitio to your home screen</div><ol class="i-steps">
      ${step(1, `Tap the menu ${kebab} in the top corner of your browser`)}
      ${step(2, 'Tap <b>Install app</b> or <b>Add to Home screen</b>')}
      ${step(3, 'Tap <b>Install</b> to confirm')}</ol>
      <div class="muted" style="font-size:12px;font-weight:600;margin-top:8px">Opened from WhatsApp or Instagram? Tap ${kebab} and choose <b>Open in Chrome</b> first.</div></div>`;
  } else {
    body = `<div class="i-card card"><div class="i-h">Sitio is made for your phone</div><div class="muted" style="font-size:14px;font-weight:600;line-height:1.45;margin-bottom:12px">Open this link on your phone to add it to your home screen.</div>
      <div class="input card" style="display:flex;align-items:center;font-size:14px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(appUrl())}</div>
      <button class="big-btn sec-btn" style="width:100%;margin-top:10px" data-act="copylink">Copy link</button></div>`;
  }
  return `<div class="install" role="dialog" aria-label="Install Sitio">
    <div class="i-top"><div class="i-brand"><img src="icons/icon-192.png" alt="" class="i-mark"><h1 class="i-title">Sitio</h1></div><p class="i-tag">Your own map of the places you vouch for: restaurants, bars, cafés and more.</p></div>
    ${ui.dialog && ui.dialog.type === 'sharedlist' ? `<div class="card" style="border-radius:18px;padding:12px 14px;margin-bottom:14px;font-size:14px;font-weight:700">${esc(ui.dialog.data.f || 'A friend')} shared a list with you: <b>${ui.dialog.data.e} ${esc(ui.dialog.data.n)}</b> (${ui.dialog.data.p.length} places). Add Sitio to see it.</div>` : ''}
    ${ui.dialog && ui.dialog.type === 'shared' ? `<div class="card" style="border-radius:18px;padding:12px 14px;margin-bottom:14px;font-size:14px;font-weight:700">${esc(ui.dialog.data.f || 'A friend')} shared <b>${esc(ui.dialog.data.n)}</b> with you. Add Sitio to see it.</div>` : ''}
    ${body}
    <button class="link-btn muted" style="margin:18px auto 0;font-weight:700;font-size:14px" data-act="skipinstall">${ui.installed ? 'Close' : 'Continue in the browser'}</button>
    ${arrow}
  </div>`;
}

/* ---------- Staying logged in when adding to the iPhone home screen ---------- */
// Safari and the home-screen app don't share logins on iPhone. After logging in in Safari we make a second,
// separate login, park it on the server behind a one-time code, and put that code in the address the
// home-screen icon will open (and in the app manifest). The first open swaps the code for the login.
async function prepareHandoff(email, pass) {
  if (STANDALONE || !IS_IOS || !cloudOn() || !pass) return;
  ui.handoff = 'working'; render();
  try {
    const s2 = await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: pass }) });
    if (!s2 || !s2.refresh_token) { ui.handoff = 'failed: no second login'; render(); return; }
    const code = await sbFetch('/rest/v1/rpc/sitio_handoff_put', { method: 'POST', headers: { Authorization: 'Bearer ' + s2.access_token }, body: JSON.stringify({ rt: s2.refresh_token }) });
    if (!code) { ui.handoff = 'failed: no code'; render(); return; }
    try { sessionStorage.setItem('sitio.handoffReady', '1'); } catch (e) { }
    location.replace(location.pathname + '?hs=' + code); return;
    const start = location.origin + location.pathname + '?hs=' + code;
    try {
      const m = await (await fetch('manifest.webmanifest')).json(), base = location.origin + location.pathname;
      m.start_url = start; m.scope = base; m.icons = (m.icons || []).map(i => Object.assign({}, i, { src: new URL(i.src, base).href }));
      const link = document.querySelector('link[rel="manifest"]'); if (link) link.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
    } catch (e) { }
    ui.handoff = 'ready'; render();
  } catch (e) { ui.handoff = 'failed: ' + (e.status === 404 ? 'not set up in Supabase' : friendly(e)); render(); }
}
async function takeHandoff() {
  const m = location.search.match(/[?&]hs=([a-f0-9]{32})/); if (!m) return;
  if (!STANDALONE && auth) { let r = null; try { r = sessionStorage.getItem('sitio.handoffReady'); } catch (e) { } if (r) { ui.handoff = 'ready'; render(); } return; }
  history.replaceState(null, '', location.pathname);
  if (auth || !cloudOn()) return;
  try {
    const rt = await sbFetch('/rest/v1/rpc/sitio_handoff_take', { method: 'POST', body: JSON.stringify({ c: m[1] }) });
    if (!rt) return;
    const s = await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: rt }) });
    if (s && s.access_token) { setAuth(s); memberState = null; ui.page = null; render(); checkMember(); toast('Welcome back, you’re logged in', null); setTimeout(maybeFirstTour, 1200); }
  } catch (e) { }
}
setTimeout(takeHandoff, 0);

/* ---------- Friends ---------- */
// Mutual friends (max 50). You see their Spots (and what they want to try) once you have 5 spots yourself.
// Their spots never join your map: saving one puts it in your To try with "via …".
const fname = n => n || 'A friend';
// First names: friends are shown by first name (falling back to username); the username stays alongside to tell people apart
const friendById = id => ((ui.friends && ui.friends.friends) || []).find(f => f.id === id);
const firstOf = (id, fallback) => { const f = id && friendById(id); return (f && (f.first || f.name)) || fallback || 'A friend'; };
// When a friend added a place, in calendar days: To try gets "Added 3 weeks ago", Spots only "Recently added" (7 days)
function daysSince(ts) { if (!ts) return null; const a = new Date(ts), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.max(0, Math.round((b - a) / 864e5)); }
// Friends see a soft version ("Added this week"); admins see every day plus the exact date
function addedAgo(ts, exact) {
  const d = daysSince(ts); if (d == null) return '';
  if (exact) { const r = addedAgo(ts).replace('Added this week', 'Added ' + d + ' days ago'); return r + ' (' + fmtDate(ts) + ')'; }
  if (d === 0) return 'Added today'; if (d === 1) return 'Added yesterday'; if (d < 7) return 'Added this week';
  const a = new Date(ts), b = new Date(); let mo = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (mo < 1) { const w = Math.min(3, Math.floor(d / 7)); return 'Added ' + w + (w === 1 ? ' week ago' : ' weeks ago'); }
  if (mo < 12) return 'Added ' + mo + (mo === 1 ? ' month ago' : ' months ago');
  const y = Math.floor(mo / 12); return 'Added ' + y + (y === 1 ? ' year ago' : ' years ago');
}
const STARTER_IDS = SAMPLE.places.map(x => x.id), isStarter = p => !!p && (p.sample || STARTER_IDS.includes(p.id) || (p._src && p._src.sample));
const recentSpot = p => !isStarter(p) && p.status === 'spot' && daysSince(p.addedAt) != null && daysSince(p.addedAt) <= 7;
const agoOf = (p, exact) => !p || isStarter(p) || !p.addedAt ? '' : addedAgo(p.addedAt, exact);
async function loadFriends() {
  if (!auth || !cloudOn()) return;
  try { ui.friends = await sbFetch('/rest/v1/rpc/sitio_my_friends', { method: 'POST', body: '{}' }, true); ui.friendsErr = null; if (!seenFriends()) markFriendsSeen(); if (ui.tab === 'friends') { ui.newFriendsShown = [...new Set([...(ui.newFriendsShown || []), ...newFriendIds()])]; markFriendsSeen(); } }
  catch (e) { ui.friendsErr = e.status === 404 ? 'Friends aren’t switched on yet.' : friendly(e); }
  render();
}
async function loadFriendMap(id) {
  try { ui.friendMaps = Object.assign({}, ui.friendMaps, { [id]: await sbFetch('/rest/v1/rpc/sitio_friend_map', { method: 'POST', body: JSON.stringify({ other: id }) }, true) }); }
  catch (e) { ui.friendMaps = Object.assign({}, ui.friendMaps, { [id]: { error: friendly(e) } }); }
  render();
}
async function loadFriendLayer() {
  try {
    const r = await sbFetch('/rest/v1/rpc/sitio_friends_spots', { method: 'POST', body: '{}' }, true);
    if (r && r.locked) { ui.friendsLayer = false; flash('Save 5 spots of your own to see your friends’ spots on the map.'); }
    ui.friendLayerData = r || { places: [] }; ui.friendLayerAt = Date.now();
  } catch (e) { ui.friendsLayer = false; flash('Couldn’t load friends’ spots: ' + friendly(e)); }
  lastMapKey = ''; render();
}
// Friends' spots as map pins (separate style, never mixed into your own)
function friendPins() {
  if (!ui.friendsLayer || !ui.friendLayerData) return [];
  const cats = ui.filter.filter(f => f !== 'totry' && !f.startsWith('list:'));
  return (ui.friendLayerData.places || []).filter(p => typeof p.lat === 'number' && typeof p.lng === 'number' && (!ui.friendOnly || p.owner === ui.friendOnly) && catMatch(p, cats))
    .map(p => ({ id: 'f:' + p.owner + ':' + p.id, name: p.name, lat: p.lat, lng: p.lng, cat: p.cat, cats: p.cats, status: 'friend', _friend: { p, owner: p.owner, ownerName: p.ownerName, city: p.city } }));
}
// Friends' memory photos (private bucket; the server only lets friends read photos from places they can see)
const fPhotos = {};
function friendPhoto(owner, mid) {
  const k = owner + '/' + mid; const v = fPhotos[k]; if (v) return v === 'x' || v === 'l' ? '' : v;
  if (!auth) return ''; fPhotos[k] = 'l';
  ensureFresh().then(() => fetch(SBURL + '/storage/v1/object/authenticated/memories/' + k + '.jpg', { headers: { apikey: SBKEY, Authorization: 'Bearer ' + auth.access_token } }))
    .then(r => r.ok ? r.blob() : null).then(b => { fPhotos[k] = b && b.size ? URL.createObjectURL(b) : 'x'; render(); }).catch(() => { fPhotos[k] = 'x'; });
  return '';
}
// The tag people have on their profile: Founder, De los primeros, or who invited them
const friendTag = f => f && f.tag === 'founder' ? '<span class="fr-tag-pill founder">Founder</span>' : f && f.tag === 'first' ? '<span class="fr-tag-pill">De los primeros</span>' : '';
const friendTagText = f => f && f.invitedBy && f.tag !== 'founder' && f.tag !== 'first' ? 'Invited by ' + f.invitedBy : '';
// Profile picture you can tap to zoom; people without a photo get their letter, which zooms too
function zoomAv(src, name, size, extra = '') { const L = esc(((name || '?')[0] || '?').toUpperCase());
  return `<span class="avatar fr-av" style="width:${size}px;height:${size}px;cursor:zoom-in;${extra}" data-act="frphoto" ${src ? `data-src="${esc(src)}"` : `data-letter="${L}"`} data-round="1">${src ? `<img src="${esc(src)}" alt="">` : L}</span>`; }
// Instagram-style zoom: the photo grows out of the small one you tapped, and shrinks back into it
function zoomPhoto(open) {
  const img = uiEl.querySelector('.zoom-img'), scrim = uiEl.querySelector('.zoom-scrim'), d = ui.dialog;
  const done = () => { if (!open) { ui.dialog = null; render(); } };
  if (!img || !d || !d.from || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  const to = img.getBoundingClientRect(), f = d.from;
  const tf = `translate(${f.x + f.w / 2 - (to.left + to.width / 2)}px, ${f.y + f.h / 2 - (to.top + to.height / 2)}px) scale(${f.w / to.width})`;
  const ease = 'cubic-bezier(.2,.8,.2,1)';
  if (open) {
    img.style.transform = tf; scrim.style.opacity = '0'; img.getBoundingClientRect();
    img.style.transition = `transform .32s ${ease}`; scrim.style.transition = 'opacity .32s ease';
    requestAnimationFrame(() => { img.style.transform = ''; scrim.style.opacity = '1'; });
  } else {
    img.style.transition = `transform .26s ${ease}`; scrim.style.transition = 'opacity .26s ease';
    img.style.transform = tf; scrim.style.opacity = '0'; img.style.pointerEvents = scrim.style.pointerEvents = 'none';
    setTimeout(done, 260);
  }
}
function saveFriendSpot(f) {
  const src = f.p, mine = db.places.find(x => (src.googleId && x.googleId === src.googleId) || (x.name === src.name && Math.abs((x.lat || 0) - src.lat) < 0.0005));
  if (mine) { toast('Already in your ' + (mine.status === 'spot' ? 'Spots' : 'To try'), null); return; }
  const np = copyPlace(src, f.city || null, 'totry', 0); np.via = { id: f.owner, name: fname(f.ownerName) }; np.coordsAt = 0; save(); lastMapKey = '';
  toast(np.name + ' saved to To try · via ' + fname(f.ownerName), () => { db.places = db.places.filter(x => x.id !== np.id); save(); lastMapKey = ''; render(); });
}
function frResults(d) {
  const v = (d.v || '').trim();
  if (v.length < 2) return '<p class="page-sub" style="font-size:13px;margin:10px 2px 0">Type at least 2 letters.</p>';
  if (d.err) return `<p class="page-sub" style="font-size:13px;margin:10px 2px 0">${esc(d.err)}</p>`;
  if (!d.res) return '<p class="page-sub" style="font-size:13px;margin:10px 2px 0">Searching…</p>';
  if (!d.res.length) return '<p class="page-sub" style="font-size:13px;margin:10px 2px 0">No one on Sitio with a name or username like that.</p>';
  return `<div class="settings card" style="margin-top:10px">${d.res.map(u => { const r = u.rel || '';
    const btn = r === 'accepted' ? '<span class="val" style="color:var(--green)">Friends</span>' : r === 'pending:out' ? '<span class="val">Added</span>'
      : `<button class="pill primary-btn" style="height:32px;font-weight:800" data-act="${r === 'pending:in' ? 'fryes' : 'fradd'}" data-id="${esc(u.id)}" data-name="${esc(u.name)}">${ICON.plus}${r === 'pending:in' ? 'Add back' : 'Add'}</button>`;
    return `<div class="set-row" style="min-height:56px"><span class="fr-who"><span class="avatar fr-av">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc((u.name[0] || '?').toUpperCase())}</span><span><b>${esc(u.name)}</b>${u.first ? `<span>${esc(u.first)}</span>` : ''}</span></span>${btn}</div>`; }).join('')}</div>`;
}
let frTimer = null;
function searchFriends() {
  const d = ui.dialog; if (!d || d.type !== 'addfriend') return; const v = (d.v || '').trim();
  d.res = null; d.err = null; const box = $('#frres'); if (box) box.innerHTML = frResults(d);
  if (v.length < 2) return;
  clearTimeout(frTimer); frTimer = setTimeout(() => sbFetch('/rest/v1/rpc/sitio_find_users', { method: 'POST', body: JSON.stringify({ q: v }) }, true)
    .then(r => { if (ui.dialog === d && (d.v || '').trim() === v) { d.res = r || []; const b = $('#frres'); if (b) b.innerHTML = frResults(d); } })
    .catch(e => { if (ui.dialog === d) { d.err = e.status === 404 ? 'Search isn’t switched on yet.' : friendly(e); const b = $('#frres'); if (b) b.innerHTML = frResults(d); } }), 220);
}
// "Something to do" in Friends: someone added you, or a new friend you haven't seen yet (per phone)
function seenFriends() { try { const v = localStorage.getItem('sitio.seenFriends'); return v ? new Set(JSON.parse(v)) : null; } catch (e) { return null; } }
function markFriendsSeen() { if (!ui.friends) return; try { localStorage.setItem('sitio.seenFriends', JSON.stringify((ui.friends.friends || []).filter(f => f.status === 'accepted').map(f => f.id))); } catch (e) { } }
function newFriendIds() { const s = seenFriends(); if (!s || !ui.friends) return []; return (ui.friends.friends || []).filter(f => f.status === 'accepted' && !s.has(f.id)).map(f => f.id); }
const friendsTodo = () => !!ui.friends && ((ui.friends.friends || []).some(f => f.incoming) || newFriendIds().length > 0);
function openFriendsTab() { ui.tab = 'friends'; ui.newFriendsShown = newFriendIds(); markFriendsSeen(); ui.page = null; ui.sheet = null; ui.dialog = null; render(); setTimeout(loadFriends, 300); }
function friendsTabView() {
  if (!auth) return `<div class="page"><div class="page-head head2"><div><h1 class="page-title">Friends</h1></div><button class="round sec-btn" style="width:44px;height:44px" data-act="settingspage" aria-label="Settings">${ICON.cog}</button></div>${youCard()}<div class="empty card" style="border-radius:20px">Log in to see your friends’ spots.</div></div>`;
  if (!ui.friends && !ui.friendsErr) setTimeout(loadFriends, 0);
  return `<div class="page"><div class="page-head head2"><div><h1 class="page-title">Friends</h1></div><div style="display:flex;gap:8px;align-items:center"><button class="pill sec-btn fr-invite" data-act="invites">${ICON.share}Invite</button><button class="round sec-btn" style="width:44px;height:44px" data-act="settingspage" aria-label="Settings">${ICON.cog}</button></div></div>${youCard()}${friendsBody()}</div>`;
}
const DEMO_SUGG = /[?&]demo=suggest/.test(location.search);
function suggestedInviter() {
  if (DEMO_SUGG) return `<div class="section-label" style="margin:2px 0 8px">Suggested</div><div class="settings card" style="margin-bottom:12px"><div class="set-row" style="min-height:62px"><span class="fr-who"><span class="avatar fr-av">L</span><span><b>lucia</b><span>invited you to Sitio</span></span></span><button class="pill primary-btn" style="height:34px;font-weight:800;white-space:nowrap" data-act="frinvdemo">${ICON.plus}Add</button></div></div>`;
  const inv = ui.inviter, F = ui.friends; if (!auth || !inv || !inv.invited || !inv.by || !F) return '';
  const by = inv.by.toLowerCase(), all = F.friends || [];
  if (all.some(f => (f.name || '').toLowerCase() === by && (f.status === 'accepted' || !f.incoming))) return '';
  return `<div class="section-label" style="margin:2px 0 8px">Suggested</div><div class="settings card" style="margin-bottom:12px"><div class="set-row" style="min-height:62px"><span class="fr-who"><span class="avatar fr-av">${esc((inv.by[0] || '?').toUpperCase())}</span><span><b>${esc(inv.by)}</b><span>invited you to Sitio</span></span></span><button class="pill primary-btn" style="height:34px;font-weight:800;white-space:nowrap" data-act="frinviter">${ICON.plus}Add</button></div></div>`;
}
function friendsBody() {
  const F = ui.friends; if (auth && !ui.inviter) setTimeout(loadInviter, 0);
  if (ui.friendsErr) return `<div class="card note">${esc(ui.friendsErr)}</div>`;
  if (!F) return '<p class="page-sub">Loading…</p>';
  const list = F.friends || [], incoming = list.filter(f => f.incoming), sent = list.filter(f => f.status === 'pending' && !f.incoming), mates = list.filter(f => f.status === 'accepted');
  const av = f => `<span class="avatar fr-av">${f.avatar ? `<img src="${esc(f.avatar)}" alt="">` : esc((fname(f.name)[0] || '?').toUpperCase())}</span>`;
  const need = Math.max(0, 5 - spotCount());
  const capTxt = (F.cap || 25) >= 1000 ? '' : ' of ' + (F.cap || 25);
  const inv = ui.invData ? (ui.invData.allowance >= 1000 ? 'Unlimited' : Math.max(0, ui.invData.allowance - ui.invData.invites.length) + ' left') : '';
  if (auth && !ui.invData && !DEMO_INV) setTimeout(loadInvites, 0);
  return `    ${suggestedInviter()}
    ${incoming.length ? `<div class="section-label" style="margin:14px 0 8px">Added you · ${incoming.length}</div><div class="settings card">${incoming.map(f => `<div class="set-row" style="min-height:62px"><span class="fr-who">${av(f)}<span><b>${esc(fname(f.name))}</b><span>added you</span></span></span><button class="pill primary-btn" style="height:34px;font-weight:800;white-space:nowrap" data-act="fryes" data-id="${esc(f.id)}">${ICON.plus}Add back</button></div>`).join('')}</div>` : ''}
    <div class="fr-sechead"><span class="section-label">Friends · ${mates.length}${capTxt}</span><button class="link-btn fr-addlink" data-act="addfriend">${ICON.plus}Add friends</button></div>
    ${mates.length ? `<div class="settings card">${mates.map(f => `<button class="set-row" data-act="openfriend" data-id="${esc(f.id)}" style="min-height:62px"><span class="fr-who">${av(f)}<span><b>${esc(f.first || fname(f.name))}${(ui.newFriendsShown || []).includes(f.id) ? ' <span class="new-pill">New friend</span>' : ''}${friendTag(f)}</b><span>${f.first ? '@' + esc(f.name) + ' · ' : ''}${plural(f.spots, 'spot')}</span></span></span>${ICON.chevRight}</button>`).join('')}</div>`
      : `<div class="empty card" style="border-radius:20px">No friends yet.<br>Find a friend by their username, or invite someone below.</div>`}
    ${sent.length ? `<div class="section-label" style="margin:14px 0 8px">You added</div><div class="settings card">${sent.map(f => `<div class="set-row" style="min-height:56px"><span class="fr-who">${av(f)}<span><b>${esc(fname(f.name))}</b><span>friends once they add you back</span></span></span><button class="link-btn" style="font-size:13px" data-act="frno" data-id="${esc(f.id)}">Undo</button></div>`).join('')}</div>` : ''}
    ${mates.length ? `<div class="settings card" style="margin-top:14px"><button class="set-row" data-act="friendsmap"><span style="display:flex;align-items:center;gap:10px">${ICON.map}See all friends’ spots on the map</span><span class="val">${ICON.chevRight}</span></button></div>` : ''}
    ${!F.unlocked ? `<div class="card note fr-lock" style="margin-top:12px">${ICON.lock}<span>Save <b>${need} more ${need === 1 ? 'spot' : 'spots'}</b> of your own to unlock your friends’ full maps. Until then you’ll see a few of their spots.</span></div>` : ''}
    <p class="page-sub fr-foot">You’re friends once you’ve both added each other. Friends see your Spots, what you want to try and your memories there, never your hidden spots or private notes.</p>`
}
function friendPage(id) {
  const F = (ui.friends && ui.friends.friends || []).find(x => x.id === id), M = (ui.friendMaps || {})[id];
  const who = (F && F.first) || fname((M && M.name) || (F && F.name)), uname = (M && M.name) || (F && F.name) || '';

  const nSp = M && !M.error ? (M.locked ? M.spots : (M.places || []).filter(p => p.status === 'spot').length) : (F && F.spots) || 0, fl = levelOf(nSp);
  const hero = `<div class="pf-hero">${zoomAv(F && F.avatar, who, 92)}<h1 class="pf-name">${esc(who)}</h1>${uname && uname !== who ? `<span class="pf-uname">@${esc(uname)}</span>` : ''}${fl >= 0 ? `<span class="pf-lvl"><span>${LEVELS[fl].badge}</span>Level ${fl + 1} · ${esc(LEVELS[fl].name)}</span>` : ''}${friendTag(F) || (friendTagText(F) ? `<span class="fr-tag-sub">${esc(friendTagText(F))}</span>` : '')}</div>`;
  const wrap = inner => `<div class="sheet pf-sheet" role="dialog" aria-label="${esc(who)}" data-swipeclose="closefprof"><div class="grab"></div><button class="round sec-btn sheet-x right" data-act="closefprof" aria-label="Close">${ICON.close}</button>${hero}${inner}</div>`;
  if (!M) return wrap('<p class="page-sub" style="text-align:center">Loading…</p>');
  if (M.error) return wrap(`<div class="card note">${esc(M.error)}</div>`);
  const cityOfF = p => (M.cities || []).find(c => c.id === p.cityId);
  const row = p => { const top = (p.mems || [])[0], u = top && friendPhoto(id, top.id);
    return `<button class="set-row fr-spot" data-act="friendspot" data-owner="${esc(id)}" data-pid="${esc(p.id)}">${top ? `<span class="fr-thumb">${u ? `<img src="${esc(u)}" alt="">` : '📸'}</span>` : ''}<span style="display:flex;flex-direction:column;gap:2px;text-align:left;min-width:0;flex:1"><b>${esc(p.name)}${recentSpot(p) ? ' <span class="new-pill recent-pill">Recently added</span>' : p.status === 'totry' && agoOf(p) ? ` <span class="new-pill recent-pill">${esc(agoOf(p))}</span>` : ''}</b><span>${esc([catNames(p), p.area].filter(Boolean).join(' · '))}${p.lastMem ? ' · 📸 ' + esc(new Date(p.lastMem).toLocaleDateString(LOC(), { month: 'short', year: 'numeric' })) : p.mem ? ' · 📸' : ''}</span>${p.note ? `<span class="fr-note">“${esc(p.note)}”</span>` : ''}</span>${ICON.chevRight}</button>`; };
  const byRecent = ps => ps.slice().sort((x, y) => (y.lastMem || 0) - (x.lastMem || 0) || (y.addedAt || 0) - (x.addedAt || 0));
  const remove = `<button class="link-btn" style="margin:26px auto 0;color:var(--coral-soft)" data-act="unfriendask" data-id="${esc(id)}">Remove ${esc(who)} as a friend</button>`;
  if (M.locked) return wrap(`<div class="card fr-teaser"><div class="inv-n">${M.spots}</div><div><b>${esc(who)} has ${plural(M.spots, 'spot')}</b><span>Save ${Math.max(0, 5 - spotCount())} more of your own to unlock their full map.</span></div></div>
    ${M.places.length ? `<div class="section-label" style="margin:16px 0 8px">A taste of ${esc(who)}’s map</div><div class="settings card">${M.places.map(row).join('')}</div>` : ''}${remove}`);
  const cities = [...new Set(M.places.map(p => (cityOfF(p) || { name: 'Other' }).name))];
  const cf = ui.frCity && ui.frCity.id === id && cities.includes(ui.frCity.c) ? ui.frCity.c : null;
  const inCity = p => !cf || (cityOfF(p) || { name: 'Other' }).name === cf;
  const allSpots = M.places.filter(p => p.status === 'spot'), allTries = M.places.filter(p => p.status === 'totry');
  const spots = byRecent(allSpots.filter(inCity)), tries = allTries.filter(inCity).sort((x, y) => (y.addedAt || 0) - (x.addedAt || 0));
  const mems = M.places.reduce((n, p) => n + (p.mem || 0), 0);
  const stat = (n, label, act) => `<button class="pf-stat card" ${act ? `data-act="${act}" data-id="${esc(id)}"` : 'disabled'}><b>${n}</b><span>${label}</span></button>`;
  const group = ps => { const by = {}; ps.forEach(p => { const c = cityOfF(p); const k = c ? c.name : 'Other'; (by[k] = by[k] || []).push(p); }); const ks = Object.keys(by);
    return ks.map(k => `${ks.length > 1 || !cf ? `<div class="section-label" style="margin:14px 0 8px">${esc(k)} · ${by[k].length}</div>` : ''}<div class="settings card">${by[k].map(row).join('')}</div>`).join(''); };
  const lists = (M.lists || []).map(l => ({ l, ps: (l.ids || []).map(i => M.places.find(p => p.id === i)).filter(Boolean) })).filter(x => x.ps.length);
  const showAllTry = ui.frTryAll === id;
  return wrap(`
    <div class="pf-stats">${stat(allSpots.length, allSpots.length === 1 ? 'Spot' : 'Spots', 'pfspots')}${stat(allTries.length, 'To try', 'pftries')}${stat(mems, mems === 1 ? 'Memory' : 'Memories')}</div>
    ${allSpots.some(p => typeof p.lat === 'number') ? `<button class="big-btn sec-btn fr-mapbtn" data-act="friendmapone" data-id="${esc(id)}">${ICON.map}See ${esc(who)}’s map</button>` : ''}
    ${cities.length > 1 ? `<div class="pf-chips"><button class="pill ${cf ? 'sec-btn' : 'primary-btn'}" data-act="frcity" data-id="${esc(id)}" data-v="">All cities</button>${cities.map(c => `<button class="pill ${cf === c ? 'primary-btn' : 'sec-btn'}" data-act="frcity" data-id="${esc(id)}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
    ${lists.length ? `<div class="section-label" style="margin:18px 0 8px">${esc(who)}’s lists · ${lists.length}</div>${lists.map(x => `<details class="fr-tries fr-list"><summary><span style="font-size:18px">${esc(x.l.emoji || '📍')}</span> ${esc(x.l.name)} · ${x.ps.length}</summary><div class="settings card">${x.ps.map(row).join('')}</div></details>`).join('')}` : ''}
    <div class="section-label pf-sec" id="pf-spots" style="margin:18px 0 0">Spots · ${spots.length}${spots.some(p => p.lastMem) ? '<span>latest memories first</span>' : ''}</div>
    ${spots.length ? group(spots) : `<div class="empty card" style="border-radius:20px;margin-top:8px">${esc(who)} hasn’t saved any spots${cf ? ' in ' + esc(cf) : ''} yet.</div>`}
    ${tries.length ? `<div class="section-label pf-sec" id="pf-tries" style="margin:22px 0 8px">Wants to try · ${tries.length}<span>newest first</span></div><div class="settings card">${(showAllTry ? tries : tries.slice(0, 5)).map(row).join('')}</div>${tries.length > 5 && !showAllTry ? `<button class="link-btn" style="margin:10px auto 0" data-act="frtryall" data-id="${esc(id)}">Show all ${tries.length}</button>` : ''}` : ''}
    ${remove}`);
}
function friendSheet(f) {
  const p = f.p, who = f.owner && friendById(f.owner) ? firstOf(f.owner) : fname(f.ownerName), cur = (f.city && f.city.currency) || '€', isTry = p.status === 'totry';
  const mine = db.places.find(x => (p.googleId && x.googleId === p.googleId) || (x.name === p.name && Math.abs((x.lat || 0) - p.lat) < 0.0005));
  return `<div class="sheet" role="dialog" aria-label="${esc(p.name)}" data-swipeclose="${ui.fprof ? 'closeall' : 'closesheet'}"><div class="grab"></div>
    ${ui.fprof ? `<button class="round sec-btn sheet-x right" data-act="closeall" aria-label="Close">${ICON.close}</button><button class="link-btn fr-back" data-act="fprofback">${ICON.back}${esc(fname(((ui.friends && ui.friends.friends || []).find(x => x.id === ui.fprof) || {}).name || who))}</button>` : ''}
    <div class="fr-cover">${ART[p.cat] || ART.restaurant}${f.owner && f.owner !== meId() ? `<button class="fr-tag" data-act="openfriend" data-id="${esc(f.owner)}">${f.group ? 'Added by ' + esc(f.group.by) : isTry ? esc(who) + ' wants to try' : esc(who) + '’s spot'} ›</button>` : `<span class="fr-tag">${f.group ? 'Added by ' + esc(f.group.by) : isTry ? esc(who) + ' wants to try' : esc(who) + '’s spot'}</span>`}</div>
    <div class="name-row sheet-name"><h2 class="big-name">${esc(p.name)}</h2>${!f.group && recentSpot(p) ? '<span class="new-pill recent-pill">Recently added</span>' : !f.group && isTry && agoOf(p) ? `<span class="new-pill recent-pill">${esc(agoOf(p))}</span>` : ''}</div>
    <div class="meta">${esc([catNames(p), p.cuisine, p.area, f.city && f.city.name, typeof p.lat === 'number' ? fmtDist(dist(p)) : ''].filter(Boolean).join(' · '))}</div>
    ${!isTry && p.price ? `<div class="price-line"><span class="price"><span class="on">${esc(cur.repeat(p.price))}</span><span class="off">${esc(cur.repeat(3 - p.price))}</span></span>${PRICE_WORDS[p.price] || ''}</div>` : ''}
    ${p.note ? `<div class="note card"><b>${esc(who)}:</b> ${esc(p.note)}</div>` : ''}
    ${(p.mems || []).length ? `<div class="mem"><div class="mem-head"><span>📸 ${esc(who)}’s memories · ${p.mems.length}</span></div><div class="mem-strip">${p.mems.map(m => { const u = friendPhoto(f.owner, m.id); return `<button class="mem-item" ${u ? `data-act="frphoto" data-src="${esc(u)}"` : ''}>${u ? `<img src="${esc(u)}" alt="">` : '<span class="mem-gone">Loading…</span>'}<span class="mem-date">${esc(new Date(m.at).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: '2-digit' }))}</span></button>`; }).join('')}</div></div>`
      : p.mem ? `<div class="fr-mem">📸 ${esc(who)} has ${plural(p.mem, 'memory', 'memories')} here</div>` : ''}
    ${mine ? `<div class="card note" style="margin:12px 0">Already in your ${mine.status === 'spot' ? 'Spots' : 'To try'}.</div>` : `<button class="big-btn coral-btn" style="width:100%;margin:12px 0 8px" data-act="frsave">${ICON.plus}Save to To try</button>`}
    ${typeof p.lat !== 'number' ? '' : ui.tab !== 'home' || ui.page ? mapDirButtons(p, 'frmapone') : dirButtons(p)}
    ${f.group ? `${f.group.canRemove ? `<button class="link-btn" style="margin:12px auto 0;color:var(--coral-soft)" data-act="gitemdel">${ICON.bin}Take out of this list</button>` : ''}
    <p class="page-sub" style="font-size:12px;margin:10px 0 0">In the group list ${esc(f.group.name)}.${f.owner !== meId() ? ' It only becomes one of your Spots once you’ve been and save it yourself.' : ''}</p>${f.owner !== meId() ? `<div style="text-align:center">${reportLink('Group list ' + f.group.name + ': ' + p.name + ' added by ' + who)}</div>` : ''}`
    : `<p class="page-sub" style="font-size:12px;margin:10px 0 0">From ${esc(who)}’s map. It only becomes one of your Spots once you’ve been and save it yourself.</p>`}
  </div>`;
}
// Memories became visible to friends (v2.3.6): tell people who already have photos online, once per account
function maybeMemsNotice(tries = 0) {
  if (db.settings.shareMems === false && !db.settings.memsNotice) { db.settings.memsNotice = 1; save(); return; }
  if (!auth || memberState !== true || !popReady() || db.settings.memsNotice || !memCount(true)) { if (tries < 60 && !db.settings.memsNotice) setTimeout(() => maybeMemsNotice(tries + 1), 1500); return; }
  if (ui.install || ui.dialog || ui.page || ui.sheet || ui.tour != null || gated()) { if (tries < 200) setTimeout(() => maybeMemsNotice(tries + 1), 1000); return; }
  db.settings.memsNotice = 1; save(); ui.memsBanner = true; render(); setTimeout(() => { ui.memsBanner = false; render(); }, 9000);
}
setTimeout(maybeMemsNotice, 4000);
// One-off for the admin account: places Sam collected from TikTok / Instagram, added to To try once
const ADMIN_TOTRY_1 = [
  ['The Bassement Club', 'Calle de Galileo 26', 'club', ''], ['Club 33', 'Calle de la Cabeza 33', 'club', ''], ['Hangar 48', 'Calle de Bailén 24', 'club', ''],
  ['Penta Bar', 'Calle de la Palma 4', 'bar', ''], ['Subcero Club', 'Calle de Ayala 27', 'club', ''], ['Azotea Cibeles', 'Plaza de Cibeles 1', 'chill', ''],
  ['La Mesa de Jade', 'Calle de la Reina Mercedes 22', 'restaurant', 'Asian'], ['Rajkot Indian Cuisine', '', 'restaurant', 'Indian'], ['Masa Naomi', '', 'restaurant', 'Asian'],
  ['Donzoko', '', 'restaurant', 'Asian'], ['Entre Santos Cocktail Bar & Food', '', 'bar', ''], ['GAMAN by Luis Arévalo', '', 'restaurant', 'Asian'],
  ['Pez Tortilla', '', 'bar', 'Spanish'], ['Araia', 'Calle de Murillo 3', 'restaurant', ''], ['Café de la March', 'Calle de Castelló 77', 'cafe', ''],
  ['Los 33', 'Plaza de las Salesas 9', 'bar', ''], ['Vinology', 'Calle de Zurbano 13', 'bar', ''], ['TKO Tacos', '', 'restaurant', 'Mexican'], ['Manchego Café Bar', '', 'bar', 'Spanish']
];
async function adminToTry(tries = 0) {
  if (db.settings.adminToTry1) return;
  if (!isAdmin || !mapApi.google) { if (tries < 120) setTimeout(() => adminToTry(tries + 1), 1000); return; }
  db.settings.adminToTry1 = 1; save();
  const madrid = db.cities.find(c => /madrid/i.test(c.name || '')) || city(), have = n => db.places.some(p => p.name.toLowerCase() === n.toLowerCase());
  let added = 0; const missed = [];
  try {
    const { Place } = await google.maps.importLibrary('places');
    for (const [name, addr, cat, cuisine] of ADMIN_TOTRY_1) {
      if (have(name)) continue;
      try {
        const { places } = await Place.searchByText({ textQuery: [name, addr, 'Madrid'].filter(Boolean).join(', '), fields: ['id', 'displayName', 'location', 'addressComponents'], locationBias: { center: { lat: madrid.lat || 40.4168, lng: madrid.lng || -3.7038 }, radius: 20000 }, maxResultCount: 1 });
        const pl = places && places[0]; if (!pl || !pl.location || db.places.some(p => p.googleId === pl.id)) { if (!pl) missed.push(name); continue; }
        const comp = (pl.addressComponents || []).find(c => c.types.includes('neighborhood') || c.types.includes('sublocality'));
        db.places.push({ id: uid(), cityId: madrid.id, name: pl.displayName || name, area: comp ? comp.longText : '', cat, cats: [cat], cuisine, status: 'totry', price: 0, note: '', photos: [], lat: pl.location.lat(), lng: pl.location.lng(), googleId: pl.id, hours: null, hoursSrc: null, addedAt: Date.now(), coordsAt: Date.now() });
        added++;
      } catch (e) { missed.push(name); }
    }
  } catch (e) { ADMIN_TOTRY_1.forEach(x => { if (!have(x[0])) missed.push(x[0]); }); }
  if (missed.length) { const q = importQ(); missed.forEach(n => { if (!q.some(x => x.name === n)) q.push({ key: 'i-' + uid(), name: n, note: '', list: 'From TikTok & Instagram' }); }); setImportQ(q); }
  save(); lastMapKey = ''; render();
  if (added || missed.length) toast(`${plural(added, 'place')} added to To try${missed.length ? ` · ${missed.length} to check in Import` : ''}`, null);
}
setTimeout(adminToTry, 3000);
// New members are asked once (per phone) to become friends with whoever invited them
async function maybeAskInviter(tries = 0) { return; // retired: the person who invited you now shows as a suggestion at the top of Friends
}
async function maybeAskInviterOld(tries = 0) {
  try { if (localStorage.getItem('sitio.askedFriend')) return; } catch (e) { return; }
  if (!popReady()) { if (tries < 200) setTimeout(() => maybeAskInviter(tries + 1), 800); return; }
  if (seenOnce('askedFriend')) return;
  if (!auth || memberState !== true) return;
  const made = Date.parse(auth.user.created_at || ''); if (!made || Date.now() - made > 14 * 864e5) return;
  if (!ui.inviter) await loadInviter(); if (!ui.friends) await loadFriends();
  const inv = ui.inviter; if (!inv || !inv.invited || !inv.by || !ui.friends) return;
  if ((ui.friends.friends || []).some(f => (f.name || '').toLowerCase() === inv.by.toLowerCase())) return;
  if (ui.install || ui.dialog || ui.page || ui.sheet || ui.tour != null || gated()) { if (tries < 200) setTimeout(() => maybeAskInviter(tries + 1), 800); return; }
  try { localStorage.setItem('sitio.askedFriend', '1'); } catch (e) { } markOnce('askedFriend');
  ui.dialog = { type: 'friendinviter', name: inv.by }; render();
}

/* ---------- Invite-only ---------- */
// Sitio needs an account, and new accounts need an invite link from a member (#i=CODE).
let memberState = null; // null = not checked yet, true / false once known
const inviteFromUrl = (location.hash.match(/(?:^#|&)i=([a-z0-9]{6,16})/i) || [])[1];
if (inviteFromUrl) { try { localStorage.setItem('sitio.pendingInvite', inviteFromUrl.toLowerCase()); } catch (e) { } history.replaceState(null, '', location.pathname); }
const pendingInvite = () => { try { return localStorage.getItem('sitio.pendingInvite') || ''; } catch (e) { return ''; } };
const DEMO_INV = /[?&]demo=invites/.test(location.search);
const gated = () => !DEMO_INV && cloudOn() && (!auth || memberState === false);
if (DEMO_INV) { ui.invData = { allowance: 3, invites: [], demo: true }; ui.page = 'invites'; ui.install = false; }
async function checkMember() {
  if (!auth || !cloudOn()) return;
  try {
    let st = null; try { st = await sbFetch('/rest/v1/rpc/sitio_my_status', { method: 'POST', body: '{}' }, true); } catch (e) { }
    if (st === 'suspended') { ui.suspended = true; await logout(); ui.page = null; render(); return; }
    let ok = await sbFetch('/rest/v1/rpc/sitio_is_member', { method: 'POST', body: '{}' }, true);
    if (ok === false && pendingInvite()) { try { ok = await sbFetch('/rest/v1/rpc/sitio_redeem_invite', { method: 'POST', body: JSON.stringify({ c: pendingInvite() }) }, true); } catch (e) { ui.gateMsg = friendly(e); } }
    memberState = ok !== false;
    if (memberState) { try { localStorage.removeItem('sitio.pendingInvite'); } catch (e) { } }
  } catch (e) { memberState = true; } // invite system not set up or offline: never lock people out
  render(); if (memberState) { sync(); if (!ui.invData) loadInvites(); loadFriends(); setTimeout(loadTagged, 1200); setTimeout(maybeAskInviter, 1500); setTimeout(takeShares, 2500); }
}
// A spot shared by link can be looked at on the map without an account (Sitio itself stays invite-only)
const guestPlace = s => ({ id: 'guest', name: s.n, cat: s.c, cats: s.cs && s.cs.length ? s.cs : [s.c], cuisine: s.q, area: s.a, lat: s.la, lng: s.ln, googleId: s.g || null, status: 'spot', photos: [], hours: null });
function guestView() {
  const s = ui.guest, p = guestPlace(s);
  return `<button class="round glass guest-back" data-act="guestback" aria-label="Back">${ICON.back}</button>
    <div class="sheet guest-card" role="dialog" aria-label="${esc(s.n)}">
      <div class="section-label">${esc(s.f || 'A friend')}’s spot</div><h2 class="big-name" style="margin:4px 0 2px">${esc(s.n)}</h2>
      <div class="meta">${esc([catOf(s.c).name, s.q, s.a, haveLocation ? fmtDist(dist(p)) : ''].filter(Boolean).join(' · '))}</div>
      ${s.o ? `<div class="note card" style="margin:10px 0"><b>${esc(s.f || 'Note')}:</b> ${esc(s.o)}</div>` : ''}
      <div class="btn-grid" style="margin-top:12px"><a class="big-btn primary-btn" href="${gLink(p)}" target="_blank" rel="noopener">${ICON.nav}Google Maps</a><a class="big-btn sec-btn" href="${aLink(p)}" target="_blank" rel="noopener">${ICON.nav}Apple Maps</a></div>
      <p class="page-sub guest-inv">${ICON.lock}<span>Sitio is invite-only. Ask ${esc(s.f || 'your friend')} for an invite to save spots to your own map.</span></p>
      ${auth ? '' : '<button class="link-btn" style="margin:2px auto 0" data-act="gatelogin">I have an account · Log in</button>'}
    </div>`;
}
function gateView() {
  const code = pendingInvite();
  if (auth) return `<div class="gate"><div class="gate-in">
    <img class="gate-logo" src="icons/icon-192.png" alt=""><h1>One more step</h1>
    <p>Sitio is invite-only. Paste the invite link or code a friend sent you to finish joining.</p>
    <input class="input card" data-input="gateCode" placeholder="Invite code" value="${esc(ui.gateCode != null ? ui.gateCode : code)}" autocapitalize="off" spellcheck="false">
    ${ui.gateMsg ? `<div class="card note" style="color:var(--coral-soft);margin-top:10px">${esc(ui.gateMsg)}</div>` : ''}
    <button class="big-btn primary-btn" style="width:100%;margin-top:14px" data-act="gatejoin">Join Sitio</button>
    <button class="link-btn" style="margin:14px auto 0" data-act="logout">Log out</button><div class="gate-lang" data-noi18n><button class="link-btn ${db.settings.lang === 'es' ? '' : 'on'}" data-act="setlang" data-v="en">English</button><span>·</span><button class="link-btn ${db.settings.lang === 'es' ? 'on' : ''}" data-act="setlang" data-v="es">Español</button></div></div></div>`;
  return `<div class="gate"><div class="gate-in">
    <img class="gate-logo" src="icons/icon-192.png" alt=""><h1>Sitio</h1>
    <p class="gate-tag">Your map of the places you vouch for, shared with friends whose taste you trust.</p>
    ${ui.suspended ? `<div class="card note" style="color:var(--coral-soft);margin:8px 0 6px">This account has been suspended. If you think this is a mistake, email ${CONTACT}.</div>` : ''}
    <div class="gate-badge">${ICON.lock}<span>Invite-only</span></div>
    ${ui.invitePaused ? '<p class="gate-from">This invite is paused at the moment. Try again later or ask a friend for another one.</p>' : ui.inviteFrom ? `<p class="gate-from"><b>${esc(ui.inviteFrom)}</b> invited you to Sitio.</p>` : code ? '<p class="gate-from">You’ve got an invite.</p>' : '<p class="gate-from">Every member is invited by a friend. Ask someone on Sitio for an invite link.</p>'}
    <button class="big-btn primary-btn" style="width:100%;margin-top:18px" data-act="gatesignup">${code ? 'Create your account' : 'I have an invite'}</button>
    <button class="big-btn sec-btn" style="width:100%;margin-top:10px" data-act="gatelogin">Log in</button><div class="gate-lang" data-noi18n><button class="link-btn ${db.settings.lang === 'es' ? '' : 'on'}" data-act="setlang" data-v="en">English</button><span>·</span><button class="link-btn ${db.settings.lang === 'es' ? 'on' : ''}" data-act="setlang" data-v="es">Español</button></div></div></div>`;
}
// Who sent the invite, shown on the welcome screen
setTimeout(() => { if (pendingInvite() && cloudOn()) sbFetch('/rest/v1/rpc/sitio_check_invite', { method: 'POST', body: JSON.stringify({ c: pendingInvite() }) }).then(r => { if (r && r.from) { ui.inviteFrom = r.from; render(); } else if (r && r.paused) { ui.invitePaused = true; render(); } }).catch(() => { }); }, 0);

async function loadAdminInv(uid) {
  try { const r = await sbFetch('/rest/v1/rpc/sitio_admin_invites', { method: 'POST', body: JSON.stringify({ uid }) }, true); ui.adminInv = Object.assign({}, ui.adminInv, { [uid]: r }); ui.adminInvErr = null; }
  catch (e) { ui.adminInvErr = e.status === 404 ? 'Run sitio-invite-gifts.sql in Supabase first' : friendly(e); }
  render();
}
async function giveInvites(uid, n, isUndo) {
  const before = ((ui.adminInv || {})[uid] || {}).extra || 0;
  try {
    const r = await sbFetch('/rest/v1/rpc/sitio_admin_give_invites', { method: 'POST', body: JSON.stringify({ uid, n }) }, true); ui.adminInv = Object.assign({}, ui.adminInv, { [uid]: r });
    const delta = (r && r.extra || 0) - before;
    toast(isUndo ? 'Undone' : n >= 100000 ? 'Unlimited invites given' : n < 0 ? plural(-n, 'invite') + ' removed' : plural(n, 'invite') + ' given', isUndo || !delta ? null : () => giveInvites(uid, -delta, true));
  }
  catch (e) { flash('Couldn’t give invites: ' + friendly(e)); }
  render();
}
async function loadInviter() { if (!auth || ui.inviter) return; try { ui.inviter = await sbFetch('/rest/v1/rpc/sitio_my_inviter', { method: 'POST', body: '{}' }, true); render(); } catch (e) { } }
async function loadInvites() {
  try { ui.invData = await sbFetch('/rest/v1/rpc/sitio_my_invites', { method: 'POST', body: '{}' }, true); ui.invErr = null; }
  catch (e) { ui.invErr = e.status === 404 ? 'Invites aren’t set up yet.' : friendly(e); }
  render();
}
const inviteUrl = c => location.origin + location.pathname + '#i=' + c;
async function makeInvite() {
  try { const c = await sbFetch('/rest/v1/rpc/sitio_create_invite', { method: 'POST', body: '{}' }, true); await loadInvites(); if (c) shareInvite(c); }
  catch (e) { flash(/No invites left/i.test(e.message) ? 'No invites left. You earn more at Local amateur (5 spots) and Spot connoisseur (50 spots).' : 'Couldn’t create an invite: ' + friendly(e)); }
}
async function shareInvite(c) {
  const url = inviteUrl(c), text = (db.user.name || 'A friend') + ' invited you to Sitio, a map of the places we vouch for. This link works once:';
  try { if (navigator.share) { await navigator.share({ title: 'Join me on Sitio', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + ' ' + url); toast('Invite link copied', null); } catch (e) { flash(url); }
}
function invitesPage() {
  const d = ui.invData, used = d ? d.invites.length : 0, left = d ? Math.max(0, d.allowance - used) : 0, unlimited = d && d.allowance >= 1000;
  const head = `<div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Invite friends</span></div>`;
  if (ui.invErr) return `<div class="page" style="z-index:16">${head}<div class="card note">${esc(ui.invErr)}</div></div>`;
  if (!d) return `<div class="page" style="z-index:16">${head}<p class="page-sub">Loading…</p></div>`;
  const demoBar = d.demo ? `<div class="card note" style="margin-bottom:12px;font-size:13px;line-height:1.45"><b>Demo</b> · how a regular member sees this. Create links, tap a waiting invite to pretend a friend joined, or <button class="link-btn" style="display:inline;padding:0;font-size:13px;text-decoration:underline" data-act="demolevel">${d.allowance === 3 ? 'reach Local amateur' : d.allowance === 5 ? 'reach Spot connoisseur' : 'go back to 3 invites'}</button>. Nothing is saved.</div>` : '';
  const nextBonus = d.allowance === 3 ? `<p class="page-sub" style="font-size:13px;margin-top:10px">Reach <b>Local amateur</b> (5 spots) to earn 2 more.</p>` : d.allowance === 5 ? `<p class="page-sub" style="font-size:13px;margin-top:10px">Reach <b>Spot connoisseur</b> (50 spots) to earn 3 more.</p>` : '';
  return `<div class="page" style="z-index:16">${head}${demoBar}
    <div class="card inv-hero"><div class="inv-n">${unlimited ? '∞' : left}</div><div><b>${unlimited ? 'Unlimited invites' : left === 1 ? 'invite left' : 'invites left'}</b><span>Sitio is invite-only. Each link works once, so send it to someone whose taste you trust.</span></div></div>
    ${nextBonus}
    ${left ? `<button class="big-btn primary-btn" style="width:100%;margin:14px 0 18px" data-act="newinvite">${ICON.share}Create an invite link</button>` : `<button class="big-btn sec-btn" style="width:100%;margin:14px 0 18px;opacity:.55" disabled>No invites left</button>`}
    ${d.invites.length ? `<div class="section-label" style="margin-bottom:8px">Your invites</div><div class="settings card">${d.invites.map(i => i.used_at
      ? `<div class="set-row"><span style="display:flex;flex-direction:column;gap:2px"><span>${esc(i.name || 'A friend')} joined</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${fmtDate(Date.parse(i.used_at))}</span></span><span style="color:var(--green)">${ICON.check}</span></div>`
      : `<button class="set-row" data-act="shareinvite" data-code="${esc(i.code)}"><span style="display:flex;flex-direction:column;gap:2px"><span>Waiting to be used</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">Created ${fmtDate(Date.parse(i.created_at))} · tap to send again</span></span><span class="val">${ICON.share}</span></button>`).join('')}</div>` : ''}
  </div>`;
}

/* ---------- render ---------- */
const root = document.getElementById('app');
const uiEl = document.createElement('div');
// Language: English by default; Spanish translates each screen as it's drawn (i18n.js)
window.SITIO_LANG = db.settings.lang === 'es' ? 'es' : 'en'; document.documentElement.lang = window.SITIO_LANG;
if (window.MutationObserver && window.SITIO_I18N) new MutationObserver(() => { if (window.SITIO_LANG === 'es') window.SITIO_I18N.apply(uiEl); }).observe(uiEl, { childList: true, subtree: true });
let lastMapKey = ''; const scrollMem = {};
const REDUCED_MOTION = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
let lastTabShown = null; const animStart = {};
function render() {
  window.SITIO_LANG = db.settings.lang === 'es' ? 'es' : 'en';
  document.body.classList.toggle('light', !db.settings.azDark); document.body.classList.toggle('az', true);
  // Map pins
  const onlyFriends = ui.friendsLayer && !ui.world && ui.tab === 'home';
  if (ui.focusF && !(ui.sheet === 'friendspot' && ui.fspot === ui.focusF && ui.tab === 'home')) ui.focusF = null;
  const list = (onlyFriends ? [] : (ui.world ? worldList() : cityPlaces()).filter(p => hasCoords(p) && matches(p, ui.filter))).concat(onlyFriends ? friendPins() : []);
  if (ui.focusF && !ui.world) { const f = ui.focusF, pid = 'f:' + f.owner + ':' + f.p.id; if (!list.some(x => x.id === pid)) list.push({ id: pid, name: f.p.name, lat: f.p.lat, lng: f.p.lng, cat: f.p.cat, cats: f.p.cats, status: 'friend', _friend: f }); }
  const key = JSON.stringify([ui.world ? 'w' : 'c', ui.friendsLayer ? (ui.friendLayerAt || 1) : 0, list.map(p => p.id + p.status + p.price + (p.fav ? 'f' : '') + coverOf(p) + (photoUrls[coverOf(p)] ? 1 : 0)), ui.selected, db.settings.hours, Math.floor(Date.now() / 60000)]);
  if (key !== lastMapKey) { mapApi.update(list, ui.selected); lastMapKey = key; }
  if (ui.fitFriend && onlyFriends && ui.friendLayerData && list.length) { ui.fitFriend = false; const cc = cityCentre(), near = cc ? list.filter(p => Math.abs(p.lat - cc.lat) < 0.5 && Math.abs(p.lng - cc.lng) < 0.6) : list; setTimeout(() => mapApi.fit(near.length ? near : list), 60); }
  mapApi.el.style.visibility = ui.tab === 'home' || ui.world ? 'visible' : 'hidden';

  const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.input;
  const selStart = focus ? document.activeElement.selectionStart : null;
  let h = '';
  if (gated()) {
    const gm = ui.guest && !ui.page && !ui.dialog;
    if (ui.page === 'auth') h += authPage(); else if (ui.page === 'privacy') h += privacyPage(); else if (ui.page === 'terms') h += termsPage(); else h += gm ? guestView() : gateView();
    if (ui.dialog && ['shared', 'sharedlist', 'recap', 'logout'].includes(ui.dialog.type)) h += dialogView();
    if (ui.flash) h += `<div class="banner glass">${esc(ui.flash)}</div>`;
    uiEl.innerHTML = h; mapApi.el.style.visibility = gm ? 'visible' : 'hidden';
    if (gm) { const gp = guestPlace(ui.guest); mapApi.update([gp], 'guest'); if (mapApi.google !== ui.guestCentred) { ui.guestCentred = mapApi.google; mapApi.focus(gp); } lastMapKey = ''; }
    if (focus) { const el = uiEl.querySelector(`[data-input="${focus}"]`); if (el) { el.focus(); try { el.setSelectionRange(selStart, selStart); } catch (e) { } } }
    return;
  }
  if (ui.world) { h += worldView(); if (ui.wSel) { const wp = worldList().find(x => x.id === ui.wSel); if (wp) h += '<div class="scrim" data-act="closeadmin" style="background:transparent"></div>' + roSheet(wp, { cur: wp._cur, who: wp._who }); else ui.wSel = null; } h += dialogView(); if (ui.toast) h += `<div class="toast" role="status"><span>${esc(ui.toast.text)}</span></div>`; if (ui.flash) h += `<div class="banner glass">${esc(ui.flash)}</div>`; uiEl.innerHTML = h; return; }
  const tag = (from, cls, k) => { h = h.slice(0, from) + h.slice(from).replace(new RegExp('<div class="' + cls + '(?=[\\s"])'), `<div data-sk="${esc(k)}" class="${cls}`); };
  const m0 = h.length;
  if (ui.tab === 'home' && !ui.pinMode) h += homeView();
  if (ui.tab === 'spots') h += spotsView();
  if (ui.tab === 'totry') h += tryView();
  if (ui.tab === 'friends') h += friendsTabView();
  tag(m0, 'page', 't:' + ui.tab + ':' + (ui.tab === 'spots' ? ui.spotsView || '' : ''));
  const m1 = h.length;
  if (ui.page === 'cities') h += citiesPage();
  if (ui.page === 'recaps') h += recapsPage();
  else if (ui.page === 'settings') h += settingsPage();
  else if (ui.page === 'profile') h += profilePage();
  else if (ui.page === 'auth') h += authPage();
  else if (ui.page === 'privacy') h += privacyPage();
  else if (ui.page === 'terms') h += termsPage();
  else if (ui.page === 'notifs') h += notifsPage();
  else if (ui.page === 'invites') h += invitesPage();
  else if (ui.page === 'levels') h += levelsPage();
  else if (ui.page === 'import') h += importPage();
  else if (ui.page === 'backup') h += backupPage();
  else if (ui.page === 'lang') h += langPage();
  else if (ui.page && ui.page.list) { const l = listOf(ui.page.list); if (l) h += listPage(l); else ui.page = null; }
  else if (ui.page && ui.page.group) { const g = groupOf(ui.page.group); if (g) h += groupPage(g); else ui.page = null; }
  else if (ui.page === 'admin') h += adminPage();
  else if (ui.page === 'adminhub') h += adminHubPage();
  else if (ui.page === 'adminact') h += adminActPage();
  else if (false) {
    const au = (ui.adminData || []).find(x => x.user_id === ui.page.adminUser), ap = au && au.data && (au.data.places || []).find(x => x.id === ui.page.place);
    const ac = au && au.data && (au.data.cities || []).find(x => x.id === ui.page.city);
    if (ap) h += spotPage(ap, { cur: (ac && ac.currency) || '€', who: (au.data.user && au.data.user.name) || au.email }); else ui.page = { adminUser: ui.page.adminUser, city: ui.page.city };
  }
  else if (ui.page && ui.page.adminUser) h += adminUserPage(ui.page.adminUser, ui.page.city);
  else if (ui.page && ui.page.spot) { const p = byId(ui.page.spot); if (p) h += spotPage(p); else ui.page = null; }
  tag(m1, 'page', 'p:' + JSON.stringify(ui.page || null));
  if (!ui.sheet && ui.page !== 'auth' && !(ui.page && ui.page.spot)) h += tabbar();
  const m2 = h.length;
  if (ui.sheet === 'friendspot' && ui.fspot && !ui.fprof) h += (ui.tab === 'home' && !ui.page ? '' : '<div class="scrim" data-act="closesheet"></div>') + friendSheet(ui.fspot);
  if (ui.sheet === 'spot' && ui.selected && byId(ui.selected)) h += (ui.tab === 'home' ? '' : '<div class="scrim" data-act="closesheet"></div>') + spotSheet(byId(ui.selected));
  if (ui.adminSheet && ui.page && ui.page.adminUser && ui.page.city) {
    const au = (ui.adminData || []).find(x => x.user_id === ui.page.adminUser), ap = au && au.data && (au.data.places || []).find(x => x.id === ui.adminSheet);
    const ac = au && au.data && (au.data.cities || []).find(x => x.id === ui.page.city);
    if (ap) h += '<div class="scrim" data-act="closeadmin"></div>' + roSheet(ap, { cur: (ac && ac.currency) || '€', who: (au.data.user && au.data.user.name) || au.email }); else ui.adminSheet = null;
  }
  if (ui.sheet === 'add' && ui.add && ui.pinMode) h += `<div class="pin-mode"><div class="pm-top glass">Move the map to put the pin exactly on the spot</div><div class="pm-pin" aria-hidden="true"><div class="pm-head">${ICON.pin}</div><div class="pm-dot"></div></div><div class="pm-bar"><button class="big-btn sec-btn glass" data-act="pincancel">Cancel</button><button class="big-btn primary-btn" data-act="pinok">Use this spot</button></div><button class="locate round glass pm-loc" data-act="locate" aria-label="Go to my location" style="color:var(--blue)">${ICON.nav}</button></div>`;
  else if (ui.sheet === 'add' && ui.add) h += '<div class="scrim" data-act="closesheet"></div>' + addSheet();
  tag(m2, 'sheet', 's:' + (ui.sheet || '') + ':' + (ui.selected || ''));
  if (ui.fprof && ui.sheet === 'friendspot' && ui.fspot) h += '<div class="scrim" data-act="closeall"></div>' + friendSheet(ui.fspot);
  else if (ui.fprof) h += '<div class="scrim" data-act="closefprof"></div>' + friendPage(ui.fprof);
  // One-time note about Google Maps storage, shown on first open
  let mapsNoted = true; try { mapsNoted = !!localStorage.getItem('sitio.mapsNote'); } catch (e) { }
  if (ui.memsBanner && !ui.install && ui.tour == null) h += `<div class="maps-note mems-note" role="note" data-act="memsbannerx"><span>📸 Your memories can be seen by your friends, at spots they can already see. You can turn this off any time in Settings.</span></div>`;
  else if (!mapsNoted && !ui.install && ui.tour == null && !ui.dialog && !ui.page && !ui.toast) h += `<div class="maps-note" role="note"><span>Sitio uses Google Maps to show places. Google may store a small amount of data on your device.</span><span class="mn-btns"><button class="link-btn" data-act="mapsmore">Learn more</button><button class="mn-ok" data-act="mapsok">OK</button></span></div>`;
  if (ui.toast) h += `<div class="toast" role="status"><span>${ui.toast.ok ? `<span style="color:var(--green);display:flex">${ICON.check}</span>` : ''}${esc(ui.toast.text)}</span>${ui.toast.undo ? '<button data-act="undo">Undo</button>' : ''}</div>`;
  h += dialogView();
  if (ui.install) h += installView();
  if (ui.flash) h += `<div class="banner glass">${esc(ui.flash)}</div>`;
  if (ui.tour != null && !ui.install) h += tourView();
  uiEl.querySelectorAll('[data-sk]').forEach(e => { scrollMem[e.dataset.sk] = e.scrollTop; });
  const oldMenu = uiEl.querySelector('.menu'), menuTop = oldMenu ? oldMenu.scrollTop : 0;
  // Smooth transitions: overlays that stay open don't replay their entrance; ones that close animate out
  const ANIM = ['.sheet', '.dialog', '.action-sheet', '.menu', '.scrim', '.dialog-scrim', '.toast'];
  const before = {}; ANIM.forEach(s => { const e = uiEl.querySelector(':scope > ' + s); if (e && !e.classList.contains('leaving')) before[s] = e; });
  const oldPage = uiEl.querySelector(':scope > [data-sk^="p:"]'), oldPageKey = oldPage ? oldPage.dataset.sk : '';
  uiEl.innerHTML = h;
  ANIM.forEach(s => { const o = before[s], n = uiEl.querySelector(':scope > ' + s);
    // If it's still sliding in when the content updates (e.g. a profile finishing loading), carry on from the same point instead of jumping
    if (o && n) { const t0 = animStart[s] || 0, el = performance.now() - t0; if (el < 320 && !REDUCED_MOTION) n.style.animationDelay = (-el) + 'ms'; else n.style.animation = 'none'; }
    else if (!o && n) animStart[s] = performance.now();
    if (o && !n && !REDUCED_MOTION) { o.classList.add('leaving'); o.style.pointerEvents = 'none'; uiEl.appendChild(o); setTimeout(() => o.remove(), 260); } });
  const newPage = uiEl.querySelector(':scope > [data-sk^="p:"]'), newPageKey = newPage ? newPage.dataset.sk : '';
  if (newPage && newPageKey !== 'p:null' && newPageKey !== oldPageKey && !REDUCED_MOTION) newPage.classList.add('page-in');
  else if (oldPage && oldPageKey !== 'p:null' && (!newPage || newPageKey === 'p:null') && !REDUCED_MOTION) { if (oldPage.style.transform) { oldPage.style.transition = 'transform .2s ease-out'; requestAnimationFrame(() => { oldPage.style.transform = 'translateX(100%)'; }); } else oldPage.classList.add('page-out'); oldPage.style.pointerEvents = 'none'; uiEl.appendChild(oldPage); setTimeout(() => oldPage.remove(), 240); }
  // Switching tabs (or Search jumping to Spots) eases the new screen in instead of jumping
  if (lastTabShown && lastTabShown !== ui.tab && !REDUCED_MOTION) { (ui.tab === 'home' ? uiEl.querySelectorAll(':scope > .top, :scope > .map-bottom') : uiEl.querySelectorAll(':scope > .page[data-sk^="t:"]')).forEach(e => e.classList.add('tab-in')); if (ui.tab === 'home') mapApi.el.classList.add('tab-in'); setTimeout(() => mapApi.el.classList.remove('tab-in'), 400); }
  lastTabShown = ui.tab;
  const newMenu = uiEl.querySelector('.menu'); if (oldMenu && newMenu) { newMenu.style.animation = 'none'; newMenu.scrollTop = menuTop; } // a menu that stays open doesn't flash or jump
  const live = new Set(); uiEl.querySelectorAll('[data-sk]').forEach(e => { live.add(e.dataset.sk); const y = scrollMem[e.dataset.sk]; if (y) e.scrollTop = y; });
  Object.keys(scrollMem).forEach(k => { if (!k.startsWith('t:') && !live.has(k)) delete scrollMem[k]; });
  if (ui.tour != null) placeTour();
  const rs = uiEl.querySelector('.rc-strip');
  if (rs) { let rt = null; rs.addEventListener('scroll', () => { clearTimeout(rt); rt = setTimeout(() => { const i = Math.round(rs.scrollLeft / rs.clientWidth); uiEl.querySelectorAll('.rc-dots i').forEach((d, k) => d.classList.toggle('on', k === i)); }, 60); }); }
  const dp = uiEl.querySelector('.dp-strip');
  if (dp) {
    dp.scrollLeft = (+dp.dataset.start || 0) * dp.clientWidth;
    let t = null; dp.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => {
      const i = Math.round(dp.scrollLeft / dp.clientWidth), sl = dp.children[i]; if (!sl || !ui.dialog || ui.dialog.type !== 'dayphotos') return; ui.dialog.k = i;
      const set = (c, v) => { const e = uiEl.querySelector(c); if (e) e.textContent = v; }; set('.dp-name', sl.dataset.name); set('.dp-sub', sl.dataset.sub); set('.dp-w', sl.dataset.w);
      uiEl.querySelectorAll('.mv-count i').forEach((d, k) => d.classList.toggle('on', k === i)); }, 80); });
  }
  const mv = uiEl.querySelector('.mv-strip:not(.dp-strip)');
  if (mv) {
    mv.scrollLeft = (+mv.dataset.start || 0) * mv.clientWidth;
    let t = null; mv.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => {
      const i = Math.round(mv.scrollLeft / mv.clientWidth), sl = mv.children[i]; if (!sl || !ui.dialog || ui.dialog.type !== 'memory') return;
      ui.dialog.m = sl.dataset.m; const w = uiEl.querySelector('.mw-t'); if (w) w.textContent = sl.dataset.when; const tw = uiEl.querySelector('.mw-people-wrap'); if (tw && tw.children.length) tw.innerHTML = mwPeople({ with: (sl.dataset.with || '').split(',').filter(Boolean) });
      const tb = uiEl.querySelector('.mv-thumb'), q = byId(ui.dialog.id); if (tb && q) { const on = coverOf(q) === sl.dataset.m; tb.classList.toggle('on', on); tb.innerHTML = on ? ICON.check + 'Thumbnail' : 'Set as thumbnail'; }
      uiEl.querySelectorAll('.mv-count i').forEach((d, k) => d.classList.toggle('on', k === i)); }, 80); });
  }
  if (focus) { const el = uiEl.querySelector(`[data-input="${focus}"]`); if (el) { el.focus(); try { el.setSelectionRange(selStart, selStart); } catch (e) { } } }
}
/* swipe down to close the memory viewer (delegated, survives re-renders) */
(function () {
  let sx = 0, sy = 0, dy = 0, axis = null, on = false;
  const view = () => document.querySelector('.mem-view[data-swipedown]:not(.leaving)');
  const set = (y, anim) => { const v = view(); if (!v) return; const sc = v.previousElementSibling; v.style.transition = sc.style.transition = anim ? 'transform .22s ease, opacity .22s ease' : 'none'; v.style.setProperty('--dy', y + 'px'); sc.style.opacity = String(Math.max(0.2, 1 - y / 400)); };
  document.addEventListener('touchstart', e => { on = !!(e.target.closest && e.target.closest('.mem-view[data-swipedown]')); if (!on) return; const p = e.touches[0]; sx = p.clientX; sy = p.clientY; dy = 0; axis = null; }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!on) return; const p = e.touches[0], ddx = p.clientX - sx, ddy = p.clientY - sy;
    if (!axis && Math.abs(ddx) + Math.abs(ddy) > 8) axis = Math.abs(ddy) > Math.abs(ddx) ? 'y' : 'x';
    if (axis !== 'y') return; e.preventDefault(); dy = Math.max(0, ddy); set(dy, false);
  }, { passive: false });
  document.addEventListener('touchend', () => {
    if (!on || axis !== 'y') { on = false; return; } on = false;
    if (dy > 90) { const v = view(); set(window.innerHeight, true); if (v) { v.style.opacity = '0'; v.previousElementSibling.style.opacity = '0'; } setTimeout(() => { if (ui.dialog && (ui.dialog.type === 'memory' || ui.dialog.type === 'dayphotos')) { ui.dialog = ui.dialog.back || null; render(); } }, 200); }
    else set(0, true);
  });
})();
function flash(text, ms = 3500) { ui.flash = text; render(); clearTimeout(flash.t); flash.t = setTimeout(() => { ui.flash = null; render(); }, ms); }
function toast(text, undo, ok = true) { ui.toast = { text, undo, ok }; render(); clearTimeout(toast.t); toast.t = setTimeout(() => { ui.toast = null; render(); }, 5000); }

/* ---------- actions ---------- */
function newAdd() { return { name: '', area: '', cat: 'restaurant', cats: ['restaurant'], cuisine: '', note: '', photos: [], lat: null, lng: null, googleId: null }; }
function placeFromAdd(status, price) {
  const a = ui.add;
  const jitter = () => (Math.random() - 0.5) * 0.0006;
  return { _importKey: a.importKey, id: uid(), cityId: db.currentCityId, name: a.name.trim(), area: a.area.trim(), cat: catsOf(a)[0], cats: catsOf(a), cuisine: a.cuisine || '', status, price: status === 'spot' ? price : 0, note: a.note.trim(), photos: [], memories: a.photos.map(id => ({ id, at: Date.now() })), lat: a.lat != null ? a.lat : me.lat + jitter(), lng: a.lng != null ? a.lng : me.lng + jitter(), googleId: a.googleId, hours: null, hoursSrc: null, addedAt: Date.now(), coordsAt: Date.now() };
}
function afterSave(p) { if (p._importKey) { setImportQ(importQ().filter(x => x.key !== p._importKey)); delete p._importKey; } checkLevel(); if (!p.hours) fetchOsmHours(p); setTimeout(() => maybeNudge('saved'), 2600); }
// Ask people without an account to make one, so their list isn't stuck on one phone
// Quick first-time tour: a few spotlights on Home, skippable, shown once
const TOUR = [
  { sel: null, title: 'You’re in 🎉', text: 'Your account is set up. Want a 20-second tour of how Sitio works?', next: 'Show me' },
  { sel: '.top-right [data-act="add"]', title: 'Add a place', text: 'Search any restaurant, bar or café, or drop a pin for a hidden spot. Save it to Spots, or to To try for later.' },
  { sel: '.filter-wrap .filter-pill', title: 'Filter your map', text: 'Show just bars, cafés, a cuisine, your To try places or one of your lists.' },
  { sel: '.sheet .ms-wrap', open: 'spot', title: 'Keep memories 📸', text: 'Every spot has a memories row. Add a photo of you there, with the date, and build a diary of everywhere you’ve been and who with.' },
  { sel: '.tabbar [data-tab="spots"]', title: 'Your Spots', text: 'Everything you vouch for, nearest first. Star favourites and group places into lists.' },
  { sel: '.tabbar [data-tab="totry"]', title: 'To try', text: 'Places you want to check out. Been? Save it to Spots and add a photo memory.' },
  { sel: '.tabbar [data-tab="friends"]', title: 'You and your friends', text: 'Your profile, level and settings live here, with the people whose taste you trust. Every spot you add levels you up.', next: 'Let’s go' }
];
const tourForced = /[?&]tour=1/.test(location.search);
function startTour() { if (ui.install || ui.tour != null) return; ui.tour = 0; ui.tab = 'home'; ui.sheet = null; ui.selected = null; ui.page = null; ui.menu = null; ui.dialog = null; render(); }
function endTour() { ui.tour = null; ui.sheet = null; ui.selected = null; db.tourDone = true; markOnce('tour'); try { localStorage.setItem('sitio.tourSeen', '1'); } catch (e) { } render(); }
// New members get the tour once on each phone they set up (Safari and the home-screen app are separate),
// as soon as nothing else is in the way. Accounts older than two weeks never see it automatically.
function maybeFirstTour(tries = 0) {
  try { if (localStorage.getItem('sitio.tourSeen')) return; } catch (e) { return; }
  if (!auth || !auth.user) return;
  if (!popReady()) { if (tries < 120) setTimeout(() => maybeFirstTour(tries + 1), 700); return; }
  if (seenOnce('tour')) { try { localStorage.setItem('sitio.tourSeen', '1'); } catch (e) { } return; }
  if (IS_IOS && !STANDALONE) return; // on iPhone, the tour waits for the home-screen app
  const made = Date.parse(auth.user.created_at || ''); if (!made || Date.now() - made > 14 * 864e5) return;
  if (gated() || memberState === null || ui.install || ui.dialog || ui.page || ui.sheet || ui.tour != null) { if (tries < 120) setTimeout(() => maybeFirstTour(tries + 1), 700); return; }
  startTour();
}
function tourSetup() {
  const s = TOUR[ui.tour];
  if (s && s.open === 'spot') { const sp = cityPlaces().find(p => p.status === 'spot') || db.places.find(p => p.status === 'spot'); if (sp) { ui.selected = sp.id; ui.sheet = 'spot'; } }
  else { ui.sheet = null; ui.selected = null; }
}
function tourView() {
  const s = TOUR[ui.tour]; const last = ui.tour === TOUR.length - 1;
  return `<div class="tour" role="dialog" aria-label="Quick tour"><div class="tour-spot ${s.sel ? '' : 'none'}"></div>
    <div class="tour-tip"><div class="tour-dots">${TOUR.map((_, k) => `<i class="${k === ui.tour ? 'on' : ''}"></i>`).join('')}</div>
      <b>${s.title}</b><p>${s.text}</p>
      <div class="tour-btns">${last ? '' : `<button class="link-btn" data-act="tourskip">${ui.tour === 0 ? 'No thanks' : 'Skip'}</button>`}<button class="big-btn primary-btn" data-act="tournext">${s.next || 'Next'}</button></div></div></div>`;
}
function placeTour() {
  const tour = uiEl.querySelector('.tour'); if (!tour) return; const s = TOUR[ui.tour];
  const spot = tour.querySelector('.tour-spot'), tip = tour.querySelector('.tour-tip');
  const el = s.sel && uiEl.querySelector(s.sel);
  if (!el) { spot.classList.add('none'); tip.style.top = '50%'; tip.style.transform = 'translateY(-50%)'; return; }
  const r = el.getBoundingClientRect(), rootR = root.getBoundingClientRect(), pad = 6;
  Object.assign(spot.style, { left: (r.left - rootR.left - pad) + 'px', top: (r.top - rootR.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px', borderRadius: Math.min(r.height / 2 + pad, 28) + 'px' });
  const below = r.top + r.height / 2 < rootR.height / 2;
  tip.style.transform = 'none';
  if (below) { tip.style.top = (r.bottom - rootR.top + 18) + 'px'; tip.style.bottom = 'auto'; } else { tip.style.bottom = (rootR.bottom - r.top + 18) + 'px'; tip.style.top = 'auto'; }
}
function maybeNudge(reason) { return; // retired: Sitio is invite-only, so everyone using it already has an account
  if (ui.tour != null) return;
  if (!cloudOn() || auth || ui.install || ui.dialog || ui.sheet === 'add' || ui.page === 'auth') return;
  let last = 0; try { last = +localStorage.getItem('sitio.nudgeAt') || 0; } catch (e) { }
  const own = db.places.filter(p => !p.sample).length;
  const gap = reason === 'saved' ? 864e5 : 0;
  if (reason === 'saved' && !own) return;
  if (Date.now() - last < gap) return;
  try { localStorage.setItem('sitio.nudgeAt', String(Date.now())); } catch (e) { }
  ui.dialog = { type: 'nudge', own }; render();
}

function openPrice(place, opts = {}) {
  const d = Object.assign({ type: 'price', place, value: opts.value || place.price || 0 }, opts);
  const cs = place.cat ? catsOf(place) : opts.mode === 'new' && ui.add ? catsOf(ui.add) : opts.mode === 'copy' ? catsOf(opts.src) : opts.mode === 'shared' ? (opts.data.cs || [opts.data.c]) : [];
  d.allowFree = cs.includes('chill'); d.free = d.allowFree && opts.edit && !place.price;
  ui.dialog = d; render();
}
function confirmPrice() {
  const d = ui.dialog; if (d.free) d.value = 0; else if (!d.value) return;
  if (d.edit) { d.place.price = d.value; save(); ui.dialog = null; render(); return; }
  if (d.mode === 'new') {
    const p = placeFromAdd('spot', d.value); db.places.push(p); save();
    ui.dialog = null; ui.sheet = null; ui.add = null; ui.selected = null; ui.tab = 'home';
    toast(p.name + ' saved to Spots', () => { db.places = db.places.filter(x => x.id !== p.id); save(); });
    afterSave(p);
  } else if (d.mode === 'totry') {
    const p = d.place; p.status = 'spot'; p.price = d.value; save();
    ui.dialog = null; if (ui.sheet === 'spot') ui.sheet = null; ui.selected = null;
    toast(p.name + ' saved to Spots', () => { p.status = 'totry'; p.price = 0; save(); }); checkLevel();
  } else if (d.mode === 'copy') {
    const p = copyPlace(d.src, d.srcCity, 'spot', d.value); ui.dialog = null;
    toast(p.name + ' added to your Spots', () => { db.places = db.places.filter(x => x.id !== p.id); save(); }); afterSave(p);
  } else if (d.mode === 'shared') {
    const p = sharedToPlace(d.data, 'spot', d.value); db.places.push(p); save(); ui.dialog = null;
    toast(p.name + ' saved to Spots', () => { db.places = db.places.filter(x => x.id !== p.id); save(); }); afterSave(p);
  }
  render();
}
// Admin: copy someone's place into my own lists, in the matching city (created if I don't have it)
function copyPlace(src, srcCity, status, price) {
  let c = db.cities.find(x => srcCity && x.name.toLowerCase() === (srcCity.name || '').toLowerCase());
  if (!c && srcCity) { c = Object.assign({}, srcCity, { id: db.cities.some(x => x.id === srcCity.id) ? 'c-' + uid() : srcCity.id }); db.cities.push(c); }
  const p = { id: uid(), cityId: c ? c.id : db.currentCityId, name: src.name, area: src.area || '', cat: src.cat, cats: catsOf(src), cuisine: src.cuisine || '', status, price: status === 'spot' ? price : 0, note: '', photos: [], lat: src.lat, lng: src.lng, googleId: src.googleId || null, hours: src.hours || null, hoursSrc: src.hoursSrc || null, addedAt: Date.now() };
  db.places.push(p); save(); return p;
}
function delPlace(p) { db.places = db.places.filter(x => x.id !== p.id); (p.photos || []).forEach(id => idb.del(id).catch(() => {})); (p.memories || []).forEach(m => { idb.del(m.id).catch(() => {}); if (m.cloud) deleteCloudMemory(m.id); }); save(); if (ui.selected === p.id) { ui.selected = null; ui.sheet = null; } if (ui.page && ui.page.spot === p.id) ui.page = null; ui.dialog = null; render(); }

// Send a spot to friends in Sitio: it lands at the top of their To try, "via" you. 3 a day per friend (server-side)
const sendLeft = (d, id) => { const T = d.today || {}; if (!T.counts || T.cap == null) return Infinity; return Math.max(0, T.cap - (T.counts[id] || 0)); };
async function sendSpot() {
  const d = ui.dialog; if (!d || d.type !== 'sendspot' || !d.sel.length || d.busy) return;
  const p = db.places.find(x => x.id === d.pid); if (!p) return; const c = cityOf(p);
  d.busy = true; render();
  const place = { name: p.name, cat: p.cat, cats: catsOf(p), cuisine: p.cuisine || '', area: p.area || '', lat: p.lat, lng: p.lng, googleId: p.googleId || null, city: c ? { name: c.name, lat: c.lat, lng: c.lng, cc: c.cc, currency: c.currency } : null };
  try {
    const r = await sbFetch('/rest/v1/rpc/sitio_send_spot', { method: 'POST', body: JSON.stringify({ to_ids: d.sel, place }) }, true) || {};
    const nm = id => fname(((ui.friends.friends || []).find(f => f.id === id) || {}).name || 'them');
    const sent = d.sel.filter(id => r[id] === 'sent').map(nm), limited = d.sel.filter(id => r[id] === 'limit').map(nm);
    ui.dialog = null;
    if (limited.length) flash(`You can’t send more spots to ${limited.join(' or ')} until tomorrow.`);
    if (sent.length) toast(`Sent to ${sent.join(', ')}. It’s at the top of their To try`, null);
    if (!sent.length && !limited.length) flash('Couldn’t send that. You can only send spots to friends.');
  } catch (e) { d.busy = false; flash(e.status === 404 ? 'Sending in Sitio isn’t switched on yet.' : friendly(e)); }
  render();
}
let takingShares = false;
async function takeShares() {
  if (!auth || memberState !== true || !cloudOn() || takingShares) return; takingShares = true;
  try {
    const got = await sbFetch('/rest/v1/rpc/sitio_take_shares', { method: 'POST', body: '{}' }, true) || [];
    const names = [];
    got.forEach(s => {
      const src = s.place || {}; if (!src.name) return;
      const dup = db.places.find(x => (src.googleId && x.googleId === src.googleId) || x.name.toLowerCase() === src.name.toLowerCase()); if (dup) return;
      const np = copyPlace(src, src.city || null, 'totry', 0); np.via = { id: s.from, name: fname(s.fromName) }; np.sentNew = s.at || Date.now(); np.addedAt = s.at || Date.now(); np.coordsAt = 0;
      names.push(fname(s.fromName) + ' sent you ' + src.name);
    });
    if (names.length) { save(); lastMapKey = ''; render(); toast(names.length === 1 ? names[0] + ' · in To try' : names.length + ' spots from friends · in To try', null); }
  } catch (e) { } finally { takingShares = false; }
}
function shareLink(p) {
  const data = { n: p.name, c: p.cat, cs: catsOf(p), q: p.cuisine || '', a: p.area || '', la: +(p.lat || 0).toFixed(5), ln: +(p.lng || 0).toFixed(5), p: p.status === 'spot' ? p.price : 0, o: p.note || '', g: p.googleId || '', f: db.user.name || '', cu: cur() };
  const b = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + '#share=' + b;
}
async function share(p, other) {
  if (!other && auth && memberState === true && cloudOn()) {
    {
      ui.dialog = { type: 'sendspot', pid: p.id, sel: [], today: null }; render(); if (!ui.friends) loadFriends();
      sbFetch('/rest/v1/rpc/sitio_share_today', { method: 'POST', body: '{}' }, true).then(r => { if (ui.dialog && ui.dialog.type === 'sendspot') { ui.dialog.today = r || {}; render(); } }).catch(() => { if (ui.dialog && ui.dialog.type === 'sendspot') { ui.dialog.today = {}; render(); } });
      return;
    }
  }
  const url = shareLink(p); const text = `${p.name} · ${[catNames(p), p.area].filter(Boolean).join(', ')}${p.note ? ' — "' + p.note + '"' : ''}`;
  try { if (navigator.share) { await navigator.share({ title: p.name, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + '\n' + url); toast('Link copied', null); } catch (e) { flash('Couldn’t open sharing here.'); }
}
const b64enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64dec = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
// Import from Google Maps (Google Takeout files). Each place opens the normal Add sheet, pre-filled
function importQ() { try { return JSON.parse(localStorage.getItem('sitio.importQ') || '[]'); } catch (e) { return []; } }
function setImportQ(q) { try { localStorage.setItem('sitio.importQ', JSON.stringify(q)); } catch (e) { } }
function parseCsv(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += ch; }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
function coordsFromUrl(u) { const m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u || '') || /[?&/](?:q|query|search\/)=?(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(u || '') || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(u || ''); return m ? { lat: +m[1], lng: +m[2] } : null; }
async function importFiles(files) {
  const items = [];
  for (const file of files) {
    const txt = await file.text(); const listName = file.name.replace(/\.(csv|json)$/i, '').replace(/_/g, ' ');
    if (/\.json$/i.test(file.name) || /^\s*\{/.test(txt)) {
      try { const j = JSON.parse(txt); (j.features || []).forEach(ft => { const pr = ft.properties || {}; const c = ft.geometry && ft.geometry.coordinates; const name = pr.Title || (pr.location && pr.location.name) || pr.name || (pr.Location && pr.Location['Business Name']); if (!name) return;
        items.push({ name: String(name).slice(0, 80), note: '', lat: c && +c[1], lng: c && +c[0], list: listName }); }); } catch (e) { }
    } else {
      const rows = parseCsv(txt); if (!rows.length) continue; const head = rows[0].map(h => h.trim().toLowerCase()); const ti = head.indexOf('title'), ni = head.indexOf('note'), ui_ = head.indexOf('url');
      rows.slice(ti >= 0 ? 1 : 0).forEach(r => { const name = (r[ti >= 0 ? ti : 0] || '').trim(); if (!name) return; const c = coordsFromUrl(r[ui_]); items.push({ name: name.slice(0, 80), note: (r[ni] || '').trim().slice(0, 500), lat: c && c.lat, lng: c && c.lng, list: listName }); });
    }
  }
  const have = n => db.places.some(p => p.name.toLowerCase() === n.toLowerCase());
  const q = importQ(); let skipped = 0, added = 0;
  items.forEach(it => { if (have(it.name) || q.some(x => x.name.toLowerCase() === it.name.toLowerCase())) { skipped++; return; } q.push(Object.assign({ key: 'i-' + uid() }, it)); added++; });
  setImportQ(q); ui.importMsg = added ? `Found ${added} ${added === 1 ? 'place' : 'places'} to add${skipped ? ` · ${skipped} already in Sitio, skipped` : ''}.` : (items.length ? 'Everything in those files is already in Sitio.' : 'No places found in that file. Pick the CSV files from the Saved folder.');
  render();
}
function langPage() {
  const opt = (v, label) => `<button class="set-row" data-act="setlang" data-v="${v}" style="min-height:58px"><span style="font-weight:700">${label}</span>${(db.settings.lang === 'es' ? 'es' : 'en') === v ? `<span class="val" style="color:var(--green)">${ICON.check}</span>` : ''}</button>`;
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800" data-noi18n>Language / Idioma</span></div>
    <div class="settings card" data-noi18n>${opt('en', 'English')}${opt('es', 'Español')}</div>
  </div>`;
}
function backupPage() {
  const row = (label, sub, act) => `<button class="set-row" data-act="${act}"><span style="display:flex;flex-direction:column;gap:2px;text-align:left"><span>${label}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${sub}</span></span><span class="val">${ICON.chevRight}</span></button>`;
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Backup & import</span></div>
    <div class="section-label" style="margin-bottom:8px">Backup</div>
    <div class="settings card">
      ${row('Back up my spots', 'Save a file with your places, lists and notes', 'backup')}
      <label class="set-row" style="cursor:pointer"><span style="display:flex;flex-direction:column;gap:2px"><span>Restore from backup</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">Open a Sitio backup file</span></span><span class="val">${ICON.chevRight}</span><input type="file" accept="application/json,.json" hidden data-restore="1"></label>
    </div>
    <div class="section-label" style="margin:18px 0 8px">Import</div>
    <div class="settings card">
      ${row('Import from Google Maps', importQ().length ? importQ().length + ' places waiting to add' : 'Bring in your saved Google Maps lists', 'openimport')}
    </div>
    <p class="page-sub" style="font-size:12px;margin-top:14px;line-height:1.5">${auth ? 'Your spots are already saved to your account. A backup file is an extra copy you keep yourself.' : 'Without an account your spots live only on this phone, so back them up now and then.'} Memory photos aren’t included in the file.</p>
  </div>`;
}
function importPage() {
  const q = importQ(); const lists = [...new Set(q.map(x => x.list))];
  return `<div class="page" style="z-index:15">
    <div class="page-head" style="justify-content:flex-start"><button class="round sec-btn" style="width:44px;height:44px;flex:none" data-act="closepage" aria-label="Back">${ICON.back}</button><span style="font-size:22px;font-weight:800">Import from Google Maps</span></div>
    ${q.length ? '' : `<div class="card note" style="margin-top:0;line-height:1.55"><b>1.</b> Go to <b>takeout.google.com</b> and tap <b>Deselect all</b><br><b>2.</b> Tick <b>Saved</b> (your Google Maps lists). Optional: <b>Maps (your places)</b> for starred places<br><b>3.</b> Create the export and download the zip from Google’s email<br><b>4.</b> Open the zip (in Files, tap it to unzip), then choose the files below</div>`}
    <label class="big-btn primary-btn" style="width:100%;margin:12px 0;cursor:pointer">${ICON.plus}Choose Google Maps files<input type="file" accept=".csv,.json,text/csv,application/json" multiple hidden data-import="1"></label>
    ${ui.importMsg ? `<p class="page-sub" style="margin:0 0 10px">${esc(ui.importMsg)}</p>` : ''}
    ${q.length ? `<div class="section-label" style="margin:6px 0 4px">${q.length} to go</div><p class="page-sub" style="font-size:12px;margin:0 0 10px">Tap Add: the place opens in the usual Add screen so you can pick the right match and set its category. Imported places are never added automatically.</p>
      ${lists.map(ln => `<div class="section-label" style="margin:12px 0 6px">${esc(ln)}</div><div class="settings card">${q.filter(x => x.list === ln).map(x => `<div class="set-row" style="min-height:54px"><span style="display:flex;flex-direction:column;gap:1px;min-width:0"><span style="font-weight:800;overflow:hidden;text-overflow:ellipsis">${esc(x.name)}</span>${x.note ? `<span style="font-size:11px;font-weight:600;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.note)}</span>` : ''}</span><span style="display:flex;gap:6px;flex:none"><button class="pill primary-btn" style="height:36px;padding:0 14px" data-act="importadd" data-id="${esc(x.key)}">Add</button><button class="round sec-btn" style="width:36px;height:36px" data-act="importskip" data-id="${esc(x.key)}" aria-label="Skip">${ICON.close}</button></span></div>`).join('')}</div>`).join('')}
      <button class="link-btn" style="margin:14px auto 0;color:var(--text-2)" data-act="importclear">Clear the rest</button>` : ''}
  </div>`;
}
function listLink(l) {
  const ps = l.ids.map(byId).filter(Boolean).slice(0, 40);
  const data = { n: l.name, e: l.emoji, f: db.user.name || '', p: ps.map(p => { const c = db.cities.find(x => x.id === p.cityId) || {}; return { n: p.name, c: p.cat, cs: catsOf(p), q: p.cuisine || '', a: p.area || '', la: +(p.lat || 0).toFixed(5), ln: +(p.lng || 0).toFixed(5), o: p.note || '', g: p.googleId || '', ci: { n: c.name || '', cc: c.cc || '', cu: c.currency || '€', la: c.lat != null ? +c.lat.toFixed(3) : null, ln: c.lng != null ? +c.lng.toFixed(3) : null } }; }) };
  return location.origin + location.pathname + '#list=' + b64enc(data);
}
function listData(l) {
  const ps = l.ids.map(byId).filter(Boolean).slice(0, 60);
  return { n: l.name, e: l.emoji, f: db.user.name || '', p: ps.map(p => { const c = db.cities.find(x => x.id === p.cityId) || {}; return { n: p.name, c: p.cat, cs: catsOf(p), q: p.cuisine || '', a: p.area || '', la: +(p.lat || 0).toFixed(5), ln: +(p.lng || 0).toFixed(5), o: p.note || '', g: p.googleId || '', ci: { n: c.name || '', cc: c.cc || '', cu: c.currency || '€', la: c.lat != null ? +c.lat.toFixed(3) : null, ln: c.lng != null ? +c.lng.toFixed(3) : null } }; }) };
}
async function shortListLink(l) {
  if (!auth || !cloudOn()) return null;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');
  await sbFetch('/rest/v1/sitio_shares', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id, owner: auth.user.id, data: listData(l) }) }, true);
  return location.origin + location.pathname + '#l=' + id;
}
async function shareList(l) {
  if (!auth) { flash('Log in to share lists. Your account keeps the link working.'); return; }
  let short; try { short = await shortListLink(l); } catch (e) { flash('Couldn’t create the link: ' + friendly(e)); return; }
  const url = short, n = l.ids.filter(id => byId(id)).length, text = `${esc(l.emoji)} ${l.name} · ${n} ${n === 1 ? 'place' : 'places'} on Sitio`;
  try { if (navigator.share) { await navigator.share({ title: l.name, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + '\n' + url); toast('List link copied', null); } catch (e) { flash(url); }
}
// One-off: send a recap (with 14-day photo links) to friends as a short link
async function sendRecap(d, demoId) {
  if (!auth) { flash('Log in to share recaps. Your account keeps the photos online.'); return; }
  const ms = recapItems(d.per, d.loc).filter(x => x.m.cloud);
  if (!ms.length) { flash('These photos aren’t online yet. Try again in a minute.'); return; }
  toast('Making the link…', null);
  try {
    await ensureFresh();
    const items = [];
    for (const x of ms.slice(0, 40)) {
      const r = await fetch(SBURL + '/storage/v1/object/sign/' + memPath(x.m.id), { method: 'POST', headers: { apikey: SBKEY, Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 14 * 86400 }) });
      const j = r.ok ? await r.json() : null; if (!j || !j.signedURL) continue;
      items.push({ u: SBURL + '/storage/v1' + j.signedURL, n: x.p.name, w: [x.p.area, cityOf(x.p) && cityOf(x.p).name].filter(Boolean).join(', '), at: x.m.at });
    }
    if (!items.length) { flash('Couldn’t prepare the photos.'); return; }
    const id = demoId || Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');
    await sbFetch('/rest/v1/sitio_shares', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id, owner: auth.user.id, data: { t: 'recap', y: d.per.y, k: d.per.k, f: db.user.name || '', o: auth.user.id, items } }) }, true);
    if (demoId) { toast('Done. Everyone else sees it next time they open Sitio', null); return; }
    const url = location.origin + location.pathname + '#r=' + id, text = 'My ' + (d.per.year ? d.per.y : d.per.label) + ' on Sitio ✨';
    try { if (navigator.share) { await navigator.share({ title: 'Sitio recap', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text + '\n' + url); toast('Recap link copied', null); } catch (e) { flash(url); }
  } catch (e) { flash('Couldn’t create the link: ' + friendly(e)); }
}
// One-off demo: the admin's recap pops up once for everyone else the next time they open Sitio
const DEMO_RECAP = 'demoND2026', DEMO_CUTOFF = Date.parse('2026-11-04T00:15:00Z');
function checkDemoRecap(tries = 0) {
  if (!cloudOn() || Date.now() > DEMO_CUTOFF + 14 * 864e5) return;
  if (!auth) { if (tries < 40) setTimeout(() => checkDemoRecap(tries + 1), 500); return; }
  try { if (localStorage.getItem('sitio.seen.' + DEMO_RECAP)) return; } catch (e) { }
  if (ui.dialog || ui.install || ui.sheet || ui.page || ui.tour != null) { if (tries < 240) setTimeout(() => checkDemoRecap(tries + 1), 500); return; }
  if (!auth.user.created_at) { sbFetch('/auth/v1/user', {}, true).then(u => { if (u && u.created_at && auth) { auth.user.created_at = u.created_at; try { localStorage.setItem('sitio.auth', JSON.stringify(auth)); } catch (e) { } checkDemoRecap(tries + 1); } }).catch(() => { }); return; }
  sbFetch('/rest/v1/rpc/sitio_get_share', { method: 'POST', body: JSON.stringify({ sid: DEMO_RECAP }) }).then(d => {
    // only accounts that existed before the demo was made (Lola and Marta), never new sign-ups or logged-out phones
    const made = auth && auth.user && Date.parse(auth.user.created_at || '');
    if (!d || d.t !== 'recap' || isAdmin || !auth || d.o === auth.user.id || !made || made > DEMO_CUTOFF) return;
    if (ui.dialog || ui.install || ui.sheet || ui.page || ui.tour != null) { setTimeout(() => checkDemoRecap(tries + 1), 1000); return; }
    if (openSharedRecap(d)) { try { localStorage.setItem('sitio.seen.' + DEMO_RECAP, '1'); } catch (e) { } ui.tab = 'home'; render(); }
  }).catch(() => { });
}
setTimeout(checkDemoRecap, 1500);
function openSharedRecap(s) {
  if (!s || s.t !== 'recap' || !Array.isArray(s.items)) return false;
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  const items = s.items.slice(0, 40).filter(x => typeof x.u === 'string' && x.u.startsWith(SBURL + '/storage/v1/object/sign/') && typeof x.at === 'number').map(x => ({ src: x.u, name: str(x.n, 80), where: str(x.w, 80), at: x.at }));
  if (!items.length) return false;
  const y = +s.y || new Date().getFullYear(), per = s.k === 'y' ? recapYear(y) : recapPer(y, Math.max(0, Math.min(5, +s.k || 0)));
  ui.install = false; ui.dialog = { type: 'recap', per, shared: { f: str(s.f, 20), items }, open: false, intro: true, introAt: Date.now() };
  return true;
}
// A recap notification opens Sitio with #recap=YEAR-K (K is 0-5, or y for the year)
function recapFromHash(hash, tries = 0) {
  const m = (hash || '').match(/recap=(\d{4})-(y|[0-5])/); if (!m) return false;
  if (location.hash) history.replaceState(null, '', location.pathname);
  const per = m[2] === 'y' ? recapYear(+m[1]) : recapPer(+m[1], +m[2]);
  const go = (t = 0) => {
    if ((releaseAt(per) > Date.now() && !isAdmin) || !recapItems(per).some(x => memUrl(x.m))) { if (t < 30) setTimeout(() => go(t + 1), 500); return; }
    if (ui.dialog && ui.dialog.type === 'recap') return;
    ui.sheet = null; ui.page = null; ui.tab = 'home'; ui.dialog = { type: 'recap', per, open: false, intro: true, introAt: Date.now() }; render();
  };
  go(); return true;
}
function readSharedList() {
  if (recapFromHash(location.hash)) return true;
  if (/(?:^#|&)friends\b/.test(location.hash)) { history.replaceState(null, '', location.pathname); openFriendsTab(); return true; }
  if (/(?:^#|&)lists\b/.test(location.hash)) { history.replaceState(null, '', location.pathname); openListsTab(); return true; }
  if (/(?:^#|&)totry\b/.test(location.hash)) { history.replaceState(null, '', location.pathname); ui.tab = 'totry'; ui.page = null; ui.sheet = null; render(); setTimeout(takeShares, 300); return true; }
  const rm = location.hash.match(/(?:^#|&)r=([A-Za-z0-9]{6,16})/);
  if (rm) { history.replaceState(null, '', location.pathname);
    sbFetch('/rest/v1/rpc/sitio_get_share', { method: 'POST', body: JSON.stringify({ sid: rm[1] }) }).then(d => { if (openSharedRecap(d)) render(); else flash('That recap isn’t available any more.'); }).catch(() => flash('Couldn’t open that recap. Check your connection.'));
    return true; }
  const sm = location.hash.match(/(?:^#|&)l=([A-Za-z0-9]{6,16})/);
  if (sm) { history.replaceState(null, '', location.pathname);
    sbFetch('/rest/v1/rpc/sitio_get_share', { method: 'POST', body: JSON.stringify({ sid: sm[1] }) }).then(d => { if (d) { applySharedList(d); render(); } else flash('That shared list isn’t available any more.'); }).catch(() => flash('Couldn’t open that shared list. Check your connection.'));
    return true; }
  const m = location.hash.match(/list=([A-Za-z0-9_-]+)/); if (!m) return false;
  try { applySharedList(b64dec(m[1])); } catch (e) { }
  history.replaceState(null, '', location.pathname); return true;
}
function applySharedList(s) {
  try {
    const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
    const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null;
    const ps = (Array.isArray(s.p) ? s.p : []).slice(0, 60).map(x => ({ n: str(x.n, 80), c: CATS.some(c => c.id === x.c) ? x.c : 'restaurant', cs: Array.isArray(x.cs) ? x.cs.filter(y => CATS.some(c => c.id === y)).slice(0, 6) : [], q: cuisList({ cuisine: str(x.q, 120) }).filter(q => CUISINES.includes(q)).join(', '), a: str(x.a, 60), la: num(x.la, -90, 90), ln: num(x.ln, -180, 180), o: str(x.o, 500), g: /^[A-Za-z0-9_-]{0,300}$/.test(x.g || '') ? (x.g || '') : '',
      ci: { n: str(x.ci && x.ci.n, 40), cc: /^[A-Z]{2}$/.test(x.ci && x.ci.cc || '') ? x.ci.cc : '', cu: str(x.ci && x.ci.cu, 4) || '€', la: num(x.ci && x.ci.la, -90, 90), ln: num(x.ci && x.ci.ln, -180, 180) } })).filter(x => x.n && x.la !== null && x.ln !== null);
    if (ps.length) ui.dialog = { type: 'sharedlist', data: { n: str(s.n, 40) || 'Shared list', e: LIST_EMOJI.includes(s.e) ? s.e : '📍', f: str(s.f, 20), p: ps } };
  } catch (e) { /* bad data */ }
}
function saveSharedList(s) {
  const near = (x, p) => { const R = 6371000, r = Math.PI / 180, dLat = (x.la - p.lat) * r, dLng = (x.ln - p.lng) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * r) * Math.cos(x.la * r) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)) < 150; };
  const ids = []; let added = 0;
  s.p.forEach(x => {
    let p = db.places.find(q => (x.g && q.googleId === x.g) || (q.name.toLowerCase() === x.n.toLowerCase() && near(x, q)));
    if (!p) {
      let c = db.cities.find(k => x.ci.n && k.name.toLowerCase() === x.ci.n.toLowerCase() && (!x.ci.cc || !k.cc || k.cc === x.ci.cc));
      if (!c && x.ci.n) { c = { id: 'c-' + uid(), name: x.ci.n, country: '', cc: x.ci.cc, currency: x.ci.cu, lat: x.ci.la, lng: x.ci.ln }; db.cities.push(c); }
      p = { id: uid(), cityId: c ? c.id : db.currentCityId, name: x.n, area: x.a, cat: x.c, cats: x.cs.length ? x.cs : [x.c], cuisine: x.q, status: 'totry', price: 0, note: x.o ? (s.f || 'Friend') + ': ' + x.o : '', photos: [], lat: x.la, lng: x.ln, googleId: x.g || null, hours: null, hoursSrc: null, addedAt: Date.now() };
      db.places.push(p); added++;
    }
    ids.push(p.id);
  });
  const l = { id: 'l-' + uid(), name: s.n, emoji: s.e, ids: [...new Set(ids)], createdAt: Date.now() }; myLists().push(l); touchList(l);
  return { l, added };
}
function readShared() {
  if (readSharedList()) return;
  const m = location.hash.match(/share=([A-Za-z0-9_-]+)/); if (!m) return;
  try {
    const s = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
    const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null;
    const clean = { n: str(s.n, 80), c: CATS.some(c => c.id === s.c) ? s.c : 'restaurant', cs: Array.isArray(s.cs) ? s.cs.filter(x => CATS.some(c => c.id === x)).slice(0, 6) : [], q: cuisList({ cuisine: str(s.q, 120) }).filter(q => CUISINES.includes(q)).join(', '), a: str(s.a, 60), la: num(s.la, -90, 90), ln: num(s.ln, -180, 180), p: [0, 1, 2, 3].includes(s.p) ? s.p : 0, o: str(s.o, 500), g: /^[A-Za-z0-9_-]{0,300}$/.test(s.g || '') ? (s.g || '') : '', f: str(s.f, 20), cu: str(s.cu, 4) };
    if (clean.n && clean.la !== null && clean.ln !== null) ui.dialog = { type: 'shared', data: clean };
  } catch (e) { /* bad link */ }
  history.replaceState(null, '', location.pathname);
}
function sharedToPlace(s, status, price) { return { id: uid(), cityId: db.currentCityId, name: s.n, area: s.a, cat: s.c, cats: s.cs && s.cs.length ? s.cs : [s.c], cuisine: s.q, status, price: status === 'spot' ? price : 0, note: '', photos: [], lat: s.la, lng: s.ln, googleId: s.g || null, hours: null, hoursSrc: null, addedAt: Date.now(), coordsAt: Date.now() }; }

function backup() {
  Promise.all(db.places.flatMap(p => (p.photos || []).map(id => idb.get(id).then(b => b ? new Promise(r => { const fr = new FileReader(); fr.onload = () => r([id, fr.result]); fr.readAsDataURL(b); }) : null)))).then(pairs => {
    const out = { app: 'sitio', version: 1, savedAt: new Date().toISOString(), db, photos: Object.fromEntries(pairs.filter(Boolean)) };
    const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'sitio-backup-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove();
    toast('Backup saved', null);
  });
}
function restore(file) {
  const fr = new FileReader();
  fr.onload = async () => {
    try {
      const data = JSON.parse(fr.result); if (data.app !== 'sitio' || !data.db) throw new Error('not a backup');
      for (const [id, url] of Object.entries(data.photos || {})) { const b = await (await fetch(url)).blob(); await idb.put(id, b); }
      db = data.db; save(); ui.page = null; ui.tab = 'home'; toast('Restored ' + db.places.length + ' places', null);
    } catch (e) { flash('That file isn’t a Sitio backup.'); }
  };
  fr.readAsText(file);
}

// Opening hours from OpenStreetMap (free, allowed to store). Refreshed every 14 days.
async function fetchOsmHours(p) {
  if (!p || p.hoursSrc === 'manual') return;
  try {
    const q = `[out:json][timeout:15];nwr(around:150,${p.lat},${p.lng})["name"]["opening_hours"];out tags center 40;`;
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q) });
    if (!r.ok) return;
    const j = await r.json(); const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
    const n = norm(p.name); const words = p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['restaurante', 'restaurant', 'cafe', 'cafeteria', 'taberna', 'casa', 'madrid'].includes(w));
    const els = j.elements || [];
    const hit = els.find(e => { const m = norm(e.tags.name || ''); return m && (m.includes(n) || n.includes(m)); })
      || els.find(e => { const m = norm((e.tags.name || '') + ' ' + (e.tags.brand || '')); return words.length && words.every(w => m.includes(w)); })
      || els.find(e => { const m = norm(e.tags.name || ''); return words.some(w => w.length >= 5 && m.includes(w)); });
    const week = hit && parseOH(hit.tags.opening_hours);
    const live = byId(p.id); if (!live) return;
    if (week) { live.hours = week; live.hoursSrc = 'osm'; live.hoursAt = Date.now(); save(); render(); } else { live.hoursTry = Date.now(); save(); }
  } catch (e) { /* offline or blocked: try again later */ }
}
function refreshHours() { if (!HOURS_ON) return; const due = Date.now() - 14 * 864e5, retry = Date.now() - 3 * 864e5; db.places.filter(p => p.hoursSrc !== 'manual' && ((p.hoursSrc === 'osm' && p.hours && (p.hoursAt || 0) < due) || (!p.hours && (p.hoursTry || 0) < retry))).slice(0, 10).forEach((p, i) => setTimeout(() => fetchOsmHours(p), i * 1500)); }

// Google place search (only when a Google key is set). Only the place ID and coordinates are kept.
let gToken = null, gTimer = null;
async function googleSuggest(text) {
  const box = $('#suggest'); if (!box || !mapApi.google || !text || text.length < 2) { if (box) box.innerHTML = ''; return; }
  try {
    const { AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places');
    gToken = gToken || new AutocompleteSessionToken();
    // Keep results inside the current city or town (~25 km around its centre, or around you if you're there)
    let c = cityCentre();
    if (!c && haveLocation) c = me;
    if (c && haveLocation && dist(c) < 40000) c = me;
    const req = { input: text, sessionToken: gToken };
    if (city().cc) req.includedRegionCodes = [city().cc.toLowerCase()];
    if (haveLocation) req.origin = me;
    let suggestions = [];
    if (c) {
      const dLat = 0.23, dLng = 0.23 / Math.cos(c.lat * Math.PI / 180);
      ({ suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ ...req, locationRestriction: { south: c.lat - dLat, north: c.lat + dLat, west: c.lng - dLng, east: c.lng + dLng } }));
    }
    if (!suggestions.length) ({ suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ ...req, locationBias: { center: c || me, radius: 20000 } }));
    box.innerHTML = `<div class="menu" style="position:absolute;top:52px;left:0;right:0;width:auto;z-index:5">${suggestions.slice(0, 5).map((s, i) => `<button data-act="gpick" data-i="${i}" style="height:auto;padding:10px 12px;flex-direction:column;align-items:flex-start;gap:2px"><span style="font-weight:800">${esc(s.placePrediction.mainText.text)}</span><span class="sub">${esc(s.placePrediction.secondaryText ? s.placePrediction.secondaryText.text : '')}</span></button>`).join('')}</div>`;
    googleSuggest.last = suggestions;
  } catch (e) { box.innerHTML = ''; }
}
// If you're far from the city Sitio is showing, offer to switch to where you are
let herePrompt = null;
function whereAmI() {
  if (nearCity()) return;
  const near = db.cities.find(c => c.lat != null && dist(c) < 50000);
  if (near) { herePrompt = { city: near }; return tryHerePrompt(); }
  const key = 'sitio.hereSkip.' + me.lat.toFixed(1) + ',' + me.lng.toFixed(1);
  try { if (+localStorage.getItem(key) > Date.now()) return; } catch (e) { }
  const osm = () => fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=en&lat=' + me.lat.toFixed(2) + '&lon=' + me.lng.toFixed(2)) // rounded to ~1 km: enough for the city
    .then(r => r.json()).then(j => {
      const ad = j.address || {}; const greater = /^Greater (.+)$/.exec(ad.state_district || ad.county || '');
      const name = greater ? greater[1] : (ad.city || ad.town || ad.village || ad.municipality || ad.county); if (!name) return;
      const cc = (ad.country_code || '').toUpperCase();
      herePrompt = { name, country: ad.country || '', cc, lat: me.lat, lng: me.lng, key }; tryHerePrompt();
    }).catch(() => { });
  // Google knows the proper town/city (e.g. "London", not a borough); fall back to OpenStreetMap
  if (!mapApi.google) return osm();
  google.maps.importLibrary('places').then(({ Place, SearchNearbyRankPreference }) => Place.searchNearby({ fields: ['displayName', 'location', 'addressComponents'], locationRestriction: { center: me, radius: 25000 }, includedPrimaryTypes: ['locality'], maxResultCount: 1, rankPreference: SearchNearbyRankPreference.DISTANCE }))
    .then(({ places }) => {
      const pl = places && places[0]; if (!pl) return osm();
      const country = (pl.addressComponents || []).find(c => c.types.includes('country'));
      herePrompt = { name: pl.displayName, country: country ? country.longText : '', cc: country ? country.shortText : '', lat: pl.location.lat(), lng: pl.location.lng(), key }; tryHerePrompt();
    }).catch(osm);
}
function tryHerePrompt() {
  if (!herePrompt || DEMO_INV) return;
  if (ui.dialog || ui.install || ui.sheet || ui.page === 'auth' || ui.tour != null || ui.globe) { setTimeout(tryHerePrompt, 1500); return; }
  ui.dialog = { type: 'here', h: herePrompt }; herePrompt = null; render();
}
let cityTimer = null, cityToken = null;
async function citySuggest(text) {
  const box = $('#citysug'); if (!box) return;
  if (!mapApi.google || !text || text.trim().length < 2) { box.innerHTML = ''; return; }
  try {
    const { AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places');
    cityToken = cityToken || new AutocompleteSessionToken();
    const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: text, sessionToken: cityToken, includedPrimaryTypes: ['(cities)'] });
    citySuggest.last = suggestions;
    box.innerHTML = suggestions.length ? `<div class="settings card">${suggestions.slice(0, 5).map((s, i) => `<button class="set-row" data-act="citypick" data-i="${i}" style="min-height:56px"><span style="display:flex;flex-direction:column;gap:2px;text-align:left"><span style="font-weight:800">${esc(s.placePrediction.mainText.text)}</span><span style="font-size:12px;font-weight:600;color:var(--text-2)">${esc(s.placePrediction.secondaryText ? s.placePrediction.secondaryText.text : '')}</span></span></button>`).join('')}</div>` : '<p class="page-sub" style="font-size:13px">No matches. Try another spelling.</p>';
  } catch (e) { box.innerHTML = '<p class="page-sub" style="font-size:13px">Search isn’t working right now. Try again in a moment.</p>'; }
}
async function cityPick(i) {
  const s = citySuggest.last && citySuggest.last[i]; if (!s) return;
  try {
    const place = s.placePrediction.toPlace();
    await place.fetchFields({ fields: ['displayName', 'location', 'addressComponents'] });
    const country = (place.addressComponents || []).find(c => c.types.includes('country'));
    const cc = country ? country.shortText : '';
    const name = (place.displayName || s.placePrediction.mainText.text).slice(0, 40);
    const existing = db.cities.find(c => c.name.toLowerCase() === name.toLowerCase() && (c.cc || '') === cc);
    let c = existing;
    if (!c) { c = { id: 'c-' + uid(), name, country: country ? country.longText : '', cc, currency: currencyFor(cc), lat: place.location.lat(), lng: place.location.lng() }; db.cities.push(c); }
    db.currentCityId = c.id; c.usedAt = Date.now(); ui.globe = false; cityToken = null; save();
    ui.dialog = null; ui.page = null; ui.tab = 'home'; ui.filter = []; ui.selected = null; lastMapKey = '';
    mapApi.view({ lat: c.lat, lng: c.lng }, 13);
    toast(existing ? 'Switched to ' + c.name : c.name + ' added · prices in ' + c.currency, null);
    render();
  } catch (e) { flash('Couldn’t add that place. Try again.'); }
}
async function googlePick(i) {
  const s = googleSuggest.last && googleSuggest.last[i]; if (!s) return;
  const place = s.placePrediction.toPlace();
  await place.fetchFields({ fields: ['displayName', 'location', 'addressComponents'] });
  const comp = (place.addressComponents || []).find(c => c.types.includes('neighborhood') || c.types.includes('sublocality'));
  Object.assign(ui.add, { name: place.displayName, googleId: place.id, lat: place.location.lat(), lng: place.location.lng(), area: comp ? comp.longText : ui.add.area });
  gToken = null; render();
}

/* ---------- events ---------- */
uiEl.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) { if (ui.menu && !e.target.closest('.menu')) { ui.menu = null; render(); } return; }
  const act = t.dataset.act, id = t.dataset.id, p = id ? byId(id) : null;
  if (ui.rcMenu && act !== 'rcmenu' && act !== 'rcpick') ui.rcMenu = null;
  if (ui.actMenu && act !== 'actmenu' && act !== 'actfilter') ui.actMenu = false;
  const pageBefore = ui.page;
  if (ui.menu && !t.closest('.menu') && act !== 'menu') ui.menu = null;
  switch (act) {
    case 'tab': if (t.dataset.tab !== ui.tab) Object.keys(scrollMem).forEach(k => { if (k.startsWith('t:' + t.dataset.tab + ':')) delete scrollMem[k]; }); if (t.dataset.tab === 'friends') setTimeout(uploadMemories, 200); ui.tab = t.dataset.tab; ui.page = null; ui.fprof = null; ui.sheet = null; ui.selected = null; ui.menu = null; if (ui.tab === 'friends') { ui.newFriendsShown = newFriendIds(); markFriendsSeen(); loadFriends(); } else ui.newFriendsShown = []; break;
    case 'pin': ui.selected = id; ui.sheet = 'spot'; break;
    case 'menu': ui.menu = ui.menu === t.dataset.menu ? null : t.dataset.menu; break;
    case 'filt': toggleFilter(t.dataset.f); if (t.dataset.f === 'reset' || t.dataset.f === 'cats-all') ui.menu = null; break;
    case 'cuisines': e.stopPropagation(); ui.cuisineOpen = !ui.cuisineOpen; break;
    case 'cities': ui.page = 'cities'; ui.cityQ = ''; break;
    case 'closepage': ui.adminSheet = null; if (ui.page && ui.page.adminUser) { ui.page = ui.page.place ? { adminUser: ui.page.adminUser, city: ui.page.city } : ui.page.city ? { adminUser: ui.page.adminUser } : 'admin'; break; } ui.page = ui.prevPage || null; ui.prevPage = null; break;
    case 'pickworld': ui.globe = true; ui.page = null; ui.filter = []; ui.selected = null; ui.sheet = null; ui.tab = 'home'; lastMapKey = ''; render(); setTimeout(() => mapApi.flyOut({ lat: 25, lng: 10 }, 2), 60); return;
    case 'pickcity': { ui.globe = false; db.currentCityId = id; { const pc = db.cities.find(x => x.id === id); if (pc) pc.usedAt = Date.now(); } save(); ui.page = null; ui.filter = []; ui.selected = null; ui.tab = 'home'; const cc = cityCentre(); if (cc) { if (haveLocation && dist(cc) < 50000) mapApi.view(me, 15); else mapApi.view(cc, 13); } lastMapKey = ''; break; }
    case 'addcity': ui.dialog = { type: 'addcity' }; render(); setTimeout(() => { const i = uiEl.querySelector('[data-input="cityQ"]'); if (i) i.focus(); }, 60); return;
    case 'citypick': cityPick(+t.dataset.i); return;
    case 'citymanual': { const v = (uiEl.querySelector('[data-input="cityQ"]') || {}).value || ''; const name = v.trim().slice(0, 40); if (!name) { flash('Type the name first.'); return; } const rg = (() => { try { return new Intl.Locale(navigator.language).maximize().region || ''; } catch (e) { return ''; } })(); const c = { id: 'c-' + uid(), name, country: '', currency: currencyFor(rg) }; db.cities.push(c); db.currentCityId = c.id; c.usedAt = Date.now(); ui.globe = false; save(); ui.page = null; ui.tab = 'home'; ui.dialog = null; break; }
    case 'search': ui.tab = 'spots'; ui.spotsOpenNow = false; render(); setTimeout(() => { const i = uiEl.querySelector('[data-input="spotsSearch"]'); if (i) i.focus(); }, 50); return;
    case 'add': ui.add = newAdd(); ui.sheet = 'add'; ui.selected = null; break;
    case 'closesheet': ui.sheet = null; ui.selected = null; ui.add = null; ui.pinMode = false; break;
    case 'locate': locate(true); return;
    case 'droppin': {
      ui.pinMode = true; ui.tab = 'home'; mapApi.el.style.visibility = 'visible';
      const start = ui.add.lat != null ? { lat: ui.add.lat, lng: ui.add.lng } : (haveLocation && nearCity() ? me : (cityCentre() || me));
      mapApi.view(start, 17); break;
    }
    case 'pincancel': ui.pinMode = false; break;
    case 'unpin': Object.assign(ui.add, { custom: false, lat: null, lng: null, name: '' }); break;
    case 'pinok': { const c = mapApi.getCenter(); const wasGoogle = !!ui.add.googleId; Object.assign(ui.add, { lat: c.lat, lng: c.lng, googleId: null, custom: true }); if (!wasGoogle) ui.add.name = ui.add.name || ''; ui.pinMode = false; render(); setTimeout(() => { const i = uiEl.querySelector('[data-input="addName"]'); if (i && !ui.add.name) i.focus(); }, 60); return; }
    case 'addcat': { const n = pickCat(catsOf(ui.add), t.dataset.v, ui.add.multi || catsOf(ui.add).length > 1); ui.add.cats = n; ui.add.cat = n[0]; ui.add.cuisine = keepDetail(n, cuisList(ui.add)).join(', '); break; }
    case 'addmulti': { const on = !(ui.add.multi || catsOf(ui.add).length > 1); ui.add.multi = on; if (!on) { const n = [catsOf(ui.add)[0]]; ui.add.cats = n; ui.add.cat = n[0]; ui.add.cuisine = keepDetail(n, cuisList(ui.add)).join(', '); } break; }
    case 'addcuisine': { const l = cuisList(ui.add), v = t.dataset.v; ui.add.cuisine = (l.includes(v) ? l.filter(x => x !== v) : l.concat(v)).join(', '); break; }
    case 'addrmphoto': ui.add.photos.splice(+t.dataset.i, 1); break;
    case 'addsave': if (!ui.add.name.trim()) { flash('Add the place name first.'); return; } openPrice({ name: ui.add.name.trim() }, { mode: 'new' }); return;
    case 'addtry': { if (!ui.add.name.trim()) { flash('Add the place name first.'); return; } const np = placeFromAdd('totry', 0); db.places.push(np); save(); ui.sheet = null; ui.add = null; toast(np.name + ' added to To try', () => { db.places = db.places.filter(x => x.id !== np.id); save(); }); afterSave(np); return; }
    case 'gpick': googlePick(+t.dataset.i); return;
    case 'setprice': ui.dialog.value = +t.dataset.v; ui.dialog.free = false; break;
    case 'setfree': ui.dialog.free = !ui.dialog.free; if (ui.dialog.free) ui.dialog.value = 0; break;
    case 'pricesave': confirmPrice(); return;
    case 'editprice': openPrice(p, { edit: true }); return;
    case 'savetry': openPrice(p, { mode: 'totry' }); return;
    case 'del': ui.dialog = { type: 'confirm', place: p }; break;
    case 'confirmdel': delPlace(ui.dialog.place); return;
    case 'closedialog': if (ui.dialog && ui.dialog.type === 'frphoto') { zoomPhoto(false); return; } if (t.tagName === 'A') { setTimeout(() => { ui.dialog = null; render(); }, 50); return; } ui.dialog = ui.dialog && ui.dialog.type === 'memory' && ui.dialog.back ? ui.dialog.back : null; break;
    case 'dirs': if (p) window.open(db.settings.dirApp === 'apple' ? aLink(p) : gLink(p), '_blank', 'noopener'); return;
    case 'share': if (ui.dialog && ui.dialog.type === 'more') { ui.dialog = null; render(); } share(p); return;
    case 'open': ui.selected = id; ui.sheet = 'spot'; break;
    case 'showtry': ui.selected = id; ui.sheet = 'spot'; { const q = db.places.find(x => x.id === id); if (q && q.sentNew) { delete q.sentNew; save(); } } break;
    case 'trymap': ui.tab = 'home'; ui.filter = ['totry']; break;
    case 'trysort': ui.tryNewest = !ui.tryNewest; break;
    case 'opennow': ui.spotsOpenNow = !ui.spotsOpenNow; break;
    case 'favfilter': ui.spotsFav = !ui.spotsFav; break;
    case 'tryfav': ui.tryFav = !ui.tryFav; break;
    case 'gostat': ui.tab = t.dataset.v; ui.page = null; ui.sheet = null; ui.selected = null; ui.menu = null; if (ui.tab === 'spots') ui.spotsView = 'places'; break;
    case 'fav': if (p) { p.fav = !p.fav; save(); lastMapKey = ''; } break;
    case 'expand': ui.expand[t.dataset.cat] = !ui.expand[t.dataset.cat]; break;
    case 'undo': if (ui.toast && ui.toast.undo) ui.toast.undo(); ui.toast = null; break;
    case 'toggle': db.settings[t.dataset.key] = !db.settings[t.dataset.key]; save(); if (t.dataset.key === 'darkMap' || t.dataset.key === 'azDark') mapApi.setStyle(); lastMapKey = ''; break;
    case 'dirapp': db.settings.dirApp = db.settings.dirApp === 'apple' ? 'google' : 'apple'; save(); break;
    case 'backup': backup(); return;
    case 'clearsample': db.places = db.places.filter(x => !x.sample); db.sample = false; save(); toast('Starter spots removed', null); return;
    case 'profile': loadInviter(); ui.page = 'profile'; break;
    case 'nudgeyes': ui.dialog = null; ui.page = 'auth'; ui.authMode = 'signup'; ui.authMsg = null; break;
    case 'nudgelogin': ui.dialog = null; ui.page = 'auth'; ui.authMode = 'login'; ui.authMsg = null; break;
    case 'saveuname': saveUsername((ui.unameDraft != null ? ui.unameDraft : db.user.name || '').trim()); return;
    case 'unamedlg': saveUsername(((uiEl.querySelector('[data-input="unameDraft"]') || {}).value || '').trim(), true); return;
    case 'spview': ui.spotsView = t.dataset.v; ui.menu = null; if (ui.spotsView === 'lists') loadGroups(); if (ui.spotsView === 'friends') { ui.newFriendsShown = newFriendIds(); markFriendsSeen(); loadFriends(); } break;
    case 'openlist': ui.page = { list: id }; break;
    case 'listpick': if (p) { ui.dialog = { type: 'listpick', id: p.id }; loadGroups(); } break; // replaces the More sheet
    case 'listtoggle': { const l = listOf(id), pid = ui.dialog.id; if (l) { l.ids = l.ids.includes(pid) ? l.ids.filter(x => x !== pid) : l.ids.concat(pid); touchList(l); } break; }
    case 'newlist': ui.dialog = { type: 'listedit', kind: 'private', members: [], name: '', emoji: LIST_EMOJI[0], forPlace: (ui.dialog && ui.dialog.type === 'listpick') ? ui.dialog.id : null }; render(); setTimeout(() => { const i = uiEl.querySelector('[data-input="listName"]'); if (i) i.focus(); }, 60); return;
    case 'editlist': { ui.dialog = null; const l = listOf(id); if (l && !isHidden(l)) ui.dialog = { type: 'listedit', listId: l.id, kind: l.share ? 'shared' : 'private', name: l.name, emoji: l.emoji }; break; }
    case 'listemoji': ui.dialog.name = (uiEl.querySelector('[data-input="listName"]') || {}).value || ui.dialog.name; ui.dialog.emoji = t.dataset.v; break;
    case 'listsave': { const dd = ui.dialog, name = ((uiEl.querySelector('[data-input="listName"]') || {}).value || '').trim().slice(0, 40); if (!name) { flash('Give the list a name.'); return; }
      if (dd.busy) return;
      if (dd.groupId) { dd.name = name; dd.busy = true; render(); groupCall('sitio_group_update', { g: dd.groupId, gname: name, gemoji: dd.emoji }).then(() => { const g = groupOf(dd.groupId); if (g) { g.name = name; g.emoji = dd.emoji; } if (ui.dialog === dd) ui.dialog = null; render(); loadGroups(); }).catch(e => { dd.busy = false; render(); flash(friendly(e)); }); return; }
      if (dd.kind === 'group' && !dd.listId) {
        dd.name = name; dd.busy = true; render();
        groupCall('sitio_group_create', { gname: name, gemoji: dd.emoji, members: dd.members || [] }).then(async gid => {
          const src = dd.forPlace && byId(dd.forPlace);
          if (src && !isHiddenPlace(src)) await groupCall('sitio_group_add', { g: gid, p: groupSnap(src) }).catch(() => {});
          await loadGroups(); if (ui.dialog === dd) ui.dialog = src ? { type: 'listpick', id: src.id } : null; if (!src) { ui.tab = 'spots'; ui.spotsView = 'lists'; ui.page = { group: gid }; }
          toast(dd.emoji + ' ' + name + ' created', null); render();
        }).catch(e => { dd.busy = false; render(); flash(e.status === 404 ? 'Group lists aren’t switched on yet.' : friendly(e)); });
        return; }
      if (dd.listId) { const l = listOf(dd.listId); if (l) { l.name = name; l.emoji = dd.emoji; l.share = dd.kind === 'shared'; touchList(l); } ui.dialog = null; }
      else { const l = { id: 'l-' + uid(), name, emoji: dd.emoji, ids: dd.forPlace ? [dd.forPlace] : [], createdAt: Date.now() }; if (dd.kind === 'shared') l.share = true; myLists().push(l); touchList(l); ui.dialog = dd.forPlace ? { type: 'listpick', id: dd.forPlace } : null; toast(l.emoji + ' ' + l.name + ' created', null); }
      break; }
    case 'listkind': { const dd = ui.dialog; dd.name = (uiEl.querySelector('[data-input="listName"]') || {}).value || dd.name; const v = t.dataset.v;
      if (v === 'group' && !auth) { flash('Log in to make group lists with friends.'); return; }
      dd.kind = v; if (v === 'group' && !ui.friends) loadFriends(); break; }
    case 'gmember': { const dd = ui.dialog; if (!dd) return; const nm = uiEl.querySelector('[data-input="listName"]'); if (nm) dd.name = nm.value; dd.members = dd.members || [];
      if (dd.members.includes(id)) dd.members = dd.members.filter(x => x !== id);
      else { const g = dd.groupId && groupOf(dd.groupId), have = g ? (g.members || []).length : 1; if (have + dd.members.length >= 10) { flash('A group list can have up to 10 people.'); return; } dd.members = dd.members.concat(id); }
      break; }
    case 'opengroup': ui.page = { group: id }; loadGroups(); break;
    case 'groupadd': ui.dialog = { type: 'groupadd', groupId: id, q: '' }; break;
    case 'groupaddtoggle': { const g = groupOf(ui.dialog && ui.dialog.groupId), q = byId(id); if (g && q) groupToggle(g, q); return; }
    case 'grouptoggle': { const g = groupOf(id), q = ui.dialog && byId(ui.dialog.id); if (g && q) groupToggle(g, q); return; }
    case 'groupinvite': ui.dialog = { type: 'groupinvite', groupId: id, members: [] }; if (!ui.friends) loadFriends(); break;
    case 'editgroup': { const g = groupOf(id); ui.dialog = g && g.owner === meId() ? { type: 'listedit', groupId: g.id, kind: 'group', name: g.name, emoji: g.emoji } : null; break; }
    case 'ginvitego': { const dd = ui.dialog; if (!dd || !(dd.members || []).length || dd.busy) return; dd.busy = true; render();
      groupCall('sitio_group_invite', { g: dd.groupId, members: dd.members }).then(n => { if (ui.dialog === dd) ui.dialog = null; toast(n ? 'Added ' + plural(n, 'person', 'people') : 'No one new to add', null); loadGroups(); render(); }).catch(e => { dd.busy = false; render(); flash(friendly(e)); }); return; }
    case 'gkick': ui.dialog = { type: 'gkick', groupId: ui.dialog.groupId, who: id }; break;
    case 'groupleave': case 'groupdel': ui.dialog = { type: act, groupId: id }; break;
    case 'gkickok': case 'groupleaveok': case 'groupdelok': { const dd = ui.dialog, g = groupOf(dd.groupId); if (!g) return; ui.dialog = null;
      const call = act === 'gkickok' ? groupCall('sitio_group_kick', { g: g.id, who: dd.who }) : groupCall(act === 'groupdelok' ? 'sitio_group_delete' : 'sitio_group_leave', { g: g.id });
      if (act !== 'gkickok') { ui.groups = myGroups().filter(x => x !== g); if (ui.page && ui.page.group === g.id) ui.page = null; }
      call.then(() => { toast(act === 'gkickok' ? 'Removed from ' + g.name : act === 'groupdelok' ? g.name + ' deleted' : 'You left ' + g.name, null); loadGroups(); }).catch(e => { flash(friendly(e)); loadGroups(); });
      break; }
    case 'groupspot': { const g = groupOf(id), it = g && (g.items || []).find(x => x.id === t.dataset.item); if (!it) return;
      ui.fspot = { p: Object.assign({ status: 'spot' }, it.p), owner: it.by, ownerName: it.by === meId() ? 'You' : it.byName, city: it.p.cityName ? { id: 'c-' + uid(), name: it.p.cityName, currency: it.p.currency || '€' } : null, group: { id: g.id, name: g.emoji + ' ' + g.name, item: it.id, by: gWho(g, it.by), canRemove: it.by === meId() || g.owner === meId() } };
      ui.sheet = 'friendspot'; break; }
    case 'gitemdel': { const f = ui.fspot, g = f && f.group && groupOf(f.group.id); if (!g) return; g.items = (g.items || []).filter(x => x.id !== f.group.item); ui.sheet = null; ui.fspot = null;
      groupCall('sitio_group_remove_item', { item: f.group.item }).then(() => { toast(f.p.name + ' taken out of ' + g.name, null); loadGroups(); }).catch(e => { flash(friendly(e)); loadGroups(); }); break; }
    case 'sharelist': { const l = listOf(id); if (isHidden(l)) return; if (ui.dialog) { ui.dialog = null; render(); } if (l) shareList(l); return; }
    case 'sharedlistsave': { const r = saveSharedList(ui.dialog.data); ui.dialog = null; ui.tab = 'spots'; ui.spotsView = 'lists'; ui.page = { list: r.l.id }; toast(r.l.emoji + ' ' + r.l.name + ' saved' + (r.added ? ' · ' + r.added + ' added to To try' : ''), null); lastMapKey = ''; break; }
    case 'openimport': if (ui.page === 'backup') ui.prevPage = 'backup'; ui.page = 'import'; ui.importMsg = ''; break;
    case 'langpage': ui.prevPage = null; ui.page = 'lang'; break;
    case 'setlang': db.settings.lang = t.dataset.v === 'es' ? 'es' : 'en'; window.SITIO_LANG = db.settings.lang; document.documentElement.lang = db.settings.lang; save(); lastMapKey = ''; break;
    case 'backuppage': ui.prevPage = null; ui.page = 'backup'; break;
    case 'importskip': setImportQ(importQ().filter(x => x.key !== id)); break;
    case 'importclear': setImportQ([]); ui.importMsg = ''; break;
    case 'importadd': { const it = importQ().find(x => x.key === id); if (!it) break; ui.add = newAdd(); ui.add.name = it.name; ui.add.note = it.note || ''; ui.add.importKey = it.key;
      if (it.lat && it.lng) Object.assign(ui.add, { lat: it.lat, lng: it.lng, custom: true });
      ui.sheet = 'add'; ui.selected = null; render(); if (!it.lat) setTimeout(() => googleSuggest(it.name), 120); return; }
    case 'dellist': if (id !== HIDDEN) ui.dialog = { type: 'dellist', listId: id }; break;
    case 'listadd': ui.dialog = { type: 'listadd', listId: id, q: '' }; break;
    case 'listaddtoggle': { const l = listOf(ui.dialog.listId); if (l) { l.ids = l.ids.includes(id) ? l.ids.filter(x => x !== id) : l.ids.concat(id); touchList(l); const box = $('#listaddres'); if (box) { const sc = box.firstElementChild ? box.firstElementChild.scrollTop : 0; box.innerHTML = listAddRows(l, (ui.dialog.q || '').trim().toLowerCase()); if (box.firstElementChild) box.firstElementChild.scrollTop = sc; } } return; }
    case 'dellistok': { const lid = ui.dialog.listId; db.lists = myLists().filter(l => l.id !== lid); db.deleted = db.deleted || {}; db.deleted[lid] = Date.now(); ui.filter = ui.filter.filter(f => f !== 'list:' + lid); save(); ui.dialog = null; ui.page = null; toast('List deleted', null); break; }
    case 'listmap': ui.filter = ['list:' + id]; ui.page = null; ui.tab = 'home'; ui.selected = null; ui.sheet = null; lastMapKey = ''; break;
    case 'frmapone': { const f = ui.fspot; if (!f || typeof f.p.lat !== 'number') return; ui.fprof = null; ui.page = null; ui.prevPage = null; ui.dialog = null; ui.tab = 'home'; ui.world = false; ui.focusF = f; ui.sheet = 'friendspot'; ui.selected = null; lastMapKey = ''; render(); mapApi.focus({ lat: f.p.lat, lng: f.p.lng }); return; }
    case 'trymapone': ui.dialog = null; ui.tab = 'home'; ui.filter = ['totry']; ui.selected = id; ui.sheet = 'spot'; if (p && hasCoords(p)) mapApi.focus(p); break;
    case 'notetoggle': ui.noteOpen = ui.noteOpen === id ? null : id; break;
    case 'memdatesave': { const q = byId(ui.dialog.id); if (q) { uiEl.querySelectorAll('[data-memdate]').forEach(inp => { const m = (q.memories || []).find(x => x.id === inp.dataset.memdate); const t = fromLocalInput(inp.value); if (m && t) m.at = t; }); save(); lastMapKey = ''; const n = ui.dialog.ms.length, last = q.memories.find(m => m.id === ui.dialog.ms[0]); toast(n === 1 && last ? 'Memory saved · ' + fmtWhen(last.at) : n + ' memories saved', null); } { const dd = ui.dialog, mates = ((ui.friends && ui.friends.friends) || []).filter(f => f.status === 'accepted'); ui.dialog = q && canTagAt(q) && mates.length && !dd.redate ? { type: 'memtag', id: q.id, ms: dd.ms.slice(), sel: [] } : null; } setTimeout(memoryPushAsk, 1200); break; }
    case 'memredate': ui.dialog = { type: 'memdate', id: ui.dialog.id, ms: [ui.dialog.m], redate: true }; break;
    case 'memview': ui.dialog = { type: 'memory', id, m: t.dataset.m }; break;
    case 'memdel': ui.dialog = { type: 'memconfirm', id: ui.dialog.id, m: ui.dialog.m }; break;
    case 'memtag': { const q = byId(ui.dialog.id), m = q && (q.memories || []).find(x => x.id === ui.dialog.m); if (!m) return; ui.dialog = { type: 'memtag', id: q.id, ms: [m.id], sel: memWith(m).slice(), fromViewer: true, back: { type: 'memory', id: q.id, m: m.id } }; if (!ui.friends) loadFriends(); break; }
    case 'memtagpick': { const d = ui.dialog; d.q = (uiEl.querySelector('[data-input="memtagQ"]') || {}).value || d.q; d.sel = d.sel.includes(id) ? d.sel.filter(x => x !== id) : d.sel.concat(id); break; }
    case 'memtagskip': ui.dialog = ui.dialog.back || null; break;
    case 'memtagdone': { const d = ui.dialog, q = byId(d.id); if (q) { (q.memories || []).forEach(m => { if (d.ms.includes(m.id)) { const keepUntag = (m.with || []).filter(x => !d.sel.includes(x) && !memWith(m).includes(x)); m.with = d.sel.concat(keepUntag); if (!m.with.length) delete m.with; } }); save(); toast(d.sel.length ? 'Tagged ' + withText(d.sel) : 'No one tagged', null); } ui.dialog = d.back || null; break; }
    case 'untagme': { const owner = t.dataset.owner, mid = t.dataset.m; ui.tagged = (ui.tagged || []).filter(x => !(x.owner === owner && x.mid === mid)); taggedCache = null; try { localStorage.setItem('sitio.tagged', JSON.stringify(ui.tagged)); } catch (e) { } sbFetch('/rest/v1/rpc/sitio_untag', { method: 'POST', body: JSON.stringify({ owner, mid }) }, true).catch(e => flash(friendly(e))); toast('Removed from your recaps', null); if (ui.dialog && ui.dialog.type === 'recap') ui.dialog = null; break; }
    case 'recapsoon': toast(t.dataset.v, null); return;
    case 'rcview': ui.rcView = t.dataset.v === 'cal' ? 'cal' : 'stacks'; ui.rcMenu = null; break;
    case 'rcday': ui.dialog = { type: 'dayphotos', y: +t.dataset.y, mo: +t.dataset.mo, d: +t.dataset.d, loc: (ui.recapF || {}).loc || '' }; break;
    case 'rcdopen': ui.dialog = { type: 'memory', id: t.dataset.id, m: t.dataset.m, back: ui.dialog }; break;
    case 'rcmenu': ui.rcMenu = ui.rcMenu === t.dataset.v ? null : t.dataset.v; break;
    case 'rcpick': ui.recapF = ui.recapF || { y: '', loc: '' }; ui.recapF[t.dataset.k] = t.dataset.v; ui.rcMenu = null; break;
    case 'recapshow': { const y = +t.dataset.y, k = t.dataset.k, per0 = k === 'y' ? recapYear(y) : recapPer(y, +k); try { localStorage.setItem(recapKey(per0), '1'); } catch (e) { } markOnce(recapKey(per0)); ui.dialog = { type: 'recap', per: per0, loc: t.dataset.loc || '', open: false, intro: true, introAt: Date.now() }; break; }
    case 'allrecaps': ui.rcView = 'stacks'; ui.dialog = null; ui.prevPage = ui.page; ui.page = 'recaps'; ui.recapF = null; ui.rcMenu = null; break;
    case 'recapsend': if (ui.dialog && ui.dialog.type === 'recap') sendRecap(ui.dialog); return;
    case 'recapdemo': if (ui.dialog && ui.dialog.type === 'recap') sendRecap(ui.dialog, DEMO_RECAP); return;
    case 'pushon': ui.dialog = null; db.settings.nRecaps = true; save(); enablePush(); break;
    case 'pushtoggle': if (pushOn) disablePush(); else enablePush(); return;
    case 'recapopen': if (ui.dialog && ui.dialog.type === 'recap') { ui.dialog.open = true; ui.dialog.intro = false; } break;
    case 'memcover': { const q = byId(ui.dialog.id); if (q && coverOf(q) !== ui.dialog.m) { q.thumb = { id: ui.dialog.m, set: Date.now() }; save(); lastMapKey = ''; toast('Thumbnail updated', null); } break; }
    case 'memdelno': ui.dialog = { type: 'memory', id: ui.dialog.id, m: ui.dialog.m }; break;
    case 'memdelok': { const q = byId(ui.dialog.id); if (q) { q.memories = (q.memories || []).filter(m => m.id !== ui.dialog.m); q.photos = (q.photos || []).filter(x => x !== ui.dialog.m); deleteCloudMemory(ui.dialog.m); idb.del(ui.dialog.m).catch(() => {}); save(); lastMapKey = ''; } ui.dialog = null; toast('Memory deleted', null); break; }
    case 'memchipx': try { localStorage.setItem('sitio.memAsk.' + id + '.' + new Date().toDateString(), '1'); } catch (e2) { } break;
    case 'tournext': if (ui.tour >= TOUR.length - 1) { endTour(); return; } ui.tour++; tourSetup(); break;
    case 'tourskip': endTour(); return;
    case 'tourreplay': ui.page = null; startTour(); return;
    case 'more': {
      const r = t.getBoundingClientRect(), rr = root.getBoundingClientRect(), up = r.top - rr.top > rr.height * 0.55;
      ui.dialog = { type: 'more', id: p ? p.id : null, list: t.dataset.list || null, group: t.dataset.group || null, x: Math.max(12, rr.right - r.right), y: up ? rr.bottom - r.top + 8 : r.bottom - rr.top + 8, up };
      break;
    }
    case 'levels': ui.page = 'levels'; break;
    case 'seelevels': ui.dialog = null; ui.tab = 'friends'; ui.page = 'levels'; ui.sheet = null; ui.selected = null; break;
    case 'editcat': if (p) ui.dialog = { type: 'editcat', id: p.id, cats: catsOf(p).slice(), cuisine: p.cuisine || '' }; break;
    case 'ecat': { const d = ui.dialog; d.cats = pickCat(d.cats, t.dataset.v, d.multi || d.cats.length > 1); d.cuisine = keepDetail(d.cats, cuisList(d)).join(', '); break; }
    case 'emulti': { const d = ui.dialog, on = !(d.multi || d.cats.length > 1); d.multi = on; if (!on) { d.cats = [d.cats[0]]; d.cuisine = keepDetail(d.cats, cuisList(d)).join(', '); } break; }
    case 'ecuis': { const l = cuisList(ui.dialog), v = t.dataset.v; ui.dialog.cuisine = (l.includes(v) ? l.filter(x => x !== v) : l.concat(v)).join(', '); break; }
    case 'ecatsave': { const q = byId(ui.dialog.id); if (q) { q.cats = ui.dialog.cats.slice(); q.cat = q.cats[0]; q.cuisine = ui.dialog.cuisine || ''; save(); lastMapKey = ''; toast('Updated', null); } ui.dialog = null; break; }
    case 'hereyes': { const h = ui.dialog.h; let c = h.city || db.cities.find(x => x.name.toLowerCase() === h.name.toLowerCase());
      if (!c) { c = { id: 'c-' + uid(), name: h.name.slice(0, 40), country: h.country, cc: h.cc, currency: currencyFor(h.cc), lat: h.lat, lng: h.lng }; db.cities.push(c); }
      db.currentCityId = c.id; c.usedAt = Date.now(); ui.globe = false; save(); ui.dialog = null; ui.tab = 'home'; ui.filter = []; ui.selected = null; lastMapKey = ''; mapApi.view(me, 15);
      toast('Switched to ' + c.name + ' · prices in ' + c.currency, null); break; }
    case 'hereno': { const h = ui.dialog.h; if (h.key) try { localStorage.setItem(h.key, String(Date.now() + 7 * 864e5)); } catch (e) { } ui.dialog = null; break; }
    case 'privacy': ui.prevPage = ui.page; ui.page = 'privacy'; break;
    case 'terms': ui.prevPage = ui.page; ui.page = 'terms'; break;
    case 'mapsok': try { localStorage.setItem('sitio.mapsNote', '1'); } catch (e2) { } break;
    case 'mapsmore': try { localStorage.setItem('sitio.mapsNote', '1'); } catch (e2) { } ui.prevPage = ui.page; ui.page = 'privacy'; render(); setTimeout(() => { const h3 = [...uiEl.querySelectorAll('.section-label')].find(x => /cookies/i.test(x.textContent)); if (h3) h3.scrollIntoView({ block: 'start' }); }, 60); return;
    case 'report': {
      const what = t.dataset.what || '';
      const body = 'What are you reporting? (a place, note, photo, list, recap or a person)\n\n' + (what ? 'About: ' + what + '\n\n' : '') + 'What’s wrong with it?\n\n' + 'Anything else we should know?\n\n' + (auth ? '— Sent from the Sitio account ' + auth.user.email : '');
      location.href = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent('Report on Sitio') + '&body=' + encodeURIComponent(body); return;
    }
    case 'notifs': ui.prevPage = ui.page; ui.page = 'notifs'; refreshPushState(); break;
    case 'adminhub': ui.prevPage = null; ui.page = 'adminhub'; break;
    case 'adminact': ui.prevPage = 'adminhub'; ui.page = 'adminact'; ui.actData = null; ui.actErr = null; loadActivity(); break;
    case 'actfilter': ui.actF = t.dataset.v; ui.actMenu = false; break;
    case 'actmenu': ui.actMenu = !ui.actMenu; break;
    case 'adminworld': if (!ui.adminData) { loadAdmin().then(() => { if (ui.adminData) { ui.world = true; ui.savedFilter = ui.filter; ui.filter = []; ui.menu = null; ui.wSel = null; lastMapKey = ''; render(); setTimeout(() => mapApi.fit(worldList().filter(p => matches(p, ui.filter))), 80); } }); flash('Loading everyone’s places…'); return; } ui.world = true; ui.savedFilter = ui.filter; ui.filter = []; ui.menu = null; ui.wSel = null; lastMapKey = ''; render(); setTimeout(() => mapApi.fit(worldList().filter(p => matches(p, ui.filter))), 80); return;
    case 'admin': if (ui.page === 'adminhub') ui.prevPage = 'adminhub'; ui.page = 'admin'; ui.adminData = null; ui.adminErr = null; loadAdmin(); break;
    case 'adminuser': loadAdminInv(id); ui.page = { adminUser: id }; ui.adminCityQ = ''; break;
    case 'closeadmin': ui.adminSheet = null; ui.wSel = null; break;
    case 'worldmap': ui.world = true; ui.savedFilter = ui.filter; ui.filter = []; ui.menu = null; ui.wSel = null; lastMapKey = ''; render(); setTimeout(() => mapApi.fit(worldList().filter(p => matches(p, ui.filter))), 80); return;
    case 'worldfit': mapApi.fit(worldList().filter(p => matches(p, ui.filter))); return;
    case 'worldexit': { ui.world = false; ui.wSel = null; ui.filter = ui.savedFilter || []; ui.menu = null; lastMapKey = ''; const cc = cityCentre(); if (cc) mapApi.view(haveLocation && nearCity() ? me : cc, haveLocation && nearCity() ? 15 : 13); break; }
    case 'copyspot': case 'copytry': {
      let src, sc; if (ui.world) { const wp = worldList().find(x => x.id === ui.wSel); src = wp && wp._src; sc = wp && wp._city; } else { const au = (ui.adminData || []).find(x => x.user_id === ui.page.adminUser); src = au && au.data && (au.data.places || []).find(x => x.id === ui.adminSheet); sc = au && au.data && (au.data.cities || []).find(x => x.id === ui.page.city); } if (!src) return;
      if (act === 'copytry') { const np = copyPlace(src, sc, 'totry', 0); toast(np.name + ' added to your To try', () => { db.places = db.places.filter(x => x.id !== np.id); save(); }); afterSave(np); break; }
      openPrice({ name: src.name }, { mode: 'copy', src, srcCity: sc, value: src.price || 0 }); return;
    }
    case 'adminplace': ui.adminSheet = t.dataset.place; break;
    case 'admincity': ui.page = { adminUser: id, city: t.dataset.city }; break;
    case 'delacct': ui.dialog = { type: 'delacct' }; break;
    case 'dodelacct': { const v = ((uiEl.querySelector('[data-input="delConfirm"]') || {}).value || '').trim().toLowerCase(); if (v !== delWord().toLowerCase()) { flash('Type ' + delWord() + ' exactly to confirm.'); return; } ui.dialog = null; deleteAccount(); return; }
    case 'openauth': ui.page = 'auth'; ui.authMode = ui.authMode || 'signup'; ui.authMsg = null; break;
    case 'authmode': ui.authMode = t.dataset.v; ui.authMsg = null; break;
    case 'authgo': doAuth(); return;
    case 'gatesignup': ui.authMode = 'signup'; ui.authF = Object.assign(ui.authF || {}, { code: (ui.authF && ui.authF.code) || pendingInvite() }); ui.page = 'auth'; break;
    case 'gatelogin': ui.authMode = 'login'; ui.page = 'auth'; break;
    case 'gatejoin': { const c = ((ui.gateCode != null ? ui.gateCode : pendingInvite()) || '').trim().replace(/^.*[#&]i=/, '').toLowerCase(); if (!c) { ui.gateMsg = 'Paste your invite link or code.'; break; } try { localStorage.setItem('sitio.pendingInvite', c); } catch (e2) { } ui.gateMsg = null; checkMember(); return; }
    case 'invites': ui.prevPage = ui.page; ui.page = 'invites'; if (!DEMO_INV) loadInvites(); break;
    case 'giveinv': { const u = (ui.adminData || []).find(x => x.user_id === id); const iv = (ui.adminInv || {})[id]; ui.dialog = { type: 'giveinv', uid: id, name: (u && u.data && u.data.user && u.data.user.name) || (u && u.email) || 'them', extra: iv ? iv.extra : 0 }; render(); setTimeout(() => { const i = uiEl.querySelector('[data-input="giveN"]'); if (i) i.focus(); }, 60); return; }
    case 'suspendask': { const u = (ui.adminData || []).find(x => x.user_id === id); ui.dialog = { type: 'suspend', uid: id, name: (u && u.data && u.data.user && u.data.user.name) || (u && u.email) || 'this account' }; break; }
    case 'suspend': { const on = t.dataset.on === '1'; ui.dialog = null; render(); sbFetch('/rest/v1/rpc/sitio_admin_suspend', { method: 'POST', body: JSON.stringify({ uid: id, on_off: on }) }, true).then(r => { ui.adminInv = Object.assign({}, ui.adminInv, { [id]: r }); toast(on ? 'Account suspended' : 'Account reinstated', null); render(); }).catch(e => flash((e.status === 404 ? 'Run sitio-suspend.sql in Supabase first' : friendly(e)))); return; }
    case 'takeok': { const n = parseInt(ui.dialog.n, 10); if (!(n > 0)) { flash('Type how many invites to remove.'); return; } const uid = ui.dialog.uid; ui.dialog = null; giveInvites(uid, -Math.min(n, 99999)); break; }
    case 'giveok': { const n = parseInt(ui.dialog.n, 10); if (!(n > 0)) { flash('Type how many invites to give.'); return; } const uid = ui.dialog.uid; ui.dialog = null; giveInvites(uid, Math.min(n, 99999)); break; }
    case 'giveunl': { const uid = ui.dialog.uid; ui.dialog = null; giveInvites(uid, 100000); break; }
    case 'givereset2': { const x = ((ui.adminInv || {})[id] || {}).extra || 0; if (x) giveInvites(id, -x); return; }
    case 'givereset': { const uid = ui.dialog.uid, x = ui.dialog.extra; ui.dialog = null; giveInvites(uid, -x); break; }
    case 'frcity': ui.frCity = { id, c: t.dataset.v }; break;
    case 'frtryall': ui.frTryAll = id; break;
    case 'pfspots': case 'pftries': { const el = uiEl.querySelector(act === 'pfspots' ? '#pf-spots' : '#pf-tries'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    case 'friendmapone': if (!auth) return; ui.fprof = null; ui.friendOnly = id; ui.fitFriend = true; ui.prevPage = null; ui.page = null; ui.sheet = null; ui.selected = null; ui.menu = null; ui.tab = 'home'; ui.friendsLayer = true; if (!ui.friendLayerData || Date.now() - (ui.friendLayerAt || 0) > 300000) loadFriendLayer(); else lastMapKey = ''; break;
    case 'friendsmap': ui.friendOnly = null; ui.fprof = null; if (!auth) return; ui.page = null; ui.sheet = null; ui.selected = null; ui.menu = null; ui.tab = 'home'; ui.friendsLayer = true; if (!ui.friendLayerData || Date.now() - (ui.friendLayerAt || 0) > 300000) loadFriendLayer(); else lastMapKey = ''; break;
    case 'friendlayeroff': ui.friendsLayer = false; ui.friendOnly = null; ui.sheet = null; ui.selected = null; lastMapKey = ''; break;
    case 'friendlayer': if (!auth) return; ui.friendsLayer = !ui.friendsLayer; if (ui.friendsLayer && (!ui.friendLayerData || Date.now() - (ui.friendLayerAt || 0) > 300000)) { loadFriendLayer(); } else { lastMapKey = ''; if (ui.friendsLayer) toast('Showing your friends’ spots. Tap again for yours', null); } break;
    case 'addfriend': ui.dialog = { type: 'addfriend', v: '' }; render(); setTimeout(() => { const i = uiEl.querySelector('[data-input="frName"]'); if (i) i.focus(); }, 60); return;
    case 'fradd': { const n = t.dataset.name; sbFetch('/rest/v1/rpc/sitio_friend_request', { method: 'POST', body: JSON.stringify({ name: n }) }, true).then(r => { toast(r === 'accepted' ? 'You’re now friends with ' + n : 'Added ' + n + '. You’ll be friends once they add you back', null); loadFriends(); if (ui.dialog && ui.dialog.type === 'addfriend') searchFriends(); }).catch(e => flash(friendly(e))); return; }
    case 'frsend': { const n = (ui.dialog.v || '').trim().replace(/^@/, ''); if (!n) { flash('Type their username.'); return; } ui.dialog = null; render();
      sbFetch('/rest/v1/rpc/sitio_friend_request', { method: 'POST', body: JSON.stringify({ name: n }) }, true).then(r => { toast(r === 'accepted' ? 'You’re now friends with ' + n : r === 'already' ? 'You’re already friends' : r === 'pending' ? 'You’ve already added ' + n : 'Added ' + n + '. You’ll be friends once they add you back', null); loadFriends(); }).catch(e => flash(friendly(e))); return; }
    case 'fryes': case 'frno': sbFetch('/rest/v1/rpc/sitio_friend_respond', { method: 'POST', body: JSON.stringify({ other: id, accept: act === 'fryes' }) }, true).then(() => { if (act === 'fryes') toast('You’re now friends', null); ui.friendLayerData = null; loadFriends(); if (ui.dialog && ui.dialog.type === 'addfriend') searchFriends(); }).catch(e => flash(friendly(e))); return;
    case 'frinviter': ui.dialog = null; render(); sbFetch('/rest/v1/rpc/sitio_friend_inviter', { method: 'POST', body: '{}' }, true).then(r => { toast(r === 'accepted' ? 'You’re now friends with ' + ((ui.inviter || {}).by || '') : 'Added ' + ((ui.inviter || {}).by || '') + '. You’ll be friends once they add you back', null); loadFriends(); }).catch(e => flash(friendly(e))); return;
    case 'sendpick': { const d = ui.dialog; if (!d || d.type !== 'sendspot') return; d.sel = d.sel.includes(id) ? d.sel.filter(x => x !== id) : d.sel.concat(id); break; }
    case 'sendgo': sendSpot(); return;
    case 'shareother': { const q = db.places.find(x => x.id === id); ui.dialog = null; render(); if (q) share(q, true); return; }
    case 'adminrmpfp': ui.dialog = { type: 'adminrmpfp', id }; break;
    case 'adminrmpfpgo': { const uid = ui.dialog && ui.dialog.id; ui.dialog = null; render();
      sbFetch('/rest/v1/rpc/sitio_admin_remove_avatar', { method: 'POST', body: JSON.stringify({ uid }) }, true).then(() => { const u = (ui.adminData || []).find(x => x.user_id === uid); if (u && u.data && u.data.user) { u.data.user.avatar = null; u.data.user.photo = null; } toast('Profile photo removed', null); render(); })
        .catch(e => flash(e.status === 404 ? 'Run sitio-friend-tags.sql in Supabase first' : 'Couldn’t remove it: ' + friendly(e))); return; }
    case 'frphoto': { const r = t.getBoundingClientRect(); ui.dialog = { type: 'frphoto', src: t.dataset.src, letter: t.dataset.letter, round: !!t.dataset.round, from: { x: r.left, y: r.top, w: r.width, h: r.height } }; render(); zoomPhoto(true); return; }
    case 'unamepick': ui.authF = ui.authF || {}; ui.authF.name = t.dataset.v; { const i = uiEl.querySelector('[data-input="authName"]'); if (i) i.value = t.dataset.v; } checkUnameLive(); return;
    case 'settingspage': ui.prevPage = null; ui.page = 'settings'; setTimeout(uploadMemories, 200); break;
    case 'memsbannerx': ui.memsBanner = false; break;
    case 'savefirst': { const v = ((uiEl.querySelector('[data-input="firstDraft"]') || {}).value || ui.firstDraft || '').trim().slice(0, 30); if (!v) { flash('Add your first name.'); return; } db.user.first = v; ui.firstDraft = null; save(); toast('Saved: ' + v, null); break; }
    case 'memsok': db.settings.memsNotice = 1; save(); ui.dialog = null; break;
    case 'memshare': db.settings.shareMems = t.dataset.v === '1'; db.settings.memsNotice = 1; save(); ui.dialog = null; toast(db.settings.shareMems ? 'Friends can see your memories' : 'Your memories stay just yours', null); break;
    case 'openfriend': if (!auth || !id) return; if (ui.page && ui.page.friend) ui.page = null; ui.fprof = id; ui.frTryAll = null; if (ui.sheet === 'friendspot') { ui.sheet = null; ui.fspot = null; } if (!ui.friends) loadFriends(); loadFriendMap(id); break;
    case 'closefprof': ui.fprof = null; break;
    case 'closeall': ui.fprof = null; ui.sheet = null; ui.fspot = null; break;
    case 'fprofback': ui.sheet = null; ui.fspot = null; break;
    case 'frinvdemo': toast('Demo: this would add lucia as your friend', null); break;
    case 'friendspot': { const M = (ui.friendMaps || {})[t.dataset.owner]; const p = M && (M.places || []).find(x => x.id === t.dataset.pid); if (!p) return; const F = (ui.friends.friends || []).find(x => x.id === t.dataset.owner); ui.fspot = { p, owner: t.dataset.owner, ownerName: (M && M.name) || (F && F.name), city: (M.cities || []).find(c => c.id === p.cityId) || null }; ui.sheet = 'friendspot'; break; }
    case 'frsave': if (ui.fspot) { saveFriendSpot(ui.fspot); } break;
    case 'unfriendask': { const F = (ui.friends && ui.friends.friends || []).find(x => x.id === id); ui.dialog = { type: 'unfriend', id, name: fname(F && F.name) }; break; }
    case 'unfriend': ui.dialog = null; sbFetch('/rest/v1/rpc/sitio_friend_remove', { method: 'POST', body: JSON.stringify({ other: id }) }, true).then(() => { toast('Friend removed', null); ui.page = null; ui.fprof = null; ui.friendLayerData = null; loadFriends(); }).catch(e => flash(friendly(e))); return;
    case 'notepriv': if (p) { p.notePrivate = !p.notePrivate; save(); toast(p.notePrivate ? 'Note is now just for you' : 'Friends can see this note', null); } break;
    case 'newinvite': if (DEMO_INV) { const d = ui.invData; if (d.invites.length < d.allowance) d.invites.unshift({ code: 'demo' + d.invites.length, created_at: new Date().toISOString(), used_at: null }); toast('Demo: this would open your share sheet with the link', null); break; } makeInvite(); return;
    case 'shareinvite': if (DEMO_INV) { const i = ui.invData.invites.find(x => x.code === t.dataset.code); if (i) { i.used_at = new Date().toISOString(); i.name = ['Lola', 'Marta', 'Pablo', 'Ana', 'Leo'][ui.invData.invites.indexOf(i) % 5]; } toast('Demo: a friend used this invite', null); break; } shareInvite(t.dataset.code); return;
    case 'demolevel': ui.invData.allowance = ui.invData.allowance === 3 ? 5 : ui.invData.allowance === 5 ? 8 : 3; toast(ui.invData.allowance === 5 ? 'Demo: reached Local amateur, +2 invites' : ui.invData.allowance === 8 ? 'Demo: reached Spot connoisseur, +3 invites' : 'Demo: back to 3 invites', null); break;
    case 'agreetoggle': if (!e.target.closest('[data-act="terms"],[data-act="privacy"]')) { ui.authF = ui.authF || {}; ui.authF.agree = !ui.authF.agree; } break;
    case 'chpass': ui.dialog = { type: 'chpass' }; break;
    case 'chemail': ui.dialog = { type: 'chemail' }; break;
    case 'chemailgo': { const f = [...uiEl.querySelectorAll('[data-dlgfield]')].map(i => i.value); ui.dialog.v = f; changeEmailChecked(f[0], f[1]); return; }
    case 'chpassgo': { const f = [...uiEl.querySelectorAll('[data-dlgfield]')].map(i => i.value); ui.dialog.v = f; changePasswordChecked(f[0], f[1]); return; }
    case 'resetmail': sendResetEmail(); return;
    case 'logout': ui.dialog = { type: 'logout' }; break;
    case 'dologout': ui.dialog = null; logout(); return;
    case 'installnow': if (installPrompt) { installPrompt.prompt(); installPrompt.userChoice.then(c => { if (c.outcome === 'accepted') ui.installed = true; installPrompt = null; render(); }); } return;
    case 'skipinstall': ui.install = false; try { sessionStorage.setItem('sitio.skipInstall', '1'); } catch (e2) { } setTimeout(() => { if (tourForced) startTour(); else maybeFirstTour(); }, 600); break;
    case 'openinstall': ui.install = true; ui.installed = false; break;
    case 'copylink': navigator.clipboard.writeText(appUrl()).then(() => toast('Link copied', null)).catch(() => flash(appUrl())); return;
    case 'invite': { const text = 'This is Sitio, my map of the best spots. Add it to your home screen:'; (navigator.share ? navigator.share({ title: 'Sitio', text, url: appUrl() }) : Promise.reject()).catch(err => { if (err && err.name === 'AbortError') return; navigator.clipboard.writeText(text + ' ' + appUrl()).then(() => toast('Invite link copied', null)).catch(() => flash(appUrl())); }); return; }
    case 'hours': ui.dialog = { type: 'text', title: 'Opening hours for ' + p.name, text: 'Same every day, e.g. 13:00-23:30. Or per day, e.g. Mo-Fr 09:00-20:00; Sa,Su 10:00-01:00.', fields: [{ ph: '13:00-23:30' }], ok: v => { const w = parseOH(v[0]); if (!w) { flash('Couldn’t read those hours.'); return; } p.hours = w; p.hoursSrc = 'manual'; save(); lastMapKey = ''; } }; break;
    case 'dlgok': { const vals = [...uiEl.querySelectorAll('[data-dlgfield]')].map(i => i.value); const fn = ui.dialog.ok; ui.dialog = null; fn(vals); break; }
    case 'guestmap': { const s = ui.dialog && ui.dialog.data; if (!s) return; ui.guest = s; ui.guestCentred = null; ui.dialog = null; break; }
    case 'guestback': ui.dialog = { type: 'shared', data: ui.guest }; ui.guest = null; break;
    case 'sharedspot': { const s = ui.dialog.data; openPrice({ name: s.n }, { mode: 'shared', data: s, value: s.p || 0, hint: s.p ? (s.f || 'Your friend') + ' says ' + PRICE_WORDS[s.p] + '. Change it if you disagree.' : '' }); return; }
    case 'sharedtry': { const s = ui.dialog.data; const np = sharedToPlace(s, 'totry', 0); np.note = s.o ? (s.f || 'Friend') + ': ' + s.o : ''; db.places.push(np); save(); ui.dialog = null; toast(np.name + ' added to To try', () => { db.places = db.places.filter(x => x.id !== np.id); save(); }); afterSave(np); return; }
  }
  if (pageBefore === 'settings' && typeof ui.page === 'string' && ui.page !== 'settings' && !ui.prevPage) ui.prevPage = 'settings';
  render();
});
uiEl.addEventListener('input', e => {
  const k = e.target.dataset.input; if (!k) return; const v = e.target.value;
  if (k === 'spotsSearch') { ui.spotsSearch = v; render(); }
  if (k === 'addName') { ui.add.name = v; if (ui.add.custom) return; if (ui.add.googleId) { ui.add.googleId = null; ui.add.lat = null; ui.add.lng = null; } clearTimeout(gTimer); gTimer = setTimeout(() => googleSuggest(v), 250); }
  if (k === 'addArea') ui.add.area = v;
  if (k === 'addNote') ui.add.note = v;
  if (k === 'userName') { db.user.name = v; save(); }
  if (k === 'unameDraft') ui.unameDraft = v;
  if (k === 'firstDraft') ui.firstDraft = v;
  if (k === 'memtagQ' && ui.dialog && ui.dialog.type === 'memtag') { ui.dialog.q = v; render(); }
  if (k === 'groupAddQ' && ui.dialog && ui.dialog.type === 'groupadd') { ui.dialog.q = v; const box = $('#groupaddres'), g = groupOf(ui.dialog.groupId); if (box && g) box.innerHTML = groupAddRows(g, v.trim().toLowerCase()); }
  if (k === 'listAddQ' && ui.dialog && ui.dialog.type === 'listadd') { ui.dialog.q = v; const box = $('#listaddres'), l = listOf(ui.dialog.listId); if (box && l) box.innerHTML = listAddRows(l, v.trim().toLowerCase()); }
  if (k === 'cityQf') { ui.cityQ = v; render(); }
  if (k === 'gateCode') ui.gateCode = v;
  if (k === 'frName' && ui.dialog && ui.dialog.type === 'addfriend') { ui.dialog.v = v; searchFriends(); }
  if (k === 'giveN' && ui.dialog && ui.dialog.type === 'giveinv') ui.dialog.n = v;
  if (k === 'authCode') { ui.authF = ui.authF || {}; ui.authF.code = v; }
  if (k === 'recapY' || k === 'recapLoc') { ui.recapF = ui.recapF || { y: '', loc: '' }; ui.recapF[k === 'recapY' ? 'y' : 'loc'] = v; render(); }
  if (k === 'adminCityQ') { ui.adminCityQ = v; render(); }
  if (k === 'cityQ') { clearTimeout(cityTimer); cityTimer = setTimeout(() => citySuggest(v), 250); }
  if (k === 'authName' || k === 'authEmail' || k === 'authPass' || k === 'authFirst') { ui.authF = ui.authF || {}; ui.authF[{ authName: 'name', authEmail: 'email', authPass: 'pass', authFirst: 'first' }[k]] = v; if (k === 'authName') checkUnameLive(); }
});
// File pickers: the screen can redraw while the photo picker is open (sync, timers), which used to
// throw away the hidden input and lose the photos. One permanent picker outside the screen fixes that.
const picker = document.createElement('input'); picker.type = 'file'; picker.hidden = true; picker.style.display = 'none'; document.body.appendChild(picker);
uiEl.addEventListener('click', e => {
  const lab = e.target.closest('label'); const inp = lab ? lab.querySelector('input[type=file]') : null; if (!inp) return;
  e.preventDefault(); e.stopPropagation();
  Object.keys(picker.dataset).forEach(k => delete picker.dataset[k]); Object.assign(picker.dataset, inp.dataset);
  picker.accept = inp.accept || ''; picker.multiple = inp.multiple; picker.value = ''; picker.click();
}, true);
picker.addEventListener('change', () => handleFile(picker));
uiEl.addEventListener('change', e => handleFile(e.target));
async function handleFile(el) {
  const f = el.files && el.files[0]; if (!f) return;
  try {
    if (el.dataset.import) { await importFiles([...el.files]); el.value = ''; return; }
    if (el.dataset.restore) { restore(f); return; }
    if (el.dataset.memory) {
      const p = byId(el.dataset.memory); if (!p) return; let n = 0;
      if (p.thumb && new Date(p.thumb.set).toDateString() !== new Date().toDateString()) delete p.thumb;
      for (const file of [...el.files].slice(0, 10)) { const at = await photoDate(file); const b = await compress(file, 800); const mid = 'ph-' + uid(); await idb.put(mid, b); photoUrls[mid] = URL.createObjectURL(b); p.memories = (p.memories || []).concat({ id: mid, at }); n++; }
      try { localStorage.setItem('sitio.memAsk.' + p.id + '.' + new Date().toDateString(), '1'); } catch (e2) { }
      save(); setTimeout(uploadMemories, 300); lastMapKey = ''; ui.dialog = { type: 'memdate', id: p.id, ms: p.memories.slice(-n).map(m => m.id) }; render(); return;
    }
    const blob = await compress(f); const id = 'ph-' + uid(); await idb.put(id, blob); photoUrls[id] = URL.createObjectURL(blob);
    if (el.dataset.addphoto) ui.add.photos.push(id);
    else if (el.dataset.photo) { const p = byId(el.dataset.photo); p.photos = (p.photos || []).concat(id); save(); lastMapKey = ''; }
    else if (el.dataset.userphoto) { db.user.photo = id; db.user.avatar = await thumbUrl(blob); save(); }
    render();
  } catch (err) { flash('Couldn’t add that photo.'); }
}

// Swipe rows: left = delete (asks first), right = save a To try place (asks price)
let sw = null;
uiEl.addEventListener('pointerdown', e => { const fg = e.target.closest('.swipe .fg'); if (!fg || e.target.closest('button,a,input')) return; sw = { fg, x: e.clientX, y: e.clientY, dx: 0, row: fg.parentElement, active: false }; });
uiEl.addEventListener('pointermove', e => {
  if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.active) { if (Math.abs(dy) > 10) { sw = null; return; } if (Math.abs(dx) < 10) return; sw.active = true; sw.fg.classList.add('dragging'); }
  const canRight = !!sw.row.dataset.try; sw.dx = Math.max(-140, Math.min(canRight ? 140 : 0, dx)); sw.fg.style.transform = `translateX(${sw.dx}px)`;
});
const swEnd = () => {
  if (!sw) return; const { fg, dx, row, active } = sw; sw = null; fg.classList.remove('dragging'); fg.style.transform = '';
  if (!active) return; const p = byId(row.dataset.swipe); if (!p) return;
  const block = (ev) => { ev.stopPropagation(); ev.preventDefault(); uiEl.removeEventListener('click', block, true); }; uiEl.addEventListener('click', block, true); setTimeout(() => uiEl.removeEventListener('click', block, true), 50);
  if (dx < -90) { ui.dialog = { type: 'confirm', place: p }; render(); }
  else if (dx > 90 && row.dataset.try) openPrice(p, { mode: 'totry' });
};
uiEl.addEventListener('pointerup', swEnd); uiEl.addEventListener('pointercancel', swEnd);

/* ---------- accounts and syncing (Supabase) ---------- */
// One row per person in table sitio_data holding their whole list. Photos stay on the phone for now.
const SBURL = ((window.SITIO_CONFIG || {}).supabaseUrl || '').replace(/\/$/, ''), SBKEY = (window.SITIO_CONFIG || {}).supabaseAnonKey || '';
function cloudOn() { return !!(SBURL && SBKEY); }
var auth = null; try { auth = JSON.parse(localStorage.getItem('sitio.auth')); } catch (e) { auth = null; }
var syncState = '', pushTimer = null, syncing = null, syncAgain = false;
function setAuth(s) {
  auth = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: { id: s.user.id, email: s.user.email, created_at: s.user.created_at || (auth && auth.user && auth.user.id === s.user.id ? auth.user.created_at : undefined) } } : null;
  try { if (auth) localStorage.setItem('sitio.auth', JSON.stringify(auth)); else localStorage.removeItem('sitio.auth'); } catch (e) { }
}
async function sbFetch(path, opts = {}, needUser) {
  const headers = Object.assign({ apikey: SBKEY, 'Content-Type': 'application/json' }, opts.headers || {});
  if (needUser) { await ensureFresh(); if (!auth) { const e = new Error('Please log in again.'); e.status = 401; throw e; } headers.Authorization = 'Bearer ' + auth.access_token; }
  const r = await fetch(SBURL + path, Object.assign({}, opts, { headers }));
  const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) { }
  if (!r.ok) { const e = new Error((j && (j.msg || j.error_description || j.message || j.error)) || ('Error ' + r.status)); e.status = r.status; e.code = j && (j.error_code || j.code); throw e; }
  return j;
}
async function ensureFresh() {
  if (!auth || auth.expires_at * 1000 - Date.now() > 60000) return;
  try { setAuth(await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: auth.refresh_token }) })); }
  catch (e) { if (e.status === 400 || e.status === 401 || e.status === 403) { setAuth(null); render(); } throw e; }
}
function friendly(e) {
  const m = (e && e.message) || '';
  if (e && e.status === 429) return 'Too many tries. Wait a minute and try again.';
  if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/already registered|already exists/i.test(m)) return 'There’s already an account with that email. Log in instead.';
  if (/not confirmed/i.test(m)) return 'Confirm your email first (check your inbox), then log in.';
  if (/failed to fetch|network|load failed/i.test(m)) return 'No connection. Check your internet and try again.';
  // Database errors stay hidden; only messages written for people (our own rules raise these with code P0001) are shown
  if (e && typeof e.code === 'string' && e.code !== 'P0001' && /^([0-9A-Z]{5}|PGRST\d+)$/.test(e.code)) return 'Something went wrong. Try again.';
  return m || 'Something went wrong. Try again.';
}
const tAt = p => p.updatedAt || p.addedAt || 0;
function mergeData(local, remote) {
  const del = Object.assign({}, local.deleted || {});
  Object.entries(remote.deleted || {}).forEach(([k, v]) => { del[k] = Math.max(del[k] || 0, v); });
  const rPlaces = remote.places || [];
  const lPlaces = rPlaces.some(p => !p.sample) ? local.places.filter(p => !p.sample || tAt(p) > 1) : local.places;
  const map = {}; rPlaces.forEach(p => { map[p.id] = p; });
  lPlaces.forEach(p => { const r = map[p.id]; if (!r || tAt(p) >= tAt(r)) map[p.id] = p; });
  const places = Object.values(map).filter(p => !(del[p.id] && del[p.id] >= tAt(p)));
  const lm = local.metaAt || 0, rm = remote.metaAt || 0, win = lm >= rm ? local : remote, lose = win === local ? remote : local;
  const cities = (win.cities || []).slice(); (lose.cities || []).forEach(c => { if (!cities.some(x => x.id === c.id)) cities.push(c); });
  const user = Object.assign({}, lose.user || {}, win.user || {}); if (!user.name && lose.user && lose.user.name) user.name = lose.user.name;
  const lmap = {}; (remote.lists || []).forEach(l => { lmap[l.id] = l; }); (local.lists || []).forEach(l => { const r = lmap[l.id]; if (!r || (l.updatedAt || 0) >= (r.updatedAt || 0)) lmap[l.id] = l; });
  const lists = Object.values(lmap).filter(l => !(del[l.id] && del[l.id] >= (l.updatedAt || 0)));
  return Object.assign({}, local, { lists, user, settings: Object.assign({}, local.settings, win.settings || {}, { seen: Object.assign({}, (local.settings || {}).seen, (remote.settings || {}).seen) }), cities, currentCityId: cities.some(c => c.id === win.currentCityId) ? win.currentCityId : cities[0].id, places, deleted: del, metaAt: Math.max(lm, rm) });
}
function queuePush() { if (!auth || !cloudOn()) return; clearTimeout(pushTimer); pushTimer = setTimeout(sync, 1500); }
function sync() {
  if (!auth || !cloudOn()) return Promise.resolve();
  if (!isAdmin) { adminChecked = false; checkAdmin(); }
  if (syncing) { syncAgain = true; return syncing; }
  syncing = (async () => {
    try {
      const rows = await sbFetch('/rest/v1/sitio_data?select=data&user_id=eq.' + auth.user.id, {}, true);
      const remote = rows && rows[0] && rows[0].data;
      const before = JSON.stringify(db);
      if (remote && remote.places) { db = mergeData(db, remote); ensureHidden(); fixCityCurrencies(); resnap(); try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) { } }
      await sbFetch('/rest/v1/sitio_data?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: auth.user.id, data: db, updated_at: new Date().toISOString() }) }, true);
      const changed = JSON.stringify(db) !== before;
      const was = syncState; syncState = 'ok'; if (!syncedOnce) { syncedOnce = true; checkLevel(); } ensureUsername(); setTimeout(uploadMemories, 500);
      if (changed || was !== 'ok') { lastMapKey = ''; render(); }
    } catch (e) { syncState = 'error: ' + (e.status || '') + ' ' + (e.message || '').slice(0, 60); if (e.status === 401) setAuth(null); if (ui.tab === 'friends' || ui.page === 'settings') render(); }
    finally { syncing = null; if (syncAgain) { syncAgain = false; queuePush(); } }
  })();
  return syncing;
}
async function doAuth() {
  const f = ui.authF || {}, m = ui.authMode || 'signup', email = (f.email || '').trim().toLowerCase();
  const msg = (text, ok) => { ui.authMsg = { text, ok }; render(); };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg('Enter a valid email.');
  if (m === 'signup' && (f.pass || '').length < 8) return msg('Your password needs at least 8 characters.');
  if (m === 'login' && (f.pass || '').length < 6) return msg('Your password needs at least 6 characters.'); // older accounts may have 6
  if (m === 'signup' && !(f.first || '').trim()) return msg('Add your first name.');
  if (m === 'signup' && !USER_RE.test((f.name || '').trim())) return msg('Pick a username: ' + USER_HINT);
  if (m === 'signup' && !f.agree) return msg('Please confirm you’re 16 or over and agree to the Terms of use and Privacy policy.');
  if (m === 'signup') {
    const code = (f.code || '').trim().replace(/^.*[#&]i=/, '').toLowerCase();
    if (!code) return msg('Sitio is invite-only. Paste the invite link or code a friend sent you.');
    try { const r = await sbFetch('/rest/v1/rpc/sitio_check_invite', { method: 'POST', body: JSON.stringify({ c: code }) }); if (r && r.paused) return msg('This invite is paused at the moment. Try again later or ask a friend for another one.'); if (!r || !r.ok) return msg('That invite has already been used or doesn’t exist. Ask your friend for a new one.'); }
    catch (e) { return msg('Couldn’t check the invite: ' + friendly(e)); }
    try { localStorage.setItem('sitio.pendingInvite', code); } catch (e) { }
  }
  if (m === 'signup') { try { const ok = await sbFetch('/rest/v1/rpc/sitio_username_available', { method: 'POST', body: JSON.stringify({ name: f.name.trim() }) }); if (ok === false) return msg('That username is taken. Try another.'); } catch (e) { if (e.status !== 404) return msg(friendly(e)); } }
  ui.authBusy = true; ui.authMsg = null; render();
  try {
    if (m === 'reset') {
      await sbFetch('/auth/v1/recover?redirect_to=' + encodeURIComponent(appUrl()), { method: 'POST', body: JSON.stringify({ email }) });
      ui.authMsg = { ok: true, text: 'If there’s an account for that email, a reset link is on its way. Open it, choose a new password, then log in here.' };
    } else {
      const name = (f.name || '').trim();
      const s = m === 'signup'
        ? await sbFetch('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password: f.pass, data: { name, first: (f.first || '').trim().slice(0, 30) } }) })
        : await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: f.pass }) });
      if (m === 'signup' && name) { db.user.name = name; db.user.first = (f.first || '').trim().slice(0, 30); }
      if (!s || !s.access_token) { save(); ui.authMode = 'login'; ui.authMsg = { ok: true, text: 'Almost there: check your email and tap the link to confirm, then log in here.' }; }
      else {
        if (!db.user.name && s.user && s.user.user_metadata && s.user.user_metadata.name) db.user.name = s.user.user_metadata.name;
        if (!db.user.first && s.user && s.user.user_metadata && s.user.user_metadata.first) db.user.first = s.user.user_metadata.first;
        setAuth(s); memberState = null; ui.suspended = false; setTimeout(checkMember, 50); prepareHandoff(email, f.pass); try { if (!+localStorage.getItem('sitio.opens')) localStorage.setItem('sitio.opens', '1'); } catch (e2) { } if (m === 'signup' && name) db.usernameOk = ''; save(); ui.page = null; ui.authF = {}; ui.authMsg = null;
        toast(m === 'signup' ? 'Account created. Your spots are saved.' : 'Logged in', null);
        setTimeout(maybeFirstTour, 900);
        sync();
      }
    }
  } catch (e) { ui.authMsg = { text: friendly(e) }; }
  ui.authBusy = false; render();
}
var isAdmin = false, adminChecked = false, adminErr = '', adminKnown = false;
var unameAsked = false;
async function claimUsername(name) {
  try { return await sbFetch('/rest/v1/rpc/sitio_claim_username', { method: 'POST', body: JSON.stringify({ name }) }, true) === true; }
  catch (e) { if (e.status === 404) return null; throw e; }
}
// Every account needs a unique username; claim it, or ask for one if it's missing or taken
async function ensureUsername() {
  if (!auth || db.usernameOk === db.user.name && db.user.name) return;
  const n = (db.user.name || '').trim();
  if (USER_RE.test(n)) { const ok = await claimUsername(n).catch(() => undefined); if (ok === true) { db.usernameOk = n; save(); return; } if (ok === null || ok === undefined) return; }
  if (unameAsked || ui.dialog) return; unameAsked = true;
  ui.dialog = { type: 'uname', taken: USER_RE.test(n), cur: n }; render();
}
async function saveUsername(n, fromDialog) {
  if (!USER_RE.test(n)) { flash('Username: ' + USER_HINT); return; }
  if (!auth) { db.user.name = n; save(); ui.unameDraft = null; render(); return; }
  try {
    const ok = await claimUsername(n);
    if (ok === false) { flash('That username is taken. Try another.'); return; }
    db.user.name = n; db.usernameOk = ok ? n : db.usernameOk; save(); ui.unameDraft = null; if (fromDialog) ui.dialog = null;
    toast('Username saved', null); render();
  } catch (e) { flash(friendly(e)); }
}
function checkAdmin() {
  if (!auth || adminChecked) return; adminChecked = true;
  sbFetch('/rest/v1/rpc/sitio_is_admin', { method: 'POST', body: '{}' }, true).then(v => { isAdmin = v === true; adminKnown = true; adminErr = isAdmin ? '' : 'not admin'; if (ui.tab === 'friends' || ui.page === 'settings') render(); }).catch(e => { adminKnown = true; adminErr = (e && (e.status + ' ' + e.message)) || 'error'; if (ui.tab === 'friends' || ui.page === 'settings') render(); });
}
async function loadAdmin() {
  try { ui.adminData = await sbFetch('/rest/v1/rpc/sitio_admin_users', { method: 'POST', body: '{}' }, true) || []; }
  catch (e) { ui.adminErr = 'Couldn’t load users: ' + friendly(e); }
  render();
}
// Memory photos online (Supabase Storage, private bucket "memories", one folder per person)
const memPath = id => 'memories/' + auth.user.id + '/' + id + '.jpg';
let uploading = false, upErr = ''; const cloudTried = {};
function cloudPhoto(id) {
  if (!auth || !cloudOn() || cloudTried[id]) return; cloudTried[id] = 1;
  const isMine = db.places.some(p => (p.memories || []).some(m => m.id === id && m.cloud)); if (!isMine) return;
  ensureFresh().then(() => fetch(SBURL + '/storage/v1/object/authenticated/' + memPath(id), { headers: { apikey: SBKEY, Authorization: 'Bearer ' + auth.access_token } }))
    .then(r => r.ok ? r.blob() : null).then(b => { if (b && b.size) { idb.put(id, b).catch(() => {}); photoUrls[id] = URL.createObjectURL(b); render(); } }).catch(() => { delete cloudTried[id]; });
}
async function uploadMemories() {
  if (!auth || !cloudOn() || uploading) return; uploading = true;
  try {
    for (const p of db.places) for (const m of (p.memories || [])) {
      if (m.cloud) continue; const b = await idb.get(m.id).catch(() => null); if (!b) continue;
      await ensureFresh();
      const r = await fetch(SBURL + '/storage/v1/object/' + memPath(m.id), { method: 'POST', headers: { apikey: SBKEY, Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: b });
      if (r.ok) { m.cloud = true; upErr = ''; save(); } else { upErr = r.status + ' ' + (await r.text().catch(() => '')).slice(0, 80); if (ui.tab === 'friends' || ui.page === 'settings') render(); break; }
    }
  } catch (e) { upErr = 'network: ' + (e && e.message || e); } finally { uploading = false; if (ui.tab === 'friends' || ui.page === 'settings') render(); }
}
function deleteCloudMemory(id) {
  if (!auth || !cloudOn()) return;
  ensureFresh().then(() => fetch(SBURL + '/storage/v1/object/memories', { method: 'DELETE', headers: { apikey: SBKEY, Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [auth.user.id + '/' + id + '.jpg'] }) })).catch(() => {});
}
async function deleteAllCloudMemories() {
  try {
    await ensureFresh(); const h = { apikey: SBKEY, Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'application/json' };
    for (let round = 0; round < 20; round++) {
      const list = await (await fetch(SBURL + '/storage/v1/object/list/memories', { method: 'POST', headers: h, body: JSON.stringify({ prefix: auth.user.id, limit: 100 }) })).json();
      if (!Array.isArray(list) || !list.length) break;
      await fetch(SBURL + '/storage/v1/object/memories', { method: 'DELETE', headers: h, body: JSON.stringify({ prefixes: list.map(f => auth.user.id + '/' + f.name) }) });
    }
  } catch (e) { }
}
async function deleteAccount() {
  await deleteAllCloudMemories();
  try { await sbFetch('/rest/v1/rpc/sitio_delete_me', { method: 'POST', body: '{}' }, true); }
  catch (e) { flash('Couldn’t delete your account: ' + friendly(e)); return; }
  setAuth(null); syncState = ''; isAdmin = false; adminChecked = false;
  try { localStorage.removeItem(STORE_KEY); } catch (e) { }
  db = loadDb(); resnap(); save(); ui.page = null; lastMapKey = '';
  toast('Account deleted', null); render();
}
// Changing the password from Account needs the current one first, so a borrowed phone can't take over the account
async function changePasswordChecked(cur, pw) {
  const d = ui.dialog; if (!d || d.type !== 'chpass' || !auth) return;
  const err = m => { d.err = m; d.busy = false; render(); };
  if (!cur) return err('Enter your current password.');
  if (!pw || pw.length < 8) return err('Your new password needs at least 8 characters.');
  if (pw === cur) return err('Choose a password different from your current one.');
  d.busy = true; d.err = null; render();
  try { setAuth(await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: auth.user.email, password: cur }) })); }
  catch (e) { return err(/invalid login credentials/i.test(e.message) ? 'Your current password isn’t right.' : friendly(e)); }
  try { await sbFetch('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: pw }) }, true); ui.dialog = null; toast('Password changed', null); render(); }
  catch (e) { err(friendly(e)); }
}
// Changing email also needs the current password; Supabase then emails a confirmation link (and tells the old address)
async function changeEmailChecked(email, cur) {
  const d = ui.dialog; if (!d || d.type !== 'chemail' || !auth) return;
  const err = m => { d.err = m; d.busy = false; render(); };
  email = (email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Enter a valid email.');
  if (email === (auth.user.email || '').toLowerCase()) return err('That’s already your email.');
  if (!cur) return err('Enter your current password.');
  d.busy = true; d.err = null; render();
  try { setAuth(await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: auth.user.email, password: cur }) })); }
  catch (e) { return err(/invalid login credentials/i.test(e.message) ? 'Your current password isn’t right.' : friendly(e)); }
  try { await sbFetch('/auth/v1/user?redirect_to=' + encodeURIComponent(appUrl()), { method: 'PUT', body: JSON.stringify({ email }) }, true); d.busy = false; d.sent = email; render(); }
  catch (e) { err(/already|registered|exists/i.test(e.message || '') ? 'That email already has a Sitio account.' : friendly(e)); }
}
async function sendResetEmail() {
  if (!auth) return;
  try { await sbFetch('/auth/v1/recover?redirect_to=' + encodeURIComponent(appUrl()), { method: 'POST', body: JSON.stringify({ email: auth.user.email }) }); ui.dialog = null; toast('Reset link sent to ' + auth.user.email, null); render(); }
  catch (e) { flash(friendly(e)); }
}
async function changePassword(pw) {
  if (!pw || pw.length < 8) { flash('Your password needs at least 8 characters.'); return; }
  try { await sbFetch('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: pw }) }, true); toast('Password changed', null); }
  catch (e) { flash(friendly(e)); }
}
async function logout() {
  memberState = null; ui.invData = null; ui.inviter = null;
  try { await sbFetch('/auth/v1/logout', { method: 'POST' }, true); } catch (e) { }
  setAuth(null); syncState = ''; isAdmin = false; adminChecked = false;
  try { localStorage.removeItem(STORE_KEY); } catch (e) { }
  db = loadDb(); resnap(); save(); ui.page = null; ui.selected = null; ui.sheet = null; lastMapKey = '';
  toast('Logged out', null); render();
}
// Links from emails (confirm sign-up, reset password) arrive with the login in the address
function readAuthHash() {
  const h = location.hash; if (!/access_token=|error_description=/.test(h)) return;
  const q = new URLSearchParams(h.slice(1)); history.replaceState(null, '', location.pathname);
  if (q.get('error_description')) { flash(q.get('error_description')); return; }
  const s = { access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: +q.get('expires_in') || 3600, expires_at: +q.get('expires_at') || 0 };
  sbFetch('/auth/v1/user', { headers: { Authorization: 'Bearer ' + s.access_token } }).then(u => {
    s.user = u; setAuth(s);
    if (q.get('type') === 'recovery') ui.dialog = { type: 'text', title: 'Choose a new password', text: 'At least 8 characters.', fields: [{ ph: 'New password', type: 'password' }], ok: v => changePassword(v[0]) };
    else toast('Email confirmed. You’re logged in.', null);
    sync(); render();
  }).catch(e => flash(friendly(e)));
}

// Sheets: drag the top part down to close
let sd = null;
// Swipe from the left edge to go back (like iPhone Settings), and slide along the dock to switch tabs
let edge = null, dock = null;
document.addEventListener('touchstart', e => {
  const t = e.touches[0]; if (!t || e.touches.length > 1) return;
  if (e.target.closest && e.target.closest('.tabbar')) { dock = { x: t.clientX }; return; }
  const pg = [...uiEl.querySelectorAll(':scope > .page[data-sk^="p:"]:not(.page-out)')].pop();
  if (t.clientX < 28 && pg && pg.dataset.sk !== 'p:null' && pg.querySelector('[data-act="closepage"]') && !ui.dialog && !ui.sheet) edge = { pg, x: t.clientX, y: t.clientY, dx: 0, on: false };
}, { passive: true });
document.addEventListener('touchmove', e => {
  const t = e.touches[0]; if (!t) return;
  if (dock) { if (Math.abs(t.clientX - dock.x) < 12) return; dock.moved = true;
    const el = document.elementFromPoint(t.clientX, Math.min(t.clientY, innerHeight - 20)), b = el && el.closest && el.closest('.tabbar [data-act="tab"]');
    if (b) { dock.to = b; uiEl.querySelectorAll('.tabbar [data-act="tab"]').forEach(x => x.classList.toggle('scrub', x === b)); } return; }
  if (!edge) return; const dx = t.clientX - edge.x, dy = t.clientY - edge.y;
  if (!edge.on && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) { edge = null; return; }
  if (dx > 6) { edge.on = true; edge.dx = dx; edge.pg.style.transition = 'none'; edge.pg.style.transform = `translateX(${dx}px)`; edge.pg.style.boxShadow = '-12px 0 30px rgba(0,0,0,.35)'; }
}, { passive: true });
document.addEventListener('touchend', () => {
  if (dock) { const d = dock; dock = null; if (d.moved && d.to) { d.to.classList.remove('scrub'); d.to.click(); } return; }
  if (!edge) return; const { pg, dx, on } = edge; edge = null; if (!on) return;
  if (dx > Math.min(110, innerWidth * 0.28)) { const b = pg.querySelector('[data-act="closepage"]'); if (b) b.click(); }
  else { pg.style.transition = 'transform .22s cubic-bezier(.2,.85,.25,1)'; pg.style.transform = ''; setTimeout(() => { pg.style.boxShadow = ''; }, 220); }
});
// Phones: pull a pop-up down to close it, from anywhere on it (rows included) once it's scrolled to the top
let st = null;
uiEl.addEventListener('touchstart', e => {
  const sh = e.target.closest('.sheet'); if (!sh || e.touches.length > 1 || e.target.closest('input,textarea,.mem-strip,.ms-row,.pf-chips')) { st = null; return; }
  const t = e.touches[0]; st = { sh, x: t.clientX, y: t.clientY, top: sh.scrollTop <= 0, on: false, dy: 0 };
}, { passive: true });
uiEl.addEventListener('touchmove', e => {
  if (!st) return; const t = e.touches[0], dy = t.clientY - st.y, dx = t.clientX - st.x;
  if (!st.on) {
    if (!st.top || st.sh.scrollTop > 0 || dy < -4 || Math.abs(dx) > Math.abs(dy) + 4) { st = null; return; }
    if (dy < 8) return; st.on = true; st.y = t.clientY - 8;
  }
  e.preventDefault(); st.dy = Math.max(0, t.clientY - st.y); st.sh.style.transition = 'none'; st.sh.style.transform = `translateY(${st.dy}px)`;
}, { passive: false });
uiEl.addEventListener('touchend', () => { if (!st) return; const s = st; st = null; if (!s.on) return; sd = { sh: s.sh, dy: s.dy, on: true }; sdEnd(); });
uiEl.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch') return;
  const sh = e.target.closest('.sheet'); if (!sh || e.target.closest('input,textarea,button,a,label')) return;
  if (sh.scrollTop > 0 && !e.target.closest('.grab')) return;
  sd = { sh, y: e.clientY, dy: 0, id: e.pointerId };
});
uiEl.addEventListener('pointermove', e => {
  if (!sd || e.pointerId !== sd.id) return; const dy = e.clientY - sd.y;
  if (dy <= 0 && !sd.on) return; if (!sd.on && dy < 8) return;
  sd.on = true; sd.dy = Math.max(0, dy); sd.sh.style.transition = 'none'; sd.sh.style.transform = `translateY(${sd.dy}px)`;
});
const sdEnd = () => {
  if (!sd) return; const { sh, dy, on } = sd; sd = null; if (!on) return;
  if (dy > 90) {
    sh.style.transition = 'transform .2s ease'; sh.style.transform = 'translateY(100%)';
    const close = sh.dataset.swipeclose;
    setTimeout(() => { if (close === 'closeall') { ui.fprof = null; ui.sheet = null; ui.fspot = null; } else if (close === 'closefprof') { ui.fprof = null; } else if (close === 'closeadmin') { ui.adminSheet = null; ui.wSel = null; } else { ui.sheet = null; ui.selected = null; ui.add = null; ui.pinMode = false; } render(); }, 180);
  } else { sh.style.transition = 'transform .2s ease'; sh.style.transform = ''; }
  const block = ev => { ev.stopPropagation(); ev.preventDefault(); uiEl.removeEventListener('click', block, true); }; uiEl.addEventListener('click', block, true); setTimeout(() => uiEl.removeEventListener('click', block, true), 50);
};
uiEl.addEventListener('pointerup', sdEnd); uiEl.addEventListener('pointercancel', sdEnd);

/* ---------- start ---------- */
root.appendChild(mapApi.el); root.appendChild(uiEl);
mapApi.init();
resnap();
checkLevel();
/* ---------- Recap notifications ---------- */
const PUSHKEY = (window.SITIO_CONFIG || {}).pushKey || '';
const pushSupported = () => !!PUSHKEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && (STANDALONE || !IS_IOS);
let pushOn = false, pushBusy = false;
function b64urlToBytes(s) { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function pushSub() { try { const r = await navigator.serviceWorker.ready; return await r.pushManager.getSubscription(); } catch (e) { return null; } }
async function refreshPushState() { if (!pushSupported()) return; const s = await pushSub(); const on = !!s && Notification.permission === 'granted'; if (on !== pushOn) { pushOn = on; render(); } }
async function enablePush() {
  if (!auth) { flash('Log in first so we know where to send it.'); return; }
  if (pushBusy) return; pushBusy = true;
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { flash(perm === 'denied' ? 'Notifications are blocked. Turn them on for Sitio in your phone’s Settings → Notifications.' : 'No problem, you can turn them on later in Memory recaps.'); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(PUSHKEY) });
    await sbFetch('/rest/v1/sitio_push?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ endpoint: sub.endpoint, user_id: auth.user.id, sub: sub.toJSON() }) }, true);
    pushOn = true; toast('Recap notifications on', null);
    sbFetch('/functions/v1/sitio-push', { method: 'POST', body: JSON.stringify({ test: true }) }, true).catch(() => { });
  } catch (e) { flash('Couldn’t turn on notifications: ' + friendly(e)); }
  finally { pushBusy = false; render(); }
}
async function disablePush() {
  const s = await pushSub();
  if (s) { try { if (auth) await sbFetch('/rest/v1/sitio_push?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE' }, true); } catch (e) { } try { await s.unsubscribe(); } catch (e) { } }
  pushOn = false; toast('Recap notifications off', null); render();
}
const pushIdle = () => !ui.dialog && !ui.install && !ui.sheet && !ui.page && ui.tour == null;
function askPush(key, force, tries = 0) {
  if (!pushSupported() || !auth || Notification.permission === 'denied') return;
  try { if (localStorage.getItem(key)) return; } catch (e) { }
  if (seenOnce('pushAsk')) return;
  if (!popReady()) { if (tries < 240) setTimeout(() => askPush(key, force, tries + 1), 600); return; }
  if (pushOn && !force) return;
  if (!pushIdle()) { if (tries < 240) setTimeout(() => askPush(key, force, tries + 1), 600); return; }
  // only ask once the notification setup exists online, so nobody is asked before it can work
  pushReady().then(ok => { if (!ok || !pushIdle()) return; try { localStorage.setItem(key, '1'); } catch (e) { } markOnce('pushAsk'); ui.dialog = { type: 'pushask' }; render(); });
}
let pushReadyP = null;
function pushReady() { return pushReadyP || (pushReadyP = sbFetch('/rest/v1/sitio_push?select=endpoint&limit=1', {}, true).then(() => true, () => { pushReadyP = null; return false; })); }
// The ask on opening: 2nd logged-in open; 3rd for the two accounts that get the demo recap first; next open for the admin (test)
function openPushAsk() {
  if (!pushSupported() || !auth) return;
  let n = 0; try { n = (+localStorage.getItem('sitio.opens') || 0) + 1; localStorage.setItem('sitio.opens', String(n)); } catch (e) { }
  const decide = (tries = 0) => {
    if (!auth) return;
    if (!adminKnown && tries < 30) return setTimeout(() => decide(tries + 1), 500);
    if (!auth.user.created_at && tries < 30) {
      if (tries === 0) sbFetch('/auth/v1/user', {}, true).then(u => { if (u && u.created_at && auth) { auth.user.created_at = u.created_at; try { localStorage.setItem('sitio.auth', JSON.stringify(auth)); } catch (e) { } } }).catch(() => { });
      return setTimeout(() => decide(tries + 1), 500);
    }
    const made = Date.parse(auth.user.created_at || '');
    const need = made && made < DEMO_CUTOFF ? 3 : 2;
    if (n >= need) askPush('sitio.pushAsk.open');
  };
  setTimeout(decide, 1200);
}
function memoryPushAsk() { askPush('sitio.pushAsk.mem'); }
setTimeout(() => { refreshPushState(); openPushAsk(); }, 400);
function adminPushPreview(tries = 0) {
  return; // retired
  try { if (localStorage.getItem('sitio.pushPreviewND5')) return; } catch (e) { }
  if (!auth || !pushSupported()) return;
  if ((!adminKnown || !pushOn) && tries < 40) return setTimeout(() => adminPushPreview(tries + 1), 500);
  if (!isAdmin || !pushOn) return;
  try { localStorage.setItem('sitio.pushPreviewND5', '1'); } catch (e) { }
  sbFetch('/functions/v1/sitio-push', { method: 'POST', body: JSON.stringify({ test: true, preview: { y: 2026, k: 5 }, delay: 20 }) }, true)
    .then(r => flash(r && r.sent ? 'Preview notification sent to ' + r.sent + ' phone' + (r.sent === 1 ? '' : 's') + '.' : 'Preview didn’t send: ' + JSON.stringify(r), 60000))
    .catch(e => flash('Preview failed: ' + friendly(e) + (e.status ? ' (' + e.status + ')' : ''), 60000));
  toast('Lock your phone: the Nov / Dec notification arrives in about 20 seconds', null);
}
setTimeout(adminPushPreview, 1500);
// Google's terms allow keeping coordinates from Places for 30 days, so places found through Google
// get their location refreshed (a few per visit) before it goes stale. The Google place ID can be kept.
let coordsRunning = false;
async function refreshCoords(tries = 0) {
  if (coordsRunning) return; if (!mapApi.google) { if (tries < 30) setTimeout(() => refreshCoords(tries + 1), 2000); return; }
  const missing = db.places.filter(p => p.googleId && !hasCoords(p));
  const due = missing.slice(0, 60).concat(db.places.filter(p => p.googleId && hasCoords(p) && Date.now() - (p.coordsAt || 0) > 25 * 864e5).slice(0, 15)); if (!due.length) return;
  coordsRunning = true;
  try {
    const { Place } = await google.maps.importLibrary('places');
    for (const p of due) {
      try { const pl = new Place({ id: p.googleId }); await pl.fetchFields({ fields: ['location'] }); if (pl.location) { p.lat = pl.location.lat(); p.lng = pl.location.lng(); } p.coordsAt = Date.now(); }
      catch (e) { if (/NOT_FOUND|not found/i.test(String(e && e.message))) p.coordsAt = Date.now(); }
    }
    save(); lastMapKey = ''; render();
  } catch (e) { } finally { coordsRunning = false; }
}
setTimeout(refreshCoords, 1500);
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'recap') setTimeout(() => { if (/#friends/.test(e.data.url || '')) openFriendsTab(); else if (/#lists/.test(e.data.url || '')) openListsTab(); else if (/#totry/.test(e.data.url || '')) { ui.tab = 'totry'; ui.page = null; ui.sheet = null; render(); takeShares(); } else if (!recapFromHash(e.data.url)) tryRecap(); }, 300); });

// One-off showcase for the admin account: the 2025 year recap on Home (or the latest past year with memories)
function adminShowcase(tries = 0) {
  return; // retired: the one-off recap showcase is done
  try { if (localStorage.getItem('sitio.previewDemo2')) return; } catch (e) { }
  if (!isAdmin) { if (tries < 120) setTimeout(() => adminShowcase(tries + 1), 500); return; }
  if (ui.dialog || ui.install || ui.sheet || ui.page || ui.tour != null) { if (tries < 240) setTimeout(() => adminShowcase(tries + 1), 500); return; }
  const show = s => { if (!openSharedRecap(s)) return false; try { localStorage.setItem('sitio.previewDemo2', '1'); } catch (e) { } ui.tab = 'home'; render(); return true; };
  // the real demo if it has been sent, otherwise the same recap built from this phone
  sbFetch('/rest/v1/rpc/sitio_get_share', { method: 'POST', body: JSON.stringify({ sid: DEMO_RECAP }) }).catch(() => null).then(d => {
    if (ui.dialog || ui.install || ui.sheet || ui.page || ui.tour != null) { setTimeout(() => adminShowcase(tries + 1), 1000); return; }
    if (d && d.t === 'recap' && show(d)) return;
    const per = recapPer(2026, 5), its = recapItems(per).filter(x => photoUrl(x.m.id));
    if (!its.length) { if (tries < 120) setTimeout(() => adminShowcase(tries + 1), 500); return; }
    try { localStorage.setItem('sitio.previewDemo2', '1'); } catch (e) { }
    ui.tab = 'home'; ui.dialog = { type: 'recap', per, shared: { f: db.user.name || '', items: its.map(x => ({ src: photoUrl(x.m.id), name: x.p.name, where: [x.p.area, cityOf(x.p) && cityOf(x.p).name].filter(Boolean).join(', '), at: x.m.at })) }, open: false, intro: true, introAt: Date.now() }; render();
  });
}
setTimeout(adminShowcase, 900);
setTimeout(checkMember, 300);
setTimeout(() => tryRecap(/[?&]demo=year/.test(location.search) ? 'year' : /[?&]demo=recap/.test(location.search)), 1000);
if (/[?&]demo=levelup/.test(location.search)) setTimeout(() => { ui.install = false; showLevelUp(Math.max(1, levelOf(spotCount()) + 1) % LEVELS.length || 1, true); }, 400);
readAuthHash();
readShared();
render();
sync();
setTimeout(() => { if (tourForced && !ui.install) startTour(); else maybeFirstTour(); }, 1500);
var hiddenAt = 0;
// New version check: when Sitio comes back to the front, reload if a newer version has been published
let verCheckAt = 0;
function checkVersion() {
  if (Date.now() - verCheckAt < 60000) return; verCheckAt = Date.now();
  fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(v => { v = (v || '').trim();
    if (!v || v === APP_VERSION || ui.sheet || ui.dialog || ui.page) return;
    // Reload once per new version (the server can take a few minutes to hand out the new files everywhere)
    let done = ''; try { done = sessionStorage.getItem('sitio.reloadedFor') || ''; } catch (e) { }
    if (done === v) return; try { sessionStorage.setItem('sitio.reloadedFor', v); } catch (e) { }
    const go = () => location.reload();
    try { const o = document.createElement('div'); o.className = 'upd-ov'; o.innerHTML = '<div><span class="upd-spin"></span>' + (window.SITIO_LANG === 'es' ? 'Actualizando…' : 'Updating…') + '</div>'; document.body.appendChild(o); } catch (e) { }
    if (window.caches) caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sitio-')).map(k => caches.delete(k)))).then(go, go); else go(); }).catch(() => {});
}
setTimeout(checkVersion, 4000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  sync(); setTimeout(takeShares, 1500); checkVersion();
  if (hiddenAt && Date.now() - hiddenAt > 10 * 60000) setTimeout(() => maybeNudge('open'), 800);
});
startLocation();
refreshHours();
setInterval(() => { lastMapKey = ''; render(); }, 60000);
window.addEventListener('resize', () => { if (ui.tour != null) placeTour(); });
window.addEventListener('hashchange', () => { readShared(); render(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
