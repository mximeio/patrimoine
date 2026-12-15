/* ============================================================
   Service worker — mode hors ligne (introduit en v522)

   Rôle : mettre en cache la coquille de l'app (HTML, CSS, JS,
   manifest, icônes) et les dépendances CDN pour que la PWA
   démarre et fonctionne sans réseau. Les DONNÉES, elles, sont
   déjà hors ligne via la persistance Firestore (adapter.js,
   enablePersistence) : ce fichier ne s'occupe QUE des fichiers.

   Mise à jour : la chaîne de version ci-dessous est un PLACEHOLDER,
   réécrite par le workflow GitHub à chaque publication — dans ce
   fichier ET dans index.html, qui portent donc toujours le même
   numéro. Depuis la v615 il n'y a PLUS de sed de bump local, et
   rien à maintenir à la main ici (cf. CLAUDE.md §8). Un changement
   de version change le contenu de ce fichier → le navigateur installe
   un nouveau SW en arrière-plan → l'app affiche le toast PERSISTANT
   « Nouvelle version disponible » (voir app.js) → « Mettre à jour »
   envoie SKIP_WAITING ici, controllerchange recharge la page.
   Pas de « Plus tard » (v548) : les utilisateurs ne ferment jamais
   la PWA, le toast reste donc jusqu'à la mise à jour volontaire.

   Jamais intercepté : les domaines Firebase (Firestore/Auth
   temps réel gèrent eux-mêmes leur hors-ligne), et sw.js
   lui-même n'est jamais mis en cache (le navigateur doit
   toujours pouvoir détecter une nouvelle version).
   ============================================================ */

const BUILD = '?v=614'; // placeholder, réécrit par le workflow
const VERSION = BUILD.replace('?v=', 'v');
const CACHE = 'patrimoine-' + VERSION;
const RUNTIME = 'patrimoine-runtime-' + VERSION;

// --- Coquille de l'app (même origine) — URLs identiques à index.html ---
// index.html est mis en cache à part, à l'installation (cf. `install`).
const APP_SHELL = [
  'styles.css?v=614',
  'manifest.json?v=614',
  'manifest-dev.json?v=614',
  'apple-touch-icon.png?v=614',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'js/config.js?v=614',
  'js/utils.js?v=614',
  'js/adapter.js?v=614',
  'js/compute.js?v=614',
  'js/ui.js?v=614',
  'js/dnd.js?v=614',
  'js/auth.js?v=614',
  'js/settings.js?v=614',
  'js/backups.js?v=614',
  'js/checking.js?v=614',
  'js/savings.js?v=614',
  'js/physical.js?v=614',
  'js/investments.js?v=614',
  'js/consolidated.js?v=614',
  'js/search.js?v=614',
  'js/charges.js?v=614',
  'js/app.js?v=614',
];

// --- Dépendances CDN (versions pinées, immuables) ---
// index.html les charge avec crossorigin="anonymous" + SRI : il faut donc
// mettre en cache des réponses CORS COMPLÈTES (une réponse opaque ferait
// échouer le contrôle d'intégrité). unpkg et gstatic servent tous deux
// Access-Control-Allow-Origin: *.
const CDN = [
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
  'https://unpkg.com/prop-types@15.8.1/prop-types.min.js',
  'https://unpkg.com/recharts@2.12.7/umd/Recharts.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js',
];

// --- Domaines JAMAIS interceptés (temps réel Firebase) ---
const PASSTHROUGH_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'www.googleapis.com',
  'firebaseinstallations.googleapis.com',
];

self.addEventListener('install', (event) => {
  // PAS de skipWaiting ici : le nouveau SW attend sagement que
  // l'utilisateur choisisse « Recharger » (ou le prochain démarrage).
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // La page d'abord, et demandée au SERVEUR (`reload`) : le cache du navigateur peut en garder une ancienne (10 min sur GitHub
    // Pages). C'est elle qui ouvre l'app et qui porte les `?v=` des autres fichiers : si elle n'est pas de CETTE version,
    // l'installation échoue, l'ancienne version reste en place, et le navigateur retentera.
    const page = await fetch('index.html', { cache: 'reload' });
    if (!page.ok || (await page.clone().text()).indexOf('content="' + BUILD + '"') === -1) {
      throw new Error('index.html absent ou d\'une autre version que ' + VERSION);
    }
    await cache.put('index.html', page);
    await cache.addAll(APP_SHELL);
    await Promise.all(CDN.map(async (url) => {
      const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!resp.ok) throw new Error('Pré-cache CDN échoué : ' + url);
      await cache.put(url, resp);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Purge des caches des versions précédentes
    const names = await caches.keys();
    await Promise.all(names.map((n) => {
      if (n.indexOf('patrimoine-') === 0 && n !== CACHE && n !== RUNTIME) {
        return caches.delete(n);
      }
      return null;
    }));
    // Prend la main sur les onglets ouverts (le reload post-mise à jour
    // est déclenché côté page par controllerchange, avec garde-fou pour
    // ne PAS recharger lors de la toute première installation).
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (PASSTHROUGH_HOSTS.indexOf(url.hostname) !== -1) return;
  // Firebase Hosting réserve `/__/` sur chaque site (page « Mot de passe
  // oublié » : /__/auth/action). Le site y est servi à la RACINE, donc ce
  // service worker la verrait passer et la rangerait à la place de l'app.
  if (url.origin === self.location.origin && url.pathname.indexOf('/__/') === 0) return;

  // Ouverture de l'app : COPIE LOCALE d'abord (15/12/2026). Elle passait par le réseau, sans limite de temps : au retour du réseau
  // après le mode avion, la demande restait en suspens et l'écran vide. La copie est celle de CETTE version, posée à
  // l'installation et jamais remplacée ensuite : page et fichiers `?v=` vont toujours ensemble.
  // Une nouvelle version arrive par le service worker suivant (bandeau « Nouvelle version disponible »), plus par cette page.
  // Toute autre adresse du site va au réseau, et retombe sur l'app si le réseau manque.
  if (req.mode === 'navigate') {
    const racine = new URL('./', self.location).pathname;
    const ouvreLApp = url.origin === self.location.origin && (url.pathname === racine || url.pathname === racine + 'index.html');
    event.respondWith((async () => {
      const page = await (await caches.open(CACHE)).match('index.html');
      if (ouvreLApp && page) return page;
      try {
        return await fetch(req);
      } catch (e) {
        return page || Response.error();
      }
    })());
    return;
  }

  // Tout le reste : CACHE d'abord (les fichiers versionnés sont immuables),
  // réseau sinon, avec mise en cache runtime au passage (polices Google
  // notamment, dont les URLs varient selon le navigateur).
  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    let resp;
    try {
      resp = await fetch(req);
    } catch (e) {
      // HORS LIGNE + ressource absente du cache. Sans ce catch, la promesse
      // rejetée remonte dans respondWith et le navigateur consigne une erreur
      // par requête — ~45 au démarrage en mode avion. C'est cosmétique, mais
      // ce bruit MASQUE les vraies erreurs quand on diagnostique (§10).
      // On rend une erreur réseau explicite, comme le fait déjà la branche
      // « navigation » ci-dessus : pour la page, le résultat est identique
      // (la requête échoue), seul le rejet non géré disparaît.
      // ⚠️ Le catch n'entoure QUE le fetch. Envelopper aussi `caches.match`
      // masquerait une panne du cache — c'est-à-dire la seule chose qui
      // pourrait casser le hors ligne — au lieu de la faire voir.
      return Response.error();
    }
    if (resp && (resp.ok || resp.type === 'opaque')) {
      const runtime = await caches.open(RUNTIME);
      runtime.put(req, resp.clone());
    }
    return resp;
  })());
});
