// ============================================================
//  PAGE DE RENVOI — l'ancienne adresse (mximeio.github.io) mène à la nouvelle,
//  et EFFACE ce que Patrimoine y avait laissé sur l'appareil.
//
//  Pourquoi effacer : toutes les apps de mximeio.github.io partagent le même
//  stockage. Sans ça, la session et la copie hors ligne des données resteraient
//  lisibles par les autres apps, et quitter l'adresse ne protégerait rien.
//
//  🔴 Ce stockage est PARTAGÉ : on n'efface que ce qui porte le projet de CETTE
//  lignée. Jamais `getRegistrations()`, jamais toutes les caches, jamais la base
//  `firebaseLocalStorageDb` entière : Mosaïque, ASV et l'autre Patrimoine y sont.
//  🔴 Et on n'efface RIEN s'il reste des écritures hors ligne non envoyées.
// ============================================================

const LIGNEES = {
  dev: {
    adresse: 'https://patrimoine-dev-79e27.web.app/',
    projet: 'patrimoine-dev-79e27',
    apiKey: 'AIzaSyDr5JNNdXkusJ-J8lJvD3fau9-hX57S4LU',
  },
  prod: {
    adresse: 'https://patrimoine-mximeio.web.app/',
    projet: 'patrimoine-4e140',
    apiKey: 'AIzaSyAPyx7tOV4siixbnGWj045x8YZC1Nj7diU',
  },
};

// `null` ailleurs que sur les deux anciennes adresses : la page n'efface alors rien.
function ligneeDuChemin(chemin) {
  if (/^\/patrimoine-dev(\/|$)/.test(chemin)) return 'dev';
  if (/^\/patrimoine(\/|$)/.test(chemin)) return 'prod';
  return null;
}

// PROD et DEV nomment leurs caches pareil ; seul le numéro les distingue (DEV part de 900).
function cacheDeLaLignee(nom, lignee) {
  const m = /^patrimoine-(?:runtime-)?v(\d+)$/.exec(nom);
  return !!m && (Number(m[1]) >= 900 ? 'dev' : 'prod') === lignee;
}

function cleDeLaLignee(cle, lignee) {
  const { projet, apiKey } = LIGNEES[lignee];
  return cle === 'patrimoine.squelette.' + lignee
      || (cle.indexOf('firebase:') === 0 && cle.indexOf(':' + apiKey + ':') !== -1)
      || (cle.indexOf('firestore_') === 0 && cle.indexOf('/' + projet + '/') !== -1);
}

// Ouvre une base SANS la créer : absente, la demande est annulée et on rend `null`.
function ouvrirBase(nom) {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(nom);
    let absente = false;
    r.onupgradeneeded = () => { absente = true; r.transaction.abort(); };
    r.onsuccess = () => ok(r.result);
    r.onerror = (ev) => { if (absente) { ev.preventDefault(); ok(null); } else ko(r.error); };
    r.onblocked = () => ko(new Error('base occupée'));
  });
}

async function ecrituresEnAttente(nomBase) {
  const db = await ouvrirBase(nomBase);
  if (!db) return 0;
  try {
    if (!db.objectStoreNames.contains('mutations')) return 0;
    return await new Promise((ok, ko) => {
      const r = db.transaction('mutations').objectStore('mutations').count();
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  } finally { db.close(); }
}

function supprimerBase(nom) {
  return new Promise((ok) => {
    const r = indexedDB.deleteDatabase(nom);
    r.onsuccess = r.onerror = r.onblocked = () => ok();
  });
}

async function oublierSession(apiKey) {
  const db = await ouvrirBase('firebaseLocalStorageDb');
  if (!db) return;
  try {
    if (!db.objectStoreNames.contains('firebaseLocalStorage')) return;
    await new Promise((ok) => {
      const t = db.transaction('firebaseLocalStorage', 'readwrite');
      t.objectStore('firebaseLocalStorage').delete('firebase:authUser:' + apiKey + ':[DEFAULT]');
      t.oncomplete = t.onerror = t.onabort = () => ok();
    });
  } finally { db.close(); }
}

// Rend `true` si l'appareil est nettoyé, `false` s'il reste des écritures à envoyer (rien n'est alors effacé).
async function nettoyer(lignee) {
  const { projet, apiKey } = LIGNEES[lignee];
  const base = 'firestore/[DEFAULT]/' + projet + '/main';
  if (await ecrituresEnAttente(base) > 0) return false;
  await supprimerBase(base);
  await oublierSession(apiKey);
  Object.keys(localStorage).filter((c) => cleDeLaLignee(c, lignee)).forEach((c) => localStorage.removeItem(c));
  if (window.caches) {
    const noms = await caches.keys();
    await Promise.all(noms.filter((n) => cacheDeLaLignee(n, lignee)).map((n) => caches.delete(n)));
  }
  if (navigator.serviceWorker) {
    const reg = await navigator.serviceWorker.getRegistration('./');
    // Seulement celui de CE dossier : un service worker d'une autre app n'a pas la même portée.
    if (reg && new URL(reg.scope).pathname === location.pathname.replace(/[^/]*$/, '')) await reg.unregister();
  }
  return true;
}

async function renvoyer() {
  const lignee = ligneeDuChemin(location.pathname);
  const adresse = LIGNEES[lignee || 'prod'].adresse + location.hash;
  const montrer = (id) => { document.getElementById(id).hidden = false; };
  const lien = document.getElementById('lien');
  lien.href = adresse;
  lien.textContent = LIGNEES[lignee || 'prod'].adresse.replace(/^https:\/\/|\/$/g, '');
  if (!lignee) return;

  let propre = false, enAttente = false;
  try { propre = await nettoyer(lignee); enAttente = !propre; } catch (e) { console.warn('[renvoi] nettoyage incomplet', e); }
  if (enAttente) { montrer('en-attente'); return; }

  // App installée : changer d'adresse y ouvrirait une fenêtre de navigateur dans l'app. On explique à la place.
  const installee = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (installee) { montrer('suite-installee'); return; }
  montrer('suite-navigateur');
  setTimeout(() => location.replace(adresse), 1500);
}

if (typeof document !== 'undefined' && document.getElementById('lien')) renvoyer();
