// طبقة البيانات المشتركة لدورك: Firebase (مباشر بين الأجهزة) أو وضع تجريبي محلي
(function () {
  const C = window.DORAK_CONFIG || {};
  const KEY = 'dorak:' + (C.storeId || 'demo');
  const subs = [], authSubs = [];
  let orders = {}, api = null;
  const fb = C.firebase || {};
  const D = { mode: (fb.apiKey && fb.databaseURL) ? 'connecting' : 'local', ready: false, user: null };
  window.Dorak = D;

  if (C.brandColor) document.documentElement.style.setProperty('--hot', C.brandColor);

  D.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  D.mmss = ms => { const t = Math.max(0, Math.floor(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

  function emit() { D.ready = true; subs.forEach(f => { try { f(orders); } catch (e) { console.error(e); } }); }
  D.on = f => { subs.push(f); if (D.ready) f(orders); };
  D.onAuth = f => { authSubs.push(f); if (D.mode === 'local' || D.user) f(D.user); };
  D.all = () => orders;
  D.get = id => orders[id];
  D.list = () => Object.values(orders).filter(o => o && o.n).sort((a, b) => a.t0 - b.t0);

  function nextNum() { let m = (C.startNumber || 101) - 1; for (const k in orders) m = Math.max(m, orders[k].n || 0); return m + 1; }

  D.create = ({ name = '', note = '' } = {}) => {
    const n = nextNum();
    const o = { id: String(n), n, name: String(name).slice(0, 40), note: String(note).slice(0, 80), s: 0, t0: Date.now() };
    api.set(o.id, o); return o;
  };
  D.advance = id => { const o = orders[id]; if (!o || o.s >= 3) return; const s = o.s + 1; api.update(id, { s, ['t' + s]: Date.now() }); };
  D.back = id => { const o = orders[id]; if (!o || o.s <= 0) return; api.update(id, { s: o.s - 1, ['t' + o.s]: null, ack: null }); };
  D.update = (id, p) => api.update(id, p);
  D.remove = id => api.remove(id);
  D.clear = () => api.clear();

  D.avgPrepMs = () => {
    const d = D.list().filter(o => o.t2 && o.t0);
    return d.length ? d.reduce((a, o) => a + (o.t2 - o.t0), 0) / d.length : (C.avgPrepMinutes || 4) * 60000;
  };
  D.ahead = id => { const o = orders[id]; if (!o) return 0; return D.list().filter(x => x.s < 2 && x.t0 < o.t0).length; };
  D.etaMin = id => {
    const o = orders[id]; if (!o || o.s >= 2) return 0;
    const left = D.avgPrepMs() * (D.ahead(id) + 1) - (Date.now() - o.t0);
    return Math.max(1, Math.ceil(left / 60000));
  };

  // ---------- وضع تجريبي: نفس الجهاز (تبويبات/إطارات) ----------
  function initLocal() {
    D.mode = 'local';
    let bc = null;
    try { bc = new BroadcastChannel(KEY); } catch (e) {}
    try { orders = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { orders = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(orders)); } catch (e) {} if (bc) bc.postMessage({ type: 'state', orders }); };
    if (bc) {
      bc.onmessage = e => {
        const m = e.data || {};
        if (m.type === 'state') { orders = m.orders || {}; try { localStorage.setItem(KEY, JSON.stringify(orders)); } catch (_) {} emit(); }
        else if (m.type === 'hello' && Object.keys(orders).length) bc.postMessage({ type: 'state', orders });
      };
      bc.postMessage({ type: 'hello' });
    }
    window.addEventListener('storage', e => { if (e.key === KEY) { try { orders = JSON.parse(e.newValue || '{}') || {}; } catch (_) {} emit(); } });
    api = {
      set: (id, o) => { orders[id] = o; save(); emit(); },
      update: (id, p) => { const o = orders[id]; if (!o) return; for (const k in p) { if (p[k] === null) delete o[k]; else o[k] = p[k]; } save(); emit(); },
      remove: id => { delete orders[id]; save(); emit(); },
      clear: () => { orders = {}; save(); emit(); }
    };
    setTimeout(emit, 0);
    authSubs.forEach(f => f(null));
  }

  // ---------- وضع مباشر: Firebase Realtime Database ----------
  function load(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  async function initFirebase() {
    const v = 'https://www.gstatic.com/firebasejs/10.12.2/';
    await load(v + 'firebase-app-compat.js');
    await Promise.all([load(v + 'firebase-database-compat.js'), load(v + 'firebase-auth-compat.js')]);
    firebase.initializeApp(C.firebase);
    D.mode = 'live';
    const ref = firebase.database().ref('stores/' + C.storeId + '/orders');
    ref.on('value', snap => { orders = snap.val() || {}; emit(); });
    api = {
      set: (id, o) => ref.child(id).set(o),
      update: (id, p) => ref.child(id).update(p),
      remove: id => ref.child(id).remove(),
      clear: () => ref.remove()
    };
    firebase.auth().onAuthStateChanged(u => { D.user = u; authSubs.forEach(f => f(u)); });
    D.signIn = (e, p) => firebase.auth().signInWithEmailAndPassword(e, p);
    D.signOut = () => firebase.auth().signOut();
  }

  if (fb.apiKey && fb.databaseURL) initFirebase().catch(e => { console.error('Firebase', e); initLocal(); });
  else initLocal();
})();
