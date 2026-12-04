// Data layer. Two interchangeable backends with the same small API:
//   FirebaseStore - real multiplayer across devices (Firebase Realtime Database)
//   LocalStore    - demo mode: several browser tabs on ONE computer act as devices
// Games never talk to the backend directly, so swapping or adding backends later
// doesn't touch any game code.

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';

export async function createStore(config) {
  if (config && config.apiKey && config.databaseURL) {
    try {
      return await FirebaseStore.create(config);
    } catch (e) {
      console.error('Firebase failed, falling back to demo mode', e);
      const s = new LocalStore();
      s.error = e.message || String(e);
      return s;
    }
  }
  return new LocalStore();
}

// Firebase rejects undefined values and drops empty objects/arrays; normalise the same way everywhere.
export function clean(v) {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) {
    const a = v.map(clean).filter((x) => x !== null);
    return a.length ? a : null;
  }
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      const c = clean(x);
      if (c !== null) o[k] = c;
    }
    return Object.keys(o).length ? o : null;
  }
  if (typeof v === 'number' && !isFinite(v)) return null;
  return v;
}

class FirebaseStore {
  static async create(cfg) {
    const appM = await import(FB + 'firebase-app.js');
    const dbM = await import(FB + 'firebase-database.js');
    const authM = await import(FB + 'firebase-auth.js');
    const app = appM.initializeApp(cfg);
    const auth = authM.getAuth(app);
    await authM.signInAnonymously(auth);
    const s = new FirebaseStore();
    s.m = dbM;
    s.db = dbM.getDatabase(app);
    s.uid = auth.currentUser.uid;
    s.offset = 0;
    dbM.onValue(dbM.ref(s.db, '.info/serverTimeOffset'), (snap) => (s.offset = snap.val() || 0));
    return s;
  }
  get mode() { return 'online'; }
  ref(p) { return this.m.ref(this.db, p); }
  now() { return Date.now() + this.offset; }
  async get(p) { return (await this.m.get(this.ref(p))).val(); }
  set(p, v) { return this.m.set(this.ref(p), clean(v)); }
  update(p, obj) {
    const o = {};
    for (const [k, v] of Object.entries(obj)) o[k] = clean(v);
    return this.m.update(this.ref(p), o);
  }
  remove(p) { return this.m.remove(this.ref(p)); }
  push(p, v) { return this.m.push(this.ref(p), clean(v)); }
  on(p, cb) { return this.m.onValue(this.ref(p), (snap) => cb(snap.val())); }
  onDisconnectUpdate(p, v) { this.m.onDisconnect(this.ref(p)).update(v); }
  // Calls cb every time the connection is (re)established, so presence can be re-registered.
  onConnected(cb) { return this.m.onValue(this.ref('.info/connected'), (s) => s.val() && cb()); }
  storage() { return localStorage; } // one identity per browser
}

// ---------- Demo backend: localStorage + BroadcastChannel ----------
let seq = 0;
function sortableId() {
  return Date.now().toString(36).padStart(9, '0') + (seq++).toString(36).padStart(3, '0') + Math.random().toString(36).slice(2, 6);
}

class LocalStore {
  constructor() {
    this.key = 'fgn-demo-db';
    this.listeners = new Set();
    // The 'storage' event fires in other tabs once the new data is actually visible to them.
    window.addEventListener('storage', (e) => { if (e.key === this.key) this._fire(); });
    let id = sessionStorage.getItem('fgn-demo-uid'); // each tab = a separate "device"
    if (!id) { id = 'd' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('fgn-demo-uid', id); }
    this.uid = id;
  }
  get mode() { return 'local'; }
  now() { return Date.now(); }
  storage() { return sessionStorage; }
  _read() { try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch { return {}; } }
  _write(t) {
    localStorage.setItem(this.key, JSON.stringify(clean(t) || {}));
    this._fire();
  }
  _parts(p) { return p.split('/').filter(Boolean); }
  _getAt(t, p) {
    let n = t;
    for (const k of this._parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; }
    return n === undefined ? null : n;
  }
  _setAt(t, p, v) {
    const parts = this._parts(p);
    let n = t;
    for (let i = 0; i < parts.length - 1; i++) {
      if (n[parts[i]] == null || typeof n[parts[i]] !== 'object') n[parts[i]] = {};
      n = n[parts[i]];
    }
    const last = parts[parts.length - 1];
    if (v === null) delete n[last]; else n[last] = v;
  }
  async get(p) { return clean(this._getAt(this._read(), p)); }
  async set(p, v) { const t = this._read(); this._setAt(t, p, clean(v)); this._write(t); }
  async update(p, obj) {
    const t = this._read();
    for (const [k, v] of Object.entries(obj)) this._setAt(t, p + '/' + k, clean(v));
    this._write(t);
  }
  async remove(p) { return this.set(p, null); }
  push(p, v) {
    const k = sortableId();
    const pr = this.set(p + '/' + k, v);
    pr.key = k;
    return pr;
  }
  on(p, cb) {
    const l = { p, cb, last: undefined };
    this.listeners.add(l);
    setTimeout(() => this._fireOne(l, this._read()), 0);
    return () => this.listeners.delete(l);
  }
  onConnected(cb) { setTimeout(cb, 0); return () => {}; }
  onDisconnectUpdate(p, v) {
    window.addEventListener('pagehide', () => {
      const t = this._read();
      for (const [k, x] of Object.entries(v)) this._setAt(t, p + '/' + k, x);
      localStorage.setItem(this.key, JSON.stringify(clean(t) || {}));
    });
  }
  _fireOne(l, t) {
    const v = clean(this._getAt(t, l.p));
    const s = JSON.stringify(v);
    if (s !== l.last) { l.last = s; l.cb(v); }
  }
  _fire() { const t = this._read(); for (const l of [...this.listeners]) this._fireOne(l, t); }
}
