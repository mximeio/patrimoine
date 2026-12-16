// ============================================================
//  UTILITAIRES PARTAGÉS (formatters, dates, ids, etc.)
// ============================================================

const FRENCH_MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const FRENCH_MONTHS_SHORT = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];

const COLORS = {
  accent: '#4f46e5',
  success: '#10b981',
  danger: '#ef4444',
  muted: '#64748b',
  subtle: '#808fa4', // icônes et signes seulement (3:1) ; un texte prend `muted` (04/11/2026)
  border: '#e2e8f0',
  text: '#0f172a',
  surface: '#ffffff',
  warning: '#f59e0b',
  info: '#06b6d4',
};

// LA COULEUR DES REPÈRES D'UNE RUBRIQUE (points des onglets, carrés de la bulle de la courbe, points de la recherche).
// 15/11/2026, choix de l'utilisateur (_maquettes/Mockup-Couleurs-Rubriques) : chaque couleur vient de l'app — indigo = la
// carte du compte, ambre = le repère des actifs (presque la carte, plus lisible sur blanc), et pour l'épargne et les
// investissements la nuance 600, celle du texte de leurs avatars (#06b6d4 et #10b981 avant) : deux fois plus près de leur
// carte, à peine moins distincts l'un de l'autre (0,118 contre 0,125 en OKLab), 3,7:1 sur blanc au lieu de 2,4.
// ⚠️ Les avatars ne bougent pas : `fondPastille` et `couleurIcone` reconnaissent ces deux 600 (tables ci-dessous).
const MODULE_COLORS = {
  checking: '#4f46e5',
  savings: '#0891b2',
  investments: '#059669',
  physical: '#f59e0b',
};

const DEFAULT_ETFS = [
  { id: 'WPEA', label: 'MSCI World', color: '#4f46e5' },
  { id: 'PAEEM', label: 'Émergents', color: '#f59e0b' },
  { id: 'PUST', label: 'Nasdaq-100', color: '#06b6d4' },
];

const PORTFOLIO_PALETTE = ['#4f46e5', '#f59e0b', '#06b6d4', '#ec4899', '#10b981', '#8b5cf6'];

// La couleur d'une ICÔNE posée sur une pastille claire de sa propre couleur (DEV v1095, choix de l'utilisateur sur
// _maquettes/Mockup-Icones-Pastilles.html) : la nuance 600, et non la couleur pleine (500). Sur sa pastille, la 500 ne
// faisait que 2,1 à 2,4:1 pour le vert, le cyan et l'ambre — sous le minimum de 3:1 d'une icône qui porte un sens
// (WCAG 2.1, 1.4.11). La 600 donne 3,1 à 5,6:1 en restant douce ; la 700 (4,8 à 7,1:1) a été écartée, jugée plus
// agressive. ⚠️ L'ambre est un cran plus sombre que sa 600 (#d97706) : sur une pastille teintée à 15 %, celle-ci
// tombait à 2,8:1 (attrapé par le test) ; #c96a07 donnait 3,4 à 3,7:1, et depuis le 15/11/2026 c'est l'ambre DORÉ #a8730a
// (famille de l'ambre clair #f2b33d des actifs et des tickets resto, 3,95:1 sur son fond pâle). L'indigo et le gris passaient déjà : inchangés. Une couleur hors de cette table (choisie
// librement pour un compte ou une enveloppe) est assombrie d'un quart vers le bleu nuit.
// Le pendant CSS : les variables `--*-fonce` de styles.css — la même nuance sert aussi au TEXTE depuis le 22/10/2026.
const NUANCE_ICONE = {
  '#10b981': '#059669', '#ef4444': '#dc2626', '#f59e0b': '#a8730a', '#06b6d4': '#0891b2',
  '#ec4899': '#db2777', '#8b5cf6': '#7c3aed', '#4f46e5': '#4f46e5', '#64748b': '#64748b',
  '#0891b2': '#0891b2', '#059669': '#059669', // les repères de l'épargne et des investissements, déjà en 600 (15/11/2026)
};
const couleurIcone = (couleur) => NUANCE_ICONE[String(couleur).toLowerCase()] || `color-mix(in srgb, ${couleur} 75%, #0f172a)`;

// Le fond PÂLE d'une pastille posée en JS (DEV v1096) : le même que les pastilles du CSS (`--success-light`…, les
// nuances 50), et non la couleur à 13-15 % — deux fois plus colorée, elle rendait les listes de l'accueil, d'épargne,
// d'actifs et les supports plus ternes que la carte « Tickets resto » (relevé par l'utilisateur). Une couleur hors
// table (choisie librement) est éclaircie à 8 %. Avec `couleurIcone`, l'icône y reste à 3:1 au moins (test).
const FOND_PASTILLE = {
  '#10b981': '#ecfdf5', '#ef4444': '#fef2f2', '#f59e0b': '#fef3c7', '#06b6d4': '#ecfeff',
  '#ec4899': '#fdf2f8', '#8b5cf6': '#f5f3ff', '#4f46e5': '#eef2ff', '#64748b': '#f1f5f9',
  '#0891b2': '#ecfeff', '#059669': '#ecfdf5', // repères de l'épargne et des investissements (15/11/2026) : même fond pâle qu'avant
  // L'ambre : #fef3c7 (et non sa nuance 50 #fffbeb, trop crème à l'œil) depuis le 15/11/2026 — cf. --ambre-element (styles.css).
};
const fondPastille = (couleur) => FOND_PASTILLE[String(couleur).toLowerCase()] || `color-mix(in srgb, ${couleur} 8%, #ffffff)`;

// Format hybride : séparateur de milliers à la française (espace fine),
// mais point décimal à l'anglo-saxonne — cohérent avec la saisie qui produit
// toujours du `12.5` (AmountInput → String(n)).
// On part du format fr-FR puis on remplace la virgule par un point.
const eurFormatter = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
// SIGNES ET POURCENTAGES (14/11/2026, règle unique choisie par l'utilisateur, _maquettes/Mockup-Signes-Pourcentages) :
//   1. le signe se COLLE au chiffre, partout, opérations comprises : « −50.00 € », « +3 160.00 € » ;
//   2. le moins est le VRAI signe moins (U+2212), jamais le tiret : Intl rend « -1 234,56 », on le remplace ici ;
//   3. une espace INSÉCABLE avant le % (U+00A0), comme avant le € : `fmtPct`.
// ⚠️ Un montant formaté ne se relit pas avec parseFloat (« −12 » donne NaN) : passer par `lireMontant`.
const moinsVrai = (s) => s.replace(/^-/, '\u2212');
const fmt = (n) => moinsVrai(new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0).replace(',', '.'));
const fmtNoDec = (n) => moinsVrai(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n || 0).replace(',', '.'));
// Relit un montant formaté par fmt (espaces de milliers, vrai moins).
const lireMontant = (s) => parseFloat(String(s).replace(/\s/g, '').replace(/\u2212/g, '-'));
// Pourcentage signé : « +9.52 % », « −100.00 % » (signe collé, vrai moins, espace insécable). `signe: false` pour une part.
const fmtPct = (n, { signe = true, dec = 2 } = {}) => {
  const v = Number(n) || 0;
  const s = signe ? (v >= 0 ? '+' : '\u2212') : (v < 0 ? '\u2212' : '');
  return `${s}${Math.abs(v).toFixed(dec)}\u00a0%`;
};
// 🔴 RÈGLE DU 13/08/2026 — UN POURCENTAGE S'AFFICHE TOUJOURS À DEUX DÉCIMALES.
// Posée par l'utilisateur après avoir vu « 65.0 % » dans la liste des supports et
// « 15.00 % » pour la même notion dans la fenêtre de versement. Il y avait TROIS
// familles d'affichage dans l'app, et c'est l'audit des 17 fichiers qui les a sorties :
//   • `toFixed(1)` — quatre endroits (dont la page Patrimoine) ;
//   • `toFixed(2)` — la majorité, déjà conforme ;
//   • aucun formatage du tout — quatre endroits affichant la valeur STOCKÉE, donc
//     « 15 % » pour une cible saisie à 15, face au « 15.00 % » du plan.
// ⇒ Deux voies, selon la nature du nombre, et il ne faut pas les confondre :
//   • un pourcentage CALCULÉ → `.toFixed(2)`, l'idiome déjà en place pour `gainPct` ;
//   • un pourcentage STOCKÉ (une cible, une part employeur) → `fmt()`, qui vaut mieux
//     qu'un `.toFixed` : il absorbe `null`/`undefined` (`n || 0`) là où `.toFixed`
//     lèverait, et ces champs sont optionnels.
// ⚠️ UNE SEULE EXCEPTION, et elle est VOULUE : `.cmpd-round` dans `charges.js` garde son
// `toFixed(0)`. Ce n'est pas un oubli — `.cmpd-exact` / `.cmpd-round` sont deux versions
// du MÊME chiffre, et le CSS bascule de l'une à l'autre (l'exacte en desktop, l'arrondie
// sur smartphone, cf. styles.css §589). Les passer tous deux à deux décimales
// supprimerait la version compacte pensée pour le téléphone.
// 🔻 ROGNAGE DES ZÉROS DE QUEUE — EXAMINÉ ET ÉCARTÉ LE 01/09/2026. Afficher « 70.5 % »
// au lieu de « 70.50 % », et « 70 % » au lieu de « 70.00 % », a été proposé puis écarté :
//   • `tabular-nums` (styles.css:225) égalise la LARGEUR des chiffres, pas leur NOMBRE —
//     un point décimal placé différemment d'une ligne à l'autre casse l'alignement que
//     `minWidth: 50; textAlign: right` paie exprès (cf. investments.js, légende d'allocation) ;
//   • la largeur deviendrait dépendante de la valeur, donc un même poids passant de 70.00
//     à 70.5 puis 70.48 gigoterait dans sa colonne au fil des saisies ;
//   • une cible « 15 % » face à un poids calculé « 15.03 % » rouvre la gêne MÊME qui a fait
//     naître la règle ci-dessus — cause différente (la valeur, non le fichier), effet identique.
// ⇒ Quand la compacité est vraiment nécessaire, c'est `.cmpd-exact` / `.cmpd-round` qui
//   répond : pilotée par l'ÉCRAN, jamais par la valeur.
// ⚠️ Ne concerne PAS les montants en euros : eux ont déjà `fmt` / `fmtNoDec`.
const eur = (n) => eurFormatter.format(n || 0).replace(',', '.').replace(/^-/, '\u2212');
const r2 = (n) => Math.round(n * 100) / 100;

// Longueur minimale d'un NOUVEAU mot de passe — le miroir de la politique de la console
// Firebase (« Exiger », 12 caractères, sur les deux projets depuis le 04/11/2026 : §3 de
// CLAUDE.md). C'est le serveur qui fait foi ; l'app ne fait que l'annoncer et refuser plus tôt.
// ⚠️ NE PAS l'appliquer au champ de CONNEXION (auth.js) : les mots de passe d'avant, plus
// courts, se connectent toujours (case « Changement requis lors de la connexion » décochée).
const MOT_DE_PASSE_MIN = 12;
const MESSAGE_MOT_DE_PASSE_COURT = `Le nouveau mot de passe doit faire au moins ${MOT_DE_PASSE_MIN} caractères.`;
// Signe affiché devant un montant de ligne (compte courant + récurrents) :
//  - entrée  → toujours +
//  - sortie  → toujours −
//  - TR      → + sauf si le montant est négatif (ex. TR auto = remboursement)
const opSignChar = (variant, amount) => {
  if (variant === 'income') return '+';
  if (variant === 'tr') return (amount || 0) < 0 ? '−' : '+';
  return '−'; // expense (et défaut)
};
// Montant formaté avec son signe et en valeur absolue (fmt gère déjà les
// décimales). Aligné sur l'affichage de l'Épargne / des Investissements.
const fmtSigned = (variant, amount) => `${opSignChar(variant, amount)}${fmt(Math.abs(amount || 0))}`; // signe collé (règle du 14/11/2026)
const uid = () => Math.random().toString(36).slice(2, 10);
// La date du jour au format AAAA-MM-JJ, en heure LOCALE — comme `currentMonthKey`.
// 🔴 Jamais `toISOString()` : il rend la date UTC, donc la VEILLE entre minuit et
// 1 h ou 2 h en France. Un versement, une valorisation, une opération d'épargne
// ou le bouton « Aujourd'hui » du calendrier tombaient alors un jour trop tôt.
// ⚠️ Les horodatages des sauvegardes (`at`, `exportedAt`), eux, restent en UTC : ce
// sont des instants, pas des jours.
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Nom d'affichage d'un support : ticker prioritaire, sinon libellé, sinon
// l'id interne en dernier recours. `e` peut être un etf ou une position.
// ⚠️ Ne PAS la modifier pour changer un affichage : elle a plus de dix appelants,
// dont la recherche et les textes de confirmation. Pour composer l'identité
// affichée d'un support, c'est `nomsDuSupport` juste en dessous.
const supportName = (e) => {
  if (!e) return '?';
  const t = (e.ticker || '').trim();
  const l = (e.label || '').trim();
  return t || l || e.id || '?';
};

// 🔴 LES TROIS TEXTES QUI COMPOSENT L'IDENTITÉ D'UN SUPPORT — source unique,
// fonction PURE (11/08/2026, sur un défaut relevé par l'utilisateur).
//
// Le défaut corrigé : sans ticker, l'app affichait le nom COURT en gras puis le
// nom COMPLET en gris, soit deux fois presque la même chose — et le nom court,
// qui doit servir de repli quand la place manque, était vide par construction
// (`ticker && label ? label : ''`). Donc la bascule ne fonctionnait pas : sur
// desktop on lisait les deux, sur mobile le nom complet était invisible.
// Constaté sur « Amundi Actions Internationales — AMUNDI ACTIONS INTERNATIONALES
// ESR - F (C) », dans QUATRE écrans à la fois.
//
// La règle, arbitrée par l'utilisateur :
//   • AVEC ticker  → le ticker identifie ; le libellé est secondaire et bascule
//                    (complet si la place le permet, court sinon).
//   • SANS ticker  → il n'y a PLUS de secondaire : c'est le NOM lui-même qui
//                    bascule (complet si ça passe, court sinon).
//
// ⚠️ Les quatre champs sont rendus même vides : un appelant qui teste
// `if (secondaireLong)` doit pouvoir le faire sans garde supplémentaire.
// ⚠️ La bascule reste décidée par une MEDIA-QUERY (`.support-name-full` /
// `.support-name-short`), pas par la place réelle — proxy assumé, cf. §10.
function nomsDuSupport(etf) {
  const e = etf || {};
  const t = (e.ticker || '').trim();
  const l = (e.label || '').trim();
  const f = (e.fullName || '').trim();
  if (t) {
    return { principal: t, principalCourt: '',
      secondaireLong: f || l, secondaireCourt: (f && l) ? l : '' };
  }
  return { principal: f || l || e.id || '?', principalCourt: (f && l) ? l : '',
    secondaireLong: '', secondaireCourt: '' };
}

const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

const fmtDateLong = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${parseInt(d)} ${FRENCH_MONTHS_SHORT[parseInt(m) - 1]} ${y}`;
};

// Format DD/MM/YYYY : les cellules des CARTES DE TÊTE (« Màj », « Dernière opération »). Dans une LIGNE de liste, la date
// est COURTE, `fmtDate` (jj/mm/aa) — une seule écriture dans les listes depuis le 26/11/2026 (planche « Textes coupés »).
const fmtDateNumeric = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const monthKey = (year, monthIdx) => `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
const parseMonth = (key) => { const [y, m] = key.split('-').map(Number); return { year: y, monthIdx: m - 1 }; };
const monthLabel = (key) => { const { year, monthIdx } = parseMonth(key); return `${FRENCH_MONTHS[monthIdx]} ${year}`; };
const monthLabelShort = (key) => { const { year, monthIdx } = parseMonth(key); return `${FRENCH_MONTHS_SHORT[monthIdx]} ${String(year).slice(2)}`; };
// L'AXE DES MOIS DU GRAPHIQUE « ÉVOLUTION » (DEV v1274, échelle décidée par l'utilisateur, _maquettes/Mockup-Axe-Evolution).
// Avant, Recharts collait la 1re et la dernière étiquette aux bords et retirait celles qui les chevauchaient : des trous
// irréguliers (en PROD, juin et octobre manquaient sur 7 mois). L'échelle, du plus détaillé au plus espacé — on prend le premier
// palier dont TOUTES les étiquettes tiennent (centrées sur leur point, `ecartMin` px au moins entre deux) :
//   tous les mois · un sur 2 · un sur 3 · un sur 4 · un sur 6 · chaque année (janvier) · une sur 2 · une sur 5 · une sur 10…
// Ancrée sur le CALENDRIER : « un sur k » = mois dont le rang continu (an × 12 + mois) est multiple de k — pour 2, 3, 4, 6
// (diviseurs de 12), toujours les mêmes mois de l'année (janv., mars, mai… ; les trimestres ; janv., mai, sept. ; janv., juil.) ;
// les années, multiples de k (2028, 2030 ; 2030, 2035). Les écarts sont donc toujours égaux, et RIEN NE BOUGE quand un mois
// s'ajoute. Prix assumé : le premier et le dernier mois ne sont écrits que s'ils tombent sur un mois étiqueté (la bulle donne
// toujours le mois exact). Aux paliers des mois, l'année (« 26 ») s'écrit en petit sous la 1re étiquette et sous chaque janvier.
// Pure : `mesurer(texte)` rend la largeur en px (canvas dans l'app, doublure dans les tests). Rend { palier, etiquettes:
// [{ i, texte, an }] } — `i` = rang du point dans `keys` (« AAAA-MM »).
const PALIERS_AXE_MOIS = [1, 2, 3, 4, 6];
const PALIERS_AXE_ANNEES = [1, 2, 5, 10, 20, 50];
function etiquettesAxeMois(keys, largeur, mesurer, ecartMin = 10) {
  const n = keys.length;
  if (!n) return { palier: 'aucun', etiquettes: [] };
  const pas = n > 1 ? largeur / (n - 1) : 0;
  const pts = keys.map((k, i) => { const { year, monthIdx } = parseMonth(k); return { i, year, m: monthIdx, rang: year * 12 + monthIdx }; });
  const tient = (choix) => {
    for (let j = 0; j < choix.length - 1; j++) {
      const a = choix[j], b = choix[j + 1];
      if ((b.i * pas - mesurer(b.texte) / 2) - (a.i * pas + mesurer(a.texte) / 2) < ecartMin) return false;
    }
    return true;
  };
  for (const k of PALIERS_AXE_MOIS) {
    const choix = pts.filter(p => p.rang % k === 0).map(p => ({ i: p.i, texte: FRENCH_MONTHS_SHORT[p.m], an: null, m: p.m, year: p.year }));
    if (!choix.length || !tient(choix)) continue;
    choix.forEach((e, j) => { if (j === 0 || e.m === 0) e.an = String(e.year).slice(2); delete e.m; delete e.year; });
    return { palier: k === 1 ? 'mois' : `mois/${k}`, etiquettes: choix };
  }
  let dernier = null;
  for (const k of PALIERS_AXE_ANNEES) {
    const choix = pts.filter(p => p.m === 0 && p.year % k === 0).map(p => ({ i: p.i, texte: String(p.year), an: null }));
    dernier = { palier: `annees/${k}`, etiquettes: choix };
    if (tient(choix)) return dernier;
  }
  return dernier;
}

// « de Juin 2026 », mais « d'Avril 2026 » : l'élision devant voyelle. Seuls
// Avril, Août et Octobre sont concernés — d'où le test sur la 1ʳᵉ lettre
// plutôt qu'une liste, qui se périmerait à la moindre retouche des libellés.
const monthLabelDe = (key) => {
  const l = monthLabel(key);
  return /^[AÂEÉÈÊIÎOÔUÙÛ]/.test(l) ? `d'${l}` : `de ${l}`;
};
// Majuscule initiale, posée en JS et NON par `text-transform: capitalize`.
// ⚠️ Raison iOS, découverte sur la chip de mois : WebKit ne RÉAPPLIQUE pas
// `capitalize` sur un span rendu visible par une rotation ou un changement de
// media-query — on obtenait « août 26 » sans majuscule. `FRENCH_MONTHS_SHORT`
// étant en minuscules, tout affichage d'un libellé court passe par ici.
const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const prevMonthKey = (key) => { const { year, monthIdx } = parseMonth(key); return monthIdx === 0 ? monthKey(year - 1, 11) : monthKey(year, monthIdx - 1); };
const nextMonthKey = (key) => { const { year, monthIdx } = parseMonth(key); return monthIdx === 11 ? monthKey(year + 1, 0) : monthKey(year, monthIdx + 1); };
const currentMonthKey = () => { const d = new Date(); return monthKey(d.getFullYear(), d.getMonth()); };
const isoToMonthKey = (iso) => iso ? iso.slice(0, 7) : '';

// Le mois où mène le bouton « Aujourd'hui » du calendrier des mois (22/10/2026, maquette Mockup-Calendrier-Aujourdhui.html) :
// le mois en cours s'il est créé ; sinon le mois créé le plus PROCHE, avant comme après (un mois futur peut exister) ; à
// égalité, celui d'AVANT ; aucun mois → null. Une NAVIGATION : l'appelant ne crée jamais le mois (pas de `createMonth`).
const moisCibleAujourdhui = (months, aujourdhui) => {
  const cles = Object.keys(months || {});
  if (cles.includes(aujourdhui)) return aujourdhui;
  const rang = (k) => { const { year, monthIdx } = parseMonth(k); return year * 12 + monthIdx; };
  const ref = rang(aujourdhui);
  let cible = null;
  for (const k of cles) {
    const d = Math.abs(rang(k) - ref);
    const dc = cible === null ? Infinity : Math.abs(rang(cible) - ref);
    if (d < dc || (d === dc && rang(k) < rang(cible))) cible = k;
  }
  return cible;
};

// Tri alphabétique français (accents-insensible, casse-insensible).
// Retourne une nouvelle liste — ne mute pas l'original.
function sortByLabel(arr, getLabel = (x) => x.name || '') {
  return [...arr].sort((a, b) => {
    const la = getLabel(a) || '';
    const lb = getLabel(b) || '';
    return la.localeCompare(lb, 'fr', { sensitivity: 'base' });
  });
}

// Tri par valeur numérique en ordre DÉCROISSANT (plus gros en haut).
// Retourne une nouvelle liste — ne mute pas l'original.
function sortByNumber(arr, getValue) {
  return [...arr].sort((a, b) => (getValue(b) || 0) - (getValue(a) || 0));
}

// ============================================================
//  SCROLL — sur mobile, la PAGE ne scrolle jamais : c'est
//  .main-container qui scrolle (html/body verrouillés en CSS).
//  Raison : les éléments position:fixed dérivent en PWA iOS quand la
//  page scrolle (bugs viewport récurrents selon les versions d'iOS) ;
//  avec un scroller interne, la dérive est impossible par construction.
//  Sur desktop, la page scrolle normalement (le conteneur ne déborde
//  pas). Ces helpers agissent sur LES DEUX cibles, sans condition.
// ============================================================
function getScrollRoot() {
  return document.querySelector('.main-container');
}
function appScrollY() {
  const el = getScrollRoot();
  return Math.max(window.scrollY || 0, el ? el.scrollTop : 0);
}
function scrollAppTo(top, smooth) {
  const opts = smooth ? { top, behavior: 'smooth' } : { top };
  try { window.scrollTo(opts); } catch (e) { window.scrollTo(0, top); }
  const el = getScrollRoot();
  if (el) {
    try { el.scrollTo(opts); } catch (e) { el.scrollTop = top; }
  }
}

// ============================================================
//  LOCALISATION d'un résultat de recherche.
//  Attend que l'élément portant data-locate=<key> apparaisse dans le DOM
//  (la vue cible peut mettre quelques rendus à se monter après la
//  navigation), puis le centre à l'écran (scrollIntoView remonte tous les
//  ancêtres scrollables : page sur desktop, .main-container sur mobile)
//  et le met en évidence via la classe .row-flash (auto-retirée).
// ============================================================
function requestLocate(key) {
  if (!key) return;
  const deadline = Date.now() + 3000;
  const attempt = () => {
    const el = document.querySelector('[data-locate="' + key + '"]');
    if (el) {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      catch (e) { el.scrollIntoView(); }
      el.classList.add('row-flash');
      setTimeout(() => el.classList.remove('row-flash'), 2600);
      return;
    }
    if (Date.now() < deadline) setTimeout(attempt, 120);
  };
  // Petit délai initial : laisse la navigation (module/compte/mois)
  // déclencher ses rendus avant la première tentative.
  setTimeout(attempt, 180);
}

// ============================================================
//  L'ALLUMAGE APRÈS ENREGISTREMENT (rang 3 du BACKLOG, décisions du 23/11/2026)
// ============================================================
// Après l'ajout ou la modification d'une opération (compte courant, tickets resto), la ligne s'allume comme un résultat de
// recherche (`.row-flash`, 2,4 s — une seule forme). Écart volontaire avec `requestLocate` : on ne défile QUE si la ligne
// n'est pas entièrement visible — pour une saisie, inutile de faire bouger la page. ⚠️ Sans défilement du tout (la fiche
// d'origine), la ligne créée, ajoutée en FIN de liste, tombait presque toujours hors de l'écran depuis le « + » de la barre.
// « Réduire les animations » : saut direct ; l'allumage, qui n'est qu'une couleur, reste.
// Pure : la ligne tient-elle ENTIÈRE dans la zone visible ({ top, bottom }) ?
function ligneEntierementVisible(rect, zone) {
  return !!rect && !!zone && rect.top >= zone.top && rect.bottom <= zone.bottom;
}
// Plusieurs lignes d'un coup (le versement et ses achats, les supports revalorisés…) : toutes s'allument ; la page ne défile
// que si AUCUNE n'est entièrement visible, et alors vers la première. ⚠️ Une ligne cachée derrière une fenêtre encore ouverte
// attend sa fermeture (3 s au plus) : défiler la page sous une fenêtre gelée la ferait sauter. Plusieurs éléments peuvent
// porter la même clé (la page ET la fenêtre « Toutes les opérations ») : on prend le DERNIER, celui de la fenêtre au-dessus.
function allumerLignes(keys) {
  const cles = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!cles.length) return;
  const deadline = Date.now() + 3000;
  const trouver = (key) => {
    const tous = document.querySelectorAll('[data-locate="' + key + '"]');
    return tous.length ? tous[tous.length - 1] : null;
  };
  const sousUneFenetre = (el) => {
    const fenetres = document.querySelectorAll('.modal-overlay');
    if (!fenetres.length) return false;
    return !fenetres[fenetres.length - 1].contains(el);
  };
  const zoneDe = (el) => {
    let p = el.parentElement;
    while (p && p !== document.body) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) break;
      p = p.parentElement;
    }
    const zr = p && p !== document.body ? p.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    let bas = Math.min(zr.bottom, window.innerHeight);
    if (!el.closest('.modal-overlay')) {
      const barre = document.querySelector('.tabbar-wrap');
      if (barre) { const b = barre.getBoundingClientRect(); if (b.height > 0 && b.top < bas) bas = b.top; }
    }
    return { top: Math.max(zr.top, 0), bottom: bas };
  };
  const attempt = () => {
    const els = cles.map(trouver);
    const presents = els.filter((el) => el && !sousUneFenetre(el));
    const complet = presents.length === cles.length;
    if (!complet && Date.now() < deadline) { setTimeout(attempt, 120); return; }
    if (!presents.length) return;
    if (!presents.some((el) => ligneEntierementVisible(el.getBoundingClientRect(), zoneDe(el)))) {
      const reduit = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      try { presents[0].scrollIntoView({ behavior: reduit ? 'auto' : 'smooth', block: 'center' }); } catch (e) { presents[0].scrollIntoView(); }
    }
    presents.forEach((el) => {
      el.classList.remove('row-flash');
      void el.offsetWidth; // relance l'animation si la ligne était déjà allumée
      el.classList.add('row-flash');
      setTimeout(() => el.classList.remove('row-flash'), 2600);
    });
  };
  // Même délai que `requestLocate` : la fenêtre se ferme et rend son défilement à la page avant la première tentative.
  setTimeout(attempt, 180);
}
function allumerLigne(key) { allumerLignes([key]); }
// Pure : les identifiants des éléments NOUVEAUX ou MODIFIÉS d'une liste (comparaison du contenu), pour allumer ce qu'un
// enregistrement a changé sans que chaque formulaire ait à le dire. Les suppressions ne rendent rien.
function clesModifiees(avant, apres) {
  const ancien = new Map((avant || []).filter(Boolean).map((x) => [x.id, JSON.stringify(x)]));
  return (apres || []).filter((x) => x && x.id != null && ancien.get(x.id) !== JSON.stringify(x)).map((x) => x.id);
}

// ============================================================
//  INTENTION D'OUVERTURE (recherche, phases 2/3) : ouvrir une sous-page
//  (livret, portefeuille) ou une modale (récurrents) depuis un résultat.
//  Problème : au moment du clic, la vue cible n'est pas forcément montée
//  → un simple événement serait perdu. On pose donc une intention en
//  attente (consommée au montage de la vue) ET on émet un événement
//  (consommé si la vue est déjà montée). L'intention expire après 3 s.
// ============================================================
function requestOpen(type, payload) {
  window.__pendingOpen = { type, payload, until: Date.now() + 3000 };
  window.dispatchEvent(new CustomEvent('patrimoine:open', { detail: { type } }));
}
// LE « + » DE LA BARRE (DEV v1296-v1297) : chaque page déclare ce que son « + » ouvre — `actif` faux quand elle n'est pas la
// page affichée (la liste des livrets quand un livret est ouvert : c'est la sous-page qui répond). Le « + » pose l'intention
// « nouvelle » ; la page active la consomme, de façon synchrone. `ouvrir` reçoit la charge utile (vide aujourd'hui).
function useNouvelle(actif, ouvrir) {
  const ref = React.useRef({ actif, ouvrir });
  ref.current = { actif, ouvrir };
  React.useEffect(() => {
    const surIntention = (e) => {
      if (!e.detail || e.detail.type !== 'nouvelle' || !ref.current.actif) return;
      const p = consumeOpen('nouvelle');
      if (p) ref.current.ouvrir(p);
    };
    window.addEventListener('patrimoine:open', surIntention);
    return () => window.removeEventListener('patrimoine:open', surIntention);
  }, []);
}
function consumeOpen(type) {
  const p = window.__pendingOpen;
  if (p && p.type === type && Date.now() < p.until) {
    window.__pendingOpen = null;
    return p.payload;
  }
  return null;
}

// LE RYTHME DE L'ÉCRAN (16/12/2026). En économie d'énergie, l'iPhone n'affiche qu'environ 30 images/s et aucun site ne peut y
// changer quoi que ce soit (PIEGES.md) : une fenêtre qui monte de 570 px n'y montre que 8 positions, séparées de 200 px au plus.
// Dans ce mode SEULEMENT, les fenêtres et la feuille « ⋯ » « se posent » (styles.css, `sePose`) : le trajet est court, donc les
// sauts aussi. L'iPhone ne dit pas qu'il est dans ce mode : on le déduit de l'écart entre les images.
// Pure. `instants` : les instants (ms) d'images qui se suivent. true = ~30 images/s ; false = plus ; null = mesure inutilisable.
// Une page occupée saute des images sans être en économie d'énergie : un tiers d'écarts courts suffit à dire « rythme normal ».
function rythmeEstLent(instants) {
  const ecarts = instants.slice(1).map((t, i) => t - instants[i]).sort((a, b) => a - b);
  if (ecarts.length < 12 || ecarts[ecarts.length - 1] > 250) return null;
  return ecarts[Math.floor(ecarts.length / 3)] > 25;
}
// La dernière mesure, lue par une fenêtre AU MOMENT où elle s'ouvre. ⚠️ Pas de classe sur <html> : le mode changerait l'animation
// des fenêtres déjà ouvertes, et le navigateur la rejouerait.
const RYTHME_ECRAN = { lent: false, enCours: false, derniere: -Infinity };
function mesurerRythme() {
  if (RYTHME_ECRAN.enCours || document.visibilityState !== 'visible') return;
  RYTHME_ECRAN.enCours = true;
  RYTHME_ECRAN.derniere = performance.now();
  const instants = [];
  const image = (t) => {
    instants.push(t);
    if (instants.length < 17) { requestAnimationFrame(image); return; }
    RYTHME_ECRAN.enCours = false;
    const lent = rythmeEstLent(instants);
    if (lent !== null) RYTHME_ECRAN.lent = lent;
  };
  requestAnimationFrame(image);
}
// Quand mesurer : après l'ouverture de l'app, à chaque retour, et sur un toucher si la mesure a plus de 5 s (le mode peut changer
// sans quitter l'app, par le centre de contrôle). 17 images, sans rien lire ni écrire dans la page. Renvoie de quoi tout arrêter.
function surveillerRythme() {
  const auRetour = () => { if (document.visibilityState === 'visible') mesurerRythme(); };
  const auToucher = () => { if (performance.now() - RYTHME_ECRAN.derniere > 5000) mesurerRythme(); };
  const premiere = setTimeout(mesurerRythme, 800);
  document.addEventListener('visibilitychange', auRetour);
  window.addEventListener('pageshow', auRetour);
  window.addEventListener('pointerdown', auToucher, { capture: true, passive: true });
  return () => {
    clearTimeout(premiere);
    document.removeEventListener('visibilitychange', auRetour);
    window.removeEventListener('pageshow', auRetour);
    window.removeEventListener('pointerdown', auToucher, { capture: true });
  };
}

// LE DÉPART DES LIGNES POINTÉES quand les pointées sont masquées. Elles restent entières 1 s après le DERNIER geste de pointage,
// coche visible — un second toucher décoche —, puis partent toutes ensemble (15/12/2026, maquette « Départ groupé des lignes
// cochées », choix « B · Enchaîné ») : fondu de 0,16 s (styles.css), et la liste se referme en UN mouvement de 0,42 s, qui commence
// 0,09 s après le début du fondu, quand il est presque fini. Avant : fondu, puis un repli de 0,25 s PAR LIGNE, soit 1,48 s mesurées
// et des arrêts visibles pour cinq lignes.
// L'attente vaut pour toute la rafale (10/12/2026, vidéo iPhone de la DEV v1361) : la liste bougeait sous le doigt pendant qu'on
// pointait, et un toucher est tombé entre deux cases.
// « Réduire les animations » : 1 s, puis les lignes disparaissent d'un coup. Pure : les étapes et leur durée, jouées par `OpsSection`.
function etapesDepartLigne(reduit) {
  return reduit
    ? [{ phase: 'tenue', ms: 1000 }]
    : [{ phase: 'tenue', ms: 1000 }, { phase: 'sortie', ms: 90 }, { phase: 'repli', ms: 420 }];
}

// LE REPLI « D'UN BLOC » (10/12/2026, option 2 du rang 5, choix de l'utilisateur). Le repli de la v1350 animait la HAUTEUR de la
// ligne : la page se recalcule à chaque image, et l'iPhone en mode économie d'énergie tombait à 30 images/s (vidéo du 03/12/2026).
// Ici la ligne effacée garde sa place, et ce qui l'entoure se DÉPLACE (`transform`, calculé à part du dessin de la page) ; à la fin,
// la ligne est retirée et les déplacements effacés dans la même image, donc rien ne bouge à l'écran.
// Ce que fait le retrait d'une ligne de `hauteur` px : la page raccourcit d'autant. Si elle ne peut plus défiler aussi bas,
// le navigateur la remonte (`descendu` = de combien on a défilé, `resteSous` = ce qui reste à défiler sous l'écran) : alors ce qui
// est AU-DESSUS de la ligne descend à l'écran, au lieu que ce qui est dessous remonte. Renvoie les deux déplacements, en px :
// `dessus` (≥ 0) pour ce qui précède la ligne, `dessous` (≤ 0) pour ce qui la suit. Pure.
// ⚠️ Moins de 2 px, on ne bouge rien (vidéo iPhone du 10/12/2026, DEV v1355) : sur une page qui ne défilait pas, le dessus
// descendait d'un point pendant le repli puis remontait d'un coup à la fin — un reste de défilement d'un point, que l'iPhone ne
// ramène pas quand la page raccourcit.
function decalagesDuRepli(hauteur, descendu, resteSous) {
  const h = Math.max(0, hauteur || 0);
  let ramene = Math.max(0, Math.min(h - Math.max(0, resteSous || 0), Math.max(0, descendu || 0)));
  if (ramene < 2) ramene = 0;
  return { dessus: ramene, dessous: (ramene - h) || 0 }; // `|| 0` : pas de -0
}

// Le même calcul quand PLUSIEURS lignes partent ensemble (15/12/2026). `suite` = les lignes de la liste, dans l'ordre : `h` leur
// hauteur, `part` celles qui partent. Chaque ligne qui reste se déplace en une fois de tout ce qui part au-dessus d'elle, corrigé de
// ce que la page est ramenée vers le haut. Une ligne qui part ne bouge pas : elle s'efface sur place. Renvoie `lignes` (un
// déplacement par élément de `suite`), et `dessus` / `dessous` pour ce qui entoure la liste. Pure.
function decalagesDuGroupe(suite, descendu, resteSous) {
  const total = suite.reduce((s, l) => s + (l.part ? l.h : 0), 0);
  const { dessus, dessous } = decalagesDuRepli(total, descendu, resteSous);
  let parti = 0;
  const lignes = suite.map(l => {
    if (l.part) { parti += l.h; return 0; }
    return (dessus - parti) || 0;
  });
  return { lignes, dessus, dessous };
}

// Libellé du module Compte courant : pluriel si toggle multi-comptes activé.
function checkingModuleLabel(profile) {
  return profile?.modulesEnabled?.multiCheckingAccounts ? 'Comptes courants' : 'Compte courant';
}


// Le toggle "Gestion des dates" est-il activé sur le profil ?
function checkingDatesEnabled(profile) {
  return !!profile?.modulesEnabled?.checkingDates;
}

// ============================================================
//  MONTANT À 0 — le SIGNALER, jamais le bloquer.
//
//  Les trois formulaires de saisie (récurrents, opérations d'un mois,
//  paiements TR) écrivent délibérément 0 quand le champ montant est vide,
//  plutôt que de bloquer le submit en silence — et c'est le bon choix : un
//  clic sans effet ni explication est pire. Mais vider le champ pour retaper
//  un nouveau prix est EXACTEMENT le geste qu'on fait quand un prix change,
//  et un 0 ne coûte rien : il ne fausse aucun total, aucun solde, aucun
//  report. Le récurrent iCloud est ainsi resté à 0 € pendant des semaines.
//  ⚠️ La réponse est un SIGNAL, pas un verrou. Ne pas « corriger » en
//  interdisant l'enregistrement à 0. Cf. CLAUDE.md §11.
// ============================================================

// Faut-il demander confirmation avant d'enregistrer ce montant ?
// PURE exprès (donc testable). Règle : TOUT enregistrement à 0 est confirmé,
// quels que soient la valeur précédente et le fait qu'on crée ou qu'on édite.
// ⚠️ Décision utilisateur du 30/07/2026, qui a REMPLACÉ une première règle
// « seulement si le 0 apparaît ». Motif : depuis l'écran, on ne voit pas
// l'historique d'une ligne — une confirmation qui en dépend est imprévisible,
// et les trois formulaires se comportaient différemment pour une raison
// invisible. Ne pas la « rétablir » au nom du confort.
//
// SEULE exception : un montant que l'utilisateur ne peut PAS saisir (ligne TR
// auto, champ readOnly). Le critère est bien « non saisissable », pas
// « inchangé » : confirmer y proposerait de corriger un champ verrouillé, et
// ce 0 est légitime quand le mois précédent n'a aucun ticket.
function needsZeroAmountConfirm(montant, montantVerrouillé) {
  if (montantVerrouillé) return false;
  return r2(Number(montant) || 0) === 0;
}

// Conséquence propre à chaque formulaire, nommée dans la confirmation.
// ⚠️ La plus forte n'est PAS celle du cas vécu : un ticket TR à 0 € n'est pas
// inoffensif — trUserShare somme tr[].amount, donc il rend le remboursement
// du mois suivant trop faible, et l'erreur se propage dans la cascade sans
// rien afficher.
const ZERO_AMOUNT_CONTEXTS = {
  recurring: 'Un récurrent à 0 € est pré-rempli dans chaque nouveau mois sans rien y ajouter.',
  tr: "Un ticket à 0 € abaisse d'autant le remboursement calculé pour le mois suivant.",
  operation: 'La ligne restera visible à 0 € et ne changera aucun total.',
};

// Confirmation à l'enregistrement. Le TEXTE vit ici, pas chez les trois
// appelants : un message qui diverge d'un formulaire à l'autre apprend à ne
// pas faire confiance au signal. Renvoie true si on peut enregistrer.
function confirmZeroAmount(label, contexte, montant, montantVerrouillé) {
  if (!needsZeroAmountConfirm(montant, montantVerrouillé)) return true;
  const nom = (label || '').trim();
  return confirm(
    `Montant à 0 € ?\n\n`
    + `La ligne ${nom ? `« ${nom} » ` : ''}sera enregistrée à ${eur(0)}.\n\n`
    + `${ZERO_AMOUNT_CONTEXTS[contexte] || ''}\n`
    + `Pour retirer une ligne, supprime-la plutôt.`
  );
}

// ============================================================
//  REFUS DE SAISIE — source unique des textes et du canal
// ============================================================
// Chantier du 10/08/2026, arbitré par l'utilisateur : un formulaire qui ne peut
// pas enregistrer garde son bouton ACTIF et le dit par un TOAST au clic. Le
// bouton grisé (chantiers des 09 et 10/08) est abandonné, pour deux raisons
// données par l'utilisateur : il « apporte un point de crispation » visuel, et sa
// phrase explicative apparaissait/disparaissait, donc la fenêtre bougeait — dès
// l'ouverture d'un formulaire d'édition, au premier caractère tapé.
//
// 🔴 LES TEXTES VIVENT ICI, PAS CHEZ LES 14 APPELANTS. Même raison que
// `ZERO_AMOUNT_CONTEXTS` juste au-dessus : un message qui diverge d'un formulaire
// à l'autre apprend à ne pas faire confiance au signal. Et c'est la seule façon de
// tenir l'exigence d'UNIFORMITÉ posée par l'utilisateur sur toute l'application.
//
// ⚠️ REGISTRE IMPERSONNEL, décidé le 10/08 : une erreur énonce un fait, elle ne
// donne pas d'instruction. Les trois messages d'erreur qui préexistaient dans
// l'app (connexion, mot de passe, création de compte) sont déjà ainsi. **Ne pas y
// mêler de tutoiement** — celui-ci est réservé aux phrases d'AIDE.
const REFUS = {
  rienChange:         'Aucune modification à enregistrer.',
  libelleOuMontant:   'Un libellé ou un montant est obligatoire.',
  composanteVide:     'Au moins une composante doit porter un libellé ou un montant.',
  nomObligatoire:     'Le nom est obligatoire.',
  supportObligatoire: 'Un support est obligatoire.',
  montantNegatif:     'Le montant ne peut pas être négatif.',
  dateObligatoire:    'Une date est obligatoire.',
  tickerOuNom:        'Un ticker ou un nom court est obligatoire.',
  trDejaPresent:      'Un remboursement de tickets resto existe déjà.',
  supportUtilise:     'Ce support est utilisé dans des opérations : il ne peut pas être supprimé.',
  // Bascules de module (SettingsView) — c'étaient les 4 derniers `alert()` en
  // tutoiement de l'app, oubliés par le premier inventaire parce qu'ils refusent
  // une ACTION et non un submit. Relevé par l'utilisateur le 10/08/2026.
  // ⚠️ Le prédicat de `plusieursComptes` repose sur `accountsCount`, dont le défaut
  // relève du chantier **« l'ambiguïté d'une collection vide »**, clos en PROD v660 :
  // `?.length || 1` vaut 1 sur une liste non chargée. On change le CANAL, jamais
  // le prédicat — le corriger appartient à ses restes, garés au `BACKLOG.md`
  // (« les restes de l'ambiguïté d'une collection vide »).
  // *(Ce renvoi disait « RANG 2 du backlog » et s'est périmé le 17/08/2026, quand
  // une fiche livrée est sortie et que les rangs se sont recalés. Un rang ne
  // décrit qu'un INSTANT : on nomme le chantier, jamais sa position.)*
  // ⚠️ Formulation NEUTRE : ce message sert à la fois au MODULE « Compte courant »
  // et à l'OPTION « Plusieurs comptes courants ». La première rédaction disait
  // « avant de désactiver cette option », ce qui était faux pour le module —
  // relevé en éprouvant les 4 refus au navigateur le 10/08/2026. Les deux `alert`
  // d'origine avaient deux variantes ; les unifier a fait perdre cette nuance.
  plusieursComptes:   (n) => `${n} comptes courants existent. Il faut n'en garder qu'un seul d'abord.`,
  compteCourantRequis: "Le module Compte courant doit être activé d'abord.",
  // Désactiver la DERNIÈRE des quatre rubriques (23/10/2026) : la barre basse n'aurait plus qu'un onglet,
  // « Patrimoine », et l'app plus rien à montrer. Cf. `laisseUneRubrique` (settings.js).
  derniereRubrique:   'Au moins une rubrique doit rester activée.',
  // 🔴 PROFIL PROVISOIRE — chantier « l'ambiguïté d'une collection vide » (clos en PROD v660,
  // récit au CHANGELOG), piste « 1 bis » du 16/10/2026. Un onglet sans cache et hors ligne n'a pas pu lire le
  // profil : `subscribeProfile` propage `DEFAULT_PROFILE`, les interrupteurs affichent des
  // défauts, et en basculer un écrirait la map `modulesEnabled` entière par-dessus les
  // vrais réglages. ⚠️ « non chargés » et NON « hors ligne » — arbitrage de l'utilisateur :
  // hors ligne AVEC un cache, les réglages se modifient normalement, et une première
  // rédaction (« indisponibles hors ligne ») le laissait croire impossible.
  // ⚠️ CONSTAT (toast neutre), et ≤ 78 caractères : le plafond que le bandeau de MàJ
  // honore (`.toast.update`, styles.css).
  reglagesNonCharges: "Réglages non chargés dans cet onglet : rien n'a été modifié.",
  // Nuance arbitrée (§10) : un simple « rien n'a changé » ferait croire qu'une
  // modification de support a été perdue, alors qu'elles persistent au fil de la saisie.
  nomEnveloppeInchange: 'Aucune modification du nom. Les supports sont enregistrés au fil de la saisie.',
  // UN seul texte pour les DEUX fenêtres de valorisation, qui en avaient deux
  // variantes (« aucune date rafraîchie » / « la date ne sera pas rafraîchie »).
  valorisationsInchangees: 'Aucune modification : rien ne sera écrit, aucune date ne sera rafraîchie.',
  nomDejaUtilise:     (nom) => `Le nom "${nom}" est déjà utilisé par un autre compte.`,
  // Le champ montant n'a pas le même nom selon l'écran (« Montant reçu »,
  // « Valeur de marché à la réception »…). On réutilise le libellé AFFICHÉ, ce qui
  // donne un seul texte pour les 7 types d'opération d'investissement — et fait
  // disparaître le cas particulier de `gift`, dont le champ est `marketValue`.
  champObligatoire:   (libelle) => `${String(libelle).replace(/\s*\(€\)\s*$/, '')} est obligatoire.`,
  // Calculer un versement : on n'enregistre rien si le plan n'achète aucune part.
  // ⚠️ Registre IMPERSONNEL comme les autres, et il CONSTATE (toast neutre) —
  // il n'y a rien à corriger, seulement rien à faire.
  aucuneQuantite:     'Aucune part à acheter : rien ne sera enregistré.',
  // Étape 1 du versement : sans un seul prix, il n'y a aucun plan à proposer.
  prixObligatoire:    "Le prix d'une part est obligatoire pour au moins un support.",
  // ⚠️ CONSTAT, pas erreur (toast neutre) : on peut continuer sans ce prix, mais
  // il faut dire ce que ça change — sa part ira aux autres supports.
  partRedistribuee:   (noms) => `Sans prix, la part de ${noms} ira aux autres supports.`,
  // L'onglet « 2 · Répartition » cliqué avant d'avoir validé l'étape 1.
  // ⚠️ CONSTAT (toast neutre) : rien n'est en faute, l'ordre des étapes est juste
  // rappelé. Et surtout, ce refus EXISTE — l'onglet était un `<span>` inerte, donc
  // un clic sans effet ni explication, ce que le §10 refuse.
  valeursAValider:    'Les valeurs doivent être validées avant de répartir.',
  // 🔴 LES DEUX APPUIS SUR `−`/`+` QUI NE PEUVENT RIEN FAIRE — demande de
  // l'utilisateur du 14/08/2026, née d'une bonne intuition et d'un mécanisme qui ne
  // marche pas : il proposait de rendre le bouton NON CLIQUABLE avec un message au
  // clic. Les deux sont incompatibles — un élément `disabled` **ne peut pas être
  // tapé**, donc il ne porte aucun message, et le §10 l'a déjà mesuré le 10/08 en
  // abandonnant le bouton grisé (« la bulle au survol ne marche pas sur iPhone »).
  // ⇒ **Le bouton reste actif et le refus s'annonce par un toast**, ce qui est la
  // doctrine en vigueur et ce que le besoin réclamait vraiment : savoir POURQUOI
  // rien ne bouge.
  // ⚠️ CONSTATS, pas erreurs (toasts neutres) : on a touché un plancher ou un
  // plafond, il n'y a rien à corriger.
  partsNegatives:     'Le nombre de parts ne peut pas être négatif.',
  // ⚠️ Le plafond n'est pas « ce qui reste » mais **ce que l'assiette entière
  // permet** : depuis la règle du 14/08, une épingle ne se rabote plus, donc une
  // part de plus est refusée seulement si AUCUN plan ne peut l'honorer.
  partDePlusImpossible: "L'assiette ne permet pas une part de plus.",
};

// ⚠️ Durée volontairement plus longue que les 2 500 ms par défaut : le toast paraît
// en HAUT de l'écran (`top: 20px`) alors que le bouton pressé est en bas d'une
// modale. Mesure de prudence, pas de confort.
const DUREE_REFUS = 4000;

// 🔴 TOUS les refus ne sont PAS des erreurs — relevé par l'utilisateur le
// 10/08/2026, et c'est juste : « Aucune modification à enregistrer » ne signale
// aucune faute, il constate qu'il n'y a rien à faire. Le rouge le surjouerait.
// ⇒ Ceux-là passent en toast NEUTRE (fond sombre) ; tous les autres, qui
// demandent à l'utilisateur de fournir quelque chose, restent en ROUGE.
// ⚠️ Le ton est déduit du MESSAGE, pas passé par l'appelant : c'est ce qui
// empêche deux formulaires de choisir des tons différents pour la même phrase.
// ⚠️ `partsNegatives` y entre alors que son jumeau `montantNegatif` n'y est PAS —
// écart assumé et signalé (14/08/2026). Un montant négatif est une saisie fautive
// qu'on corrige ; un `−` sur zéro est un appui qui touche le plancher, sans faute.
// Si l'usage montre que les deux doivent s'aligner, c'est ici que ça se change.
const REFUS_NEUTRES = new Set([REFUS.rienChange, REFUS.nomEnveloppeInchange, REFUS.valorisationsInchangees,
  REFUS.aucuneQuantite, REFUS.valeursAValider, REFUS.partsNegatives, REFUS.partDePlusImpossible,
  REFUS.reglagesNonCharges]);

// Le canal unique. À appeler en tête de submit : `if (…) return refuser(showToast,
// REFUS.x);` — la valeur de retour n'a pas de sens pour un gestionnaire
// d'événement, elle sert seulement à écrire le refus sur une ligne.
// ⚠️ `showToast` est une PROP des formulaires : aucun ne le recevait avant ce
// chantier. Sans lui le refus serait SILENCIEUX, c'est-à-dire le « clic sans effet
// ni explication » que le §10 refuse — d'où le repli sur `alert`, qui est laid mais
// jamais muet.
function refuser(showToast, message) {
  const ton = REFUS_NEUTRES.has(message) ? 'info' : 'error';
  if (typeof showToast === 'function') showToast(message, ton, DUREE_REFUS);
  else alert(message);
  return false;
}

// Les récurrents NON composites dont le montant est nul — ils naîtront à 0 €
// dans le prochain mois créé (instantiateRecurring recopie fidèlement le
// modèle). Sert à prévenir dans le confirm() de createMonth : c'est la seule
// piste qui rattrape un 0 DÉJÀ en base, la liste des récurrents ne s'ouvrant
// jamais spontanément.
// ⚠️ Les composantes nulles d'un composite ne comptent pas : elles sont déjà
// filtrées à l'instanciation, elles n'arriveront pas dans le mois.
function zeroAmountRecurrings(recurringOperations) {
  return (recurringOperations || []).filter(r => !r.isComposite && r2(Number(r.amount) || 0) === 0);
}

// Tri intelligent pour les lignes du compte courant en mode "dates" :
//  - AUCUNE clé renseignée  → ordre d'origine inchangé
//  - TOUTES renseignées     → tri ascendant strict
//  - PARTIELLES             → datées en tête (tri ascendant), non datées
//                              ensuite, dans leur ordre d'origine
// getKey renvoie soit une string (date ISO YYYY-MM-DD), soit un nombre
// (jour du mois 1-31), soit null/undefined/'' si pas renseigné.
// Ne mute jamais le tableau d'entrée.
function sortItemsBySortKey(items, getKey) {
  if (!Array.isArray(items) || items.length === 0) return items;
  const has = (k) => k !== null && k !== undefined && k !== '';
  const indexed = items.map((it, i) => ({ it, i, k: getKey(it) }));
  const someHas = indexed.some(x => has(x.k));
  if (!someHas) return items.slice();
  const cmp = (a, b) => {
    if (a.k < b.k) return -1;
    if (a.k > b.k) return 1;
    return a.i - b.i; // tie-break stable sur l'ordre d'origine
  };
  const allHas = indexed.every(x => has(x.k));
  if (allHas) return indexed.sort(cmp).map(x => x.it);
  const dated = indexed.filter(x => has(x.k)).sort(cmp);
  const undated = indexed.filter(x => !has(x.k));
  return [...dated, ...undated].map(x => x.it);
}

// ============================================================
//  placerPopover — où poser un popover par rapport à son ancre.
//
//  PURE : ne touche pas au DOM, ne lit ni `window` ni un élément. Toutes les
//  tailles arrivent en argument, MESURÉES par l'appelant.
//
//  🔴 Pourquoi cette fonction existe (07/08/2026). Les trois popovers de
//  l'app — calendrier de date, sélecteur de mois, sélecteur de jour —
//  devinaient leur hauteur avec une CONSTANTE écrite en dur (340, 260, 290).
//  Leur recadrage garantissait donc que *cette* hauteur restait à l'écran,
//  pas la vraie : un mois à 6 rangées dépasse l'estimation et le pied du
//  calendrier sortait de l'écran. Signalé par l'utilisateur sur la modale
//  d'une opération d'épargne. D'où le « parfois » du symptôme — seuls les
//  mois qui commencent tard débordent.
//  ⚠️ Et il leur manquait TOUS LES TROIS la troisième branche : quand ça ne
//  tient ni dessous ni dessus, ils restaient dessous et débordaient.
//  `InfoTip` (ui.js) faisait déjà les choses correctement — mesurer puis
//  recadrer, avec épinglage et défilement interne. C'est son motif qui est
//  généralisé ici.
//  ⚠️ Sortie de la vue à dessein (§10) : « si une condition décide quelque
//  chose, elle sort de la vue ». Le placement est une DÉCISION, et aucune des
//  trois n'était testable tant qu'elle vivait dans un composant.
//
//  ancre    : { top, bottom, left, width }  — le rect du déclencheur
//  taille   : { largeur, hauteur }          — MESURÉE, jamais devinée
//  viewport : { largeur, hauteur }
//  ancrage  : 'centre' (les calendriers) | 'droite' (bord droit aligné)
//  Renvoie  : { top, left, maxHeight, place }
//             place = 'dessous' | 'dessus' | 'epingle'
//             maxHeight vaut null sauf en 'epingle' (défilement interne)
// ============================================================
function placerPopover({ ancre, taille, viewport, marge = 8, ancrage = 'centre' }) {
  // 🔴 ON RAMÈNE D'ABORD L'ANCRE DANS L'ÉCRAN. Trouvé le 07/08/2026 par le
  //  balayage exhaustif des tests, et manqué par les douze cas écrits à la
  //  main : une ancre située AU-DESSUS de l'écran (page défilée après la
  //  capture du rect) donne un `bottom` NÉGATIF, ce qui gonfle la place
  //  « disponible dessous » au-delà de la hauteur de l'écran — et le popover
  //  débordait par le bas. Contre-exemple : écran 420, popover 500,
  //  ancre à −150 → la place calculée valait 532, donc « ça tient dessous ».
  //  Borner l'ancre AVANT tout calcul ferme le cas à la racine, plutôt que de
  //  rattraper chaque branche après coup.
  const bas = Math.min(Math.max(ancre.bottom, marge), viewport.hauteur - marge);
  const placeDessous = viewport.hauteur - bas - marge;
  const hauteurUtile = viewport.hauteur - 2 * marge;

  let top, place, maxHeight = null;
  if (taille.hauteur <= placeDessous) {
    top = bas + marge;
    place = 'dessous';
  } else if (taille.hauteur <= hauteurUtile) {
    // 🔴 ON REMONTE DU STRICT MINIMUM, on ne BASCULE PAS au-dessus.
    //  Décision de l'utilisateur, 07/08/2026, après avoir vu le résultat à
    //  l'écran. La bascule complète (`flip` de Floating UI) est pensée pour des
    //  menus COURTS ; ici les trois popovers font 227, 297 et 367 px, soit la
    //  moitié de la hauteur utile d'une modale sur iPhone — les basculer les
    //  envoie d'autant plus loin du champ qu'ils sont grands. Mesuré sur le cas
    //  signalé : la bascule posait le calendrier à 35 px du haut alors que son
    //  champ était à 410, donc collé en haut de l'écran et visuellement
    //  détaché. En remontant du minimum, il reste au contact du champ.
    //  ⚠️ Contrepartie ASSUMÉE : le popover peut recouvrir son propre champ.
    //  C'est sans conséquence sur un sélecteur de date ou de mois — la valeur
    //  courante est déjà montrée DANS le popover. Ne pas généraliser cette
    //  règle à un menu d'actions, où le champ recouvert porterait une
    //  information qu'on perdrait.
    top = Math.max(marge, viewport.hauteur - taille.hauteur - marge);
    place = 'remonte';
  } else {
    // Plus haut que l'écran : là seulement on épingle, avec défilement
    // interne. Il n'y a pas d'autre choix, et c'est la branche qui manquait
    // aux trois popovers — sans elle, on débordait.
    top = marge;
    maxHeight = Math.max(0, hauteurUtile);
    place = 'epingle';
  }

  // Horizontal. Si le popover est plus large que l'écran, on le colle à la
  // marge gauche : mieux vaut tronquer à droite que le centrer hors cadre.
  let left = ancrage === 'droite'
    ? ancre.left + ancre.width - taille.largeur
    : ancre.left + ancre.width / 2 - taille.largeur / 2;
  const maxLeft = viewport.largeur - taille.largeur - marge;
  left = maxLeft < marge ? marge : Math.max(marge, Math.min(left, maxLeft));

  return { top, left, maxHeight, place };
}

// ============================================================
//  Feuille « ⋯ » : la décision au LÂCHER — fonctions PURES, testées.
//
//  🔴 Pourquoi elles existent (audit d'interface du 19/10/2026, constat 1).
//  La feuille décidait `dy > 80 || (dy > 15 && vitesse > 0.5)` : au-delà de
//  80 px, la POSITION décidait seule. Tirée de 160 px puis remontée vite et
//  lâchée à 95 px, elle se fermait quand même — mesuré dans la pane. Le
//  geste disait « je me ravise », l'app entendait « ferme ».
//  ⇒ Le SENS du doigt décide d'abord : une remontée garde la feuille. Sinon
//  on prolonge le geste (projection d'Apple, celle du défilement) et on ne
//  ferme que si le point projeté dépasse le seuil d'avant, 80 px.
//  ⚠️ La vitesse se lit sur les ~100 dernières ms, pas sur les deux derniers
//  `pointermove` : un seul écart d'horodatage suffisait à la fausser.
//  ⚠️ Sorties de `app.js` à dessein (§10) : « si une condition décide quelque
//  chose, elle sort de la vue ». Les vitesses sont en px/ms, > 0 vers le bas.
// ============================================================
const FEUILLE_SEUIL_PX = 80;

// points : [{ y, t }] dans l'ordre chronologique (t en ms).
function vitesseRecente(points, fenetreMs = 100) {
  if (!points || points.length < 2) return 0;
  const fin = points[points.length - 1];
  let debut = points.find((p) => fin.t - p.t <= fenetreMs);
  if (!debut || debut === fin) debut = points[points.length - 2];
  const dt = fin.t - debut.t;
  return dt > 0 ? (fin.y - debut.y) / dt : 0;
}

// Distance que le geste parcourrait encore s'il ralentissait comme un
// défilement iOS : (v px/s ÷ 1000) × taux ÷ (1 − taux), soit v px/ms × 99
// au taux de 0,99. C'est la formule publiée par Apple (Designing Fluid
// Interfaces), pas le v²/2a des manuels.
function projeterGeste(vitesse, taux = 0.99) {
  return vitesse * taux / (1 - taux);
}

function fermerLaFeuille(dy, vitesse) {
  if (vitesse < -0.1) return false;   // le doigt remonte : on garde la feuille
  return dy + projeterGeste(vitesse) > FEUILLE_SEUIL_PX;
}

// Durée de la fermeture, pour qu'elle PARTE à la vitesse du doigt. La courbe
// employée, cubic-bezier(0.25, 0.5, 0.5, 1), démarre avec une pente de 2 :
// la vitesse initiale vaut donc 2 × reste ÷ durée. Bornée entre 150 et 320 ms
// (un lâcher lent ne doit pas traîner, un lancer ne doit pas claquer).
function dureeFermetureFeuille(reste, vitesse) {
  return Math.min(320, Math.max(150, 2 * reste / Math.max(vitesse, 0.6)));
}
