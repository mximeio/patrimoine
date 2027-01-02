// ============================================================
//  APP RACINE
// ============================================================

// Détection du mode PWA standalone (Ajouter à l'écran d'accueil). On
// ajoute une classe sur <html> pour pouvoir adapter le CSS — plus
// robuste que @media (display-mode: standalone) qui peut ne pas
// fonctionner sur certaines versions d'iOS Safari.
if (window.navigator.standalone === true
    || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)) {
  document.documentElement.classList.add('pwa-standalone');
}

// Routing par hash : permet de mettre un raccourci direct sur l'écran d'accueil
// vers un onglet précis (ex. #compte-courant), avec back/forward natif du navigateur.
const HASH_TO_MODULE = {
  '': 'overview',
  'patrimoine': 'overview',
  'compte-courant': 'checking',
  'epargne': 'savings',
  'investissements': 'investments',
  'actifs-physiques': 'physical',
};
const MODULE_TO_HASH = {
  overview: '',
  checking: 'compte-courant',
  savings: 'epargne',
  investments: 'investissements',
  physical: 'actifs-physiques',
};
function readModuleFromHash() {
  const h = (window.location.hash || '').replace(/^#/, '');
  return HASH_TO_MODULE[h] || 'overview';
}
// Instant (performance.now) de la dernière navigation venue du SYSTÈME —
// retour ou avance du navigateur, glisser depuis le bord sur iPhone. Lu par
// la barre d'onglets mobile pour poser sa bulle sans la faire glisser
// (audit d'interface du 19/10/2026, constat 9). Jamais écrit ailleurs.
let derniereNavSysteme = -Infinity;

function urlDuModule(module) {
  const hash = MODULE_TO_HASH[module] || '';
  return `${window.location.pathname}${window.location.search}${hash ? '#' + hash : ''}`;
}

// ============================================================
//  HISTORIQUE FAÇON iPHONE (DEV v1076, suite du constat 9 de l'audit du
//  19/10/2026, décision de l'utilisateur).
//
//  🔴 La règle : CHANGER D'ONGLET N'EST PAS UNE NAVIGATION. Seule l'ouverture
//  d'une SOUS-PAGE (un compte courant en multi, un livret, une enveloppe) crée
//  une entrée d'historique ; le geste de retour — glisser depuis le bord, bouton
//  Retour du navigateur — REMONTE donc de la sous-page à sa liste, comme dans
//  une app iOS, et ne change jamais d'onglet.
//  Avant : chaque onglet empilait une entrée (`pushState`), aucune sous-page.
//  Deux défauts en sortaient, constatés sur l'iPhone de l'utilisateur :
//   • depuis « Compte principal », le retour sautait la liste et ramenait à
//     l'onglet d'avant ;
//   • pendant le glisser, iOS montre une PHOTO de l'écran précédent prise au
//     moment où on l'a quitté — par la barre, donc bulle en plein mouvement :
//     la photo montrait la bulle entre deux onglets. Plus d'entrée par
//     onglet, plus de photo de barre en mouvement.
//
//  ⚠️ Le point délicat, et la raison d'être de cet objet : TENIR L'HISTORIQUE
//  À JOUR SUR LES QUATRE SORTIES d'une sous-page — chevron ‹, appui sur l'onglet
//  actif, autre onglet, suppression de l'élément. Fermer la sous-page sans
//  retirer son entrée laisserait un retour « mort » (il consommerait l'entrée
//  sans rien changer à l'écran). D'où : une sortie interne fait `back()`, et
//  le `popstate` qu'elle provoque est reconnu (`attente`) puis ignoré, après
//  avoir rejoué ce que React a demandé entre-temps.
//  ⚠️ Objet sans React ni DOM : l'historique est INJECTÉ (`h`), d'où des tests
//  qui rejouent des séquences entières sur un faux historique (tests.js).
//
//  h : { push(state, url), replace(state, url), back(), url(module) }
// ============================================================
function creerNavigation(h) {
  let reflet = null;     // { module, sp } : ce que l'historique reflète ; sp = sous-page au-dessus
  let attente = null;    // { cible: { module, sp } } : un back() lancé par nous, popstate attendu
  const SP = { sousPage: true };
  const appliquer = (cible) => {
    if (cible.module !== reflet.module) h.replace(null, h.url(cible.module));
    if (cible.sp) h.push(SP, h.url(cible.module));
    reflet = { module: cible.module, sp: cible.sp };
  };
  return {
    // Appelée à chaque changement d'onglet ou d'ouverture de sous-page côté React.
    synchroniser(module, sp) {
      if (!reflet) {                       // montage : normalise l'entrée courante
        h.replace(null, h.url(module));
        reflet = { module, sp: false };
        if (sp) appliquer({ module, sp: true });
        return;
      }
      if (attente) { attente.cible = { module, sp }; return; }   // on rejouera au popstate
      if (reflet.module === module && reflet.sp === sp) return;
      if (reflet.sp) {                     // une sous-page est au-dessus : la retirer d'abord
        attente = { cible: { module, sp } };
        h.back();
        return;
      }
      appliquer({ module, sp });
    },
    // Appelée sur `popstate`. null = retour interne, rien à faire côté React ;
    // sinon { module, fermerSousPage } = navigation du SYSTÈME à répercuter.
    surRetour(moduleLu, state) {
      if (attente) {
        const cible = attente.cible;
        attente = null;
        reflet = { module: reflet.module, sp: false };   // l'entrée de sous-page est retirée
        appliquer(cible);
        return null;
      }
      // Une AVANCE vers une sous-page qu'on ne sait pas rouvrir : l'entrée est
      // neutralisée (elle devient une simple entrée d'onglet).
      if (state && state.sousPage) h.replace(null, h.url(moduleLu));
      const fermerSousPage = !!(reflet && reflet.sp);
      reflet = { module: moduleLu, sp: false };
      return { module: moduleLu, fermerSousPage };
    },
  };
}

// ============================================================
//  LES ONGLETS ET LE SQUELETTE DE L'ACCUEIL (02/12/2026, maquette « Squelette de l'accueil », piste B, décision de
//  l'utilisateur).
//
//  Pendant l'ouverture (≈ 0,3 s mesurée sur ordinateur, plus sur iPhone : la session se retrouve, puis les données), l'accueil
//  s'affiche en SQUELETTE à sa place exacte — carte de tête sombre, rubriques dans leur couleur avec leur nom, barres grises à la
//  place des chiffres — au lieu de deux roues successives. Les chiffres arrivent ensuite sans que rien ne bouge.
//
//  ⚠️ L'app ne connaît pas encore les rubriques actives à ce moment-là : l'APPAREIL retient, à chaque ouverture réussie, la liste
//  des onglets (noms seulement, aucun montant) et l'adresse du compte (l'en-tête de l'ordinateur l'affiche ; Firebase la garde
//  déjà sur l'appareil pour la session). Sans liste retenue — première ouverture, déconnexion, navigation privée, adresse qui
//  vise une rubrique —, c'est la roue d'avant.
//  ⚠️ On ne retient JAMAIS un profil PROVISOIRE (les défauts affichés hors ligne sans cache) : la liste serait fausse à la
//  prochaine ouverture. Et on OUBLIE à la déconnexion comme à une session absente (`onAuthChange` à null).
//  ⚠️ Clé par environnement : PROD et DEV partagent l'origine `mximeio.github.io`, donc le même `localStorage`.
// ============================================================
const ICONES_ONGLETS = { overview: 'patrimoine', checking: 'creditCard', savings: 'piggy', investments: 'chart', physical: 'coin' };

// Les onglets d'un profil — SOURCE UNIQUE de la barre, de l'en-tête et du squelette (pure). `short` = libellé de la barre du bas.
function ongletsDuProfil(profile) {
  const m = (profile && profile.modulesEnabled) || {};
  return [
    { id: 'overview', label: 'Patrimoine', short: 'Patrimoine' },
    m.checking !== false && { id: 'checking', label: checkingModuleLabel(profile), short: m.multiCheckingAccounts ? 'Comptes' : 'Compte' },
    m.savings && { id: 'savings', label: 'Épargne', short: 'Épargne' },
    m.investments && { id: 'investments', label: 'Investissements', short: 'Invest.' },
    m.physical && { id: 'physical', label: 'Actifs physiques', short: 'Actifs' },
  ].filter(Boolean).map(t => ({ ...t, icon: ICONES_ONGLETS[t.id] }));
}

const cleSquelette = () => 'patrimoine.squelette.' + (window.FIREBASE_ENV || 'prod');

// Ce qu'on relit est-il exploitable ? (pure) — tout écart rend `null`, donc la roue : une valeur abîmée ou écrite par une autre
// app de la même origine ne doit jamais dessiner un squelette faux. L'icône vient du code, jamais de la valeur relue.
function squeletteValide(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.onglets)) return null;
  const o = v.onglets;
  if (o.length < 2 || o.length > 5 || !o[0] || o[0].id !== 'overview') return null;
  const vus = new Set();
  const onglets = [];
  for (const t of o) {
    if (!t || typeof t !== 'object' || !ICONES_ONGLETS[t.id] || vus.has(t.id)) return null;
    if (typeof t.label !== 'string' || !t.label || t.label.length > 60) return null;
    if (typeof t.short !== 'string' || !t.short || t.short.length > 30) return null;
    vus.add(t.id);
    onglets.push({ id: t.id, label: t.label, short: t.short, icon: ICONES_ONGLETS[t.id] });
  }
  const email = (typeof v.email === 'string' && v.email.length <= 200) ? v.email : '';
  return { onglets, email, pages: pagesValides(v.pages) };
}

// CE QUE CHAQUE PAGE DE RUBRIQUE A AFFICHÉ (03/12/2026, squelettes des rubriques, décision de l'utilisateur : « retenir ») :
// des NOMBRES de lignes et des interrupteurs, jamais un montant — de quoi dessiner son squelette à la bonne longueur. Noté par
// la page elle-même (`noterPageSquelette`), donc toujours ce qu'elle montre. Pure : tout champ douteux est écarté.
const CHAMPS_PAGES = {
  checking: { lignes: 'n', tickets: 'b', masque: 'b', fige: 'b', mois: 'mois' },
  savings: { lignes: 'n', annee: 'an' },
  investments: { lignes: 'n', alerte: 'b' },
  physical: { detenus: 'n', operations: 'n' },
};
function pagesValides(p) {
  const out = {};
  if (!p || typeof p !== 'object') return out;
  Object.keys(CHAMPS_PAGES).forEach(r => {
    const brut = p[r];
    if (!brut || typeof brut !== 'object') return;
    const propre = {};
    Object.entries(CHAMPS_PAGES[r]).forEach(([k, t]) => {
      const x = brut[k];
      if (t === 'n' && Number.isInteger(x) && x >= 0 && x <= 60) propre[k] = x;
      if (t === 'an' && Number.isInteger(x) && x >= 2000 && x <= 2100) propre[k] = x;
      if (t === 'b' && typeof x === 'boolean') propre[k] = x;
      if (t === 'mois' && typeof x === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(x)) propre[k] = x;
    });
    if (Object.keys(propre).length) out[r] = propre;
  });
  return out;
}

// Une page note ce qu'elle affiche ; fusionné avec ce que l'appareil retient déjà (les rubriques, les autres pages). Écrit
// seulement si quelque chose change. Appelée après le rendu (effet), jamais pendant.
function noterPageSquelette(rubrique, infos) {
  if (!CHAMPS_PAGES[rubrique]) return;
  try {
    const brut = localStorage.getItem(cleSquelette());
    const v = brut ? JSON.parse(brut) : {};
    const pages = (v && typeof v.pages === 'object' && v.pages) ? v.pages : {};
    const page = Object.assign({}, pages[rubrique], infos);
    const texte = JSON.stringify(Object.assign({}, v, { pages: Object.assign({}, pages, { [rubrique]: page }) }));
    if (texte !== brut) localStorage.setItem(cleSquelette(), texte);
  } catch (e) { /* stockage indisponible ou valeur abîmée : la roue restera */ }
}

// Quel squelette pour l'ouverture ? (pure) — l'accueil s'il est demandé ; une rubrique si elle est parmi les onglets retenus et
// que sa page a déjà été notée ; sinon rien, donc la roue. Le compte courant en MULTI-comptes (liste des comptes) n'a pas de
// squelette : la roue.
function squeletteAOuvrir(module, retenu) {
  if (!retenu) return null;
  if (module === 'overview') return 'overview';
  const onglet = retenu.onglets.find(t => t.id === module);
  if (!onglet || !retenu.pages || !retenu.pages[module]) return null;
  if (module === 'checking' && (onglet.short === 'Comptes' || retenu.pages.checking.lignes === undefined)) return null;
  return module;
}

function lireSquelette() {
  try {
    const brut = localStorage.getItem(cleSquelette());
    return brut ? squeletteValide(JSON.parse(brut)) : null;
  } catch (e) { return null; }
}

function retenirSquelette(onglets, email) {
  try {
    const brut = localStorage.getItem(cleSquelette());
    // Les pages notées par les vues (`noterPageSquelette`) sont GARDÉES : les effets des vues passent avant celui d'App.
    let pages = {};
    try { const v = brut ? JSON.parse(brut) : null; if (v && typeof v.pages === 'object' && v.pages) pages = v.pages; } catch (e) {}
    const texte = JSON.stringify({ onglets: onglets.map(({ id, label, short }) => ({ id, label, short })), email: email || '', pages });
    if (brut !== texte) localStorage.setItem(cleSquelette(), texte);
  } catch (e) { /* stockage indisponible (navigation privée…) : la roue restera, rien d'autre */ }
}

function oublierSquelette() {
  try { localStorage.removeItem(cleSquelette()); } catch (e) { /* idem */ }
}

function App() {
  if (window.CONFIG_NEEDED) return <ConfigError />;

  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  // Le profil affiché n'est-il que les DÉFAUTS ? (onglet sans cache, hors ligne —
  // cf. `subscribeProfile`). Les Paramètres refusent alors d'écrire.
  const [profilProvisoire, setProfilProvisoire] = useState(false);
  const [checkingAccounts, setCheckingAccounts] = useState([]);
  const [currentAccountId, setCurrentAccountId] = useState(null);
  const [savings, setSavings] = useState([]);
  const [portfolios, setPortfolios] = useState([]);
  const [physical, setPhysical] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  // Données partagées "Charges" : undefined = inconnu, null = pas d'accès
  // (non membre), objet = doc joint accessible (donc membre).
  const [joint, setJoint] = useState(undefined);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [moduleName, setModuleName] = useState(() => readModuleFromHash());
  // La rubrique ouverte, posée sur <html> (modernisation C', 14/11/2026) : les fenêtres sont rendues hors de la vue
  // (portail), c'est par là que leur bouton principal prend la couleur de la rubrique. Déclaré AVANT les retours
  // anticipés d'`App`, comme tout hook (§8 de CLAUDE.md).
  // ⚠️ Posée PENDANT le rendu, pas dans un effet (30/12/2026) : un effet passe APRÈS l'arrivée de la nouvelle page, et le
  // bouton « + Nouvelle », né dans la couleur de la rubrique quittée, glissait vers la sienne (`.btn`, transition de 0,15 s).
  // `useLayoutEffect` n'est pas sûr non plus : ceux des vues passent avant, et une mesure y fige la couleur de départ.
  if (document.documentElement.dataset.rubrique !== (moduleName || '')) document.documentElement.dataset.rubrique = moduleName || '';
  const [toast, setToast] = useState(null);
  const [showSearch, setShowSearch] = useState(false);
  // En-tête de SOUS-PAGE (15/08/2026) : `{ nom, onBack }` quand une sous-page est
  // ouverte (une enveloppe, un livret, un compte courant en multi), `null` sinon.
  // C'est la sous-page elle-même qui le pose, par `useEnteteSousPage` (ui.js), et
  // le canal est `ctx` — pas un contexte React de plus : `ctx` est déjà la voie
  // par laquelle les vues reçoivent les services de la coquille.
  // ⚠️ DÉCLARÉ ICI, avec les autres états, donc AVANT les retours anticipés de
  // `App`. Un hook posé plus bas ne serait pas déclaré pendant le chargement puis
  // le serait ensuite — c'est exactement le React #310 déposé le 31/07/2026 (§8).
  const [sousPage, setSousPage] = useState(null);
  // LA SOUS-PAGE APPARTIENT À SA RUBRIQUE (29/11/2026). Elle est posée avec la rubrique qui l'a rendue, et ne compte (titre,
  // « + » de la barre, historique) que tant que cette rubrique est ouverte — cf. `sousPageActive`, plus bas.
  // Motif, relevé par l'utilisateur : d'un livret, toucher « Investissements » faisait sauter la pastille de la barre. La
  // sous-page ne se retirait qu'au démontage de la vue d'épargne, une mise à jour APRÈS le changement d'onglet : la barre
  // recevait d'abord « Investissements AVEC + », puis « sans + » — deux ordres de plus à la pastille, déjà lancée au
  // toucher (cf. PIEGES.md, « un ordre intermédiaire relance le ressort »). Le compte courant n'avait pas ce défaut : son
  // « + » vient de l'onglet, il change dans la même mise à jour.
  // ⚠️ Identité STABLE (`useCallback` + ref) : `useEnteteSousPage` a `poser` dans ses dépendances, une fonction neuve à chaque
  // rendu reposerait la sous-page à chaque rendu (boucle React #185).
  const moduleRendu = useRef(moduleName);
  moduleRendu.current = moduleName;
  const poserSousPage = useCallback((v) => setSousPage(v ? { ...v, module: moduleRendu.current } : null), []);
  const [showSettings, setShowSettings] = useState(false);
  // Bottom sheet du menu « ⋯ » mobile (refonte nav)
  const [showSheet, setShowSheet] = useState(false);
  // Mise à jour du service worker en attente (mode hors ligne, v522) :
  // le worker « waiting » est transmis par le script d'enregistrement
  // d'index.html — via __SW_WAITING si l'événement a été émis avant le
  // montage de React (Babel compile après « load »), via l'événement sinon.
  const [swWaiting, setSwWaiting] = useState(() => window.__SW_WAITING || null);
  useEffect(() => {
    const onSwUpdate = (e) => setSwWaiting(e.detail);
    window.addEventListener('patrimoine:sw-update', onSwUpdate);
    // Rattrapage (DEV v1093) : la notification n'apparaît qu'à la FIN du téléchargement de la nouvelle version,
    // signalé par un `statechange` qu'index.html écoute. Si l'app est quittée ou suspendue pendant ce temps, le
    // signal semble se perdre : la version attend, mais rien ne s'affiche avant de tuer et rouvrir l'app (constaté
    // par l'utilisateur le 21/10/2026). Au retour dans l'app, puis toutes les 10 s tant qu'elle est visible, on
    // regarde donc l'état réel : une version qui attend → la notification ; une version en cours de téléchargement
    // → on suit sa fin. Lecture seule, et même condition qu'index.html (une page déjà contrôlée par le SW).
    // ⚠️ Pas dans le script d'index.html : il est autorisé par son empreinte sha256 (CSP, CLAUDE.md §2).
    const sw = navigator.serviceWorker;
    const suivis = new WeakSet();
    const rattraper = () => {
      if (!sw || !sw.controller || document.visibilityState !== 'visible') return;
      sw.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) { setSwWaiting(reg.waiting); return; }
        const w = reg.installing;
        if (w && !suivis.has(w)) {
          suivis.add(w);
          w.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) setSwWaiting(w); });
        }
      }).catch(() => {});
    };
    document.addEventListener('visibilitychange', rattraper);
    window.addEventListener('pageshow', rattraper);
    const minuteur = setInterval(rattraper, 10000);
    return () => {
      window.removeEventListener('patrimoine:sw-update', onSwUpdate);
      document.removeEventListener('visibilitychange', rattraper);
      window.removeEventListener('pageshow', rattraper);
      clearInterval(minuteur);
    };
  }, []);

  // 3ᵉ argument `duree` ajouté le 10/08/2026 pour le chantier « refuser par un
  // message » : les refus de SAISIE tiennent 4 000 ms, le toast paraissant en haut
  // de l'écran (`top: 20px`) alors que le bouton pressé est en bas d'une modale.
  // Les appelants historiques n'en passent pas et gardent exactement 2 500 ms.
  // ⚠️ Le minuteur est mémorisé et ANNULÉ à chaque nouveau toast. Sans ça, des
  // durées mélangées se marchent dessus : un toast de 2 500 ms affiché avant un
  // toast de 4 000 ms effaçait le second au bout de 2,5 s. Le défaut n'existait
  // pas tant que toutes les durées étaient égales — il naît de ce paramètre.
  const toastTimerRef = useRef(null);
  const showToast = useCallback((message, type = 'info', duree = 2500) => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duree);
  }, []);

  // Indicateur réseau (v523, maquettes Mockup-Pilule-Offline*.html) :
  // `netOnline` pilote le point ambre PERMANENT sur les « ⋯ » (barre
  // mobile et header desktop) ; `netPill` la pilule TRANSITOIRE (4 s)
  // affichée à chaque bascule — ambre à la coupure, verte au retour.
  // Canal séparé des toasts : aucun écrasement mutuel possible avec les
  // confirmations d'action. Tout est superposé : zéro décalage de layout.
  const [netOnline, setNetOnline] = useState(() => navigator.onLine !== false);
  // Cet onglet peut-il afficher tes données ? `true` par défaut : on n'alerte
  // jamais avant de savoir.
  // ⚠️ Le signal est un FAIT observé — « j'ai lu depuis le cache et il était
  // vide » (`patrimoine:cache-vide`, émis par adapter.js) — et NON le retour
  // d'`enablePersistence()`. Mesuré le 31/07/2026 : celle-ci résout à `true`
  // dans deux onglets, dont celui qui n'affiche ensuite aucune donnée. Une
  // première version de cet indicateur s'appuyait dessus et affichait donc
  // « tout va bien » exactement dans le cas à signaler. Ne pas y revenir.
  const [cacheOk, setCacheOk] = useState(true);
  // ⚠️ REPRISE D'IMPORT après rechargement — cf. `reprendreImportEnAttente`
  // (backups.js). Ne fait rien s'il n'y a pas de dépôt en attente, donc sans
  // effet dans la quasi-totalité des ouvertures. Déclenchée une seule fois, et
  // seulement quand les données sont chargées : l'import a besoin du `ctx`
  // complet (profil, comptes, charges) pour construire son filet.
  const repriseFaite = useRef(false);
  useEffect(() => {
    const surSignal = (e) => setCacheOk(!e.detail);
    window.addEventListener('patrimoine:cache-vide', surSignal);
    // L'adapter a pu émettre AVANT ce montage (abonnements lancés au chargement) :
    // on lit donc aussi l'état courant, sinon on manquerait le tout premier signal.
    setCacheOk(!Adapter._cacheVide);
    return () => window.removeEventListener('patrimoine:cache-vide', surSignal);
  }, []);
  const [netPill, setNetPill] = useState(null); // { text, color }
  const netPillTimer = useRef(null);
  useEffect(() => {
    const showPill = (text, color) => {
      if (netPillTimer.current) clearTimeout(netPillTimer.current);
      setNetPill({ text, color });
      netPillTimer.current = setTimeout(() => setNetPill(null), 4000);
    };
    const goOffline = () => { setNetOnline(false); showPill('Hors ligne — modifications en attente', 'amber'); };
    const goOnline = () => { setNetOnline(true); showPill('De retour en ligne', 'green'); };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      if (netPillTimer.current) clearTimeout(netPillTimer.current);
    };
  }, []);

  // wasLoggedIn permet de différencier :
  //  - 1er onAuthChange au chargement (aucun user persisté) → AuthScreen
  //  - onAuthChange suite à un signOut volontaire → reload de la page
  //    pour repartir d'un Firebase fraîchement initialisé (sinon le SDK
  //    Firestore peut garder l'ancien token en cache et provoquer une
  //    erreur "Missing or insufficient permissions" à la reconnexion).
  //
  // Le reload est lancé SANS appeler setUser(null) : pas de re-render
  // React intermédiaire, donc pas de "flash" de l'écran de connexion
  // entre la déconnexion et le rechargement.
  const wasLoggedIn = useRef(false);
  useEffect(() => {
    const unsub = Adapter.onAuthChange(u => {
      if (u) {
        wasLoggedIn.current = true;
        setUser(u);
        return;
      }
      // u === null
      // Déconnexion ou session absente : l'appareil oublie la liste des rubriques (cf. `retenirSquelette`).
      oublierSquelette();
      if (wasLoggedIn.current) {
        // Déconnexion volontaire : reload propre. On ne touche pas au
        // state pour ne pas afficher AuthScreen entre temps.
        window.location.reload();
        return;
      }
      // Pas de session persistante au démarrage → écran de connexion.
      setUser(null);
      setProfile(null); setCheckingAccounts([]); setCurrentAccountId(null);
      setSavings([]); setPortfolios([]); setPhysical([]); setSnapshots([]);
      setDataLoaded(false);
    });
    return unsub;
  }, []);

  // Remonte en haut à chaque changement de module/onglet (page sur desktop,
  // scroller interne .main-container sur mobile)
  useEffect(() => {
    scrollAppTo(0);
  }, [moduleName]);

  // Pas de reload auto au retour d'arrière-plan : le SDK Firestore
  // reconnecte automatiquement via onSnapshot et rejoue les snapshots
  // manqués en quelques centaines de ms. Inutile (et désagréable
  // visuellement) de forcer un reload complet.

  // ============================================================
  //  Routing par hash — sync moduleName ↔ URL
  //  - L'URL porte l'onglet (#compte-courant…), mais changer d'onglet REMPLACE
  //    l'entrée (replaceState) : depuis la DEV v1076, seule une SOUS-PAGE en crée
  //    une — cf. `creerNavigation` en tête de fichier, qui porte toute la règle.
  //  - Écoute popstate (retour/avance) et hashchange (adresse modifiée à la main)
  // ============================================================
  const navRef = useRef(null);
  if (!navRef.current) {
    navRef.current = creerNavigation({
      push: (s, u) => history.pushState(s, '', u),
      replace: (s, u) => history.replaceState(s, '', u),
      back: () => history.back(),
      url: urlDuModule,
    });
  }
  // La sous-page COURANTE, lue par le gestionnaire de popstate (posé une fois).
  // La sous-page qui COMPTE : celle de la rubrique ouverte. Quittée par un autre onglet, elle cesse de compter dans la mise à
  // jour même du changement d'onglet, sans attendre que sa vue se démonte (cf. `poserSousPage`).
  const sousPageActive = (sousPage && sousPage.module === moduleName) ? sousPage : null;
  const sousPageRef = useRef(sousPageActive);
  sousPageRef.current = sousPageActive;
  const sousPageOuverte = !!sousPageActive;
  useEffect(() => {
    navRef.current.synchroniser(moduleName, sousPageOuverte);
  }, [moduleName, sousPageOuverte]);

  useEffect(() => {
    const onPopState = (e) => {
      const r = navRef.current.surRetour(readModuleFromHash(), e.state);
      if (!r) return;                       // retour lancé par l'app elle-même
      derniereNavSysteme = performance.now();
      if (r.fermerSousPage && sousPageRef.current) sousPageRef.current.onBack();
      setModuleName(r.module);
    };
    const onHashChange = () => {
      derniereNavSysteme = performance.now();
      setModuleName(readModuleFromHash());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // ============================================================
  //  Chargement & synchro Firestore en temps réel
  //  On s'abonne aux 6 collections (profile, checkingAccounts, savings,
  //  portfolios, physical, snapshots). Toute modification (depuis
  //  n'importe quel appareil/onglet) est propagée automatiquement à
  //  cette instance via onSnapshot.
  //
  //  dataLoaded passe à true dès que les 6 subscriptions ont reçu leur
  //  premier snapshot (set via un Set d'identifiants).
  // ============================================================
  useEffect(() => {
    if (!user) return;
    setJoint(undefined); // reset à chaque changement d'utilisateur
    const firstSeen = new Set();
    const KEYS = ['profile', 'accounts', 'savings', 'portfolios', 'physical', 'snapshots'];
    const markFirst = (key) => {
      if (firstSeen.has(key)) return;
      firstSeen.add(key);
      if (firstSeen.size === KEYS.length) setDataLoaded(true);
    };

    // ============================================================
    //  🔴 CHAQUE ABONNEMENT EST ISOLÉ — ajouté le 11/09/2026.
    //
    //  Le défaut corrigé : ces abonnements étaient créés dans un tableau
    //  littéral, donc dans UNE SEULE expression. La 6ᵉ (`subscribeSnapshots`)
    //  a levé sur l'appareil d'un utilisateur, et comme l'effet entier
    //  échouait, l'application n'affichait plus RIEN — écran blanc, alors que
    //  les cinq premiers abonnements avaient réussi et que seule la courbe
    //  d'évolution dépendait du sixième.
    //
    //  ⚠️ `markFirst` EST APPELÉ MÊME EN CAS D'ÉCHEC, et ce n'est pas une
    //  négligence : `dataLoaded` ne bascule que lorsque les six clés ont été
    //  vues. Sans cet appel, un abonnement mort laisserait la roue de
    //  chargement tourner indéfiniment — on aurait troqué une page blanche
    //  contre une attente sans fin, ce qui n'est pas mieux.
    //  ⇒ La donnée manquante reste vide, le reste de l'app fonctionne, et
    //    l'erreur est REMONTÉE (filet de config.js) au lieu d'être avalée.
    //
    //  ⚠️ `cle` vaut null pour les charges : elles ne comptent pas dans
    //  `KEYS`, et marquer une clé inconnue ferait atteindre `KEYS.length` à
    //  `firstSeen` avec une vraie clé encore manquante — donc un `dataLoaded`
    //  prématuré. Le null est ce qui l'empêche.
    // ============================================================
    const unsubs = [];
    const abonner = (cle, creer) => {
      try {
        unsubs.push(creer());
      } catch (e) {
        if (typeof window.__patrimoineErreur === 'function') {
          window.__patrimoineErreur(e, 'abonnement ' + (cle || 'charges'));
        } else {
          console.error('[abonnement ' + (cle || 'charges') + ']', e);
        }
        if (cle) markFirst(cle);
      }
    };

    abonner('profile', () => Adapter.subscribeProfile(user.uid, (p, meta) => {
      setProfile(p);
      setProfilProvisoire(!!(meta && meta.provisoire));
      markFirst('profile');
    }));
    abonner('accounts', () => Adapter.subscribeCheckingAccounts(user.uid, (ca) => {
      setCheckingAccounts(ca);
      // On garde l'id courant UNIQUEMENT s'il existe encore dans la
      // liste reçue (le compte peut avoir été supprimé depuis un autre
      // appareil). Sinon, repli sur le premier compte. Les deux setState
      // sont batchés par React 18 (createRoot) → un seul rendu cohérent.
      setCurrentAccountId(prev =>
        (prev && ca.some(a => a.id === prev)) ? prev : (ca[0]?.id || null)
      );
      markFirst('accounts');
    }));
    abonner('savings', () => Adapter.subscribeSavings(user.uid, (s) => {
      setSavings(s);
      markFirst('savings');
    }));
    abonner('portfolios', () => Adapter.subscribePortfolios(user.uid, (pf) => {
      setPortfolios(pf);
      markFirst('portfolios');
    }));
    abonner('physical', () => Adapter.subscribePhysical(user.uid, (ph) => {
      setPhysical(ph);
      markFirst('physical');
    }));
    abonner('snapshots', () => Adapter.subscribeSnapshots(user.uid, (sn) => {
      setSnapshots(sn);
      markFirst('snapshots');
    }));
    // Charges partagées : non bloquant pour dataLoaded (les non-membres
    // n'y ont jamais accès). onDenied → null (pas d'accès / doc absent).
    abonner(null, () => Adapter.subscribeJoint(
      (j) => setJoint(j),
      () => setJoint(null),
    ));

    return () => {
      // Libération propre de toutes les subscriptions Firestore au logout
      // ou au unmount du composant pour éviter les fuites mémoire.
      unsubs.forEach(u => { try { u && u(); } catch (e) {} });
    };
  }, [user?.uid]); // user?.uid (et pas user) pour éviter de redéclencher
                   // à chaque nouvel objet Firebase Auth (refresh token, sync onglets)

  // ============================================================
  //  Snapshot mensuel automatique (debounced 1.5 s)
  //  À chaque changement significatif sur le patrimoine, on écrase
  //  le snapshot du mois courant avec la photo actuelle.
  //
  //  pendingSnapshotFlush : quand le debounce est armé, cette ref
  //  contient une fonction qui exécute la sauvegarde immédiatement.
  //  Permet de flusher sur pagehide/visibilitychange (fermeture de la
  //  PWA iOS, changement d'app) pour ne pas perdre la dernière modif
  //  faite dans la fenêtre des 1.5 s.
  // ============================================================
  const pendingSnapshotFlush = useRef(null);

  useEffect(() => {
    if (!dataLoaded || !user || !profile) return;
    // Si le compte courant est désactivé, on autorise le snapshot même
    // sans aucun checkingAccount chargé.
    const checkingOn = profile?.modulesEnabled?.checking !== false;
    if (checkingOn && checkingAccounts.length === 0) return;

    const doSave = async () => {
      try {
        const monthKey = currentMonthKey();
        // Multi-comptes : on agrège les soldes POINTÉS de tous les comptes courants (0 si module désactivé) — la règle de
        // l'accueil, `soldesCompteCourant` (23/11/2026 ; avant : la projection de fin de mois).
        const checkingBalance = !checkingOn ? 0 : checkingAccounts.reduce((sum, acc) => sum + soldesCompteCourant(acc, monthKey).pointe, 0);
        // Pour chaque module : 0 si désactivé (cohérent avec ce qui est
        // affiché dans la vue Patrimoine — sinon le graphique d'évolution
        // continuerait d'intégrer un module masqué à l'utilisateur).
        const savingsOn = profile?.modulesEnabled?.savings !== false;
        const investmentsOn = profile?.modulesEnabled?.investments !== false;
        const physicalOn = profile?.modulesEnabled?.physical !== false;
        const savingsTotal = !savingsOn ? 0 : savings.reduce((s, a) => s + computeSavingsBalance(a), 0);
        const investmentsTotal = !investmentsOn ? 0 : portfolios.reduce((s, p) => {
          const ps = computePortfolioStats(p.data || { etfs: [], operations: [], currentValues: {} });
          return s + ps.totalCurrent + ps.cashRemaining;
        }, 0);
        const physicalTotal = !physicalOn ? 0 : physical.reduce((s, a) => s + physicalCurrentValue(a), 0);
        const total = checkingBalance + savingsTotal + investmentsTotal + physicalTotal;

        const snapshot = {
          date: todayIso(),
          checking: r2(checkingBalance),
          savings: r2(savingsTotal),
          investments: r2(investmentsTotal),
          physical: r2(physicalTotal),
          total: r2(total),
        };

        await Adapter.saveSnapshot(user.uid, monthKey, snapshot);

        // Mettre à jour le state local pour que le graphique se rafraîchisse
        setSnapshots(prev => {
          const without = prev.filter(s => s.monthKey !== monthKey);
          return [...without, { monthKey, ...snapshot }].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
        });
      } catch (err) {
        console.warn('Snapshot mensuel non sauvegardé', err);
      }
    };

    const timer = setTimeout(() => {
      pendingSnapshotFlush.current = null;
      doSave();
    }, 1500);
    pendingSnapshotFlush.current = () => {
      clearTimeout(timer);
      pendingSnapshotFlush.current = null;
      doSave();
    };

    return () => {
      clearTimeout(timer);
      pendingSnapshotFlush.current = null;
    };
  }, [dataLoaded, user, profile, checkingAccounts, savings, portfolios, physical]);

  // Auto-sauvegarde hebdomadaire (v552) : 7 jours après la précédente
  // automatique (fenêtre glissante), on pose un instantané perso en silence.
  // Hors ligne, l'écriture Firestore est mise en file et se synchronise
  // ensuite (pas d'échec).
  // 🆕 VÉRIFIÉE AU DÉMARRAGE **ET À CHAQUE RETOUR DANS L'APP** (DEV v1112) :
  // une PWA reprise depuis l'arrière-plan ne redémarre pas, et l'automatique
  // attendait jusque-là le prochain vrai lancement (31 h de retard relevé en
  // PROD). Le retour ne coûte rien : `maybeAutoBackup` ne lit la liste que si
  // la date retenue par l'appareil a 7 jours (cf. backups.js).
  // ⚠️ Les données passent par un `ref` remis à jour à chaque rendu : le
  // gestionnaire du retour est posé une fois, il doit lire l'état COURANT.
  // ⚠️ `uneVerificationALaFois` : un retour pendant une vérification en cours
  // reçoit la même promesse — jamais deux automatiques ensemble.
  const donneesSauvegarde = useRef(null);
  donneesSauvegarde.current = (dataLoaded && user && profile && joint !== undefined)
    ? { user, data: { profile, checkingAccounts, savings, portfolios, physical,
        joint, chargesMember: !!(joint && Array.isArray(joint.members) && joint.members.includes(user.uid)) } }
    : null;
  const verifierSauvegarde = useRef(null);
  if (!verifierSauvegarde.current) {
    verifierSauvegarde.current = uneVerificationALaFois(() => {
      const d = donneesSauvegarde.current;
      return d ? maybeAutoBackup(d.user, d.data) : undefined; // pas encore prêt : le démarrage s'en chargera
    });
  }
  useEffect(() => {
    const auRetour = () => { if (document.visibilityState === 'visible') verifierSauvegarde.current(); };
    document.addEventListener('visibilitychange', auRetour);
    window.addEventListener('pageshow', auRetour);
    return () => {
      document.removeEventListener('visibilitychange', auRetour);
      window.removeEventListener('pageshow', auRetour);
    };
  }, []);
  const autoBackupTried = useRef(false);
  useEffect(() => {
    if (!dataLoaded || !user || !profile) return;
    // ⚠️ `joint` et `chargesMember` sont passés pour que la sauvegarde auto
    // contienne AUSSI les charges (cf. l'en-tête de backups.js). Et l'effet
    // attend que `joint` soit tranché — comme la reprise d'import juste en
    // dessous — sinon une course le ferait sauvegarder sans les charges.
    // 🔴 CETTE GARDE PASSE AVANT LE DRAPEAU, ET L'ORDRE EST TOUT LE SUJET
    // (corrigé le 03/09/2026, défaut vécu par l'utilisateur pendant 5 semaines).
    // Elle avait été insérée APRÈS `autoBackupTried.current = true` le
    // 31/07/2026 : la tentative unique de la session était donc consommée par un
    // `return` qui ne sauvegardait rien. L'effet se rejoue bien quand `joint`
    // arrive — il est dans les dépendances — mais le drapeau est déjà levé.
    // ⇒ **L'auto-sauvegarde ne s'est plus exécutée du 31/07 au 03/09.** Dernière
    // AUTO réelle : 27/07. Et personne ne l'a vu, parce que l'étiquette de la
    // fenêtre affichait « À jour » quel que soit l'âge (corrigé aussi).
    // ⚠️ La course est STRUCTURELLE, pas occasionnelle : `joint` démarre à
    // `undefined` et ne fait PAS partie des six clés qui déclenchent
    // `dataLoaded` — rien ne garantit son ordre d'arrivée.
    // ⚠️ Le même correctif avait été appliqué le 31/07 à la reprise d'import
    // JUSTE EN DESSOUS, où l'ordre est correct. Deux effets, un seul bien fait :
    // au prochain motif partagé, **vérifier les deux**, ne pas se fier au fait
    // que le premier soit juste.
    if (joint === undefined) return;
    if (autoBackupTried.current) return;
    autoBackupTried.current = true;
    // Le DÉMARRAGE garde sa tentative unique (et sa garde `joint` AVANT le
    // drapeau, ci-dessus) ; les retours dans l'app passent par l'effet plus haut.
    verifierSauvegarde.current();
  }, [dataLoaded, user, profile, joint]);

  // ============================================================
  //  REPRISE D'IMPORT après rechargement — cf. `reprendreImportEnAttente`
  //  (backups.js). Ne fait rien s'il n'y a pas de dépôt en attente, donc sans
  //  effet dans la quasi-totalité des ouvertures. Une seule tentative par
  //  session, comme l'auto-sauvegarde : c'est ce qui interdit toute boucle.
  //
  //  🔴 CE HOOK DOIT RESTER ICI, AVANT le retour anticipé de l'écran de
  //  chargement (`if (!dataLoaded || !profile) return …`, plus bas).
  //  Déplacé après — pour le rapprocher de `ctx`, qu'il utilise — il a provoqué
  //  l'**erreur React #310** (« plus de hooks qu'au rendu précédent ») : pendant
  //  le chargement le composant retourne tôt, le hook n'est pas déclaré, puis il
  //  l'est une fois les données là. Vécu le 31/07/2026, sur le site déposé.
  //  ⚠️ Référencer `ctx` ici est sûr bien qu'il soit déclaré PLUS BAS : le
  //  callback s'exécute après le corps du composant, et la garde `dataLoaded`
  //  garantit qu'on n'y touche que sur un rendu qui n'est PAS retourné tôt —
  //  donc où `ctx` est initialisé.
  //  ⚠️ Aucun test unitaire ne peut attraper ça : le harnais ne rend rien
  //  (useEffect y est un noop). Seul un rendu réel le révèle.
  // ============================================================
  useEffect(() => {
    if (!dataLoaded || !user || !profile) return;
    // 🔴 ATTENDRE AUSSI LES CHARGES. `dataLoaded` ne les attend PAS — c'est
    // volontaire (un non-membre n'y a jamais accès, cf. `subscribeJoint`
    // plus haut) — mais l'import en a besoin : `sharedChargesFrom` répond
    // 'loading' tant que `joint` vaut `undefined`, donc les charges seraient
    // IGNORÉES sans dialogue ni explication visible.
    // Vécu le 31/07/2026 : sur trois reprises, l'une est passée avant l'arrivée
    // des charges et les a silencieusement laissées de côté, l'autre non — une
    // course, donc un comportement incompréhensible pour l'utilisateur.
    // `joint` vaut `undefined` tant qu'on ne sait pas, puis un objet (membre)
    // ou `null` (non-membre) : attendre qu'il soit tranché suffit, et
    // `subscribeJoint` tranche toujours (son `onDenied` pose `null`).
    if (joint === undefined) return;
    if (repriseFaite.current) return;
    repriseFaite.current = true;
    reprendreImportEnAttente(ctx);
  }, [dataLoaded, user, profile, joint]);


  // Flush immédiat du snapshot en attente quand la page passe en
  // arrière-plan ou se ferme. La persistance offline de Firestore met
  // l'écriture en file (IndexedDB) même si le réseau n'a pas le temps
  // de répondre : elle sera synchronisée à la prochaine ouverture.
  useEffect(() => {
    const flush = () => { if (pendingSnapshotFlush.current) pendingSnapshotFlush.current(); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Barre de défilement d'iOS (DEV v1090) : iOS ne semble prendre la couleur
  // sombre de styles.css qu'à la CRÉATION d'une zone qui défile. Après un
  // aller-retour hors de l'app, il remettait la sienne — blanche en mode sombre,
  // donc invisible (DEV v1088) ; changer la couleur au retour n'y faisait rien
  // (DEV v1089). Ouvrir une fenêtre la faisait revenir : le verrou de `Modal`
  // (ui.js) passe le scroller en overflow:hidden puis le rétablit, ce qui le
  // recrée. Au retour, on fait de même le temps de deux images ; overflow:hidden
  // préserve le scrollTop. Écran tactile seulement : sur ordinateur, retirer un
  // instant la barre d'une fenêtre ferait sauter sa largeur.
  useEffect(() => {
    const recreer = () => {
      if (document.visibilityState !== 'visible') return;
      if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
      const zones = [...document.querySelectorAll('.main-container, .modal-body')];
      const avant = zones.map((el) => el.style.overflowY);
      zones.forEach((el) => { el.style.overflowY = 'hidden'; });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        zones.forEach((el, i) => { el.style.overflowY = avant[i]; });
      }));
    };
    document.addEventListener('visibilitychange', recreer);
    window.addEventListener('pageshow', recreer);
    return () => {
      document.removeEventListener('visibilitychange', recreer);
      window.removeEventListener('pageshow', recreer);
    };
  }, []);

  // Refonte nav : plus d'auto-hide au scroll. La barre de navigation mobile
  // est désormais fixée en bas de l'écran et toujours visible ; la barre du
  // haut n'est qu'un titre qui défile naturellement avec le contenu.

  // Raccourci clavier Cmd+K / Ctrl+K → ouvrir la recherche globale
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateProfile = async (patch) => {
    const newP = { ...profile, ...patch, modulesEnabled: { ...profile.modulesEnabled, ...(patch.modulesEnabled || {}) } };
    setProfile(newP);
    try { await Adapter.saveProfile(user.uid, newP); } catch (e) { showToast('Erreur de sauvegarde', 'error'); }
  };
  // Multi-comptes : on opère sur un compte précis identifié par son id.
  // `newAccount` contient l'id + toutes les données (settings, months, etc.).
  // `monthKeys` (optionnel) : la liste des mois dont le contenu a changé. Quand
  // elle est fournie, seuls ces mois partent sur le réseau (~5 Ko au lieu de
  // ~135 Ko) au lieu du document entier.
  // ⚠️ Le DÉFAUT est l'écriture complète, et doit le rester : cette fonction
  // est l'entonnoir unique de TOUTES les écritures du compte courant (11
  // appelants). Un appelant qui ne déclare rien écrit tout — donc reste correct,
  // y compris pour la suppression d'un mois, que seul le `.set()` complet
  // persiste. Cf. CLAUDE.md §10, « Écritures Firestore : DEUX voies ».
  const updateCheckingAccount = async (newAccount, monthKeys) => {
    setCheckingAccounts(prev => prev.map(a => a.id === newAccount.id ? newAccount : a));
    try {
      if (Array.isArray(monthKeys)) {
        await Adapter.updateCheckingMonths(user.uid, newAccount.id, newAccount, monthKeys);
      } else {
        await Adapter.updateCheckingAccount(user.uid, newAccount.id, newAccount);
      }
    }
    catch (e) { showToast('Erreur de sauvegarde', 'error'); }
  };
  const createCheckingAccount = async (name, extras = {}) => {
    try {
      const id = await Adapter.createCheckingAccount(user.uid, name, extras);
      const newList = await Adapter.listCheckingAccounts(user.uid);
      setCheckingAccounts(newList);
      setCurrentAccountId(id);
      return id;
    } catch (e) { showToast('Erreur de création', 'error'); }
  };
  const renameCheckingAccount = async (id, name) => {
    // État local : on accepte la valeur intermédiaire (y compris vide) pour
    // que l'input controlled suive bien la saisie de l'utilisateur.
    setCheckingAccounts(prev => prev.map(a => a.id === id ? { ...a, name } : a));
    // Persistance : on n'écrit en Firestore QUE si le name non vide après
    // trim. Sinon, le subscribe Firestore reviendrait avec un name vide,
    // ce que _normalizeCheckingAccount résout en "(sans nom)" — pas idéal
    // tant que l'utilisateur est en train de re-saisir. Le onBlur de
    // l'input gère le fallback "Compte sans nom" si l'utilisateur quitte
    // le champ vide.
    if (!(name || '').trim()) return;
    try { await Adapter.renameCheckingAccount(user.uid, id, name); }
    catch (e) { showToast('Erreur de sauvegarde', 'error'); }
  };
  const deleteCheckingAccount = async (id) => {
    try {
      await Adapter.deleteCheckingAccount(user.uid, id);
      const newList = await Adapter.listCheckingAccounts(user.uid);
      setCheckingAccounts(newList);
      if (currentAccountId === id) setCurrentAccountId(newList[0]?.id || null);
    } catch (e) { showToast('Erreur de suppression', 'error'); }
  };
  // 🔴 `refreshSavings` / `refreshPortfolios` / `refreshPhysical` SUPPRIMÉES le
  // 01/09/2026. Elles relisaient la collection entière (`listX`) pour alimenter
  // le MÊME `setX` que l'abonnement temps réel juste au-dessus — donc elles ne
  // faisaient que refaire, en une lecture SERVEUR, ce que `subscribeX` livrait
  // déjà tout seul. `refreshSavings` n'avait même plus d'appelant.
  // ⚠️ Ce n'était pas neutre : une lecture serveur PEND indéfiniment sur une
  // PWA réveillée par iOS (mesuré > 15 s le 01/09/2026), là où une écriture
  // s'applique en local en 3 ms. Ces relectures étaient donc le point de gel le
  // plus coûteux des trois modules, pour zéro gain.
  // ⚠️ Ne pas les rétablir « pour rafraîchir après une écriture » : l'écriture
  // est appliquée localement, l'abonnement la remonte immédiatement, et c'est
  // LUI qui fait autorité — y compris pour annuler un refus serveur.

  // L'appareil retient les rubriques pour le squelette de la prochaine ouverture (cf. `retenirSquelette`) — jamais un profil
  // provisoire. ⚠️ Déclaré ICI, avant les retours anticipés qui suivent (règle des hooks, cf. CLAUDE.md §8).
  useEffect(() => {
    if (!dataLoaded || !user || !profile || profilProvisoire) return;
    retenirSquelette(ongletsDuProfil(profile), user.email);
  }, [dataLoaded, user, profile, profilProvisoire]);

  const handleSignOut = () => {
    if (!confirm('Te déconnecter de ce compte ?')) return;
    Adapter.signOut();
  };

  // SQUELETTE pendant l'attente (session puis données), si l'appareil a retenu les rubriques : celui de l'accueil, ou depuis
  // le 03/12/2026 celui de la rubrique que l'adresse demande (`squeletteAOuvrir`). ⚠️ Même STRUCTURE que le rendu normal plus bas (div > AppBar, main > .main-inner > title-row, MobileTabBar) : React
  // garde ainsi la même barre et le même en-tête à l'arrivée des données, rien ne se remonte ni ne saute. Les boutons ne font rien.
  if (user === undefined || (user && (!dataLoaded || !profile))) {
    const retenu = lireSquelette();
    const squelette = squeletteAOuvrir(moduleName, retenu);
    if (squelette) {
      const rien = () => {};
      const avecPlusSq = squelette === 'checking' || squelette === 'physical';
      return (
        <div>
          <AppBar
            user={user || { email: retenu.email }}
            onSignOut={rien}
            tabs={retenu.onglets}
            currentModule={squelette}
            onSelectModule={rien}
            onOpenSearch={rien}
            onOpenSettings={rien}
            cacheOk={cacheOk}
            online={netOnline}
          />
          <main className="main-container">
            <div className="main-inner">
              <div className="title-row">
                <h1 className="mobile-page-title">{retenu.onglets.find(t => t.id === squelette).label}</h1>
                <div className="title-row-slot" id="mobileTitleSlot"></div>
              </div>
              {squelette === 'overview'
                ? <AccueilSquelette rubriques={retenu.onglets.slice(1)} />
                : <RubriqueSquelette rubrique={squelette} page={retenu.pages[squelette]} />}
            </div>
          </main>
          <MobileTabBar
            tabs={retenu.onglets}
            current={squelette}
            onSelect={rien}
            onMore={rien}
            onNouvelle={rien}
            avecPlus={avecPlusSq}
            avecPlusPour={(id) => id === 'checking' || id === 'physical'}
            online={netOnline}
            cacheOk={cacheOk}
          />
        </div>
      );
    }
  }

  if (user === undefined) return (<div className="loading"><Spinner /><div>Chargement</div></div>);
  if (user === null) return <AuthScreen />;
  // On attend juste le chargement initial du profil et des datasets. La
  // contrainte historique "checkingAccounts.length === 0" est retirée :
  // l'utilisateur peut désormais ne plus avoir aucun compte courant
  // (s'il les a tous supprimés) sans rester bloqué sur un Loader.
  // CheckingModule force la vue consolidée dans ce cas pour pouvoir
  // créer un nouveau compte.
  if (!dataLoaded || !profile) {
    return (<div className="loading"><Spinner /><div>Chargement de tes données</div></div>);
  }

  const currentAccount = checkingAccounts.find(a => a.id === currentAccountId) || checkingAccounts[0];

  const ctx = {
    user, profile, profilProvisoire,
    // Multi-comptes
    checkingAccounts, currentAccount, currentAccountId, setCurrentAccountId,
    updateCheckingAccount, createCheckingAccount, renameCheckingAccount, deleteCheckingAccount,
    // Autres
    savings, portfolios, physical, snapshots,
    updateProfile,
    showToast,
    // En-tête de sous-page : les vues de détail le posent via `useEnteteSousPage` (rattaché à leur rubrique).
    setSousPage: poserSousPage,
    // Charges partagées (compte joint)
    joint,
    chargesMember: !!(joint && Array.isArray(joint.members) && joint.members.includes(user.uid)),
    updateJoint: async (patch) => {
      try { await Adapter.updateJoint(patch); }
      catch (e) { showToast('Erreur de sauvegarde des charges', 'error'); }
    },
  };

  const modulesEnabled = profile.modulesEnabled;
  // Les onglets : `ongletsDuProfil` (plus haut), source unique partagée avec le squelette de l'accueil.
  const tabs = ongletsDuProfil(profile);

  const safeModule = tabs.find(t => t.id === moduleName) ? moduleName : 'overview';

  // LE « + » DE LA BARRE (DEV v1296-v1297). Il pose l'intention « nouvelle » ; la page affichée la consomme (`useNouvelle`) et
  // ouvre sa fenêtre d'opération (compte, livret ou enveloppe ouverts ; jusqu'à la v1298, les listes créaient aussi un compte
  // ou un actif — cf. `avecPlus` plus bas). L'accueil n'a pas de « + » (DEV v1297 : la feuille « Où l'ajouter ? » de la
  // v1296 posait la question du mois et oubliait les tickets resto). Personne ne l'a prise : on la retire, rien ne s'ouvre.
  const nouvelleDepuisBarre = () => {
    requestOpen('nouvelle', {});
    const p = window.__pendingOpen;
    if (p && p.type === 'nouvelle') window.__pendingOpen = null;
  };
  // DEV v1299 (demande de l'utilisateur) : le « + » veut TOUJOURS dire « nouvelle opération ». Sur une liste (livrets,
  // enveloppes, comptes courants en multi) ou les actifs, il aurait créé un compte, geste rare — et le même bouton aurait changé
  // de sens d'une page à l'autre (on y aurait cherché un versement). La capsule s'y replie en rond « ⋯ », comme sur l'accueil ;
  // la création passe par « ⋯ › Réglages » de la carte de tête depuis le 26/11/2026 (le « + Nouveau » d'en-tête des v1298-v1299
  // est retiré), comme les actifs physiques.
  // Restent : le compte courant (un seul compte), et toute sous-page ouverte (compte en multi, livret, enveloppe).
  // DEV v1316 : la rubrique Actifs physiques a un journal d'opérations, donc un « + » (comme une enveloppe).
  const avecPlus = !!sousPageActive || (safeModule === 'checking' && !modulesEnabled.multiCheckingAccounts) || safeModule === 'physical';

  // Sélection d'un onglet (desktop et mobile). Re-tap sur l'onglet déjà
  // actif → retour en haut de page (réflexe standard des tab bars iOS).
  const selectModule = (id) => {
    if (id === safeModule) {
      // Appui sur l'onglet DÉJÀ actif. Le premier remonte en haut (comportement
      // d'origine) ; une fois EN HAUT, si une sous-page est ouverte, l'appui
      // suivant revient à la page groupée — la convention iOS, ajoutée le
      // 15/08/2026 sur demande de l'utilisateur.
      // ⚠️ Le critère est « on est déjà en haut », PAS un compteur d'appuis :
      //  aucun minuteur, aucun état à remettre à zéro, et le geste reste juste
      //  quand la page est déjà en haut — l'appui revient alors directement à la
      //  page groupée au lieu de ne rien faire, ce qu'un compteur aurait raté.
      // ⚠️ Ne marche que parce que la coquille SAIT qu'une sous-page est ouverte
      //  (`sousPage`), état introduit le même jour pour la ligne de titre. Avant
      //  lui, ce geste n'était pas exprimable ici.
      if (sousPageActive && appScrollY() <= 4) { sousPageActive.onBack(); return; }
      scrollAppTo(0, true);
      return;
    }
    setModuleName(id);
  };

  return (
    <div>
      <AppBar
        user={user}
        onSignOut={handleSignOut}
        tabs={tabs}
        currentModule={safeModule}
        onSelectModule={selectModule}
        onOpenSearch={() => setShowSearch(true)}
        onOpenSettings={() => setShowSettings(true)}
        cacheOk={cacheOk}
        online={netOnline}
      />
      <main className="main-container">
        {/* .main-inner : sur mobile, garantit un contenu TOUJOURS plus haut
            que le scroller (min-height 100% + 1px, cf. styles.css). Sans ça,
            sur les pages COURTES (Épargne, Invest, Actifs), le scroller n'a
            rien à défiler et iOS transmet le geste à la PAGE, qui rebondit —
            la barre fixed suit alors le rebond. Avec l'overflow garanti, le
            geste reste dans le scroller. Sans effet sur desktop. */}
        <div className="main-inner">
          {/* Mobile : ligne de titre non-sticky (défile avec le contenu),
              masquée sur desktop via le CSS. Le slot de droite reçoit des
              actions contextuelles via portal React (ex. la chip de mois
              du Compte courant, rendue par checking.js). */}
          {/* Sur une SOUS-PAGE, cette ligne change de contenu au lieu d'être
              doublée par un fil d'Ariane : chevron de retour + nom de l'objet
              ouvert. Sa hauteur ne bouge pas, donc la hero card reste au MÊME Y
              qu'en vue liste — c'était tout l'objet du chantier (36 px de saut
              mesurés avant, le 15/08/2026).
              ⚠️ Le slot de droite reste RENDU VIDE, sans le moindre enfant React :
              c'est un réceptacle de portal (la chip de mois de checking.js le vise
              par `getElementById`). Y rendre quoi que ce soit ferait cohabiter
              deux gestionnaires sur le même nœud, et React pourrait effacer ce que
              le portal y met. C'est aussi pourquoi il n'y a PAS de libellé de
              rubrique à droite — décision du 15/08/2026, cf. le CHANGELOG. */}
          <div className={`title-row${sousPageActive ? ' title-row-sous-page' : ''}`}>
            {sousPageActive ? (
              <div className="titre-retour">
                <button
                  type="button"
                  className="btn-retour"
                  onClick={sousPageActive.onBack}
                  aria-label="Retour"
                >
                  <Icon name="chevronLeft" size={22} />
                </button>
                <h1 className="mobile-page-title">{sousPageActive.nom}</h1>
              </div>
            ) : (
              <h1 className="mobile-page-title">{tabs.find(t => t.id === safeModule)?.label}</h1>
            )}
            <div className="title-row-slot" id="mobileTitleSlot"></div>
          </div>

          {safeModule === 'overview' && <ConsolidatedView ctx={ctx} onNavigate={setModuleName} />}
          {safeModule === 'checking' && <CheckingModule ctx={ctx} />}
          {safeModule === 'savings' && modulesEnabled.savings && <SavingsView ctx={ctx} />}
          {safeModule === 'investments' && modulesEnabled.investments && <InvestmentsView ctx={ctx} />}
          {safeModule === 'physical' && modulesEnabled.physical && <PhysicalView ctx={ctx} />}
        </div>
      </main>

      {/* Barre de navigation basse (mobile uniquement, masquée sur desktop via CSS) */}
      <MobileTabBar
        tabs={tabs}
        current={safeModule}
        onSelect={selectModule}
        onMore={() => setShowSheet(true)}
        onNouvelle={nouvelleDepuisBarre}
        avecPlus={avecPlus}
        avecPlusPour={(id) => (id === 'checking' && !modulesEnabled.multiCheckingAccounts) || id === 'physical'}
        online={netOnline}
        cacheOk={cacheOk}
      />
      {/* Menu « ⋯ » mobile : bottom sheet avec recherche + actions du kebab.
          onSignOut = signOut DIRECT (pas handleSignOut) : la confirmation
          de déconnexion est intégrée à la sheet, pas de confirm() natif. */}
      {showSheet && (
        <MobileSheet
          user={user}
          onClose={() => setShowSheet(false)}
          onSearch={() => setShowSearch(true)}
          onSettings={() => setShowSettings(true)}
          cacheOk={cacheOk}
          onSignOut={() => Adapter.signOut()}
          online={netOnline}
        />
      )}

      <Toast toast={toast} />
      {/* Pilule réseau transitoire (v523) : disparaît seule après 4 s,
          le point ambre des « ⋯ » prend le relais tant que dure la coupure. */}
      {netPill && (
        <div className={`net-pill net-pill-${netPill.color}`}>
          <span className="net-pill-dot" />
          {netPill.text}
        </div>
      )}
      {/* Toast PERSISTANT de mise à jour (v548). PAS de « Plus tard » : nos
          utilisateurs ne ferment jamais la PWA (juste au 1er plan), donc sans
          rechargement volontaire ils resteraient sur une vieille version. Le
          toast reste donc affiché (petit, en haut, non bloquant) jusqu'à ce
          qu'on clique « Mettre à jour » — on finit sa saisie puis on met à
          jour. « Mettre à jour » active le nouveau SW (SKIP_WAITING →
          controllerchange → reload, géré dans index.html). */}
      {swWaiting && (
        <div className="toast update">
          Nouvelle version disponible
          <button className="act" onClick={() => { try { swWaiting.postMessage('SKIP_WAITING'); } catch (e) { window.location.reload(); } }}>
            Mettre à jour
          </button>
        </div>
      )}
      {showSettings && (
        <Modal liste title="Paramètres" icon="settings" tone="neutre" subtitle="Général · Données · Mon compte" size="lg" noDirtyGuard onClose={() => setShowSettings(false)}>
          <SettingsView ctx={ctx} />
        </Modal>
      )}
      {showSearch && (
        <SearchModal
          ctx={ctx}
          onClose={() => setShowSearch(false)}
          onNavigate={(target) => {
            // Navigation cross-module : on bascule sur le bon onglet,
            // puis si applicable on sélectionne le compte/portefeuille/mois.
            if (target.module) setModuleName(target.module);
            if (target.checkingAccountId) {
              setCurrentAccountId(target.checkingAccountId);
              // Si on cible un mois précis, on l'écrit dans le localStorage
              // pour qu'au prochain mount de CheckingView, le bon mois soit
              // sélectionné (le currentMonth est désormais un state local
              // par appareil, plus persisté en Firestore).
              if (target.monthKey) {
                const acc = checkingAccounts.find(a => a.id === target.checkingAccountId);
                if (acc && acc.months?.[target.monthKey]) {
                  try { localStorage.setItem(`patrimoine.currentMonth.${target.checkingAccountId}`, target.monthKey); } catch (e) {}
                }
              }
            }
            // Changement de mois « à chaud » : si CheckingView est déjà montée,
            // le localStorage ci-dessus ne suffit pas (lu au montage seulement).
            if (target.checkingAccountId && target.monthKey) {
              window.dispatchEvent(new CustomEvent('patrimoine:goto-month', {
                detail: { accountId: target.checkingAccountId, monthKey: target.monthKey },
              }));
            }
            // Phase 2 : ouverture des sous-pages (opération d'un livret,
            // support d'un portefeuille). Phase 3 : modale des récurrents.
            // requestOpen pose une intention consommée au montage de la vue
            // (ou immédiatement si elle est déjà montée).
            if (target.openDetail && target.savingId) requestOpen('saving', { id: target.savingId });
            if (target.openDetail && target.portfolioId) requestOpen('portfolio', { id: target.portfolioId });
            if (target.openRecurring && target.checkingAccountId) requestOpen('recurring', { accountId: target.checkingAccountId });
            // v606 : un résultat TR se localise dans la modale « Tickets resto
            // payés — {mois} » (les TR ne vivent plus qu'à cet endroit) → on
            // l'ouvre, comme les livrets/portefeuilles ouvrent leur sous-page.
            if (target.openTr && target.checkingAccountId) requestOpen('tr', { accountId: target.checkingAccountId, monthKey: target.monthKey });
            // v605 : résultat pointant sur une opération POINTÉE d'un mois où
            // « masquer les pointées » est actif → la ligne n'est pas rendue,
            // le flash échouerait en silence. On rouvre alors la vue complète
            // (équivalent d'un clic sur l'œil) pour que le surlignage soit
            // visible. UNIQUEMENT si la cible est une entrée/sortie pointée
            // (`op-…`) : une ligne non pointée est déjà visible, et les TR ne
            // sont jamais masqués → inutile de dévoiler les autres pointées.
            if (target.module === 'checking' && target.checkingAccountId && target.monthKey
                && typeof target.locate === 'string' && target.locate.indexOf('op-') === 0) {
              const acc = checkingAccounts.find(a => a.id === target.checkingAccountId);
              const month = acc && acc.months ? acc.months[target.monthKey] : null;
              if (month && month.hidePointed && !month.frozen) {
                const op = (month.operations || []).find(o => o.id === target.locate.slice(3));
                if (op && op.pointed) {
                  updateCheckingAccount({
                    ...acc,
                    months: { ...acc.months, [target.monthKey]: { ...month, hidePointed: false } },
                  });
                }
              }
            }
            // Localisation fine : scroll + flash sur la ligne cible
            // (data-locate posé par les vues, clé fournie par la recherche).
            requestLocate(target.locate);
            setShowSearch(false);
          }}
        />
      )}
    </div>
  );
}

// Positionne une pastille glissante (élément absolu) sur l'élément actif
// d'un conteneur. Mesures ABSOLUES (getBoundingClientRect) et non offsetLeft :
// les items sont en position:relative (empilés au-dessus de la pastille), ce
// qui fausserait offsetLeft.
//
// `followKey` (optionnel) : quand cette valeur change (ex. mode mini de la
// capsule), les éléments mesurés sont EN COURS d'animation CSS — une mesure
// unique attraperait leur géométrie de départ et la pastille se recalerait
// en retard. Dans ce cas on suit l'élément actif IMAGE PAR IMAGE
// (requestAnimationFrame, transition de la pastille coupée) pendant la durée
// de la transition, puis on rend la main à la transition CSS normale.
// useTransform (v499, opt-in — barre MOBILE uniquement pour l'instant) :
// la position horizontale est écrite dans la variable CSS --tx consommée
// par un translateX, au lieu de `left`. transform est animé par le
// COMPOSITEUR du navigateur : la goutte glisse à 60fps même pendant que
// React monte le nouveau module (le montage bloquait le thread principal
// → animation `left` saccadée, diagnostiqué sur retour utilisateur).
// Desktop (seg-indicator) reste en mode `left` historique.
function useSlideIndicator(containerRef, indicatorRef, activeSelector, deps, followKey, useTransform = false) {
  const prevFollowKey = useRef(followKey);
  // L'onglet actif au passage précédent (29/11/2026) : la capsule qui change de largeur SANS changement d'onglet (une
  // sous-page ouverte ou fermée) ne doit pas jouer le ressort d'un changement d'onglet — cf. `trajetDirect`.
  const prevActif = useRef(null);
  // Premier placement (03/12/2026) : la pastille se POSE sur son onglet, sans glisser depuis le premier. Avant, à l'ouverture
  // d'une rubrique, elle partait de « Patrimoine » ; plus visible depuis que la barre s'affiche dès le squelette.
  const dejaPose = useRef(false);
  useEffect(() => {
    const move = () => {
      const cont = containerRef.current, ind = indicatorRef.current;
      if (!cont || !ind) return;
      // Conteneur masqué (ex. tabbar sur desktop) → pas de mesure possible.
      if (!cont.offsetParent) return;
      const btn = cont.querySelector(activeSelector);
      if (!btn) { ind.style.width = '0px'; return; }
      const c = cont.getBoundingClientRect();
      const b = btn.getBoundingClientRect();
      // Neutralise un éventuel transform scale EN COURS sur le conteneur
      // (état pressé de la barre liquide v495, qui met 340ms à retomber) :
      // les rects vivent dans l'espace scalé alors que style.left/width
      // s'appliquent dans l'espace layout — sans division par l'échelle,
      // la goutte partait trop loin au relâcher (erreur proportionnelle à
      // la distance du centre : visible tout à droite) avant d'être
      // rattrapée par la remesure de sécurité 380ms plus tard (v497).
      const s = cont.offsetWidth ? (c.width / cont.offsetWidth) : 1;
      const l = (b.left - c.left) / s + cont.scrollLeft - cont.clientLeft;
      const t = (b.top - c.top) / s + cont.scrollTop - cont.clientTop;
      if (useTransform) {
        // Mode compositeur : left reste à 0 (CSS), --tx porte la position.
        ind.style.setProperty('--tx', l + 'px');
        ind.style.top = t + 'px';
      } else {
        ind.style.left = l + 'px';
        ind.style.top = t + 'px';
      }
      ind.style.width = (b.width / s) + 'px';
      ind.style.height = (b.height / s) + 'px';
    };

    // Suivi frame par frame pendant une transition CSS des éléments mesurés
    // (mode mini de la capsule, rotation portrait ↔ paysage…) : une mesure
    // unique attraperait la géométrie EN COURS d'animation et la pastille
    // resterait figée sur des dimensions périmées. On coupe la transition
    // de la pastille, on la colle à l'élément actif à chaque frame, puis on
    // rend la main à la transition CSS normale.
    let raf = null;
    const follow = (ms) => {
      const ind = indicatorRef.current;
      if (!ind) return;
      if (raf) cancelAnimationFrame(raf);
      ind.style.transition = 'none';
      const start = performance.now();
      const step = () => {
        move();
        if (performance.now() - start < ms) {
          raf = requestAnimationFrame(step);
        } else {
          ind.style.transition = '';
          move();
        }
      };
      raf = requestAnimationFrame(step);
    };

    // TRAJET DIRECT (DEV v1305) quand la capsule « + | ⋯ » change de largeur avec le changement d'onglet. Historique :
    //  - jusqu'à la v1303, `follow` COLLAIT la pastille à l'onglet image par image : lancée par le doigt, elle sautait le
    //    reste du chemin (19 à 22 px en une image, mesuré) ;
    //  - la v1304 gardait le ressort et recalait la cible À CHAQUE IMAGE : fluide dans Chrome, « saccade énormément » sur
    //    l'iPhone de l'utilisateur (Safari relance l'animation à chaque recalage).
    // Ici, technique FLIP : on mesure la géométrie FINALE (transition de la capsule coupée un instant), on envoie la pastille
    // UNE FOIS vers sa place finale (position au ressort, largeur sur la courbe de la capsule), puis on rend à la capsule sa
    // largeur de départ pour qu'elle s'étire comme avant. Aucun recalage pendant le trajet : le ResizeObserver se tait.
    const trajetDirect = () => {
      const cont = containerRef.current, ind = indicatorRef.current;
      const act = cont && cont.parentElement ? cont.parentElement.querySelector('.tabbar-actions') : null;
      if (!cont || !ind || !act) { move(); return false; }
      const largeurDepart = act.getBoundingClientRect().width;
      // `.tab-pill` (l'élément mesuré) anime sa propre largeur (`transition: all 0.3s`) : sans coupure, on lisait son
      // ANCIENNE largeur — la pastille gardait sa taille tout le trajet puis changeait de 8 px d'un coup (mesuré, v1305).
      const pills = [...cont.querySelectorAll('.tab-pill')];
      pills.forEach((p) => { p.style.transition = 'none'; });
      act.style.transition = 'none';
      act.style.flexBasis = '';
      // MÊME ONGLET (29/11/2026, relevé de l'utilisateur : « la bulle sur livret ne se rapetisse pas de façon très fluide ») :
      // à l'ouverture d'une sous-page, la capsule s'étire et POUSSE l'onglet sur 0,25 s ; la bulle, partie sur le ressort de
      // 0,62 s, prenait jusqu'à 2,2 px de retard sur un anneau de 3 px (1 px d'un côté, 5 de l'autre), rattrapé en 0,4 s.
      // Elle bouge désormais sur la courbe EXACTE de la capsule : la position d'un onglet est linéaire en `flex-basis`, donc
      // elle fait bloc avec sa case. Le ressort reste pour un vrai changement d'onglet, qui est un geste.
      // ⚠️ « Réduire les animations » : le style en ligne passerait devant le `transition: none` du CSS — on le pose ici.
      const reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      ind.style.transition = reduit ? 'none'
        : memeOnglet ? 'transform 0.25s cubic-bezier(0, 0, 0.2, 1), width 0.25s cubic-bezier(0, 0, 0.2, 1)'
        : 'transform 0.62s cubic-bezier(0.22, 1.08, 0.3, 1), width 0.25s cubic-bezier(0, 0, 0.2, 1)';
      const txAvant = parseFloat(ind.style.getPropertyValue('--tx'));
      move();                                   // géométrie finale : la pastille part vers sa place définitive
      // Déjà visée au toucher (v1306) : une différence d'arrondi ne doit pas relancer le ressort.
      const txApres = parseFloat(ind.style.getPropertyValue('--tx'));
      if (!isNaN(txAvant) && Math.abs(txApres - txAvant) < 1.5) ind.style.setProperty('--tx', txAvant + 'px');
      pills.forEach((p) => { p.style.transition = ''; });
      act.style.flexBasis = largeurDepart + 'px';
      void act.offsetWidth;                     // la capsule repart de sa largeur de départ…
      act.style.transition = '';
      act.style.flexBasis = '';                 // …et s'étire vers la finale avec sa transition CSS
      return act;
    };
    let calmeJusqua = 0;

    const followChanged = prevFollowKey.current !== followKey;
    prevFollowKey.current = followKey;
    const actifEl = containerRef.current ? containerRef.current.querySelector(activeSelector) : null;
    const memeOnglet = !!actifEl && actifEl === prevActif.current;
    prevActif.current = actifEl;
    // Retour ou avance du SYSTÈME (glisser depuis le bord, boutons du
    // navigateur) : la pastille se POSE au lieu de glisser. Audit d'interface
    // du 19/10/2026, constat 9 — filmé sur iPhone : la bulle partait de
    // l'onglet quitté et mettait ~0,6 s à arriver, et pendant ce temps l'icône
    // d'arrivée (déjà blanche, sans la bulle dessous) et celle que la bulle
    // recouvrait (encore sombre) disparaissaient toutes les deux. iOS a déjà
    // animé la page entière : la barre doit être en place quand elle arrive.
    // Une navigation par la BARRE n'est pas concernée : le doigt y a déjà amené
    // la bulle sous l'onglet avant qu'il devienne actif.
    // 🔴 La coupure se fait ICI, pas dans un effet à part : le nettoyage de cet
    // effet (plus bas) remet `transition` à vide juste avant que celui-ci ne
    // pose la nouvelle position. Une coupure posée ailleurs était annulée —
    // mesuré au navigateur sur la première version (DEV v1072).
    const systeme = performance.now() - derniereNavSysteme < 600;
    // Capsule qui change de largeur : trajet direct (cf. `trajetDirect`). Un retour du SYSTÈME garde la pose collée (constat 9
    // de l'audit du 19/10 : pas de glissement), comme une rotation.
    // Fin du trajet : à la FIN RÉELLE de l'étirement de la capsule (`transitionend`), pas à heure fixe — un iPhone occupé à
    // afficher la page peut finir plus tard, et un recalage en cours d'étirement viserait une position intermédiaire.
    // Filet : 600 ms. Jusque-là, aucun recalage (ResizeObserver et polices se taisent).
    let finTrajet = null, capsuleEnTrajet = null, finirTrajet = null;
    const capsule = (followChanged && !systeme) ? trajetDirect() : null;
    if (capsule) {
      calmeJusqua = Infinity;
      capsuleEnTrajet = capsule;
      finirTrajet = (e) => {
        if (e && (e.target !== capsule || e.propertyName !== 'flex-basis')) return;
        capsule.removeEventListener('transitionend', finirTrajet);
        clearTimeout(finTrajet);
        calmeJusqua = 0;
        if (indicatorRef.current) indicatorRef.current.style.transition = '';
        move();
      };
      capsule.addEventListener('transitionend', finirTrajet);
      finTrajet = setTimeout(() => finirTrajet(), 600);
    }
    else if (followChanged) follow(340);
    else if ((systeme || !dejaPose.current) && indicatorRef.current) {
      const ind = indicatorRef.current;
      // Les icônes aussi : `.tab-pill` fond sa couleur en 0,3 s, et pendant ce
      // fondu l'icône d'arrivée restait sombre dans la bulle sombre (vidéo de
      // l'utilisateur sur DEV v1074). Coupé le temps de poser la bulle.
      const pills = containerRef.current ? [...containerRef.current.querySelectorAll('.tab-pill')] : [];
      ind.style.transition = 'none';
      pills.forEach((p) => { p.style.transition = 'none'; });
      move();
      void ind.offsetWidth;            // fige la nouvelle position sans transition
      ind.style.transition = '';
      pills.forEach((p) => { p.style.transition = ''; });
    } else move();
    dejaPose.current = true;

    // Recalage quand la police web finit de charger (largeurs des libellés)
    // et en fin de transition par sécurité.
    // ⚠️ Se tait pendant un trajet direct : `fonts.ready`, déjà résolu, rappelait `move` dans la foulée et remesurait la
    // capsule revenue à sa largeur de départ — la pastille perdait sa largeur finale (mesuré, v1305).
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (performance.now() >= calmeJusqua) move(); });
    const t = setTimeout(move, 380);
    // Resize / rotation : les media queries peuvent déclencher des
    // transitions sur les éléments mesurés (paysage = capsule compacte) →
    // suivi frame par frame, pas une mesure unique.
    const onResize = () => follow(400);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    // Le conteneur change de largeur SANS que la fenêtre bouge (DEV v1297 : la capsule « + | ⋯ » s'étire ou se rétracte en
    // changeant de page) : on remesure à chaque changement de taille. Filet du suivi image par image, qui peut être
    // interrompu (onglet en arrière-plan) — la pastille finit toujours sur son onglet.
    const ro = (window.ResizeObserver && containerRef.current) ? new ResizeObserver(() => { if (performance.now() >= calmeJusqua) move(); }) : null;
    if (ro) ro.observe(containerRef.current);
    return () => {
      if (ro) ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (finTrajet) clearTimeout(finTrajet);
      if (capsuleEnTrajet && finirTrajet) capsuleEnTrajet.removeEventListener('transitionend', finirTrajet);
      if (indicatorRef.current) indicatorRef.current.style.transition = '';
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, deps); // eslint-disable-line
}

function AppBar({ user, onSignOut, tabs, currentModule, onSelectModule, onOpenSearch, onOpenSettings, online = true, cacheOk = true }) {
  // Segmented control : la pastille foncée glisse entre les onglets.
  const railRef = useRef(null);
  const indRef = useRef(null);
  // Mode compositeur (v506) : même mécanique translateX que la barre
  // mobile — la pastille glisse à 60fps même pendant le montage du module.
  // v569 : les libellés entrent dans les deps (via join). Sinon, activer/
  // désactiver le multi-comptes change le texte de l'onglet (« Compte » ↔
  // « Comptes courants ») sans changer le NOMBRE d'onglets → la pastille
  // gardait l'ancienne largeur/position. Le join se met à jour → re-mesure.
  useSlideIndicator(railRef, indRef, '.module-tab-active', [currentModule, tabs.map(t => t.label).join('|')], undefined, true);

  // v584 : initiale de l'avatar (identité du menu ⋯), même logique que la feuille mobile.
  const initial = (user?.email || '?').charAt(0).toUpperCase();

  return (
    <header className="app-header">
      <div className="app-bar-inner">
        {/* LE LOGO REVIENT avec la modernisation C' (15/11/2026, maquette cartes2.html) : l'onglet actif n'est plus
            foncé (pastille blanche, point de couleur), il ne joue plus le rôle de marque. Il avait été retiré parce qu'il
            faisait doublon avec l'onglet actif foncé. */}
        <div className="app-bar-logo"><LogoPatrimoine size={30} /><span>Patrimoine</span></div>
        <nav className="app-bar-nav" ref={railRef}>
          <div className="seg-indicator" ref={indRef} />
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => onSelectModule(t.id)}
              className={`module-tab ${currentModule === t.id ? 'module-tab-active' : ''}`}
            >
              {/* Un point de la couleur de la rubrique à la place de l'icône (maquette C') ; l'accueil n'en a pas. */}
              {MODULE_COLORS[t.id] && <i className="module-tab-dot" style={{ background: MODULE_COLORS[t.id] }} aria-hidden="true" />}
              {/* Libellé court sous 1024 px (15/11/2026) : à 820 px, « Actifs physiques » passait sous la recherche et le menu. */}
              <span className="mt-long">{t.label}</span><span className="mt-court">{t.short || t.label}</span>
            </button>
          ))}
        </nav>
        <div className="app-bar-user">
          <button
            className="btn-icon"
            aria-label="Rechercher (Cmd+K)"
            title="Rechercher (Cmd+K)"
            onClick={onOpenSearch}
          >
            <Icon name="search" size={16} />
          </button>
          <span className="user-email">{user.email}</span>
          {/* Point ambre réseau (v523) : superposé au coin du « ⋯ »,
              visible tant que l'app est hors ligne. */}
          <Dropdown trigger={<button className="btn-icon" style={{ position: 'relative' }} aria-label="Menu">⋯{!online && <span className={`net-dot${cacheOk ? '' : ' net-dot--grave'}`} />}</button>}>
            {/* v584 : bloc identité (avatar + email) aligné à gauche — pendant
                desktop de .sheet-id de la feuille mobile. */}
            <div className="dropdown-id">
              <div className="dropdown-avatar">{initial}</div>
              <div className="dropdown-id-txt">
                <div className="dropdown-id-name">Patrimoine</div>
                <div className="dropdown-id-mail">{user.email}</div>
              </div>
            </div>
            <div className="dropdown-separator" />
            {/* Tag hors-ligne (v549) : explique le point ambre du « ⋯ ». */}
            {!online && (
              <div className="offline-tag offline-tag--menu"><span className="offline-tag-dot" /> Hors ligne — modifications en attente</div>
            )}
            {/* Option C (maquette du 31/07/2026) : le tag « pas de cache » est
                affiché EN PERMANENCE quand il manque — c'est une propriété de
                l'onglet, pas de l'instant. La pastille, elle, ne passe au rouge
                que si l'on est AUSSI hors ligne : un onglet en ligne sans cache
                fonctionne, une alerte permanente n'alerterait plus. */}
            {!cacheOk && (
              <div className="offline-tag offline-tag--cache offline-tag--menu"><span className="offline-tag-dot" /> Données indisponibles hors ligne dans cet onglet — recharge-le en ligne</div>
            )}
            <button
              className="dropdown-item"
              onClick={onOpenSettings}
            >
              <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="settings" /></span>
              Paramètres
            </button>
            <div className="dropdown-separator" />
            <button className="dropdown-item" onClick={onSignOut}>
              <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="logout" /></span>
              Déconnexion
            </button>
            {/* v584 : version de build, style fin — pendant desktop de .sheet-version. */}
            <div className="dropdown-version">Patrimoine {window.APP_BUILD || ''} · {window.FIREBASE_ENV}</div>
          </Dropdown>
        </div>
      </div>
    </header>
  );
}

// ============================================================
//  NAVIGATION MOBILE — barre basse + bottom sheet (refonte nav)
// ============================================================

// Barre de navigation basse « Liquid Glass » : capsule de verre flottante
// (5 sections flex:1, icône + libellé court, goutte foncée glissante) +
// bouton « ⋯ » en cercle de verre séparé (pattern Music / App Store iOS 26+).
// Fixée en bas, jamais masquée, à taille constante en portrait (plus de
// rétractation au défilement depuis le 16/11/2026 ; compacte en paysage).
// Affichée uniquement sur mobile (CSS).
// LA BARRE NE SE CACHE QUE PENDANT UNE SAISIE (02/01/2027, relevé de l'utilisateur sur iPhone, DEV et PROD) : après « Mettre à jour »,
// elle disparaissait et ne revenait pas, même après avoir ouvert puis fermé le clavier. Elle se fiait à la seule hauteur visible, que
// l'iPhone peut donner fausse, et durablement. 🔴 Une hauteur courte SANS champ en cours de saisie ne la cache donc plus jamais : on laisse
// au clavier le temps de descendre (« attendre », une fois), puis on la montre quoi que dise la hauteur.
const decisionBarre = ({ courte, saisie, dejaAttendu }) => !courte ? 'montrer' : saisie ? 'cacher' : dejaAttendu ? 'montrer' : 'attendre';
// Un champ où l'on ÉCRIT a-t-il le focus ? (ni lecture seule, ni case, ni bouton : ils n'ouvrent pas le clavier)
const saisieEnCours = (a) => !!a && !a.readOnly && !a.disabled && (a.tagName === 'TEXTAREA' || a.isContentEditable === true
  || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|file|range|color|image)$/.test(a.type || 'text')));
function MobileTabBar({ tabs, current, onSelect, onMore, onNouvelle, avecPlus = true, avecPlusPour, libellePlus = 'Nouvelle opération', online = true, cacheOk = true }) {
  const wrapRef = useRef(null);
  const barRef = useRef(null);
  const indRef = useRef(null);
  const [mini, setMini] = useState(false);

  // ============================================================
  //  Clavier iOS (PWA) : quand le clavier s'ouvre, les éléments
  //  position:fixed du bas remontent au-dessus du clavier — et à sa
  //  fermeture, Safari les laisse parfois « collés » en hauteur jusqu'au
  //  prochain scroll. Deux parades :
  //   1. barre MASQUÉE tant que le clavier est ouvert (elle n'a pas sa
  //      place au milieu de l'écran pendant une saisie) ;
  //   2. à la fermeture, « nudge » display none → rétabli pour forcer
  //      Safari à recalculer la position du fixed.
  // ============================================================
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let t = null, dejaAttendu = false;
    const programmer = (ms) => { clearTimeout(t); t = setTimeout(evaluer, ms); };
    const onVvResize = () => { dejaAttendu = false; programmer(80); };
    const evaluer = () => {
        const el = wrapRef.current;
        if (!el) return;
        const decision = decisionBarre({ courte: vv.height < window.innerHeight - 120, saisie: saisieEnCours(document.activeElement), dejaAttendu });
        dejaAttendu = decision === 'attendre';
        if (decision === 'attendre') { programmer(400); return; }
        el.style.visibility = decision === 'cacher' ? 'hidden' : '';
        // Cachée, on revérifie jusqu'à ce qu'elle revienne : un champ retiré de la page peut perdre le focus sans prévenir.
        if (decision === 'cacher') programmer(500);
        else {
          // 1. Nudge de SCROLL : force WebKit à restaurer le layout
          //    viewport que le clavier laisse parfois rétréci (sinon les
          //    éléments fixed du bas restent calés « au milieu »).
          const y = window.scrollY;
          window.scrollTo(0, y + 1);
          window.scrollTo(0, y);
          // 2. Nudge de LAYOUT : force le recalcul de la position fixed.
          el.style.display = 'none';
          void el.offsetHeight; // force le reflow
          el.style.display = '';
        }
    };
    vv.addEventListener('resize', onVvResize);
    return () => { clearTimeout(t); vv.removeEventListener('resize', onVvResize); };
  }, []);
  // `mini` en followKey : pendant la rétractation/redéploiement, la goutte
  // suit la pill active image par image pour rester parfaitement collée à
  // l'animation de la capsule (au lieu de se recaler en retard).
  // v569 : idem barre desktop — les libellés (short) entrent dans les deps
  // pour re-mesurer la goutte quand un texte change de largeur (multi-comptes).
  // `avecPlus` dans la clé de suivi (DEV v1297) : la capsule « + | ⋯ » s'étire ou se rétracte en 0,25 s en changeant de page,
  // les onglets changent de largeur pendant ce temps — la pastille les suit image par image (340 ms), comme pour le mode réduit.
  useSlideIndicator(barRef, indRef, '.tab-item-active .tab-pill', [current, tabs.map(t => t.short || t.label).join('|'), mini, avecPlus], `${mini}|${avecPlus}`, true);


  // PLUS DE RÉTRACTATION AU DÉFILEMENT (16/11/2026, choix de l'utilisateur sur _maquettes/Mockup-Barre-Sans-Retractation) :
  // en portrait, la barre se resserrait en descendant (54 → 44 px, icônes 22 → 19 px) et se redéployait en remontant. Le
  // gain (10 px, un cinquième de ligne) ne valait pas une barre qui bouge à chaque changement de sens ; elle garde désormais
  // sa taille normale. Le paysage reste compact en permanence (CSS, indépendant du défilement). L'état `mini` et les règles
  // `.tabbar-wrap.mini` sont gardés EN RÉSERVE : l'effet d'écoute du défilement (rétractation au-delà de 6 px vers le bas,
  // redéploiement en remontant et à moins de 40 px du haut ou du bas) est dans l'historique git, commit d'avant ce retrait.

  // Changement de section → barre redéployée (on revient en haut de page)
  useEffect(() => { setMini(false); }, [current]);

  // ============================================================
  //  BARRE « LIQUIDE » (v495, maquette Mockup-Barre-Pulse, amplitude A)
  //  Modèle iOS 26 validé sur vidéo Instagram + retours utilisateur :
  //   1. pointerdown N'IMPORTE OÙ sur la capsule → la bulle ACCOURT sous
  //      le doigt (ressort) et tout gonfle — état PRESSÉ maintenu tant
  //      que le contact dure (pas une impulsion à durée fixe) ;
  //   2. drag → la bulle suit le doigt (bornée entre premier et dernier
  //      slot : l'écart avec les bords de capsule ne descend jamais sous
  //      l'anneau), les icônes s'activent en aperçu à son passage ;
  //   3. pointerup → tout se dégonfle et l'onglet SOUS LA BULLE s'ouvre
  //      (l'activation se fait au relâcher, geste annulable en glissant).
  //  Pendant le geste, goutte et classes actives sont pilotées en DOM
  //  direct ; au relâcher, onSelect() rend la main à React (le
  //  useSlideIndicator recale la goutte à l'exact, avec le ressort CSS).
  //  Pointer capture : la mécanique éprouvée de la poignée de la sheet.
  // ============================================================
  const gestureRef = useRef(null);
  // (DEV v1307) `pillRects`, qui mesurait en offsetLeft cumulés, est retiré : il ne tombait pas au même endroit que `move`
  // (jusqu'à 23 px d'écart, mesuré). Toute mesure passe par `rectsExactes`, qui divise par l'échelle de la capsule.
  // VISER LA PLACE FINALE DÈS LE TOUCHER (DEV v1306, demande de l'utilisateur après la v1305 : « ça saccade encore
  // légèrement »). Toucher un onglet qui fera apparaître ou disparaître le « + » : la capsule changera de largeur au relâcher
  // et l'onglet bougera. Avant, la pastille visait sa place ACTUELLE, puis `trajetDirect` la relançait vers la finale — un
  // coup de frein en route (mesuré : 4,7 → 1,6 px par image). Ici on mesure la géométrie finale (classe `sans-plus`
  // basculée un instant, transitions coupées, tout est rétabli dans la même tâche : rien ne s'affiche) et la pastille vise
  // d'emblée sa place définitive. Mesure à la manière de `move` (rectangles, fractions de pixel) : au relâcher, `trajetDirect`
  // retrouve la même valeur et ne relance rien.
  const rectsExactes = () => {
    const bar = barRef.current;
    const c = bar.getBoundingClientRect();
    const s = bar.offsetWidth ? (c.width / bar.offsetWidth) : 1;
    return [...bar.querySelectorAll('.tab-pill')].map((p) => {
      const b = p.getBoundingClientRect();
      const left = (b.left - c.left) / s + bar.scrollLeft - bar.clientLeft;
      return { left, width: b.width / s, cx: left + b.width / s / 2 };
    });
  };
  const rectsPour = (avecPlusCible) => {
    const bar = barRef.current;
    const act = bar && bar.parentElement ? bar.parentElement.querySelector('.tabbar-actions') : null;
    if (!act || act.classList.contains('sans-plus') === !avecPlusCible) return rectsExactes();
    const plus = act.querySelector('.tabbar-plus');
    const pills = [...bar.querySelectorAll('.tab-pill')];
    const largeur = act.getBoundingClientRect().width;
    act.style.transition = 'none';
    if (plus) plus.style.transition = 'none';
    pills.forEach((p) => { p.style.transition = 'none'; });
    act.classList.toggle('sans-plus', !avecPlusCible);
    const rects = rectsExactes();
    act.classList.toggle('sans-plus', avecPlusCible);
    act.style.flexBasis = largeur + 'px';
    void act.offsetWidth;
    act.style.transition = '';
    act.style.flexBasis = '';
    if (plus) plus.style.transition = '';
    pills.forEach((p) => { p.style.transition = ''; });
    return rects;
  };
  const barItems = () => [...barRef.current.querySelectorAll('.tab-item')];
  const setActivePreview = (idx) => {
    barItems().forEach((it, k) => it.classList.toggle('tab-item-active', k === idx));
  };
  const onBarPointerDown = (e) => {
    const bar = barRef.current, ind = indRef.current;
    if (!bar || !ind) return;
    const item = e.target.closest('.tab-item');
    if (!item) return;
    const idx = barItems().indexOf(item);
    gestureRef.current = { hover: idx, startX: e.clientX, moved: false };
    try { bar.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    // La bulle vient au doigt (transition ressort du CSS), aperçu
    // d'activation — l'onglet ne s'ouvrira qu'au relâcher. Elle vise la place FINALE de l'onglet (cf. `rectsPour`).
    const iCourant = tabs.findIndex((t) => t.id === current);
    const avecPlusCible = (idx === iCourant || !avecPlusPour) ? avecPlus : !!avecPlusPour(tabs[idx].id);
    const rects = rectsPour(avecPlusCible);
    ind.style.setProperty('--tx', rects[idx].left + 'px');
    // LA LARGEUR NE CHANGE PAS AU TOUCHER (29/11/2026, deuxième vidéo iPhone de l'utilisateur, v1343) : posée ici, elle
    // s'animait PENDANT l'affichage de la nouvelle page — l'iPhone, occupé 2 à 3 images à la dessiner, gelait cette animation
    // (la largeur se calcule sur le fil principal, contrairement au déplacement) puis la rattrapait d'un coup (8 à 9 px
    // d'écran). C'est `trajetDirect` qui la change, au rendu de la page, en même temps que la capsule et le « + » — qui, eux,
    // étaient fluides sur la vidéo, parce qu'ils ne partent qu'une fois la page dessinée. La position, elle, vise toujours
    // la place finale dès le toucher (v1306) : elle tourne sur la puce graphique et ne gèle pas.
    setActivePreview(idx);
  };
  const onBarPointerMove = (e) => {
    const g = gestureRef.current;
    const bar = barRef.current, ind = indRef.current;
    if (!g || !bar || !ind) return;
    if (!g.moved && Math.abs(e.clientX - g.startX) < 6) return;
    if (!g.moved) { g.moved = true; ind.classList.add('ind-dragging'); ind.style.transition = ''; } // le style en ligne posé à l'appui couvrirait `ind-dragging`
    const rects = rectsExactes();
    // Position du doigt convertie en coordonnées de LAYOUT : la capsule
    // pressée est scalée, on divise par le facteur d'échelle courant.
    const c = bar.getBoundingClientRect();
    const s = bar.offsetWidth ? (c.width / bar.offsetWidth) : 1;
    const fingerX = (e.clientX - c.left) / s - bar.clientLeft;
    const w = rects[g.hover].width;
    // Bornes = premier et dernier slot : mêmes écarts qu'au repos.
    const x = Math.min(rects[rects.length - 1].left,
      Math.max(rects[0].left, fingerX - w / 2));
    ind.style.setProperty('--tx', x + 'px');
    const cx = x + w / 2;
    let n = 0, bd = Infinity;
    rects.forEach((r, i) => { const d = Math.abs(r.cx - cx); if (d < bd) { bd = d; n = i; } });
    if (n !== g.hover) {
      setActivePreview(n);
      g.hover = n;
    }
  };
  const clearPressVisuals = () => {
    const ind = indRef.current;
    if (ind) ind.classList.remove('ind-dragging');
  };
  const onBarPointerUp = () => {
    const g = gestureRef.current;
    if (!g) return;
    gestureRef.current = null;
    clearPressVisuals();
    const ind = indRef.current;
    // ⚠️ DEV v1307 (« je vois toujours le coup de frein », mesuré) : le relâcher reposait la bulle avec `pillRects`
    // (positions entières, et un écart allant jusqu'à 23 px avec la mesure de `move`), puis la mise à jour de la page la
    // ramenait : le ressort repartait DEUX fois, sur TOUS les changements d'onglet. Après un simple toucher, la bulle vise
    // déjà sa place finale depuis l'appui : on n'y touche plus. Après un glissé, on la pose avec la même mesure que partout.
    if (ind && g.moved) {
      const iCourant = tabs.findIndex((x) => x.id === current);
      const avecPlusCible = (g.hover === iCourant || !avecPlusPour) ? avecPlus : !!avecPlusPour(tabs[g.hover].id);
      const rects = rectsPour(avecPlusCible);
      ind.style.setProperty('--tx', rects[g.hover].left + 'px');
      // Pas de largeur ici non plus (29/11/2026) : elle change au rendu de la page, avec la capsule (cf. l'appui).
    }
    const t = tabs[g.hover];
    // Relâcher sur l'onglet courant = re-tap (remonter en haut, géré
    // par App.selectModule) ; sinon ouverture de l'onglet visé.
    if (t) onSelect(t.id);
  };
  const onBarPointerCancel = () => {
    // Geste interrompu par le système : on restaure l'état RÉEL sans
    // rien ouvrir (le pointerup normal, lui, ouvre).
    if (!gestureRef.current) return;
    gestureRef.current = null;
    clearPressVisuals();
    const idx = tabs.findIndex(t => t.id === current);
    setActivePreview(idx);
    const ind = indRef.current;
    if (ind && idx >= 0) {
      const rects = rectsExactes();
      ind.style.setProperty('--tx', rects[idx].left + 'px');
      ind.style.width = rects[idx].width + 'px';
    }
  };

  return (
    // La capsule remplit TOUJOURS jusqu'au « ⋯ » (le mode « hug » des moins de
    // 5 rubriques est retiré le 23/10/2026, cf. styles.css). `seule` : une
    // seule rubrique — plus de capsule, le « ⋯ » reste seul (filet de
    // sécurité : les Paramètres refusent de désactiver la dernière rubrique).
    <div className={`tabbar-wrap${mini ? ' mini' : ''}${tabs.length === 1 ? ' seule' : ''}`} ref={wrapRef}>
      <nav
        className="tabbar-capsule glassbar"
        ref={barRef}
        onPointerDown={onBarPointerDown}
        onPointerMove={onBarPointerMove}
        onPointerUp={onBarPointerUp}
        onPointerCancel={onBarPointerCancel}
      >
        <div className="tab-slide-ind" ref={indRef} />
        {tabs.map(t => (
          <button
            key={t.id}
            className={`tab-item${current === t.id ? ' tab-item-active' : ''}`}
            /* Le geste tactile/souris passe par les Pointer Events de la
               capsule (ouverture au RELÂCHER) ; onClick ne sert plus qu'au
               CLAVIER (Entrée/Espace → e.detail === 0), sinon il doublerait
               la sélection. */
            onClick={(e) => { if (e.detail === 0) onSelect(t.id); }}
            aria-label={t.label}
          >
            {/* Icônes SEULES (variante A, maquette Mockup-Barre-Contraction) :
                l'actif est signalé par la goutte foncée, le libellé complet
                reste exposé aux lecteurs d'écran via aria-label. */}
            <span className="tab-pill">
              <span className="tab-ico"><Icon name={t.icon} size={22} /></span>
            </span>
          </button>
        ))}
      </nav>
      {/* L'écart capsule ↔ « ⋯ » : 10 px, porté par cet espaceur seul. */}
      <div className="tabbar-spacer" />
      {/* LA CAPSULE « + | ⋯ » (DEV v1296, piste 2 du canevas « Bouton flottant Nouvelle », choix de l'utilisateur) : à gauche le
          « + » de la couleur de la rubrique — nouvelle opération en UN toucher, depuis n'importe quel écran (création directe sur
          le compte, un livret ou une enveloppe ouverts ; ailleurs, la feuille « Nouvelle opération dans… », cf. App) ; à droite le
          « ⋯ », inchangé. Une seule pastille de verre, de la hauteur de la barre : les onglets s'étroitisent de ~7 px. */}
      {/* DEV v1297 (choix de l'utilisateur) : sur l'ACCUEIL, pas de « + » — rien à y créer sans ambiguïté (quel compte, quel
          mois ?) — la capsule redevient le rond « ⋯ » ; elle s'étire en arrivant sur une page où l'on crée (classe `sans-plus`,
          largeur animée). Le « + » reste dans le DOM, replié, hors tabulation. */}
      <div className={`tabbar-actions glassbar${avecPlus ? '' : ' sans-plus'}`}>
      <button
        type="button"
        className="tabbar-plus"
        onClick={() => { setMini(false); onNouvelle(); }}
        aria-label={avecPlus ? libellePlus : undefined}
        aria-hidden={avecPlus ? undefined : 'true'}
        tabIndex={avecPlus ? undefined : -1}
        disabled={!avecPlus}
      ><Icon name="plus" size={20} /></button>
      {/* « ⋯ » : une ACTION, pas une section → icône seule, jamais d'état actif (recommandation retenue à la validation). */}
      <button
        type="button"
        className="tabbar-more"
        // `setMini(false)` AVANT d'ouvrir la feuille : sans lui, la barre reste
        // rétractée et on la retrouve en icônes seules à la fermeture (signalé
        // le 01/08/2026 sur iPhone). Le redéploiement était attaché à un
        // CHANGEMENT DE MODULE (`useEffect … [current]`) et au défilement — or
        // le « ⋯ » ne change pas de module et ne fait pas défiler, il passait
        // donc entre les deux. Les trois autres gestes, eux, sont couverts :
        // autre onglet → `current` change ; onglet DÉJÀ actif → `selectModule`
        // fait `scrollAppTo(0)`, donc le gestionnaire de défilement s'en charge ;
        // défilement vers le haut → idem. Inutile d'en ajouter ailleurs.
        onClick={() => { setMini(false); onMore(); }}
        onPointerDown={(e) => { e.currentTarget.classList.add('more-pressed'); }}
        onPointerUp={(e) => { e.currentTarget.classList.remove('more-pressed'); }}
        onPointerCancel={(e) => { e.currentTarget.classList.remove('more-pressed'); }}
        onPointerLeave={(e) => { e.currentTarget.classList.remove('more-pressed'); }}
        aria-label="Menu"
      >⋯{!online && <span className={`net-dot${cacheOk ? '' : ' net-dot--grave'}`} />}</button>
      </div>
    </div>
  );
}

// Bottom sheet du « ⋯ » — composition style iOS : en-tête de compte
// (avatar + email), champ de recherche, puis groupes "inset" arrondis.
// L'action destructive (Déconnexion) est isolée dans son propre groupe.
// Flash de la barre d'état iOS (analyse vidéo 60 fps, v524-v525) : la bande
// de la status bar est repeinte par iOS, qui échantillonne le haut de page à
// son propre tempo (~170-250 ms de retard sur le voile). L'essai v524
// (theme-color dynamique) a été MESURÉ SANS EFFET et retiré. Palliatif v525 :
// les fondus du backdrop passent à 0,4 s — la bascule système tombe PENDANT
// l'animation au lieu d'après, le décalage se fond dans le mouvement.
function MobileSheet({ user, onClose, onSearch, onSettings, onSignOut, online = true, cacheOk = true }) {
  // Fermeture ANIMÉE : le backdrop s'estompe pendant 400 ms (v525) AVANT le
  // démontage ; la sheet, elle, glisse en 240 ms (sheetDown, `forwards` la
  // fige hors écran le temps que le fondu se termine). L'action éventuelle
  // (paramètres…) est déclenchée à la fin.
  const [closing, setClosing] = useState(false);
  // Fermeture par GLISSEMENT en cours : bloque closeWith et les nouveaux
  // drags. Ref (pas state) : lue dans des handlers non re-rendus.
  const dragClosing = useRef(false);
  const closeWith = (action) => {
    if (closing || dragClosing.current) return;
    setClosing(true);
    setTimeout(() => {
      onClose();
      if (action) action();
    }, 400);
  };

  // Confirmation de déconnexion INTÉGRÉE (maquette Mockup-Sheet-Confirm-
  // Deconnexion) : au tap sur « Déconnexion », la zone d'actions bascule
  // sur place en mode confirmation — la sheet RESTE affichée. « Annuler »
  // restaure les trois actions ; le bouton rouge déclenche onSignOut
  // (signOut direct, SANS confirm() natif : la confirmation, c'est ici).
  const [confirmOut, setConfirmOut] = useState(false);
  const swapRef = useRef(null);
  const paneActRef = useRef(null);
  const paneConfRef = useRef(null);
  // Hauteur du conteneur animée entre les deux panneaux (les panneaux
  // sont en position:absolute, le conteneur porte la hauteur).
  useEffect(() => {
    const pane = confirmOut ? paneConfRef.current : paneActRef.current;
    if (swapRef.current && pane) swapRef.current.style.height = pane.offsetHeight + 'px';
  }, [confirmOut]);

  // Échap : annule d'abord la confirmation, puis ferme la sheet
  // (clavier externe iPad / débogage desktop)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (confirmOut) setConfirmOut(false); else closeWith();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closing, confirmOut]); // eslint-disable-line

  // Recherche et Paramètres : la modale s'ouvre IMMÉDIATEMENT (pas après
  // les 240 ms de fermeture), la sheet s'estompe en dessous pendant ce
  // temps. Pour la recherche c'est indispensable (l'autoFocus du champ
  // doit rester dans le geste utilisateur pour qu'iOS ouvre le clavier) ;
  // pour les paramètres c'est du confort : l'app paraît plus réactive.
  const openSearch = () => { onSearch(); closeWith(); };
  const openSettings = () => { onSettings(); closeWith(); };

  // ---- Poignée « physique » (drag-to-dismiss) ------------------------
  // La sheet suit le doigt : vers le BAS en 1:1 (le backdrop s'estompe
  // proportionnellement), vers le HAUT avec une résistance élastique
  // (asymptote ~42 px). Au lâcher, `fermerLaFeuille` (utils.js) décide :
  // le SENS du doigt d'abord — une remontée garde la feuille, même tirée
  // loin —, puis le geste prolongé contre le seuil de 80 px (audit du
  // 19/10/2026 : avant, la position seule décidait au-delà de 80 px).
  // Sinon retour en place avec un léger rebond. La fermeture par drag
  // n'utilise PAS la classe .closing (son animation CSS repart de
  // translateY(0) → saut visuel) : on anime depuis la position courante
  // en styles inline, À LA VITESSE DU DOIGT (`dureeFermetureFeuille`).
  const sheetRef = useRef(null);
  const backdropRef = useRef(null);
  const dragRef = useRef(null); // { startY, dy, y, pts: [{ y, t }] }

  const onDragStart = (e) => {
    if (closing || dragClosing.current) return;
    if (e.target.closest('button')) return; // tap sur une action ≠ drag
    dragRef.current = { startY: e.clientY, dy: 0, y: 0, pts: [{ y: e.clientY, t: e.timeStamp }] };
    const sheet = sheetRef.current, bd = backdropRef.current;
    if (sheet) sheet.style.transition = 'none';
    if (bd) bd.style.transition = 'none';
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
  };
  const onDragMove = (e) => {
    const d = dragRef.current;
    if (!d || !sheetRef.current) return;
    // Historique court des positions : `vitesseRecente` lit les ~100
    // dernières ms. On garde de la marge, sans laisser la liste grossir.
    d.pts.push({ y: e.clientY, t: e.timeStamp });
    if (d.pts.length > 24) d.pts.splice(0, d.pts.length - 24);
    d.dy = e.clientY - d.startY;
    // Vers le haut : élastique r(a) = a·c/(a+c) — asymptote à c px.
    const y = d.dy >= 0 ? d.dy : -((-d.dy * 42) / (-d.dy + 42));
    d.y = y;
    sheetRef.current.style.transform = `translateY(${y}px)`;
    const bd = backdropRef.current;
    if (bd) bd.style.opacity = d.dy > 0
      ? String(Math.max(0, 1 - d.dy / (sheetRef.current.offsetHeight || 320)))
      : '';
  };
  const onDragEnd = () => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    const sheet = sheetRef.current, bd = backdropRef.current;
    if (!sheet) return;
    const vitesse = vitesseRecente(d.pts);
    if (fermerLaFeuille(d.dy, vitesse)) {
      dragClosing.current = true;
      sheet.style.pointerEvents = 'none';
      // Part à la vitesse du doigt puis ralentit (avant : `0.22s ease-in`,
      // qui repartait de zéro — un à-coup au lâcher d'un geste vif).
      const reste = sheet.offsetHeight * 1.15 - d.y;
      const duree = dureeFermetureFeuille(reste, vitesse);
      sheet.style.transition = `transform ${Math.round(duree)}ms cubic-bezier(0.25, 0.5, 0.5, 1)`;
      sheet.style.transform = 'translateY(115%)';
      // v525 : fondu du backdrop allongé (0,4 s) — même palliatif que
      // closeWith, la sheet garde sa vivacité.
      if (bd) { bd.style.transition = 'opacity 0.4s ease'; bd.style.opacity = '0'; }
      setTimeout(onClose, 410);
    } else {
      // Retour en place avec un léger REBOND (courbe à dépassement) — sauf si
      // « Réduire les animations » est activé (audit du 19/10/2026, constat 5) :
      // le CSS ne peut pas neutraliser une transition posée en style en ligne.
      const reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      sheet.style.transition = reduit
        ? 'transform 0.2s ease-out'
        : 'transform 0.32s cubic-bezier(0.34, 1.56, 0.64, 1)';
      sheet.style.transform = 'translateY(0)';
      if (bd) { bd.style.transition = 'opacity 0.2s ease'; bd.style.opacity = ''; }
      setTimeout(() => {
        if (sheetRef.current) { sheetRef.current.style.transition = ''; sheetRef.current.style.transform = ''; }
        if (backdropRef.current) backdropRef.current.style.transition = '';
      }, 340);
    }
  };

  const initial = (user?.email || '?').charAt(0).toUpperCase();
  const closingCls = closing ? ' closing' : '';

  return (
    <div>
      <div className={`sheet-backdrop${closingCls}`} ref={backdropRef} onClick={() => closeWith()} />
      {/* Fiche de compte (E1) : identité centrée + actions en boutons
          ronds — même philosophie « icônes d'abord » que la barre de nav.
          La variante liste (E2) reste en réserve dans Mockup-Sheet-Moderne.
          Toute la surface (hors boutons) sert de poignée de glissement. */}
      <div
        className={`bottom-sheet${closingCls}`}
        role="dialog"
        aria-label="Menu"
        ref={sheetRef}
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
      >
        <div className="sheet-handle" />
        <div className="sheet-id">
          <div className="sheet-avatar-lg">{initial}</div>
          <div className="sheet-id-name">Patrimoine</div>
          <div className="sheet-id-mail">{user?.email}</div>
        </div>
        {/* Tag hors-ligne (v549, maquette Mockup-Tag-HorsLigne-Menu, forme A) :
            explique le point ambre du « ⋯ » quand le menu est ouvert. */}
        {!online && (
          <div className="offline-tag"><span className="offline-tag-dot" /> Hors ligne — modifications en attente</div>
        )}
        {!cacheOk && (
          <div className="offline-tag offline-tag--cache"><span className="offline-tag-dot" /> Données indisponibles hors ligne dans cet onglet — recharge-le en ligne</div>
        )}
        {/* Zone basculante actions ⇄ confirmation : glissement latéral
            croisé + hauteur animée, l'identité reste visible au-dessus
            (on voit DE QUEL compte on se déconnecte). */}
        <div className="sheet-swap" ref={swapRef}>
          <div className={`swap-pane${confirmOut ? ' hidden-left' : ''}`} ref={paneActRef}>
            <div className="sheet-actions">
              <button className="sheet-act" onClick={openSearch}>
                <span className="sheet-act-circle"><Icon name="search" size={22} /></span>
                <span className="sheet-act-lbl">Rechercher</span>
              </button>
              <button className="sheet-act" onClick={openSettings}>
                <span className="sheet-act-circle accent"><Icon name="settings" size={22} /></span>
                <span className="sheet-act-lbl">Paramètres</span>
              </button>
              <button className="sheet-act danger" onClick={() => setConfirmOut(true)}>
                <span className="sheet-act-circle danger"><Icon name="logout" size={22} /></span>
                <span className="sheet-act-lbl">Déconnexion</span>
              </button>
            </div>
          </div>
          <div className={`swap-pane${confirmOut ? '' : ' hidden-right'}`} ref={paneConfRef}>
            <div className="sheet-confirm">
              <div className="confirm-q">Te déconnecter de ce compte ?</div>
              <div className="confirm-sub">Tu devras saisir à nouveau tes identifiants.</div>
              <button className="confirm-btn out" onClick={onSignOut}>Se déconnecter</button>
              <button className="confirm-btn cancel" onClick={() => setConfirmOut(false)}>Annuler</button>
            </div>
          </div>
        </div>
        {/* Version de build + environnement : permet de vérifier d'un coup
            d'œil quelle version tourne sur l'appareil (cache, déploiement). */}
        <div className="sheet-version">
          Patrimoine {window.APP_BUILD || ''} · {window.FIREBASE_ENV}
        </div>
      </div>
    </div>
  );
}

// ============================================================
//  GARDE-FOU DE RENDU
//
//  🔴 POURQUOI. Avec React 18 (`createRoot`), une exception pendant le rendu
//  DÉMONTE tout l'arbre : #root se vide et l'utilisateur voit une page
//  parfaitement blanche, sans un mot. Sur iPhone, sans Mac, il n'a aucun moyen
//  d'ouvrir une console — le défaut est donc invisible ET indiagnosticable.
//  C'est exactement ce qui s'est produit chez un utilisateur le 11/09/2026.
//
//  ⚠️ `window.onerror` (posé dans config.js) NE VOIT PAS les erreurs de rendu
//  React : React les intercepte et les relance hors du contexte où onerror
//  pourrait les capter. Il faut donc un ErrorBoundary, et c'est le SEUL moyen.
//  Les deux se complètent, ils ne se remplacent pas.
//
//  ⚠️ Classe et non fonction : les hooks n'exposent toujours pas d'équivalent
//  à `componentDidCatch`. Ce n'est pas un choix de style.
//
//  L'affichage est délégué à `window.__patrimoineErreur` (config.js) : le même
//  rapport, quelle que soit l'origine de l'erreur — et un rendu en DOM brut,
//  qui ne peut pas échouer à son tour puisqu'il ne dépend ni de React ni de
//  styles.css.
// ============================================================
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { plante: false };
  }

  static getDerivedStateFromError() {
    return { plante: true };
  }

  componentDidCatch(error, info) {
    // `componentStack` dit QUEL composant a levé — l'information la plus utile
    // du rapport, et celle qu'aucune autre source ne donne.
    const pile = info && info.componentStack
      ? String(info.componentStack).split('\n').slice(0, 8).join('\n')
      : '';
    if (typeof window.__patrimoineErreur === 'function') {
      window.__patrimoineErreur(error, 'rendu React', pile);
    } else {
      console.error('[Patrimoine] erreur de rendu', error, info);
    }
  }

  render() {
    // Sur erreur on rend `null` et on laisse l'overlay DOM de config.js parler.
    // Rendre un écran de repli EN REACT serait fragile : si l'erreur vient du
    // socle (une globale absente), le repli échouerait à son tour.
    return this.state.plante ? null : this.props.children;
  }
}

// ============================================================
//  MOUNT
// ============================================================
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
