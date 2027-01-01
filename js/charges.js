// ============================================================
//  CHARGES — Budget de charges partagées (compte joint du foyer)
//
//  Données stockées dans le doc Firestore partagé `joint/main` :
//    { members:[uid...], people:[{id,label}x2],
//      baselineScenarioId, scenarios:[ {id,name,incomes,charges} ] }
//
//  - `members` est géré UNIQUEMENT en console (cf. firestore.rules) :
//    l'app ne l'écrit jamais.
//  - Répartition par charge, par scénario : '50/50', 'prorata' (au
//    prorata des salaires nets) ou 'perso' (montant fixe par personne).
//  - Le "virement mensuel" agrège les charges marquées "compte joint".
//
//  Reproduit la logique du fichier Charges.xlsx (scénarios Rennes/Paris).
// ============================================================

// Deux personnes fixes (libellés éditables dans l'app). Pas d'ajout/suppression
// de personne pour l'instant — la logique de répartition est pensée pour 2.
//
// ⚠️ NE PAS y remettre de vrais prénoms. Ce dépôt est PUBLIC : tout ce qui est
// écrit ici est lisible par n'importe qui. Les libellés réels vivent dans le
// document Firestore partagé `joint/main` (champ `people`), protégé par les
// règles Firestore et donc privé.
//
// Ces valeurs ne servent que de REPLI, si `joint/main` n'a pas de `people`
// valide (cf. l'appel plus bas) — auquel cas la première édition dans l'app les
// persisterait en base. Elles sont donc du code mort dès que `people` existe.
function DEFAULT_PEOPLE() {
  return [
    { id: 'p1', label: 'Personne 1', color: '#f59e0b' },
    { id: 'p2', label: 'Personne 2', color: '#10b981' },
  ];
}

// Scénario vide par défaut (utilisé seulement si le document partagé ne
// contient aucun scénario — la donnée réelle vient de Firestore après
// l'initialisation faite en console).
function emptyScenario() {
  return { id: uid(), name: 'Scénario', incomes: {}, charges: [] };
}

// ---------- Calculs ----------
function chargeTotalOf(charge) {
  const sp = charge.split || { mode: 'half' };
  if (sp.mode === 'perso') {
    const a = sp.amounts || {};
    return Object.values(a).reduce((s, v) => s + (Number(v) || 0), 0);
  }
  return Number(charge.total) || 0;
}

function chargeShareOf(charge, personId, nets, peopleCount) {
  const sp = charge.split || { mode: 'half' };
  if (sp.mode === 'perso') return Number(sp.amounts?.[personId]) || 0;
  const total = Number(charge.total) || 0;
  if (sp.mode === 'prorata') {
    const sum = Object.values(nets).reduce((s, v) => s + (Number(v) || 0), 0);
    return sum ? total * (Number(nets[personId]) || 0) / sum : 0;
  }
  if (sp.mode === 'percent') {
    const pct = sp.pct || {};
    const p = pct[personId] != null ? Number(pct[personId]) : (100 / (peopleCount || 2));
    return total * p / 100;
  }
  return total / (peopleCount || 2); // 'half' (legacy) = 50/50
}

// Arrondit un montant EXACTEMENT comme il sera affiché (même moteur Intl que
// fmt/eur). Indispensable ici : Math.round divergeait de l'affichage sur les
// demi-centimes (9.995 affiché « 10.00 » mais Math.round(9.99499…) = 9.99).
// On formate puis on re-parse (en retirant les espaces de milliers d'Intl).
const roundDisp = (n) => lireMontant(fmt(n)) || 0; // lireMontant : fmt rend le vrai moins (14/11/2026)

function scenarioSummary(sc, people) {
  const nets = {};
  people.forEach(p => { nets[p.id] = Number(sc.incomes?.[p.id]?.net) || 0; });
  const aPayer = {}, restant = {}, virement = {}, provision = {};
  people.forEach(p => { aPayer[p.id] = 0; virement[p.id] = 0; provision[p.id] = 0; });
  (sc.charges || []).forEach(c => {
    const annual = c.period === 'annual';
    people.forEach(p => {
      // Part mensuelle : les charges annuelles sont réparties sur 12 mois.
      // Arrondie COMME L'AFFICHAGE avant de sommer → le total (À payer /
      // virement) correspond exactement à la somme des parts affichées.
      const sh = roundDisp(chargeShareOf(c, p.id, nets, people.length) / (annual ? 12 : 1));
      aPayer[p.id] += sh;
      if (c.joint) virement[p.id] += sh;
      // Provision : part mensuelle des charges ANNUELLES marquées « à
      // provisionner ». provision !== false → rétrocompatible (les anciennes
      // charges annuelles, sans le flag, restent provisionnées par défaut).
      if (annual && c.provision !== false) provision[p.id] += sh;
    });
  });
  people.forEach(p => {
    aPayer[p.id] = r2(aPayer[p.id]);
    virement[p.id] = r2(virement[p.id]);
    provision[p.id] = r2(provision[p.id]);
    restant[p.id] = r2((nets[p.id] || 0) - aPayer[p.id]);
  });
  return { nets, aPayer, restant, virement, provision };
}

// TAMPON (31/12/2026) : ce qui reste sur le compte courant une fois tout viré. Réglé par personne ET par scénario, dans
// `incomes[personId].tampon` ; absent ou vide = 300 € (la valeur en dur d'avant), un 0 saisi reste 0.
const TAMPON_DEFAUT = 300;
const tamponMinDe = (income) => {
  const t = income?.tampon;
  return t == null || t === '' || !Number.isFinite(Number(t)) ? TAMPON_DEFAUT : Math.max(0, Number(t));
};

// Où va l'argent d'une personne, à partir de `scenarioSummary`. `restant` est déjà net des charges (compte joint et part
// mensuelle des annuelles comprises).
//  - Livret A : arrondi au 5 SUPÉRIEUR (v526 — la dizaine au plus proche pouvait SOUS-provisionner).
//  - Le DÉPASSEMENT (arrondi − exact) est retiré du reste avant le partage PEA / tampon : chaque euro n'apparaît qu'une fois.
//  - PEA : arrondi au 5 INFÉRIEUR (v527), jamais négatif, pour garder au moins `tamponMin`.
//  - `tampon` négatif = il manque de l'argent pour couvrir le mois.
//  - `courant` = ce qui reste sur le compte courant : `directes` (les charges ni sur le compte joint ni sur le livret) + `tampon`.
//    🔴 compteJoint + livret + pea + courant = le revenu, au centime : c'est ce que les deux écrans donnent à additionner.
function syntheseDe(sum, personId, tamponMin) {
  const exact = sum.provision[personId] || 0;
  const livret = Math.ceil(exact / 5) * 5;
  const alloue = r2((sum.restant[personId] || 0) - r2(livret - exact));
  const pea = Math.max(0, Math.floor(r2(alloue - tamponMin) / 5) * 5);
  const compteJoint = sum.virement[personId] || 0;
  const tampon = r2(alloue - pea);
  const directes = r2((sum.aPayer[personId] || 0) - compteJoint - exact) || 0; // `|| 0` : jamais « −0.00 € »
  return { compteJoint, livret, pea, directes, tampon, courant: r2(directes + tampon) };
}

// Les revenus tels qu'ils partent en base : des nombres, « vide → 0 » — SAUF le tampon, où vide veut dire « 300 € par
// défaut » : la clé est alors omise, jamais écrite à 0.
function revenusAEcrire(incomes) {
  const out = {};
  Object.keys(incomes || {}).forEach(pid => {
    const src = incomes[pid] || {};
    const dst = {};
    Object.keys(src).forEach(k => {
      if (k === 'tampon' && (src[k] == null || src[k] === '')) return;
      dst[k] = r2(parseFloat(src[k]) || 0);
    });
    out[pid] = dst;
  });
  return out;
}

const SPLIT_LABELS = { percent: 'Pourcentage', prorata: 'Prorata', perso: 'Montants' };

// Champ montant des Charges : réutilise AmountInput (clavier décimal iOS,
// accepte la virgule, ne se vide pas pendant la frappe). Composant défini
// au niveau module → identité stable, donc pas de remontage (ni perte de
// focus) à chaque re-rendu de la modale.
function ChargesAmount({ value, onChange }) {
  return (
    <AmountInput
      value={value}
      onChange={onChange}
      className="charges-input charges-input--num num"
      style={{ textAlign: 'right' }}
      placeholder="0"
    />
  );
}

// Couleurs fixes des deux personnes (utilisées par la modale et le formulaire).
const PERSON_COLORS = ['#f59e0b', '#10b981'];
const personColorAt = (i) => PERSON_COLORS[i] || (i === 0 ? '#f59e0b' : '#10b981');
// Le TEXTE d'une personne (initiales, nom) prend la nuance 600 de sa couleur, comme tout texte coloré de l'app (règle du
// 22/10/2026) ; la couleur pleine ne sert plus qu'à ses pastilles rondes.
const personTextAt = (i) => couleurIcone(personColorAt(i));
// Versions claires (fond des avatars en style stat-card, cohérent avec l'app).
const PERSON_COLORS_LIGHT = ['#fffbeb', '#ecfdf5'];
const personLightAt = (i) => PERSON_COLORS_LIGHT[i] || (i === 0 ? '#fffbeb' : '#ecfdf5');

// Montant avec le « € » en symbole atténué (cohérent avec le reste de l'app).
// Sans centimes quand il n'y en a pas : « 3 150 € », mais « 3 150.50 € ».
const eurCourt = (n) => (Number.isInteger(r2(n || 0)) ? `${fmtNoDec(n)} €` : eur(n));
// Initiales du libellé (ex. "Jean Dupont" → "JD", "Marie-Claire B" → "MCB").
const initials = (label) => {
  const caps = (label || '').match(/[A-ZÀ-Ý]/g);
  if (caps && caps.length) return caps.join('').slice(0, 3);
  return (label || '?').trim().slice(0, 2).toUpperCase();
};

// ============================================================
//  ChargeRow — ligne de charge (lecture seule) avec glisser-déposer
// ============================================================
// Version 2 de Mockup-Repartition-Charges (15/11/2026) : la ligne d'une charge a la forme d'une ligne d'opération —
// poignée, libellé, une ligne grise qui dit EN MOTS le partage et le compte (« 50/50 · compte joint », « Maxime L · livret
// · 6.90 €/mois »), montant souligné en pointillé dont la bulle donne la part de chacun, crayon. Plus d'icône, de
// pastille « 50/50 » ni de point de couleur. La bulle sert à la souris comme au doigt (même comportement partout).
function partageEnMots(c, people) {
  const sp = c.split || {};
  if (sp.mode === 'prorata') return 'Au prorata';
  if (sp.mode === 'perso') {
    const amts = sp.amounts || {};
    const avec = people.filter(p => (Number(amts[p.id]) || 0) > 0);
    if (avec.length === 1) return avec[0].label;
    return 'Montants fixés';
  }
  if (sp.mode === 'percent') {
    const pct = sp.pct || {};
    const vals = people.map(p => Math.round(pct[p.id] != null ? Number(pct[p.id]) : 100 / people.length));
    return vals.join('/');
  }
  return '50/50'; // ancien mode 'half'
}

function ChargeRow({ c, index, people, nets, onEdit, onRemove, onDrop }) {
  const dragRef = useDragHandle({ scope: 'charges', list: 'charges', index, item: c });
  const dropRef = useDropTarget({ scope: 'charges', list: 'charges', index, item: c, noNest: true }, onDrop);
  const annuelle = c.period === 'annual';
  const total = chargeTotalOf(c);
  const parts = people
    .map((p, i) => ({ p, i, v: chargeShareOf(c, p.id, nets, people.length) / (annuelle ? 12 : 1) }))
    .filter((x) => roundDisp(x.v) !== 0);
  const partsTexte = parts.map((x) => `${x.p.label} ${eur(x.v)}`).join(' · ');
  // Repères — LA LÉGENDE D'AVANT (DEV v1314, piste A du canevas Claude Design « Répartition — listes allégées », choix de
  // l'utilisateur pour alléger les listes) : une seule ligne. À côté du libellé, la pastille du partage (« Prorata »,
  // « 50/50 », « Montants »), ou les INITIALES de la personne qui paie seule — au style des pastilles des revenus (`.ch-av`) :
  // fond pâle de la personne, texte en gras, sans filet (DEV v1315, planche « Initiales » du même canevas) ; puis le point indigo du
  // virement mensuel (compte joint) et le point ambre de la provision (livret), posés aussi sur leur case dans la synthèse
  // (31/12/2026 ; une légende sous les listes avant). L'équivalent par mois d'une charge annuelle passe dans la bulle du montant.
  // (Avant : version A′ du 15/11/2026, pastilles « Compte joint » et « Livret » en toutes lettres sous le libellé.)
  const sp = c.split || {};
  const seule = sp.mode === 'perso'
    ? (() => { const avec = people.filter(p => (Number(sp.amounts?.[p.id]) || 0) > 0); return avec.length === 1 ? avec[0] : null; })()
    : null;
  const iSeule = seule ? people.indexOf(seule) : -1;
  const reperes = (
    <>
      {seule
        ? <span className="ch-tag ch-tag--perso" title={`Payée par ${seule.label}`} style={{ color: personTextAt(iSeule), background: personLightAt(iSeule) }}>{initials(seule.label)}</span>
        : <span className="ch-tag">{partageEnMots(c, people) === 'Au prorata' ? 'Prorata' : partageEnMots(c, people) === 'Montants fixés' ? 'Montants' : partageEnMots(c, people)}</span>}
      {c.joint && <span className="charge-vir-dot" role="img" title="Virement mensuel (compte joint)" aria-label="Compte joint" />}
      {annuelle && c.provision !== false && <span className="charge-prov-dot" role="img" title="Provision mensuelle (Livret A)" aria-label="Livret A" />}
    </>
  );
  const bulleParts = (
    <>
      {annuelle && <span className="infotip-tete">{eur(total / 12)} par mois</span>}
      {parts.map((x, k) => (
        <React.Fragment key={x.p.id}>
          {k > 0 && ' · '}
          <span className="csm-name" style={{ color: personTextAt(x.i) }}>{x.p.label}</span> {eur(x.v)}
        </React.Fragment>
      ))}
      {annuelle && <span className="infotip-sous">{eur(total)} par an</span>}
    </>
  );
  // Le pointillé ne souligne que le CHIFFRE : le « € » reste hors de la bulle, en gris, comme dans les listes d'opérations.
  const chiffre = `${annuelle ? '' : '−'}${fmt(total)}`; // signe collé (règle du 14/11/2026)
  return (
    <div ref={dropRef} className="ch-ligne" data-locate={`ch-${c.id}`}>
      <span ref={dragRef} className="ch-grip" title="Glisser pour réordonner"><Icon name="poignee" size={14} /></span>
      <span className="ch-nom ch-nom--ligne">
        <b>{c.label || '(sans libellé)'}</b>
        {reperes}
      </span>
      <span className="ch-montant">
        <span className="ch-montant-val">
          {parts.length > 0
            ? <InfoTip className="charge-montant-tip" popClassName="infotip-pop--wrap" label={`${annuelle ? `${eur(total / 12)} par mois — ` : ''}${partsTexte}`} content={bulleParts}>{chiffre}</InfoTip>
            : chiffre}
        </span> <span className="cur">€</span>
      </span>
      <button className="tx-edit" onClick={onEdit} title="Modifier"><Icon name="pencil" size={13} /></button>
    </div>
  );
}

// ============================================================
//  ChargeForm — formulaire d'ajout / édition d'une charge (sous-modale)
// ============================================================
function ChargeForm({ initial, people, nets, onSubmit, onDelete, defaultPeriod = 'monthly' }) {
  const isEdit = !!initial;
  // Valeurs de DÉPART, calculées UNE SEULE FOIS : elles initialisent les états
  // ET servent de référence à la garde « modifications non enregistrées » plus
  // bas. Source unique volontaire — les écrire deux fois les ferait diverger au
  // premier champ ajouté, et c'est la garde qui mentirait sans que rien ne le
  // signale.
  //  · Fréquence : 'monthly' (montant mensuel) ou 'annual' (montant annuel ÷ 12).
  //  · 'half' (legacy) et tout mode inconnu → 'percent' (50/50 modifiable).
  //  · Charge annuelle « à provisionner » : par défaut oui (et rétrocompatible :
  //    une ancienne charge annuelle sans le flag est considérée comme provisionnée).
  const departRef = useRef(null);
  if (departRef.current === null) {
    const a = {}, o = {};
    people.forEach(p => {
      a[p.id] = initial?.split?.amounts?.[p.id] ?? 0;
      o[p.id] = initial?.split?.pct?.[p.id] ?? Math.round(100 / people.length);
    });
    departRef.current = {
      period: initial ? (initial.period === 'annual' ? 'annual' : 'monthly') : (defaultPeriod === 'annual' ? 'annual' : 'monthly'),
      label: initial?.label || '',
      mode: ['prorata', 'perso', 'percent'].includes(initial?.split?.mode) ? initial.split.mode : 'percent',
      total: initial?.total ?? 0,
      amounts: a,
      pct: o,
      mensuel: !!initial?.joint,
      provision: initial?.provision !== false,
    };
  }
  const depart = departRef.current;
  const [period, setPeriod] = useState(depart.period);
  const annual = period === 'annual';
  const [label, setLabel] = useState(depart.label);
  const [mode, setMode] = useState(depart.mode);
  const [total, setTotal] = useState(depart.total);
  // Copies : l'état ne doit JAMAIS partager sa référence avec `depart`, sinon une
  // mutation en place rendrait la comparaison aveugle.
  const [amounts, setAmounts] = useState(() => ({ ...depart.amounts }));
  const [pct, setPct] = useState(() => ({ ...depart.pct }));
  const [mensuel, setMensuel] = useState(depart.mensuel);
  const [provision, setProvision] = useState(depart.provision);

  // Pour 2 personnes : ajuster une part met l'autre à 100 − part.
  const setPctFor = (id, val) => {
    let v = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
    setPct(prev => {
      const next = { ...prev, [id]: v };
      if (people.length === 2) { const other = people.find(p => p.id !== id); if (other) next[other.id] = 100 - v; }
      return next;
    });
  };

  const buildSplit = () => mode === 'perso' ? { mode: 'perso', amounts }
    : mode === 'prorata' ? { mode: 'prorata' }
    : { mode: 'percent', pct };
  const tempCharge = { total: mode === 'perso' ? 0 : (Number(total) || 0), split: buildSplit() };

  // La charge telle qu'elle SERAIT écrite, à partir d'un jeu de valeurs — sans
  // `id`, qui n'appartient pas à la comparaison (un `uid()` neuf en création
  // rendrait le formulaire « modifié » dès l'ouverture, cf. le piège des
  // composantes au §10). Une seule fonction pour l'enregistrement ET pour la
  // garde : c'est ce qui garantit que la garde juge exactement ce qui sera écrit.
  // Mensuelle → toggle « Virement mensuel (compte joint) » (joint).
  // Annuelle  → toggle « Provision mensuelle (livret) » (provision), pas de virement.
  const construire = (v) => {
    const est = v.period === 'annual';
    const base = { label: (v.label || '').trim() || 'Charge',
      ...(est ? { period: 'annual', joint: false, provision: v.provision } : { joint: v.mensuel }) };
    // 🔴 Coercition « vide → 0 » ICI, à l'écriture (chantier du 10/08/2026) :
    // `AmountInput` propage désormais '' sur un champ vidé, et une CHAÎNE dans un
    // champ montant de `joint/main` casserait tous les calculs qui le lisent.
    const montants = {};
    Object.keys(v.amounts || {}).forEach(k => { montants[k] = r2(parseFloat(v.amounts[k]) || 0); });
    return v.mode === 'perso'
      ? { ...base, total: 0, split: { mode: 'perso', amounts: montants } }
      : { ...base, total: Number(v.total) || 0,
          split: v.mode === 'prorata' ? { mode: 'prorata' } : { mode: 'percent', pct: v.pct } };
  };

  // 🔴 Garde « modifications non enregistrées ». Ce formulaire n'en avait AUCUNE
  // avant le 10/08/2026 — `charges.js` ne contenait pas un seul `markDirty` —, il
  // retombait donc sur l'heuristique générique de `Modal` et cumulait les DEUX
  // directions du défaut décrit au §10 :
  //  · l'heuristique ne se démarque jamais → modifier puis revenir à la valeur
  //    d'origine réclamait une confirmation alors qu'il n'y avait plus rien à perdre ;
  //  · surtout, elle est AVEUGLE AUX CONTRÔLES À CLIC : « Fréquence » et
  //    « Répartition » sont des <button>, qui n'émettent ni `input` ni `change`.
  //    Passer une charge de mensuelle à annuelle puis fermer jetait donc la
  //    modification SANS RIEN DEMANDER. C'est la direction grave — une perte
  //    silencieuse, pas une confirmation de trop.
  // ⚠️ On compare la charge CONSTRUITE, pas les états bruts : en mode « perso »
  // le total n'est pas écrit (forcé à 0), et le comparer ferait signaler une
  // modification qui n'en serait pas une.
  // ⚠️ Les montants s'arrondissent au centime avant comparaison (§10 : sinon
  // 12 ≠ 12.00) et les parts s'entièrent.
  const empreinte = (v) => {
    const c = construire(v);
    return JSON.stringify({
      label: c.label,
      period: c.period || 'monthly',
      joint: !!c.joint,
      provision: c.period === 'annual' ? !!c.provision : null,
      mode: c.split.mode,
      total: r2(Number(c.total) || 0),
      amounts: people.map(p => r2(Number(c.split.amounts?.[p.id]) || 0)),
      pct: people.map(p => Math.round(Number(c.split.pct?.[p.id]) || 0)),
    });
  };
  const markDirty = React.useContext(ModalDirtyContext);
  const formDirty = empreinte({ period, label, mode, total, amounts, pct, mensuel, provision }) !== empreinte(depart);
  useEffect(() => { if (markDirty) markDirty(formDirty); }, [formDirty]); // eslint-disable-line

  const submit = (e) => {
    e.preventDefault();
    onSubmit({ id: initial?.id || uid(), ...construire({ period, label, mode, total, amounts, pct, mensuel, provision }) });
  };

  return (
    <form noValidate className="charge-form" onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <label className="label">Libellé</label>
        <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. Loyer, Internet…" />
      </div>

      <div>
        <label className="label">Fréquence</label>
        <div className="seg">
          <button type="button" className={`seg-btn${!annual ? ' on' : ''}`} onClick={() => setPeriod('monthly')}>Mensuelle</button>
          <button type="button" className={`seg-btn${annual ? ' on' : ''}`} onClick={() => setPeriod('annual')}>Annuelle</button>
        </div>
      </div>

      <div>
        <label className="label">Répartition<AideChamp>{people.map((p, i) => (
          <span key={p.id}>{i > 0 ? ' · ' : 'Part : '}<strong style={{ color: personTextAt(i) }}>{p.label}</strong> {eur(chargeShareOf(tempCharge, p.id, nets, people.length))}</span>
        ))}</AideChamp></label>
        <div className="seg">
          {['percent', 'prorata', 'perso'].map(m => (
            <button type="button" key={m} className={`seg-btn${mode === m ? ' on' : ''}`} onClick={() => setMode(m)}>{SPLIT_LABELS[m]}</button>
          ))}
        </div>
      </div>

      {mode === 'perso' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {people.map((p, i) => (
            <div key={p.id}>
              <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: personColorAt(i), display: 'inline-block' }}></span>{p.label}
              </label>
              <AmountInput className="input" value={amounts[p.id]} onChange={(v) => setAmounts(a => ({ ...a, [p.id]: v }))} placeholder="0.00" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div>
            <label className="label">{annual ? 'Total annuel (€)' : 'Total mensuel (€)'}<AideChamp>{(annual || mode === 'prorata') && <>
              {annual && <>Réparti sur 12 mois : ≈ {eur((Number(total) || 0) / 12)} / mois.</>}
              {annual && mode === 'prorata' && ' '}
              {mode === 'prorata' && 'Réparti au prorata des salaires nets.'}
            </>}</AideChamp></label>
            <AmountInput className="input" value={total} onChange={setTotal} placeholder="0.00" />
          </div>
          {mode === 'percent' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {people.map((p, i) => (
                <div key={p.id}>
                  <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: personColorAt(i), display: 'inline-block' }}></span>{p.label} (%)
                  </label>
                  <input type="number" inputMode="numeric" min="0" max="100" className="input" value={pct[p.id]} onChange={(e) => setPctFor(p.id, e.target.value)} />
                </div>
              ))}
            </div>
          )}
        </>
      )}


      {/* Le gabarit commun des interrupteurs de fenêtre (26/11/2026, planche « Paramètres complets ») : nom 14, aide 12, sur la marge. */}
      <div className="settings-groupe">
        <ModuleToggleRow label={annual ? 'Provision mensuelle (Livret A)' : 'Virement mensuel (compte joint)'}
          enabled={annual ? provision : mensuel} onChange={(v) => annual ? setProvision(v) : setMensuel(v)} />
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-accent btn-lg">{isEdit ? 'Enregistrer' : 'Ajouter'}</button>
        {isEdit && onDelete && (
          <button type="button" className="btn-delete-line" onClick={onDelete}>
            <Icon name="trash" size={14} /> Supprimer
          </button>
        )}
      </div>
    </form>
  );
}

// ============================================================
//  Modale Charges
// ============================================================
// Fenêtre « Scénario » : le nom et la suppression. La référence se choisit à l'ÉTOILE de la liste « Réglages » (01/01/2027, idée de
// l'utilisateur) ; l'interrupteur « Scénario de référence » et son refus (« il en faut toujours un ») sont retirés. `copieDe` = création : le nouveau scénario reprend les charges et les revenus du scénario affiché.
function ScenarioForm({ copieDe, showToast, nom, peutSupprimer, onClose, onSubmit, onDelete }) {
  const [valeur, setValeur] = useState(nom || '');
  return (
    <Modal title={copieDe ? 'Nouveau scénario' : 'Scénario'} icon="receipt" subtitle={copieDe ? `Copie de ${copieDe}` : 'Charges'} onClose={onClose} dirty={valeur !== (nom || '')}>
      <form noValidate onSubmit={(e) => {
        e.preventDefault();
        if (copieDe && !valeur.trim()) { refuser(showToast, REFUS.nomObligatoire); return; }
        onSubmit(valeur.trim() || 'Sans nom');
      }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label className="label">Nom du scénario</label>
          <input type="text" className="input" value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder="ex: Paris, Rennes…" />
        </div>
        {/* La corbeille à droite d'« Enregistrer », comme une charge ou un actif physique (26/11/2026, décision de
            l'utilisateur) : l'encadré rouge « Supprimer ce scénario » est retiré. Sa phrase (« Ses charges et ses revenus seront
            supprimés ») vit dans la confirmation. */}
        <div className="form-actions">
          <button type="submit" className="btn btn-accent btn-lg">{copieDe ? 'Créer' : 'Enregistrer'}</button>
          {peutSupprimer && (
            <button type="button" className="btn-delete-line" onClick={onDelete}><Icon name="trash" size={14} /> Supprimer</button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// Fenêtre « Revenu et tampon » d'une personne, pour le scénario affiché.
function RevenuForm({ personne, scenario, valeur, tampon, onClose, onSubmit }) {
  const [v, setV] = useState(valeur);
  const [t, setT] = useState(tampon);
  return (
    <Modal title="Revenu et tampon" icon="receipt" subtitle={`${scenario} · ${personne}`} onClose={onClose} dirty={String(v ?? '') !== String(valeur ?? '') || String(t ?? '') !== String(tampon ?? '')}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(v, t); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label className="label">Revenu net mensuel</label>
          <div className="unite-eur"><AmountInput className="input" value={v} onChange={setV} placeholder="0.00" /></div>
        </div>
        <div>
          <label className="label">Tampon minimum<AideChamp>Ce que tu veux garder sur ton compte courant chaque mois, une fois toutes tes charges payées. Le reste va sur le PEA. Laissé vide : {TAMPON_DEFAUT} €.</AideChamp></label>
          <div className="unite-eur"><AmountInput className="input" value={t} onChange={setT} placeholder={fmt(TAMPON_DEFAUT)} /></div>
        </div>
        <button type="submit" className="btn btn-accent btn-lg">Enregistrer</button>
      </form>
    </Modal>
  );
}

// L'étoile qui suit le nom du scénario de référence (onglets, « Comparer »). L'espace insécable la garde collée au nom.
const EtoileReference = () => <>{'\u00a0'}<span className="ch-etoile" role="img" aria-label="scénario de référence"><Icon name="etoilePleine" size={12} /></span></>;

// Le scénario affiché : des onglets, au style des étapes de « Calculer un versement » (31/12/2026, choix de l'utilisateur, qui en
// aura 2 ou 3). Les noms sont les siens, donc de longueur libre : quand ils ne tiennent pas, la ligne glisse sur le côté, un
// fondu dit de quel côté il en reste, et l'onglet choisi est amené au milieu.
// ⚠️ `scrollTo` sur la ligne, jamais `scrollIntoView` : il ferait aussi défiler la fenêtre.
function OngletsScenarios({ scenarios, baseId, actifId, onChoisir }) {
  const ligne = useRef(null);
  const noms = scenarios.map(s => s.name).join('|');
  const marquer = () => {
    const el = ligne.current;
    if (!el) return;
    el.classList.toggle('reste-g', el.scrollLeft > 1);
    el.classList.toggle('reste-d', el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };
  useLayoutEffect(() => {
    const caler = () => {
      const el = ligne.current;
      const actif = el && el.querySelector('.cp-seg-item--actif');
      if (!actif) return;
      const e = el.getBoundingClientRect(), a = actif.getBoundingClientRect();
      el.scrollLeft += (a.left + a.width / 2) - (e.left + e.width / 2);
      marquer();
    };
    caler();
    window.addEventListener('resize', caler);
    let vivant = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (vivant) caler(); });
    return () => { vivant = false; window.removeEventListener('resize', caler); };
  }, [noms, baseId, actifId]);
  return (
    <div className="cp-seg ch-scenarios" role="group" aria-label="Scénario affiché" ref={ligne} onScroll={marquer}>
      {scenarios.map(s => (
        <button key={s.id} type="button" className={`cp-seg-item${s.id === actifId ? ' cp-seg-item--actif' : ''}`} aria-pressed={s.id === actifId}
          onClick={() => onChoisir(s.id)}>{s.name || '(sans nom)'}{s.id === baseId && <EtoileReference />}</button>
      ))}
    </div>
  );
}

// « Compte joint », « Cpt joint » sur les petits téléphones (≤ 380 px, au CSS).
const compteEnCourt = (nom) => <><span className="ch-long">Compte {nom}</span><span className="ch-court">Cpt {nom}</span></>;

// L'écart d'un scénario à la référence, en %. `null` = identique, on n'affiche rien (choix de l'utilisateur, 31/12/2026).
// `sens` : 1 si une hausse est une bonne nouvelle (revenu, reste, PEA), -1 si c'est une dépense (charges, compte joint, livret),
// 0 si ni l'un ni l'autre (tampon, et compte courant qui le contient) : l'écart reste gris. `bruit` : en dessous, l'écart ne dit rien. Le PEA
// est arrondi aux 5 € inférieurs, donc deux tampons réglés pareil diffèrent de 0 à 5 € sans que rien n'ait changé.
// ⚠️ Divisé par la VALEUR ABSOLUE de la référence : un reste qui passe de -100 à 100 est une hausse, pas « -200 % » en rouge.
function ecartScenario(val, ref, sens, bruit = 0) {
  const d = r2((val || 0) - (ref || 0));
  if (!d || Math.abs(d) < bruit) return null;
  if (!ref) return { pct: null, ton: 'neu' };
  const pct = d / Math.abs(ref) * 100;
  if (Math.abs(pct) < 0.05) return null;
  return { pct, ton: !sens ? 'neu' : (d > 0) === (sens > 0) ? 'up' : 'down' };
}

// La comparaison des scénarios, dans sa propre fenêtre (« ⋯ › Comparer les scénarios ») : un tableau par personne, les scénarios en
// COLONNES et les rubriques en lignes (31/12/2026, idée de l'utilisateur ; avant, les scénarios en lignes, puis un face à face).
// Les colonnes suivent l'ordre rangé dans « Réglages » ; la référence garde sa place, sa colonne est teintée.
// Deux parties (31/12/2026) : revenu − charges = reste, puis « Répartition », rangée PAR COMPTE, qui refait exactement le revenu.
// ⚠️ Ne ranger aucun compte sous « Charges » ou « Reste » : l'utilisateur les additionnait, et ça ne tombait pas juste (charges payées
// depuis le compte courant, arrondi du livret). `dans` = une part du compte courant, en retrait.
// Les montants sont exacts tant qu'ils tiennent. On MESURE la place, on ne se fie pas à la largeur de l'écran : s'il en manque,
// tout s'arrondit (`cmp-rond`), puis les tableaux s'empilent (`cmp-pile`), puis la colonne des libellés se resserre (`cmp-serre`) ; au-delà, le tableau défile sur le côté.
function ComparaisonScenarios({ scenarios, baseScenario, people }) {
  const racine = useRef(null);
  useLayoutEffect(() => {
    const el = racine.current;
    if (!el) return undefined;
    const serre = (air) => [...el.querySelectorAll('.cmp-val')].some(v => v.getBoundingClientRect().width + air > v.parentNode.getBoundingClientRect().width);
    const caler = () => {
      el.classList.remove('cmp-pile', 'cmp-rond', 'cmp-serre');
      if (serre(9)) {
        el.classList.add('cmp-rond');
        // Côte à côte et trop étroit même arrondi : les tableaux passent l'un sous l'autre, et on remesure depuis les montants exacts.
        if (serre(14)) {
          el.classList.add('cmp-pile');
          el.classList.remove('cmp-rond');
          if (serre(9)) el.classList.add('cmp-rond');
        }
      }
      if (serre(7)) el.classList.add('cmp-serre');
    };
    caler();
    window.addEventListener('resize', caler);
    let vivant = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (vivant) caler(); });
    return () => { vivant = false; window.removeEventListener('resize', caler); };
  }, [scenarios, baseScenario, people]);

  const colonnes = scenarios.map(s => {
    const sum = scenarioSummary(s, people);
    return {
      s, ref: s.id === baseScenario.id,
      de: Object.fromEntries(people.map(p => [p.id, {
        net: sum.nets[p.id], charges: sum.aPayer[p.id], reste: sum.restant[p.id],
        ...syntheseDe(sum, p.id, tamponMinDe(s.incomes?.[p.id])),
      }])),
    };
  });
  const base = colonnes.find(c => c.ref) || colonnes[0];
  // Les deux écritures sont rendues, le CSS montre la bonne selon la place mesurée.
  const deux = (exact, rond) => <><span className="cmpd-exact">{exact}</span><span className="cmpd-round">{rond}</span></>;
  const ecart = (e) => e && <span className={`cmp-delta ${e.ton}`}>{e.pct == null ? '—' : deux(fmtPct(e.pct), fmtPct(e.pct, { dec: 0 }))}</span>;
  const lignes = [
    { cle: 'net', label: 'Revenu net', sens: 1 },
    { cle: 'charges', label: 'Charges', sens: -1 },
    { cle: 'reste', label: 'Reste', sens: 1 },
    { cle: 'titre', titre: 'Répartition' },
    { cle: 'compteJoint', label: 'Compte joint', court: 'Cpt joint', sens: -1, point: 'charge-vir-dot' },
    { cle: 'livret', label: 'Livret A', sens: -1, point: 'charge-prov-dot' },
    { cle: 'pea', label: 'PEA', sens: 1 },
    { cle: 'courant', label: 'Compte courant', court: 'Cpt courant', sens: 0, bruit: 5 },
    { cle: 'directes', label: 'dont charges', sens: -1, dans: true },
    { cle: 'tampon', label: 'dont tampon', sens: 0, bruit: 5, dans: true },
  ];
  const ecartDe = (c, p, l) => c.ref ? null : ecartScenario(c.de[p.id][l.cle], base.de[p.id][l.cle], l.sens, l.bruit);
  // Une ligne sans aucun écart se resserre (`cmp-plat`) ; côte à côte, elle garde la hauteur de sa voisine qui en a un (`cmp-face`).
  const sansEcart = (p, l) => !colonnes.some(c => ecartDe(c, p, l));
  const classeLigne = (p, l) => [l.dans && 'cmp-dans', sansEcart(p, l) && 'cmp-plat', sansEcart(p, l) && !people.every(q => sansEcart(q, l)) && 'cmp-face'].filter(Boolean).join(' ');

  return (
    <div className={`cmp-tous${scenarios.length <= 3 ? ' cmp-tous--duo' : ''}`} style={{ '--n': scenarios.length }} ref={racine}>
      {people.map((p, i) => (
        <div key={p.id} className="cmp-scroll">
          <table className="cmp-tab">
            <thead>
              <tr>
                <th scope="col"><span className="cmp-pers"><span className="ch-av ch-av--petit" style={{ background: personLightAt(i), color: personTextAt(i) }}>{initials(p.label)}</span><span>{p.label}</span></span></th>
                {colonnes.map(c => <th key={c.s.id} scope="col" className={c.ref ? 'cmp-ref' : ''}>{c.s.name || '(sans nom)'}{c.ref && <EtoileReference />}</th>)}
              </tr>
            </thead>
            <tbody>
              {lignes.map(l => l.titre ? (
                <tr key={l.cle} className="cmp-titre">
                  <th scope="rowgroup">{l.titre}</th>
                  {colonnes.map(c => <td key={c.s.id} className={c.ref ? 'cmp-ref' : ''} />)}
                </tr>
              ) : (
                <tr key={l.cle} className={classeLigne(p, l)}>
                  <th scope="row" aria-label={l.label}>
                    {l.court ? <><span className="cmp-long">{l.label}</span><span className="cmp-court">{l.court}</span></> : l.label}
                    {l.point && <span className={l.point} />}
                  </th>
                  {colonnes.map(c => {
                    const n = c.de[p.id][l.cle];
                    return (
                      <td key={c.s.id} className={c.ref ? 'num cmp-ref' : 'num'}>
                        <span className="cmp-val">{deux(fmt(n), fmtNoDec(n))} <span className="cur">€</span></span>
                        {ecart(ecartDe(c, p, l))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function ChargesModal({ ctx, onClose }) {
  const [data, setData] = useState(() => {
    const j = ctx.joint || {};
    const scenarios = (Array.isArray(j.scenarios) && j.scenarios.length) ? j.scenarios : [emptyScenario()];
    return {
      people: (Array.isArray(j.people) && j.people.length === 2) ? j.people : DEFAULT_PEOPLE(),
      scenarios,
      baselineScenarioId: (j.baselineScenarioId && scenarios.some(s => s.id === j.baselineScenarioId)) ? j.baselineScenarioId : scenarios[0].id,
    };
  });

  // Écriture Firestore debouncée. On saute le 1er run (lecture initiale,
  // aucune modif) ; toute édition ultérieure est persistée.
  const skipFirstWrite = useRef(true);
  useEffect(() => {
    if (skipFirstWrite.current) { skipFirstWrite.current = false; return; }
    const t = setTimeout(() => {
      // 🔴 COERCITION « vide → 0 » AVANT d'écrire, et c'est le SEUL endroit
      // possible : ce chemin n'a pas de submit (effet debouncé à 700 ms), et
      // `AmountInput` propage désormais '' sur un champ vidé (10/08/2026).
      // Sans ça, la chaîne '' partirait dans le document PARTAGÉ, où tous les
      // calculs « au prorata des salaires nets » la liraient comme un montant.
      // ⚠️ Ne PAS remonter cette coercition dans `setIncomes` : ce setter nourrit
      // aussi l'affichage, et le champ se remplirait d'un 0 au blur.
      const scenarios = (data.scenarios || []).map(sc => ({ ...sc, incomes: revenusAEcrire(sc.incomes) }));
      ctx.updateJoint({
        people: data.people,
        scenarios,
        baselineScenarioId: data.baselineScenarioId,
      });
    }, 700);
    return () => clearTimeout(t);
  }, [data]);

  const people = data.people;
  // v617 — On ouvre sur le scénario de RÉFÉRENCE (celui à l'étoile), pas sur le
  // premier du tableau : la référence est le scénario canonique, c'est celui
  // qu'on veut voir en arrivant. Sans ça, le module s'ouvrait sur scenarios[0]
  // par simple effet de bord de l'ordre de stockage (cas réel : ouverture sur
  // « Rennes » alors que la référence était « Paris »).
  // Sûr : baselineScenarioId est validé à l'initialisation de `data` ci-dessus
  // (repli sur scenarios[0].id si l'id stocké ne correspond à aucun scénario).
  const [activeId, setActiveId] = useState(data.baselineScenarioId);
  const active = data.scenarios.find(s => s.id === activeId) || data.scenarios[0];

  // ---- Mutateurs ----
  const patchScenario = (id, patch) =>
    setData(d => ({ ...d, scenarios: d.scenarios.map(s => s.id === id ? { ...s, ...patch } : s) }));
  const patchActive = (patch) => patchScenario(active.id, patch);

  const setCharges = (fn) => patchActive({ charges: fn(active.charges) });
  const updateChargeField = (chId, patch) =>
    setCharges(cs => cs.map(c => c.id === chId ? { ...c, ...patch } : c));
  const removeCharge = (chId) => setCharges(cs => cs.filter(c => c.id !== chId));
  const onChargeDrop = (drop) => patchActive({ charges: performDrop(active.charges, drop.source, drop) });
  const submitCharge = (charge) => {
    setCharges(cs => cs.some(c => c.id === charge.id) ? cs.map(c => c.id === charge.id ? charge : c) : [...cs, charge]);
    allumerLigne(`ch-${charge.id}`); // allumage, 23/11/2026
    setEditingCharge(null);
  };

  const netsActive = {};
  people.forEach(p => { netsActive[p.id] = Number(active.incomes?.[p.id]?.net) || 0; });

  const changeMode = (chId, mode) => setCharges(cs => cs.map(c => {
    if (c.id !== chId) return c;
    if (mode === 'perso') {
      const amounts = {};
      people.forEach(p => { amounts[p.id] = r2(chargeShareOf(c, p.id, netsActive, people.length)); });
      return { ...c, split: { mode: 'perso', amounts } };
    }
    return { ...c, split: { mode }, total: chargeTotalOf(c) };
  }));
  const setCustomAmount = (chId, personId, val) => setCharges(cs => cs.map(c =>
    c.id === chId
      ? { ...c, split: { mode: 'perso', amounts: { ...(c.split?.amounts || {}), [personId]: val } } }
      : c));

  // ⚠️ AUCUNE coercition ici, et c'est VOULU : ce setter alimente aussi
  // l'AFFICHAGE du champ. Y forcer « vide → 0 » remettait « 0 » dans la case dès
  // le blur (l'effet de resynchronisation d'`AmountInput` relit `value`), donc
  // ramenait exactement le défaut qu'on corrige. La coercition se fait à
  // l'ÉCRITURE, dans l'effet debouncé ci-dessous.
  const setIncomes = (personId, patch) =>
    patchActive({ incomes: { ...active.incomes, [personId]: { ...(active.incomes?.[personId] || {}), ...patch } } });
  const setPersonLabel = (personId, label) =>
    setData(d => ({ ...d, people: d.people.map(p => p.id === personId ? { ...p, label } : p) }));

  // Un nouveau scénario copie celui qui est affiché, puis devient l'affiché.
  const addScenario = (name) => {
    const id = uid();
    const copy = {
      id,
      name,
      incomes: JSON.parse(JSON.stringify(active.incomes || {})),
      charges: (active.charges || []).map(c => ({ ...c, id: uid(), split: JSON.parse(JSON.stringify(c.split || { mode: 'half' })) })),
    };
    setData(d => ({ ...d, scenarios: [...d.scenarios, copy] }));
    setActiveId(id);
    allumerLigne(`sc-reg-${id}`);
  };
  // L'ordre des scénarios est celui des onglets et de « Comparer ». La référence suit son scénario : elle est tenue par son id.
  const deplacerScenario = (drop) => setData(d => ({ ...d, scenarios: performDrop(d.scenarios, drop.source, drop) }));
  // `true` si le scénario est supprimé. Le scénario affiché ne change que si c'est lui qu'on supprime.
  const deleteScenario = (sc) => {
    if (data.scenarios.length <= 1) return false;
    // La phrase de l'ancien encadré rouge passe dans la confirmation (26/11/2026) : la fenêtre n'a plus que la corbeille.
    if (!confirm(`Supprimer le scénario "${sc.name}" ?\n\nSes charges et ses revenus seront supprimés.`)) return false;
    const restants = data.scenarios.filter(s => s.id !== sc.id);
    const reference = data.baselineScenarioId === sc.id ? restants[0].id : data.baselineScenarioId;
    setData(d => ({ ...d, scenarios: d.scenarios.filter(s => s.id !== sc.id), baselineScenarioId: reference }));
    if (active.id === sc.id) setActiveId(reference);
    return true;
  };

  const baseScenario = data.scenarios.find(s => s.id === data.baselineScenarioId) || data.scenarios[0];
  const sum = scenarioSummary(active, people);

  // Champ montant (réutilise le composant stable défini au niveau module)
  const Num = ChargesAmount;

  // null = fermé, 'new' = création, objet charge = édition
  const [editingCharge, setEditingCharge] = useState(null);
  const [fenetre, setFenetre] = useState(null); // les fenêtres du « ⋯ » : 'comparer' ou 'reglages'
  const [editingScenario, setEditingScenario] = useState(null); // fenêtre « Scénario » : 'new' ou l'id du scénario
  const [editingRevenu, setEditingRevenu] = useState(null); // id de la personne dont on modifie le revenu et le tampon
  const showToastCharges = ctx.showToast;

  return (
    <Modal liste title="Répartition des charges" icon="receipt" subtitle="Compte partagé" size="xl" onClose={onClose}
      actions={
        <Dropdown trigger={<button type="button" className="btn-icon modal-x" aria-label="Actions">⋯</button>}>
          {data.scenarios.length > 1 && (
            <button type="button" className="dropdown-item" onClick={() => setFenetre('comparer')}>
              <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="arrowLeftRight" size={14} /></span>
              Comparer les scénarios
            </button>
          )}
          <button type="button" className="dropdown-item" onClick={() => setFenetre('reglages')}>
            <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="settings" size={14} /></span>
            Réglages
          </button>
        </Dropdown>
      }>
      {/* LE HAUT DE LA FENÊTRE (31/12/2026, maquette choisie par l'utilisateur) : les onglets des scénarios seuls sur leur ligne, et
          le « ⋯ » de l'en-tête pour le reste. Avant : onglets, « + », « Comparer » et « ⋯ » ensemble, trop serrés au téléphone ; la
          liste déroulante de la v1406 n'a pas plu. Un seul scénario : rien à choisir, pas de ligne. */}
      {data.scenarios.length > 1 && (
        <div className="charges-tabbar">
          <OngletsScenarios scenarios={data.scenarios} baseId={baseScenario.id} actifId={active.id} onChoisir={setActiveId} />
        </div>
      )}

      {/* SYNTHÈSE EN TÊTE (31/12/2026, choix de l'utilisateur sur maquette) : un bloc par personne — son revenu en gris,
          le crayon qui le modifie, puis les quatre COMPTES du mois, qui font le revenu ; le compte courant montre ses deux parts. Elle remplace la section « Revenus nets »,
          les lignes de la synthèse et la légende des points (chaque point est posé sur sa case). « Il reste » n'y est plus :
          c'était le PEA + le tampon, à l'arrondi du livret près ; la vue « Comparer » le donne toujours. */}
      <h3 className="settings-group-title">Synthèse<AideChamp>Où va ton revenu chaque mois, compte par compte. Le Livret A met de côté les charges annuelles, arrondi aux 5 € supérieurs. Le compte courant garde les charges qu'il paie et le tampon. Le PEA reçoit le reste, arrondi aux 5 € inférieurs.</AideChamp></h3>
      {people.map((p, i) => {
        const tamponMin = tamponMinDe(active.incomes?.[p.id]);
        const { compteJoint, livret, pea, directes, tampon, courant } = syntheseDe(sum, p.id, tamponMin);
        return (
          <div key={p.id} className="ch-carte ch-pers">
            <div className="ch-carte-tete" data-locate={`rev-${p.id}`}>
              <span className="ch-av" style={{ background: personLightAt(i), color: personTextAt(i) }}>{initials(p.label)}</span>
              <span className="ch-nom">
                <b>{p.label}</b>
                <small>Revenu {eurCourt(sum.nets[p.id])}</small>
              </span>
              <button className="tx-edit" onClick={() => setEditingRevenu(p.id)} title="Modifier le revenu et le tampon" aria-label={`Modifier le revenu et le tampon de ${p.label}`}><Icon name="pencil" size={13} /></button>
            </div>
            {/* LA BARRE (01/01/2027, maquette validée par l'utilisateur) : le revenu d'un bout à l'autre, un morceau par compte ; elle
                remplace les cases grises. Les points de la légende sont ceux des charges (indigo, ambre). Un compte courant négatif
                (il manque de l'argent) n'a pas de morceau : la phrase du dessous le dit, en rouge. */}
            <div className="ch-barre" aria-hidden="true">
              {[['joint', compteJoint], ['livret', livret], ['pea', pea], ['courant', courant]].map(([cle, v]) => (
                v > 0 ? <span key={cle} className={`ch-barre-${cle}`} style={{ flexGrow: v }} /> : null))}
            </div>
            <div className="ch-comptes">
              <div><small><span className="charge-vir-dot" />{compteEnCourt('joint')}</small><b className="num">{eur(compteJoint)}</b></div>
              <div><small><span className="charge-prov-dot" />Livret A</small><b className="num">{eurCourt(livret)}</b></div>
              <div><small><span className="charge-pea-dot" />PEA</small><b className="num">{eurCourt(pea)}</b></div>
              <div><small><span className="charge-cc-dot" />{compteEnCourt('courant')}</small><b className="num">{eur(courant)}</b></div>
            </div>
            <p className="ch-dont num">{compteEnCourt('courant')}{'\u00a0'}: {eur(directes)} de charges, {tampon < 0
              ? <b className="ch-manque">il manque {eur(-tampon)}</b>
              : tampon < tamponMin
                ? <b className="ch-tampon-bas">{eur(tampon)} de tampon sur {eurCourt(tamponMin)}</b>
                : <>{eur(tampon)} de tampon</>}</p>
          </div>
        );
      })}

      {/* Charges — deux listes (mensuelles / annuelles), édition via sous-modale.
          On garde l'index d'origine dans active.charges pour le glisser-déposer. */}
      {(() => {
        const indexed = (active.charges || []).map((c, index) => ({ c, index }));
        const monthly = indexed.filter(x => x.c.period !== 'annual');
        const annual = indexed.filter(x => x.c.period === 'annual');
        const renderRow = ({ c, index }) => (
          <ChargeRow
            key={c.id}
            c={c}
            index={index}
            people={people}
            nets={netsActive}
            onEdit={() => setEditingCharge(c)}
            onRemove={() => { if (confirm(`Supprimer la charge « ${c.label || 'cette ligne'} » ?`)) removeCharge(c.id); }}
            onDrop={onChargeDrop}
          />
        );
        const emptyMsg = (txt) => <div className="ch-vide">{txt}</div>;
        return (
          <>
            <h3 className="settings-group-title">Charges mensuelles</h3>
            <div className="ch-liste">
              {monthly.length ? monthly.map(renderRow) : emptyMsg('Aucune charge mensuelle pour ce scénario.')}
            </div>
            <button className="btn-add ch-ajout" onClick={() => setEditingCharge('new')}>Ajouter une charge mensuelle</button>

            <h3 className="settings-group-title">Charges annuelles<AideChamp>Réparties sur 12 mois ; celles qui portent le point ambre sont mises de côté chaque mois sur le Livret A.</AideChamp></h3>
            <div className="ch-liste">
              {annual.length ? annual.map(renderRow) : emptyMsg('Aucune charge annuelle.')}
            </div>
            <button className="btn-add ch-ajout" onClick={() => setEditingCharge('new-annual')}>Ajouter une charge annuelle</button>
          </>
        );
      })()}

      {fenetre === 'comparer' && (
        <Modal liste title="Comparer les scénarios" icon="receipt" subtitle="Charges" size="xl" onClose={() => setFenetre(null)}>
          <ComparaisonScenarios scenarios={data.scenarios} baseScenario={baseScenario} people={people} />
        </Modal>
      )}

      {fenetre === 'reglages' && (
        <Modal liste title="Réglages" icon="settings" subtitle="Charges" onClose={() => setFenetre(null)}>
          <ListeReglages
            module="checking"
            elements={data.scenarios.map(s => {
              const n = (s.charges || []).length;
              const ref = s.id === baseScenario.id;
              return { id: s.id, nom: s.name || '(sans nom)', locate: `sc-reg-${s.id}`,
                sous: `${n} charge${n > 1 ? 's' : ''}${ref ? ' · scénario de référence' : ''}`,
                // Un seul scénario : rien à choisir, pas d'étoile. L'écriture suit l'effet debouncé de `data`.
                etoile: data.scenarios.length > 1 ? { active: ref, aide: ref ? 'Scénario de référence' : 'Prendre comme référence', choisir: () => setData(d => ({ ...d, baselineScenarioId: s.id })) } : null };
            })}
            onModifier={setEditingScenario}
            onDeplacer={deplacerScenario}
            libelleAjout="Nouveau scénario"
            onAjouter={() => setEditingScenario('new')}
          />
        </Modal>
      )}

      {editingScenario === 'new' && (
        <ScenarioForm
          copieDe={active.name || '(sans nom)'}
          showToast={showToastCharges}
          onClose={() => setEditingScenario(null)}
          onSubmit={(nom) => { addScenario(nom); setEditingScenario(null); }}
        />
      )}
      {editingScenario && editingScenario !== 'new' && (() => {
        const sc = data.scenarios.find(s => s.id === editingScenario);
        if (!sc) return null;
        return (
          <ScenarioForm
            nom={sc.name}
            peutSupprimer={data.scenarios.length > 1}
            onClose={() => setEditingScenario(null)}
            onSubmit={(nom) => {
              patchScenario(sc.id, { name: nom });
              allumerLigne(`sc-reg-${sc.id}`);
              setEditingScenario(null);
            }}
            onDelete={() => { if (deleteScenario(sc)) setEditingScenario(null); }}
          />
        );
      })()}

      {editingRevenu && (() => {
        const p = people.find(x => x.id === editingRevenu);
        if (!p) return null;
        return (
          <RevenuForm
            personne={p.label}
            scenario={active.name}
            valeur={active.incomes?.[p.id]?.net}
            tampon={tamponMinDe(active.incomes?.[p.id])}
            onClose={() => setEditingRevenu(null)}
            onSubmit={(v, t) => { setIncomes(p.id, { net: v, tampon: t }); allumerLigne(`rev-${p.id}`); setEditingRevenu(null); }}
          />
        );
      })()}

      {editingCharge !== null && (() => {
        const isNew = editingCharge === 'new' || editingCharge === 'new-annual';
        return (
        <Modal title={isNew ? 'Nouvelle charge' : 'Modifier la charge'} icon="receipt" subtitle="Charges" onClose={() => setEditingCharge(null)}>
          <ChargeForm
            initial={isNew ? null : editingCharge}
            defaultPeriod={editingCharge === 'new-annual' ? 'annual' : 'monthly'}
            people={people}
            nets={netsActive}
            onSubmit={submitCharge}
            onDelete={!isNew ? () => {
              if (!confirm(`Supprimer la charge « ${editingCharge.label || 'cette ligne'} » ?`)) return;
              removeCharge(editingCharge.id);
              setEditingCharge(null);
            } : undefined}
          />
        </Modal>
        );
      })()}
    </Modal>
  );
}
