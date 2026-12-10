// ============================================================
//  MODULE COMPTE COURANT
//  - CheckingModule = wrapper qui choisit entre vue consolidée et vue détail
//  - CheckingConsolidatedView = liste des comptes (style portfolios)
//  - CheckingView = vue détail d'un compte (la vue mensuelle classique)
// ============================================================

function CheckingModule({ ctx }) {
  const { profile, checkingAccounts, currentAccountId, setCurrentAccountId } = ctx;
  const multiEnabled = !!profile.modulesEnabled?.multiCheckingAccounts;
  const noAccounts = !checkingAccounts || checkingAccounts.length === 0;
  // Si le toggle multi est ON, ou s'il n'y a aucun compte, on affiche
  // toujours la vue consolidée (qui propose le bouton "+ Ajouter un compte").
  const showConsolidated = multiEnabled || noAccounts;
  const [forceDetail, setForceDetail] = useState(!showConsolidated);

  // Quand l'utilisateur clique sur un compte dans la consolidée, on bascule en détail
  const openAccount = (id) => {
    setCurrentAccountId(id);
    setForceDetail(true);
  };
  const backToConsolidated = () => setForceDetail(false);

  // Recalcule l'état si le toggle multi change, le nombre de comptes change,
  // ou la liste devient vide (forcer la consolidée pour pouvoir créer).
  useEffect(() => {
    if (!showConsolidated) setForceDetail(true);
    if (noAccounts) setForceDetail(false);
  }, [showConsolidated, noAccounts]);

  if (showConsolidated && !forceDetail) {
    return <CheckingConsolidatedView ctx={ctx} onOpenAccount={openAccount} />;
  }
  return <CheckingView ctx={ctx} onBack={showConsolidated ? backToConsolidated : null} />;
}

// ============================================================
//  Vue consolidée : liste de tous les comptes courants
// ============================================================
function CheckingConsolidatedView({ ctx, onOpenAccount }) {
  const { checkingAccounts, createCheckingAccount, showToast } = ctx;
  const [showCreate, setShowCreate] = useState(false);
  // Pas de `useNouvelle` sur la liste des comptes (plusieurs comptes courants) : le « + » de la barre est réservé aux opérations
  // (DEV v1299) : une liste n'en a pas. Création, réglages et suppression passent par « ⋯ › Réglages » de la carte de tête, comme
  // les actifs physiques (harmonisation du 26/11/2026) ; le crayon ouvre la MÊME fenêtre que la page du compte.
  const [reglages, setReglages] = useState(false);
  const [editId, setEditId] = useState(null);
  const enEdition = editId ? checkingAccounts.find(a => a.id === editId) : null;

  // Calcul des soldes par compte (mois de référence = plus récent ≤ aujourd'hui)
  const cur = currentMonthKey();
  const accountsWithBalance = checkingAccounts.map(acc => {
    // Le POINTÉ en grand, la projection dessous (23/11/2026, la règle de l'accueil : `soldesCompteCourant`).
    const s = soldesCompteCourant(acc, cur);
    return { ...acc, _balance: s.pointe, _balanceProjete: s.projete, _refKey: s.refKey };
  });
  // Tri décroissant par solde
  accountsWithBalance.sort((a, b) => b._balance - a._balance);

  const total = accountsWithBalance.reduce((s, a) => s + a._balance, 0);

  const handleCreate = async ({ name, initialBalance, initialBalanceMonth }) => {
    const id = await createCheckingAccount(name, { initialBalance, initialBalanceMonth });
    setShowCreate(false);
    // Créé depuis « Réglages », qui reste ouverte : sa ligne s'allume.
    if (id && reglages) allumerLigne(`cc-reg-${id}`);
    showToast(`Compte "${name}" créé`, 'success');
  };

  return (
    <div className="vue-rub">
      {/* HERO consolidé — même structure que le hero Épargne pour cohérence visuelle */}
      <div className="colle">
      <CarteDeTete
        module="checking" libelle="Solde pointé" montant={total}
        droite={<Dropdown trigger={<button className="btn-icon hero-kebab" aria-label="Actions">⋯</button>}>
              <button className="dropdown-item" onClick={() => setReglages(true)}>
                <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="settings" size={14} /></span>
                Réglages
              </button>
            </Dropdown>}
        pied={[{ label: 'Nombre de comptes', value: accountsWithBalance.length }]}
      />
      </div>

      {/* LIST */}
      <div className="section-block">
        <div className="section-header">
          <div className="section-title">
            <span className="section-icon checking"><Icon name="creditCard" size={14} /></span>
            Mes comptes courants
          </div>
          {/* Le nombre de comptes, comme « Actifs détenus » : le « + Nouveau » des v1298-v1299 est parti dans « ⋯ › Réglages »
              (harmonisation du 26/11/2026), au téléphone comme à l'ordinateur. */}
          <span className="section-aide">{accountsWithBalance.length}</span>
        </div>
        <div>
          {accountsWithBalance.map((acc, i) => {
            const color = MODULE_COLORS.checking; // teinte de la rubrique, comme la maquette C' (15/11/2026)
            const monthsCount = Object.keys(acc.months || {}).length;
            const hasMonth = !!acc._refKey;
            return (
              <button
                key={acc.id}
                className="portfolio-list-row"
                onClick={() => onOpenAccount(acc.id)}
                aria-label={`Ouvrir ${acc.name || 'compte sans nom'}`}
              >
                <div className="portfolio-list-icon portfolio-list-av" style={{ background: fondPastille(color), color: couleurIcone(color) }}>
                  {initiales(acc.name)}
                </div>
                <div className="portfolio-list-main">
                  <div className="portfolio-list-name">
                    {acc.name || <span style={{ color: COLORS.muted, fontStyle: 'italic' }}>(sans nom)</span>}
                  </div>
                  <div className="portfolio-list-sub">
                    {monthsCount} mois
                    {hasMonth ? ` · ${monthLabel(acc._refKey).toLowerCase()}` : ''}
                  </div>
                </div>
                <div className="portfolio-list-right">
                  <div className="num" style={{ fontSize: 14, fontWeight: 500 }}>
                    {fmt(acc._balance)}<span className="currency-muted"> €</span>
                  </div>
                  {hasMonth ? (
                    <div className="num" style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>
                      Projeté · {fmt(acc._balanceProjete)} €
                    </div>
                  ) : (
                    <div className="num" style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>Solde initial</div>
                  )}
                </div>
                <span className="portfolio-list-arrow" aria-hidden="true">›</span>
              </button>
            );
          })}
        </div>
      </div>

      {reglages && (
        <Modal liste title="Réglages" icon="settings" subtitle="Comptes courants" onClose={() => setReglages(false)}>
          <ListeReglages
            module="checking"
            elements={accountsWithBalance.map(acc => {
              const n = Object.keys(acc.months || {}).length;
              return { id: acc.id, nom: acc.name || '(sans nom)', locate: `cc-reg-${acc.id}`, sous: `${fmt(acc._balance)} € · ${n} mois` };
            })}
            onModifier={setEditId}
            libelleAjout="Nouveau compte courant"
            onAjouter={() => setShowCreate(true)}
          />
        </Modal>
      )}
      {enEdition && (
        <FenetreReglagesCompte
          ctx={ctx}
          compte={enEdition}
          onClose={() => setEditId(null)}
          onEnregistre={() => { setEditId(null); allumerLigne(`cc-reg-${enEdition.id}`); }}
          onSupprime={() => setEditId(null)}
        />
      )}
      {showCreate && (
        <Modal title="Nouveau compte courant" icon="creditCard" onClose={() => setShowCreate(false)}>
          <NewCheckingAccountForm
            showToast={showToast}
            onSubmit={handleCreate}
            existingNames={checkingAccounts.map(a => a.name)}
          />
        </Modal>
      )}
    </div>
  );
}

// Formulaire de création — pattern aligné sur SavingsForm
function NewCheckingAccountForm({ onSubmit, existingNames = [], showToast }) {
  const [name, setName] = useState('');
  const [initialBalance, setInitialBalance] = useState('');
  const [initialBalanceMonth, setInitialBalanceMonth] = useState(currentMonthKey());

  // Détection de modification pour la confirmation de fermeture du Modal.
  // 🔴 OBLIGATOIRE dès qu'un formulaire porte un contrôle à CLIC : le « mois de
  // référence » est un `MonthInputPicker`, donc un `<button>` — il n'émet ni
  // `input` ni `change`, et l'heuristique générique du Modal est aveugle.
  // Défaut déjà trouvé et corrigé en v535 sur la modale Réglages (dont le
  // commentaire le décrit), jamais généralisé ; relevé par l'utilisateur le
  // 07/08/2026 sur l'épargne.
  // ⚠️ `error` est EXCLU des dépendances : un refus de validation n'est pas une
  // modification de l'utilisateur, et l'y mettre marquerait « modifié » sur une
  // simple tentative d'enregistrement.
  // On ignore le 1er rendu pour ne pas marquer « modifié » à la simple ouverture.
  // 🔴 COMPARAISON EXACTE plutôt qu'un marquage à SENS UNIQUE (09/08/2026) :
  // formulaire de CRÉATION, donc l'état de départ est le formulaire vide. Taper
  // un nom puis l'effacer redevient « rien à perdre », et la confirmation de
  // fermeture ne se déclenche plus. *Le bouton, lui, garde sa garde propre —
  // nom vide ou doublon — il n'y a pas d'état « inchangé » à la création.*
  const markDirty = React.useContext(ModalDirtyContext);
  const creaDirty = (name || '').trim() !== ''
    || String(initialBalance || '').trim() !== ''
    || initialBalanceMonth !== currentMonthKey();
  useEffect(() => { if (markDirty) markDirty(creaDirty); }, [creaDirty]); // eslint-disable-line

  // Normalisation pour comparaison : trim + lowercase. Évite les noms
  // doublons à la casse / espaces près ("Boursorama" vs "boursorama  ").
  const normalize = (s) => (s || '').trim().toLowerCase();
  const takenNames = new Set((existingNames || []).map(normalize).filter(Boolean));

  const trimmed = name.trim();
  const isDuplicate = trimmed && takenNames.has(normalize(trimmed));

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        // Refus ANNONCÉS (10/08/2026, cf. `REFUS` dans utils.js). Ces deux messages
        // EXISTAIENT déjà ici, mais le bouton grisé les rendait INATTEIGNABLES : ses
        // prédicats étaient les mêmes que ceux-ci. Ils reprennent vie en toast.
        if (!trimmed) return refuser(showToast, REFUS.nomObligatoire);
        if (isDuplicate) return refuser(showToast, REFUS.nomDejaUtilise(trimmed));
        onSubmit({
          name: trimmed,
          initialBalance: parseFloat(initialBalance) || 0,
          initialBalanceMonth,
        });
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div>
        <label className="label">Nom du compte<AideChamp>Tu pourras configurer les récurrents et les réglages des tickets resto depuis le compte créé.</AideChamp></label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={`input${isDuplicate ? ' input-erreur' : ''}`}
          aria-invalid={isDuplicate ? 'true' : undefined}
          placeholder="ex: Boursorama, BNP, ING…"
          required
        />
        {/* Erreur de CHAMP (15/11/2026, décision de l'utilisateur) : le champ passe en ROUGE pendant la frappe, sans texte
            dessous (il décalait la fenêtre) ; l'explication vient en notification si l'on enregistre quand même. */}
      </div>
      <div className="field-grid">
        <div>
          <label className="label">Mois de référence</label>
          <MonthInputPicker value={initialBalanceMonth} onChange={setInitialBalanceMonth} />
        </div>
        <div>
          <label className="label">Solde initial</label>
          <div className="unite-eur"><AmountInput value={initialBalance} onChange={(n) => setInitialBalance(n)} className="input" placeholder="0.00" /></div>
        </div>
      </div>
      <button type="submit" className="btn btn-accent btn-lg">Créer</button>
    </form>
  );
}

function CheckingView({ ctx, onBack }) {
  // Multi-comptes : on travaille sur le compte courant sélectionné.
  // Alias `checking` / `updateCheckingData` pour préserver tout le code
  // interne (qui manipule un objet "checking" unique sans se soucier du multi).
  const { currentAccount, updateCheckingAccount, showToast,
          checkingAccounts, renameCheckingAccount, deleteCheckingAccount,
          profile } = ctx;
  // La ligne de titre de la coquille porte le retour et le nom du compte.
  // ⚠️ `onBack` n'existe QU'EN multi-comptes : sans lui il n'y a pas de sous-page,
  //  d'où le nom passé à `null`. Un hook ne s'appelle pas conditionnellement,
  //  c'est donc l'argument qui l'est (cf. `useEnteteSousPage`).
  useEnteteSousPage(ctx, onBack ? (currentAccount.name || '(sans nom)') : null, onBack);
  const checking = currentAccount;
  const updateCheckingData = updateCheckingAccount;
  // isMultiMode dépend UNIQUEMENT du toggle profil. Quand l'utilisateur
  // active le multi mais n'a encore qu'un seul compte, l'UI doit déjà
  // proposer le rename (hero card + section "Nom du compte" dans Réglages)
  // — sinon il ne peut pas nommer son compte tant qu'il n'en a pas créé
  // un autre, ce qui est contre-intuitif.
  const isMultiMode = !!profile.modulesEnabled?.multiCheckingAccounts;

  // ============================================================
  //  Mois courant — state LOCAL (pas persisté en Firestore)
  //  Stocké dans localStorage par compte courant. Permet d'ouvrir
  //  plusieurs fenêtres sur des mois différents (comparaison) sans
  //  qu'elles se synchronisent via onSnapshot. À la relance de l'app
  //  sur un appareil, on retrouve le dernier mois affiché sur cet
  //  appareil-là.
  // ============================================================
  const monthStorageKey = `patrimoine.currentMonth.${checking.id}`;
  const readStoredMonth = () => {
    try {
      const stored = localStorage.getItem(monthStorageKey);
      if (stored) return stored;
    } catch (e) { /* localStorage indisponible : on ignore */ }
    // v519 : plus de repli sur checking.currentMonth (champ Firestore
    // fossile, plus jamais mis à jour depuis que le mois courant est
    // purement local — il figeait les nouvelles installations sur un
    // vieux mois). Appareil neuf → mois calendaire actuel ; s'il
    // n'existe pas encore, curKey retombe sur le dernier mois créé.
    return currentMonthKey();
  };
  const [currentMonthLocal, setCurrentMonthState] = useState(readStoredMonth);
  // Re-synchroniser quand on change de compte (multi-comptes)
  useEffect(() => {
    setCurrentMonthState(readStoredMonth());
    // eslint-disable-next-line
  }, [checking.id]);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(parseMonth(currentMonthLocal).year);
  // Détail dépliable de la projection (v517) — éphémère, replié au
  // changement de mois.
  const [projOpen, setProjOpen] = useState(false);
  useEffect(() => { setProjOpen(false); }, [currentMonthLocal]);
  const [showRecurring, setShowRecurring] = useState(false);
  const [showReglages, setShowReglages] = useState(false);
  const [showCharges, setShowCharges] = useState(false);
  const [showTrManage, setShowTrManage] = useState(false); // v574 : popup de gestion des TR (remplace la liste toujours affichée)
  // (La garde « modifications non enregistrées » des Réglages vit dans `FenetreReglagesCompte` depuis le 26/11/2026.)
  // Signal d'ouverture de la modale OperationForm depuis le kebab.
  // Incrémenté à chaque clic ; OpsSection écoute le changement via
  // useEffect et ouvre sa modale interne. Évite de remonter showForm+editing.
  // (v574 : l'ancien `trCreateSignal` pour TrSection était du code mort —
  //  jamais incrémenté — supprimé ; les TR se gèrent via la popup.)
  const [opCreateSignal, setOpCreateSignal] = useState(0);
  // Le mois affiché est-il figé ? Lu par l'intention « nouvelle » (plus bas), dont l'écouteur est posé avant que `frozen`
  // existe (retour anticipé tant que les mois ne sont pas chargés).
  const moisFigeRef = useRef(false);

  const sortedKeys = useMemo(() => Object.keys(checking.months).sort(), [checking.months]);
  const hasMonths = sortedKeys.length > 0;

  // Auto-création du mois courant si vide
  useEffect(() => {
    if (!hasMonths) {
      const k = currentMonthKey();
      const newChecking = {
        ...checking,
        months: { ...checking.months, [k]: createMonthData(checking, k, checkingDatesEnabled(profile)) },
        initialBalanceMonth: checking.initialBalanceMonth || k,
      };
      updateCheckingData(newChecking);
      setCurrentMonth(k);
    }
  }, []); // eslint-disable-line

  // ⚠️ v570 — CES DEUX useEffect DOIVENT RESTER AU-DESSUS du early-return
  // ci-dessous. Sinon, à l'ouverture d'un compte FRAÎCHEMENT créé (aucun
  // mois), le 1er rendu sort tôt (Spinner) en sautant ces hooks ; puis
  // l'auto-création du mois (effet ci-dessus) reprovoque un rendu qui, lui,
  // les exécute → nombre de hooks différent d'un rendu à l'autre → crash
  // React #310 (page blanche). Règle des hooks : aucun hook après un return.
  //
  // (Recherche) changement de mois « à chaud » si la vue est déjà montée.
  useEffect(() => {
    const onGoto = (e) => {
      const d = e.detail || {};
      if (d.accountId !== checking.id) return;
      if (checking.months && checking.months[d.monthKey]) setCurrentMonth(d.monthKey);
    };
    window.addEventListener('patrimoine:goto-month', onGoto);
    return () => window.removeEventListener('patrimoine:goto-month', onGoto);
  }, [checking]); // eslint-disable-line
  // (Recherche, phase 3) ouverture de la modale des opérations récurrentes.
  useEffect(() => {
    const apply = (p) => { if (p && p.accountId === checking.id) setShowRecurring(true); };
    apply(consumeOpen('recurring'));
    const onOpen = (e) => { if (e.detail && e.detail.type === 'recurring') apply(consumeOpen('recurring')); };
    window.addEventListener('patrimoine:open', onOpen);
    return () => window.removeEventListener('patrimoine:open', onOpen);
  }, [checking.id]); // eslint-disable-line
  // (Recherche) ouverture de la modale « Tickets resto payés » depuis un
  // résultat TR (v606). Jumeau de l'intention « recurring » ci-dessus.
  useEffect(() => {
    const apply = (p) => { if (p && p.accountId === checking.id) setShowTrManage(true); };
    apply(consumeOpen('tr'));
    const onOpen = (e) => { if (e.detail && e.detail.type === 'tr') apply(consumeOpen('tr')); };
    window.addEventListener('patrimoine:open', onOpen);
    return () => window.removeEventListener('patrimoine:open', onOpen);
  }, [checking.id]); // eslint-disable-line

  // Le « + » de la barre (DEV v1296) : la fenêtre « Nouvelle opération », comme le bouton de l'en-tête. Sur un mois figé, le même
  // refus que les autres gestes.
  useNouvelle(true, () => {
    if (moisFigeRef.current) { showToast('Mois figé — défige-le via le menu ⋯'); return; }
    setOpCreateSignal(n => n + 1);
  });

  // Squelette du compte courant (03/12/2026) : la page note le mois affiché, les tickets resto et le mois figé — de quoi
  // dessiner son squelette à la prochaine ouverture (`noterPageSquelette`, app.js). Jamais sur un profil provisoire.
  useEffect(() => {
    if (!hasMonths || ctx.profilProvisoire) return;
    const k = checking.months[currentMonthLocal] ? currentMonthLocal : sortedKeys[sortedKeys.length - 1];
    noterPageSquelette('checking', { mois: k, tickets: checking.settings.trEnabled !== false, fige: !!(checking.months[k] || {}).frozen });
  });

  if (!hasMonths) {
    return (<div className="loading" style={{ minHeight: 200 }}><Spinner /></div>);
  }

  const curKey = checking.months[currentMonthLocal] ? currentMonthLocal : sortedKeys[sortedKeys.length - 1];
  const m = checking.months[curKey];
  const stats = computeMonth(checking, curKey);
  // Le reste projeté du mois précédent diffère-t-il du pointé ? (opérations non pointées) — « (projeté) » et son « ? ».
  const resteEcart = r2(stats.carryProjected - stats.carry) !== 0;
  const idx = sortedKeys.indexOf(curKey);
  const trEnabled = checking.settings.trEnabled !== false;
  // Mois FIGÉ (v485, maquette Mockup-Mois-Fige-Interactif) : consultation
  // seule. L'état vit sur le mois (m.frozen), l'action dans le kebab, la
  // pédagogie dans un toast — pas de bandeau permanent.
  const frozen = !!m.frozen;
  moisFigeRef.current = frozen;

  // setCurrentMonth est purement LOCAL : state React + localStorage.
  // Plus aucune écriture en Firestore pour le mois courant.
  function setCurrentMonth(k) {
    setCurrentMonthState(k);
    try { localStorage.setItem(monthStorageKey, k); } catch (e) {}
  }
  const goPrev = () => idx > 0 && setCurrentMonth(sortedKeys[idx - 1]);
  const goNext = () => idx < sortedKeys.length - 1 && setCurrentMonth(sortedKeys[idx + 1]);

  // pickerOpen vaut false | 'hero' | 'title' : le popover calendrier n'est
  // rendu QUE dans la chip qui l'a ouvert. Deux popovers simultanés (dont
  // un caché par le CSS responsive) se fermeraient mutuellement via leurs
  // handlers de clic extérieur.
  // À l'OUVERTURE, l'année du calendrier se recale sur le mois affiché (22/10/2026) : elle n'était posée qu'au montage, donc
  // après un passage d'année aux chevrons, un saut par la recherche ou un changement de compte, le calendrier s'ouvrait sur
  // la mauvaise année, sans cellule en surbrillance (mesuré : décembre 2025 affiché, calendrier ouvert sur 2026).
  const togglePicker = (id) => {
    if (pickerOpen !== id) setPickerYear(parseMonth(curKey).year);
    setPickerOpen(o => (o === id ? false : id));
  };
  // « Aujourd'hui » : vers le mois en cours, ou le mois créé le plus proche (`moisCibleAujourdhui`, utils.js). Jamais
  // `createMonth` — un contrôle de navigation ne mute pas (§10) ; créer le mois en cours reste le geste de sa cellule.
  const allerAujourdhui = () => {
    const cible = moisCibleAujourdhui(checking.months, currentMonthKey());
    if (cible && cible !== curKey) setCurrentMonth(cible);
    setPickerOpen(false);
  };
  const monthPopover = (
    <MonthPicker
      year={pickerYear} setYear={setPickerYear}
      months={checking.months} currentMonth={curKey}
      onPick={(k) => { createMonth(k); setPickerOpen(false); }}
      onClose={() => setPickerOpen(false)}
      onToday={allerAujourdhui}
    />
  );
  const chipProps = {
    onPrev: goPrev, onNext: goNext,
    prevDisabled: idx <= 0, nextDisabled: idx >= sortedKeys.length - 1,
    pickerOpen, togglePicker, popover: monthPopover,
    locked: frozen, // cadenas 🔒 informatif sur la chip (hero + titre mobile)
  };
  // Chip mobile : injectée dans la ligne de titre (app.js) via portal.
  // Le slot existe toujours dans le DOM (masqué sur desktop par le CSS).
  const titleSlot = document.getElementById('mobileTitleSlot');

  // (Les deux useEffect « Recherche » ont été remontés AU-DESSUS du
  //  early-return — cf. commentaire v570 plus haut.)

  const createMonth = (k) => {
    if (checking.months[k]) { setCurrentMonth(k); return; }
    // Les récurrents à 0 € sont signalés DANS cette confirmation, pas dans un
    // toast après coup : elle arrive AVANT le fait, elle est impossible à
    // manquer, elle n'ajoute aucune UI, et son « Annuler » laisse la
    // possibilité d'aller corriger le récurrent d'abord. C'est la seule piste
    // qui rattrape un 0 déjà en base (cf. utils.js).
    const zéros = zeroAmountRecurrings(checking.settings.recurringOperations);
    const alerteZéros = zéros.length === 0 ? '' :
      `\n\n⚠️ ${zéros.length} récurrent${zéros.length > 1 ? 's sont' : ' est'} à ${eur(0)}`
      + ` (${zéros.map(r => (r.label || '').trim() || 'sans libellé').join(', ')})`
      + ` et ser${zéros.length > 1 ? 'ont pré-remplis tels quels' : 'a pré-rempli tel quel'}.`;
    if (!confirm(`Créer la feuille ${monthLabel(k)} ?\n\nLes entrées et sorties récurrentes seront pré-remplies.${alerteZéros}`)) return;
    const newChecking = {
      ...checking,
      months: { ...checking.months, [k]: createMonthData(checking, k, checkingDatesEnabled(profile)) },
    };
    updateTRRefundsForMonth(newChecking, k);
    updateCheckingData(newChecking);
    setCurrentMonth(k);
  };

  const updateMonth = (newMonth) => {
    // Mois figé : FILET DE SÉCURITÉ au point d'étranglement unique — toute
    // modification du contenu (opérations, TR, pointage, drag & drop…)
    // passe par ici et est bloquée tant que le mois n'est pas défigé.
    // (Le gel/dégel lui-même passe par freezeMonth/unfreezeMonth, qui
    // écrivent directement via updateCheckingData.)
    if (m.frozen) { showToast('Mois figé — défige-le via le menu ⋯'); return; }
    // Référence de comparaison : les mois TELS QU'ILS SONT EN BASE, avant la
    // cascade. Sert à déclarer les mois à écrire, plus bas.
    const monthsBefore = checking.months;
    const newChecking = { ...checking, months: { ...checking.months, [curKey]: newMonth } };
    // 1) Le mois courant peut avoir un TR auto qui pointe sur curKey-1
    //    (cas d'une ligne TR auto créée ad-hoc) : on recalcule à partir
    //    du mois précédent.
    let trSkipped = updateTRRefundsForMonth(newChecking, prevMonthKey(curKey)); // liste [{ month, reason }]
    // 2) Les mois suivants peuvent dépendre en chaîne du mois courant.
    //    On propage la cascade pour qu'une modif aujourd'hui se reflète
    //    sur tous les mois en aval (pas seulement curKey+1).
    trSkipped = trSkipped.concat(updateTRRefundsCascade(newChecking, curKey));
    // ⚠️ ÉCRITURE PARTIELLE — l'ensemble des mois à écrire n'est PAS déductible
    // du geste : pointer une ligne d'un mois passé n'en touche qu'un, ajouter un
    // TR sur le mois en cours en touche deux (le mois et le suivant), et les
    // garde-fous v617 ramènent ce dernier cas à un seul sur un mois révolu. Une
    // règle « le mois + le suivant » serait fausse dans les deux sens.
    // On le DÉDUIT donc de ce que la cascade a réellement changé : depuis la
    // réécriture immuable de `updateTRRefundsForMonth`, un mois ne change
    // d'identité que si un montant a bougé. Comparer les références suffit — et
    // c'est ce qui évite de sur-déclarer (la cascade VISITE des mois qu'elle
    // laisse identiques). Ne pas revenir à un compteur d'affectations.
    const touched = Object.keys(newChecking.months)
      .filter(k => newChecking.months[k] !== monthsBefore[k]);
    updateCheckingData(newChecking, touched);
    // Les garde-fous de compute.js ont pu refuser d'écrire dans des mois figés
    // ou dont le taux TR d'époque n'est pas connu (cf. §10). On le DIT : sinon
    // la carte TR du mois afficherait un nouveau « de ma poche » alors que la
    // ligne du mois suivant reste à l'ancienne valeur, sans que rien ne le
    // signale. Le texte (et le mois à corriger) vient de compute.js.
    if (trSkipped.length > 0) showToast(trSkipMessage(trSkipped));
  };

  // VERROU D'INTERFACE du mois figé — le niveau 2 du verrou v485, posé sur les
  // deux wrappers .frozen-month (corps + modale TR). SOURCE UNIQUE : le même
  // prédicat servait aux deux endroits, recopié à l'identique.
  //
  // 🔴 IL NE VISE QUE `.tx-check-hit` — RENVERSÉ le 15/08/2026, et ne pas le
  // remettre en liste blanche. Il interceptait TOUT clic sauf le chevron des
  // composites, ce qui a produit deux défauts signalés par l'utilisateur :
  //  - la bulle de note (`.op-note`, un InfoTip) était INATTEIGNABLE AU TAP.
  //    Elle s'ouvre au survol OU au clic ; le garde ne mange que le clic, donc
  //    elle marchait sur desktop et jamais sur iPhone, où il n'y a que le tap.
  //    Personne n'avait rouvert cette liste quand la note est arrivée : le
  //    garde est de la v485 (17/07/2026), la note de la v596 (23/07) ;
  //  - fermer cette bulle en tapant À CÔTÉ redéclenchait le toast, alors que
  //    le geste ne visait qu'à la refermer. ⚠️ Irrattrapable côté clic : la
  //    bulle ferme sur `mousedown`, React a committé son démontage AVANT que
  //    le `click` n'arrive — il n'y a plus rien à détecter à ce moment-là.
  //
  // Ce qu'on ne perd pas, RELEVÉ avant de renverser : `.tx-check-hit` est le
  // SEUL geste mutant qui subsiste ici (2 occurrences, SimpleTxRow et
  // CompositeTxRow — ni les composantes ni les lignes TR n'en ont). Tout le
  // reste est déjà neutralisé ailleurs : crayons et boutons d'ajout masqués
  // par le CSS .frozen-month, œil hidePointed non rendu, D&D coupé par noDrag
  // (v489), montants en readOnly. Et le FILET DE NIVEAU 1 (updateMonth, plus
  // haut) rattrape de toute façon toute écriture, avec le MÊME message.
  // ⚠️ `preventDefault` ne bloque AUCUN toggle natif — son ancien commentaire
  // l'affirmait, or il n'y a pas une seule case à cocher sous ces wrappers
  // (les deux du fichier vivent dans le kebab et dans OperationForm, hors
  // d'atteinte sur un mois figé). Il est gardé parce qu'il ne coûte rien.
  // ⚠️ Sur la modale TR le garde est donc INERTE aujourd'hui — on l'y laisse
  // pour le jour où un pointage y apparaîtrait ; c'est son wrapper qui compte,
  // pour le CSS.
  // Ce que ça coûte, assumé : un clic sur un libellé n'explique plus pourquoi
  // rien ne se passe. Restent le cadenas de la chip, les cases atténuées, et
  // le message dès qu'on tente de dé/pointer — le geste le plus naturel.
  const gardeMoisFige = frozen ? (e) => {
    if (!e.target.closest('.tx-check-hit')) return;
    e.preventDefault();
    e.stopPropagation();
    showToast('Mois figé — défige-le via le menu ⋯');
  } : undefined;

  // Gel / dégel du mois (v485). Confirmations en confirm() natif, comme
  // partout ailleurs dans l'app. Le drapeau frozen ne change aucun montant :
  // pas de cascade TR à recalculer.
  const freezeMonth = () => {
    const unpointed = (m.operations || []).filter(o => !o.pointed).length;
    if (unpointed > 0 && !confirm(
      `Figer ${monthLabel(curKey)} ?\n\n${unpointed} opération${unpointed > 1 ? 's ne sont pas pointées' : " n'est pas pointée"} dans ce mois. Un mois figé ne peut plus être modifié ni pointé sans être défigé.`
    )) return;
    // Écriture partielle : le gel ne touche que ce mois, et aucun montant ne
    // change → pas de cascade TR à propager (cf. le commentaire ci-dessus).
    updateCheckingData({ ...checking, months: { ...checking.months, [curKey]: { ...m, frozen: true } } }, [curKey]);
    showToast(`${monthLabel(curKey)} figé`);
  };
  const unfreezeMonth = () => {
    if (!confirm(`Défiger ${monthLabel(curKey)} ?\n\nLes modifications de ce mois se répercuteront sur les mois suivants ("Reste mois préc."). Pense à le re-figer après tes retouches.`)) return;
    // Défigeage → retour en « tout affiché » (v512, décision utilisateur) :
    // on repart d'une vue complète pour les retouches, le masquage se
    // réactive à la demande.
    updateCheckingData({ ...checking, months: { ...checking.months, [curKey]: { ...m, frozen: false, hidePointed: false } } }, [curKey]);
    showToast(`${monthLabel(curKey)} défigé`);
  };

  const deleteMonth = () => {
    // Un mois figé ne se supprime pas (l'item du kebab est désactivé —
    // ceci est la ceinture ET les bretelles).
    if (m.frozen) { showToast('Mois figé — défige-le avant de le supprimer'); return; }
    if (!confirm(`Supprimer ${monthLabel(curKey)} ?\n\nToutes les lignes (entrées, sorties, TR) seront effacées.`)) return;
    // ⚠️ RESTE SUR LE `.set()` COMPLET — par CHOIX, pas par impossibilité.
    // Une suppression partielle marche (`FieldValue.delete()` sur
    // `FieldPath('months', mKey)` retire bien la clé, vérifié sur Firestore le
    // 29/07/2026, même combinée à une écriture dans le même appel atomique).
    // Mais la suppression est RARE et le `.set()` sans merge est prouvé correct
    // depuis toujours : ça ne vaut pas d'exposer le chemin le plus destructeur
    // au code le plus neuf. Ne pas « harmoniser » avec updateMonth.
    const { [curKey]: removed, ...remaining } = checking.months;
    const newChecking = { ...checking, months: remaining };
    // Pas un simple retrait de clé : la cascade réécrit aussi le mois suivant.
    updateTRRefundsForMonth(newChecking, curKey);
    const newKeys = Object.keys(remaining).sort();
    const newCurrent = newKeys[Math.max(0, idx - 1)] || newKeys[0] || currentMonthKey();
    updateCheckingData(newChecking);
    setCurrentMonth(newCurrent);
    showToast(`${monthLabel(curKey)} supprimé`);
  };

  return (
    <div className="vue-rub">
      {/* Fil d'Ariane SUPPRIMÉ le 15/08/2026 — cf. `investments.js`. Le retour et
          le nom du compte vivent dans la ligne de titre, posés plus haut par
          `useEnteteSousPage`.
          ⚠️ Ici la droite de cette ligne porte la CHIP DE MOIS : c'est pourquoi
          aucun libellé de rubrique n'y est affiché, sur ce module comme sur les
          autres. Mesuré le 15/08/2026 sur 390 px : la ligne fait 358 px, le titre
          en prend 152 et la chip 169 — il restait 29 px pour un libellé qui en
          demande 122. Il ne rentre pas, et c'est ce qui a tranché pour toute
          l'app. */}
      {/* Sélecteur de mois : plus de bandeau au-dessus du hero (la card
          remonte au niveau des autres rubriques). Desktop → chip translucide
          dans le hero ; mobile → chip claire dans la ligne de titre (portal). */}
      {/* Libellé COURT (« Juil. 26 ») en PORTRAIT seulement : depuis le
          passage du label à 15px, le mois complet mangeait trop de place
          face aux titres longs. En paysage, la place ne manque pas → mois
          complet. Les deux libellés sont rendus, le CSS bascule par
          orientation (pas de listener resize). */}
      {titleSlot && ReactDOM.createPortal(
        <MonthChip
          id="title"
          variant="light"
          label={monthLabel(curKey)}
          labelShort={monthLabelShort(curKey)}
          {...chipProps}
        />,
        titleSlot
      )}

      {/* Pas de nom du compte dans la hero card : en multi-mode c'est la
                LIGNE DE TITRE qui identifie le compte ouvert (elle portait le
                fil d'Ariane jusqu'au 15/08/2026), et la modification du nom passe
                par Réglages. */}
      {/* Mois figé : pas de création d'opération. Figer/Défiger et
                  Supprimer partagent le même groupe (les deux actions
                  « cycle de vie » du mois) — décision maquette v485. */}
      {/* Groupe 1 « mouvements du mois » : Nouvelle opération, masquée
                  si figé. v574.
                  L'entrée « Tickets resto » (et sa pastille de comptage) a été
                  RETIRÉE le 14/08/2026 : c'est la CARTE « Tickets resto » de la
                  grille, juste en dessous, qui ouvre désormais la fenêtre — y
                  compris sur un mois figé, la carte étant hors du garde
                  .frozen-month. Décision de l'utilisateur, seul usager de cette
                  fonction : deux portes vers la même fenêtre n'apportaient rien,
                  et les deux vivaient de toute façon dans le même bloc défilant
                  (seul .app-header est sticky). Ne pas la remettre.
                  ⚠️ Le séparateur suit donc « Nouvelle opération » SEULE : il
                  testait aussi `trEnabled`, et le garder ainsi afficherait un
                  trait sans rien au-dessus sur un mois figé. */}
      {/* Projection EXPLIQUÉE (v517, maquette Mockup-Quatuor-Confort) :
                tap sur la valeur → détail du calcul déplié dessous. On
                comprend le rouge en une seconde, sans reconstituer de tête. */}
      {/* Note affichée SEULEMENT quand elle explique un vrai écart :
                si le mois précédent est entièrement pointé, reste projeté et
                reste pointé sont identiques — rien à justifier (v518). */}
      <div className="colle">
      <CarteDeTete
        module="checking" libelle="Solde pointé" montant={stats.balancePointed} sansIcone
        droite={<><MonthChip id="hero" variant="hero" label={monthLabel(curKey)} {...chipProps} />
          {/* La projection en PASTILLE (modernisation C', 14/11/2026, haut de la fusion A + C) : le pied de la carte
              porte désormais le pointage. Toucher la pastille déplie toujours le détail du calcul (v517). */}
          <button type="button" className="ct-pill ct-pill-btn num proj-value" onClick={() => setProjOpen(o => !o)}
            aria-expanded={projOpen} title="Voir le détail du calcul">
            <span className="ct-pill-lib">Projection </span>{eur(stats.balanceProjected)}
            <span className={`proj-chev${projOpen ? ' open' : ''}`}><Icon name="chevronDown" size={11} /></span>
          </button>
          <Dropdown trigger={<button className="btn-icon hero-kebab" aria-label="Actions">⋯</button>}>
              {/* Mois figé : pas de création d'opération. Figer/Défiger et
                  Supprimer partagent le même groupe (les deux actions
                  « cycle de vie » du mois) — décision maquette v485. */}
              {/* Groupe 1 « mouvements du mois » : Nouvelle opération, masquée
                  si figé. v574.
                  L'entrée « Tickets resto » (et sa pastille de comptage) a été
                  RETIRÉE le 14/08/2026 : c'est la CARTE « Tickets resto » de la
                  grille, juste en dessous, qui ouvre désormais la fenêtre — y
                  compris sur un mois figé, la carte étant hors du garde
                  .frozen-month. Décision de l'utilisateur, seul usager de cette
                  fonction : deux portes vers la même fenêtre n'apportaient rien,
                  et les deux vivaient de toute façon dans le même bloc défilant
                  (seul .app-header est sticky). Ne pas la remettre.
                  ⚠️ Le séparateur suit donc « Nouvelle opération » SEULE : il
                  testait aussi `trEnabled`, et le garder ainsi afficherait un
                  trait sans rien au-dessus sur un mois figé. */}
              {/* « Nouvelle opération » et son séparateur retirés du menu (DEV v1298) : le bouton d'en-tête « + Nouvelle » et le
                  « + » de la barre la portent. */}
              <button className="dropdown-item" onClick={() => setShowRecurring(true)}>
                <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="arrowLeftRight" size={14} /></span>
                Opérations récurrentes
              </button>
              {ctx.chargesMember && (
                <button className="dropdown-item" onClick={() => setShowCharges(true)}>
                  <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="receipt" size={14} /></span>
                  Répartition des charges
                </button>
              )}
              <button className="dropdown-item" onClick={() => setShowReglages(true)}>
                <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name="settings" size={14} /></span>
                Réglages
              </button>
              <div className="dropdown-separator" />
              <button className="dropdown-item" onClick={frozen ? unfreezeMonth : freezeMonth}>
                <span style={{ color: COLORS.accent, display: 'inline-flex' }}><Icon name={frozen ? 'unlock' : 'lock'} size={14} /></span>
                {frozen ? 'Défiger ce mois' : 'Figer ce mois'}
              </button>
              <button
                className="dropdown-item dropdown-item-danger"
                onClick={deleteMonth}
                disabled={frozen}
                title={frozen ? 'Mois figé — défige-le d’abord' : undefined}
              >
                <span style={{ color: frozen ? COLORS.subtle : 'var(--danger-fonce)', display: 'inline-flex' }}><Icon name="trash" size={14} /></span>
                Supprimer ce mois
              </button>
            </Dropdown></>}
        pied={(() => {
          // « Tout pointé » (piste B, 15/11/2026) : le montant ne s'écrit plus qu'une fois, coche et jauge vertes.
          // Même règle qu'avant la modernisation : il faut au moins une ligne (`> 0`), et un reste nul au centime près.
          const cellule = (nom, pointe, total) => {
            const fait = total > 0 && r2(total - pointe) <= 0;
            // LE RESTE À POINTER EN PREMIER (16/11/2026, demande de l'utilisateur, _maquettes/Mockup-Reste-A-Pointer) : une case
            // à finir dit ce qu'il reste (« Sorties à pointer 129.00 € »), à toutes les largeurs — c'était la forme du petit
            // téléphone depuis le 14/11 ; le détail « pointé / prévu » passe dans une bulle (survol ou toucher, `bulle`).
            // Case terminée inchangée : « Sorties pointées 3 313.48 € », coche dans l'anneau.
            // Plus de forme courte « Entrées » au téléphone (16/11/2026, relevé de l'utilisateur sur iPhone) : « Entrées pointées »
            // n'est pas plus long que « Sorties à pointer », qui tient à côté.
            if (fait) return { label: `${nom} pointées`, fait, value: `${fmt(total)} €`, fil: 100 };
            return { label: `${nom} à pointer`, fait, value: `${fmt(r2(Math.max(0, total - pointe)))} €`,
              fil: total > 0 ? (pointe / total) * 100 : 0,
              bulle: total > 0 ? `${fmt(pointe)} € pointés sur ${fmt(total)} €` : null };
          };
          return [cellule('Entrées', stats.entriesPointed, stats.entriesAll),
            cellule('Sorties', stats.exitsPointed, stats.exitsAll)];
        })()}
        dessous={projOpen && (
          <div className="proj-detail num">
            {/* « (projeté) » et son « ? » SEULEMENT quand le reste projeté diffère du reste pointé (16/11/2026, demande de
                l'utilisateur, _maquettes/Mockup-Projection-Aide) : mois précédent tout pointé, rien à distinguer. Le « ? »
                remplace la note de trois lignes (v518) qui expliquait l'écart avec la pastille « Reste mois préc. ». */}
            <div className="pd-row"><span>Reste {monthLabelDe(prevMonthKey(curKey))}{resteEcart && <> (projeté)<InfoTip iconName="aide" size={14} label="Pourquoi projeté ?" className="aide-champ pd-aide" popClassName="infotip-pop--wrap"
              content={`Inclut les opérations non pointées ${monthLabelDe(prevMonthKey(curKey))}. Pointé seul : ${eur(stats.carry)}, le montant de la pastille Reste mois préc.`} /></>}</span><b>{eur(stats.carryProjected)}</b></div>
            <div className="pd-row"><span>+ Entrées du mois</span><b>+{fmt(stats.entriesAll)} €</b></div>
            <div className="pd-row"><span>− Sorties du mois</span><b>−{fmt(stats.exitsAll)} €</b></div>
            <div className="pd-row pd-total"><span>= Projection fin de mois</span><b>{eur(stats.balanceProjected)}</b></div>
          </div>
        )}
      />

      {/* DEUX PASTILLES FINES à la place des quatre cartes chiffrées (modernisation C', 14/11/2026, haut de la
          fusion A + C) : « Entrées / Sorties à pointer » sont passées dans le pied de la carte de tête, avec leur jauge.
          La pastille « Tickets resto » reste la SEULE porte vers la fenêtre « Tickets resto payés » depuis cette vue
          (depuis le retrait de l'entrée du menu ⋯, 14/08/2026 — la recherche l'ouvre aussi par requestOpen('tr')).
          <button> et non <div onClick> : le seul motif atteignable au clavier.
          ⚠️ Elle est HORS du garde .frozen-month (qui ne couvre que les deux sections en dessous) : sur un mois figé
          elle ouvre donc la fenêtre, laquelle gère elle-même la consultation seule. C'est voulu. */}
      <div className="pastilles-cc">
        <div className="pastille-cc" title={`Ce qui restait, pointé, fin ${monthLabelDe(prevMonthKey(curKey)).toLowerCase()}`}>
          <span className="pastille-cc-ico"><Icon name="rotate" size={13} /></span>
          <span className="pastille-cc-lib"><span className="pcc-long">Reste mois préc.</span><span className="pcc-court">Mois préc.</span></span>
          <b className="num">{eur(stats.carry)}</b>
        </div>
        {trEnabled && (
          <button type="button" className="pastille-cc pastille-cc-tr" onClick={() => setShowTrManage(true)} aria-label="Ouvrir les tickets resto payés">
            <span className="pastille-cc-ico"><Icon name="utensils" size={13} /></span>
            <span className="pastille-cc-lib"><span className="pcc-long">Tickets resto</span><span className="pcc-court">Tickets</span></span>
            {/* La part DE MA POCHE (15/11/2026, demande de l'utilisateur) : c'est elle qui sort du compte ; le total du mois est
                dans la fenêtre que la pastille ouvre. */}
            <b className="num" title={`De ma poche · total du mois ${eur(stats.trTotal)}`}>{eur(stats.trUserShare)}</b>
            <span className="pastille-cc-chev" aria-hidden="true">›</span>
          </button>
        )}
      </div>
      </div>

      {/* Mois FIGÉ : verrou d'interface par-dessus le filet updateMonth. Le
          handler en phase de CAPTURE ne vise QUE le pointage — tout le reste
          de la ligne (note, chevron, libellé) est de la consultation. Son
          pourquoi, et le relevé de ce qu'il laisse passer, sont sur
          `gardeMoisFige` (une seule fois, plus haut).
          Le CSS .frozen-month masque crayons et boutons d'ajout. */}
      <div
        className={frozen ? 'frozen-month' : undefined}
        onClickCapture={gardeMoisFige}
      >
      <OpsSection
        showToast={showToast}
        items={m.operations || []}
        onChange={(newItems) => updateMonth({ ...m, operations: newItems })}
        mKey={curKey}
        datesMode={checkingDatesEnabled(profile)}
        noDrag={frozen}
        frozen={frozen}
        hidePointed={!!m.hidePointed}
        onHidePointedChange={(v) => updateMonth({ ...m, hidePointed: v })}
        trEnabled={trEnabled}
        openCreateSignal={opCreateSignal}
        onAddTr={(it) => updateMonth({ ...m, tr: [...(m.tr || []), it] })}
        onMoveToTr={(id, it) => updateMonth({ ...m, operations: (m.operations || []).filter(o => o.id !== id), tr: [...(m.tr || []), it] })}
        trRefundAmount={(() => {
          // Montant qu'aura un TR auto créé maintenant : -part_utilisateur
          // des TR du mois précédent. Sert à pré-remplir le montant des
          // composantes TR auto et lignes TR auto ad-hoc.
          if (!trEnabled) return 0;
          const prev = prevMonthKey(curKey);
          const prevMonth = checking.months[prev];
          if (!prevMonth) return 0;
          return r2(-trUserShare(checking.settings, prevMonth));
        })()}
      />

      {/* v574 : la liste TR n'est plus rendue ici en permanence — elle vit
          dans la popup de gestion (menu ⋯ → « Tickets resto payés… »). */}
      </div>

      {showTrManage && trEnabled && (
        <Modal liste title="Tickets resto payés" icon="utensils" tone="tr" subtitle={monthLabel(curKey)} onClose={() => setShowTrManage(false)} noDirtyGuard>
          {/* Mois figé : consultation seule. MÊME garde que le corps (wrapper
              .frozen-month + capture) — c'est le CSS qui fait le travail ici
              (crayons et bouton d'ajout masqués), le handler n'ayant aucun
              `.tx-check-hit` à intercepter dans les lignes TR. Cf.
              `gardeMoisFige`. */}
          <div
            className={frozen ? 'frozen-month' : undefined}
            onClickCapture={gardeMoisFige}
          >
            {/* Deux pastilles fines, comme « Reste mois préc. / Tickets resto » sous la carte du compte (15/11/2026, demande de
                l'utilisateur : plus discret que le bandeau ambre plein). */}
            <IndicateursFenetre cellules={[
              { label: 'Total du mois', value: eur(stats.trTotal) },
              { label: 'De ma poche', value: eur(stats.trUserShare) },
            ]} />
            <TrSection
              showToast={showToast}
              items={m.tr || []}
              trStats={{ total: stats.trTotal, userShare: stats.trUserShare, employerShare: stats.trEmployerShare }}
              onChange={(newTr) => updateMonth({ ...m, tr: newTr })}
              mKey={curKey}
              datesMode={checkingDatesEnabled(profile)}
              noDrag={frozen}
              frozen={frozen}
              onAddOperation={(it) => updateMonth({ ...m, operations: [...(m.operations || []), it] })}
              onMoveToOps={(id, it) => updateMonth({ ...m, tr: (m.tr || []).filter(t => t.id !== id), operations: [...(m.operations || []), it] })}
            />
          </div>
        </Modal>
      )}

      {showRecurring && (
        <Modal liste title="Opérations récurrentes" icon="arrowLeftRight" subtitle={currentAccount.name || 'Compte courant'} onClose={() => setShowRecurring(false)} size="lg">
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
            {checkingDatesEnabled(profile)
              ? "Ces lignes seront pré-remplies à la création d'un nouveau mois. Définis un jour du mois pour qu'il soit reporté automatiquement comme date sur la ligne créée (si le jour n'existe pas dans le mois cible, la date est laissée vide)."
              : "Ces lignes seront pré-remplies à la création d'un nouveau mois. Glisse pour réordonner."}
          </p>

          <RecurringList
            showToast={showToast}
            items={checking.settings.recurringOperations || []}
            onChange={(list) => updateCheckingData({ ...checking, settings: { ...checking.settings, recurringOperations: list } })}
            trEnabled={checking.settings.trEnabled !== false}
            datesMode={checkingDatesEnabled(profile)}
          />
        </Modal>
      )}

      {showReglages && (
        <FenetreReglagesCompte
          ctx={ctx}
          compte={checking}
          onClose={() => setShowReglages(false)}
          onEnregistre={() => setShowReglages(false)}
          onSupprime={() => { setShowReglages(false); if (onBack) onBack(); }}
        />
      )}

      {showCharges && ctx.chargesMember && (
        <ChargesModal ctx={ctx} onClose={() => setShowCharges(false)} />
      )}
    </div>
  );
}

// ============================================================
//  RÉGLAGES D'UN COMPTE COURANT — la fenêtre, partagée par la page du compte et la fenêtre « Réglages » de la liste des
//  comptes (multi-comptes ; harmonisation du 26/11/2026). Une seule fenêtre : une retouche vaut pour les deux chemins.
//  Garde « modifications non enregistrées » CONTRÔLÉE (prop `dirty`, v535) : le calcul EXACT champ par champ de ReglagesForm
//  — l'heuristique générique des événements input/change était aveugle au picker de mois (contrôle à clic, aucun événement
//  émis → fermeture sans confirmation, constaté).
// ============================================================
function FenetreReglagesCompte({ ctx, compte, onClose, onEnregistre, onSupprime }) {
  const { checkingAccounts, updateCheckingAccount, renameCheckingAccount, deleteCheckingAccount, profile, showToast } = ctx;
  const [dirty, setDirty] = useState(false);
  const nom = compte.name || 'Compte courant';
  return (
    <Modal title="Réglages" icon="settings" subtitle={nom} dirty={dirty} onClose={() => { setDirty(false); onClose(); }}>
      <ReglagesForm
        showToast={showToast}
        checking={compte}
        isMultiMode={!!profile.modulesEnabled?.multiCheckingAccounts}
        otherAccountNames={checkingAccounts.filter(a => a.id !== compte.id).map(a => a.name)}
        renameAccount={renameCheckingAccount}
        onDirtyChange={setDirty}
        onSubmit={(newChecking) => {
          updateCheckingAccount(newChecking);
          setDirty(false);
          onEnregistre();
          showToast('Réglages enregistrés');
        }}
        onDelete={() => {
          if (!confirm(`Supprimer définitivement le compte "${compte.name}" ?\n\nTous ses mois, entrées/sorties et TR seront effacés. Cette action est irréversible.`)) return;
          setDirty(false);
          onSupprime();
          deleteCheckingAccount(compte.id);
          showToast(`Compte "${compte.name}" supprimé`);
        }}
      />
    </Modal>
  );
}

// ============================================================
//  Réglages compte courant (modale)
//  Regroupe : solde initial + tickets restaurants.
//  À l'avenir : toggle multi-comptes courants.
// ============================================================
function ReglagesForm({ checking, onSubmit, onDirtyChange, isMultiMode, onDelete, otherAccountNames = [], renameAccount, showToast }) {
  // Nom du compte (uniquement en mode multi-comptes)
  const [name, setName] = useState(checking.name || '');
  // Unicité du nom vs autres comptes (case-insensitive, trim)
  const normalize = (s) => (s || '').trim().toLowerCase();
  const takenNames = new Set(otherAccountNames.map(normalize).filter(Boolean));
  const trimmedNameNow = name.trim();
  const isDuplicateName = isMultiMode && trimmedNameNow && takenNames.has(normalize(trimmedNameNow));
  // Solde initial
  const [initVal, setInitVal] = useState(checking.initialBalance ?? 0);
  const [initMonth, setInitMonth] = useState(checking.initialBalanceMonth || currentMonthKey());
  // Tickets restaurants
  const [enabled, setEnabled] = useState(checking.settings.trEnabled !== false);
  const [face, setFace] = useState(checking.settings.trFaceValue);
  const [own, setOwn] = useState(checking.settings.trOwnShare);
  // Date d'effet du taux TR. Champ OPTIONNEL (aucune migration) : tant qu'il
  // est vide, le garde-fou de compute.js retombe sur son substitut historique
  // « mois révolu ». Saisie MANUELLE — la vraie date d'effet ne se déduit pas
  // des données (le mois d'avril 2026 porte un taux qui ne correspond à aucun
  // des deux taux connus).
  const [since, setSince] = useState(checking.settings.trRateSince || '');
  const sinceTouched = useRef(false);

  const employer = r2((parseFloat(face) || 0) - (parseFloat(own) || 0));
  const employerPct = parseFloat(face) > 0 ? r2(employer / parseFloat(face) * 100) : 0;

  // Pré-remplissage sur le mois courant dès que la valeur faciale ou la part
  // perso change : c'est le geste qui, en pratique, marque un changement de
  // taux. Il reste MODIFIABLE — dès que l'utilisateur touche au mois, on ne
  // repasse plus derrière lui. Le dépendance est le booléen, pas les montants :
  // l'effet ne joue donc qu'aux transitions, et revenir aux valeurs d'origine
  // restaure la date d'origine.
  const rateEdited = r2(parseFloat(face) || 0) !== r2(checking.settings.trFaceValue || 0)
    || r2(parseFloat(own) || 0) !== r2(checking.settings.trOwnShare || 0);
  useEffect(() => {
    if (sinceTouched.current) return;
    setSince(rateEdited ? currentMonthKey() : (checking.settings.trRateSince || ''));
  }, [rateEdited]); // eslint-disable-line

  // Détection des changements non sauvegardés. Le parent l'utilise pour
  // demander confirmation à la fermeture de la modale.
  // Calculé AU RENDU : il sert à la confirmation de fermeture ET au grisé du
  // bouton — un formulaire dont rien n'a bougé ne propose pas d'enregistrer.
  const trimmedName = (name || '').trim();
  const dirty = !!(
    (trimmedName && trimmedName !== (checking.name || ''))
    || r2(parseFloat(initVal) || 0) !== r2(checking.initialBalance || 0)
    || initMonth !== (checking.initialBalanceMonth || currentMonthKey())
    || enabled !== (checking.settings.trEnabled !== false)
    || r2(parseFloat(face) || 0) !== r2(checking.settings.trFaceValue || 0)
    || r2(parseFloat(own) || 0) !== r2(checking.settings.trOwnShare || 0)
    || since !== (checking.settings.trRateSince || '')
  );
  useEffect(() => {
    if (!onDirtyChange) return;
    onDirtyChange(dirty);
  }, [dirty]); // eslint-disable-line

  const toggleEnabled = (checked) => {
    if (!checked && enabled) {
      if (!confirm('⚠️ DÉSACTIVER LES TICKETS RESTAURANTS\n\nLes données TR de tous les mois (paiements, composantes auto) vont être effacées définitivement.\n\nContinuer ?')) return;
      setEnabled(false);
    } else if (checked && !enabled) {
      setEnabled(true);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    // Refus ANNONCÉS (10/08/2026, cf. `REFUS` dans utils.js) — remplace un `alert`
    // dont la formulation divergeait de celle du formulaire de création.
    // ⚠️ « rien n'a changé » d'abord : c'est le seul cas où l'on n'a rien à corriger.
    if (!dirty) return refuser(showToast, REFUS.rienChange);
    if (isDuplicateName) return refuser(showToast, REFUS.nomDejaUtilise(trimmedNameNow));
    // Nom : si l'utilisateur l'a effectivement modifié (mono OU multi),
    // on déclenche un rename PARTIEL séparé (via Adapter.renameCheckingAccount
    // qui utilise .update() au lieu de .set()). Ça évite les courses avec
    // un snapshot Firestore stale qui pourrait restaurer l'ancien nom
    // après un .set() complet du doc.
    // RECULER la date d'effet du taux = confirmation, JAMAIS interdiction.
    // ⚠️ Ne pas « améliorer » en bornant le champ : une interdiction ferait un
    // cliquet, et une première saisie erronée deviendrait définitive (vécu à
    // la conception : trois estimations de la date, une seule juste). Reculer
    // est le seul sens dangereux — il rend des mois anciens recalculables au
    // taux du jour, soit exactement la corruption de +173,01 € qu'a corrigée
    // le garde-fou. D'où la confirmation, qui doit NOMMER ce risque.
    const sinceBefore = checking.settings.trRateSince || '';
    if (enabled && since && sinceBefore && since < sinceBefore && !confirm(
      `⚠️ RECULER LA DATE D'EFFET DU TAUX\n\n`
      + `De ${monthLabel(sinceBefore)} à ${monthLabel(since)}.\n\n`
      + `Les tickets resto des mois compris entre les deux redeviennent recalculables, `
      + `AU TAUX D'AUJOURD'HUI — alors que leur taux d'époque était peut-être différent. `
      + `Un recalcul y écrirait alors des montants faux, sans rien afficher.\n\n`
      + `Continuer ?`
    )) return;

    const trimmedName = (name || '').trim();
    const nameChanged = trimmedName && trimmedName !== (checking.name || '');
    if (nameChanged && renameAccount) {
      renameAccount(checking.id, trimmedName);
    }
    let newChecking = {
      ...checking,
      // On inclut le name à jour dans newChecking pour cohérence du state
      // local (le rename ci-dessus l'a déjà mis à jour, mais .set() qui
      // suit doit aussi le contenir, sinon il écraserait avec checking.name
      // — qui est l'ancien tant que le subscribe n'est pas revenu).
      ...(trimmedName ? { name: trimmedName } : {}),
      initialBalance: parseFloat(initVal) || 0,
      initialBalanceMonth: initMonth,
    };
    const wasEnabled = checking.settings.trEnabled !== false;
    if (!enabled && wasEnabled) {
      // Désactivation TR : on purge les TR et leurs composantes auto.
      // Modèle unifié : on nettoie recurringOperations (la migration auto
      // garantit sa présence) ET m.operations[].
      newChecking = { ...newChecking, settings: { ...newChecking.settings, trEnabled: false } };
      (newChecking.settings.recurringOperations || []).forEach(line => {
        if (line.isComposite && line.components) line.components = line.components.filter(c => !c.isTRRefund);
      });
      newChecking.months = Object.fromEntries(Object.entries(newChecking.months).map(([k, m]) => {
        const newM = { ...m, tr: [] };
        if (newM.operations) {
          newM.operations = newM.operations.map(line => {
            if (line.isComposite && line.components) {
              const comps = line.components.filter(c => !c.isTRRefund);
              return { ...line, components: comps, amount: r2(comps.reduce((s, c) => s + (c.amount || 0), 0)) };
            }
            return line;
          }).filter(e => !(e.isTRRefund && !e.isComposite));
        }
        return [k, newM];
      }));
    } else {
      newChecking = {
        ...newChecking,
        settings: {
          ...newChecking.settings,
          trEnabled: enabled,
          trFaceValue: parseFloat(face) || 0,
          trOwnShare: parseFloat(own) || 0,
          // Champ optionnel : on ne l'écrit que s'il est renseigné, pour ne
          // pas semer un `trRateSince: ''` sur les comptes qui ne s'en
          // servent pas (le garde-fou lit une valeur absente comme un repli
          // sur son ancien critère — cf. compute.js).
          ...(since ? { trRateSince: since } : {}),
        },
      };
    }
    onSubmit(newChecking);
  };

  return (
    <form noValidate onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Section : Nom du compte (toujours visible — par défaut "Compte
          principal" en mono-compte, libre en multi avec contrainte
          d'unicité). */}
      <div>
        <label className="label">Nom du compte</label>
        <input
          type="text"
          className={`input${isDuplicateName ? ' input-erreur' : ''}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isMultiMode ? 'ex: Compte joint, Boursorama, …' : 'Compte principal'}
          aria-invalid={isDuplicateName ? 'true' : undefined}
        />
        {/* Nom déjà pris : champ en rouge, explication en notification à l'enregistrement (15/11/2026). */}
      </div>
      <div style={{ height: 1, background: COLORS.border, margin: '4px 0' }} />

      {/* Section : Solde initial */}
      <div>
        <h3 className="settings-group-title">Solde initial<AideChamp>Le solde reporté au début du premier mois disponible.</AideChamp></h3>
        <div className="field-grid">
          <div>
            <label className="label">Mois de référence</label>
            <MonthInputPicker value={initMonth} onChange={setInitMonth} />
          </div>
          <div>
            <label className="label">Solde initial</label>
            <div className="unite-eur"><AmountInput value={initVal} onChange={(n) => setInitVal(n)} className="input" /></div>
          </div>
        </div>
      </div>

      <div style={{ height: 1, background: COLORS.border, margin: '4px 0' }} />

      {/* Section : Tickets resto */}
      <div>
        <h3 className="settings-group-title">Tickets resto</h3>
        {/* Le gabarit commun des interrupteurs de fenêtre (26/11/2026, planche « Paramètres complets ») : nom 14, aide 12, sur la marge. */}
        <div className="settings-groupe">
          <ModuleToggleRow label="Module activé" hint={enabled ? 'Calcul automatique du remboursement.' : 'Désactivé.'} enabled={enabled} onChange={toggleEnabled} />
        </div>
        {enabled && (
          <div className="field-grid" style={{ marginTop: 12 }}>
            <div>
              <label className="label">Valeur d'un TR<AideChamp>Montant facial du ticket.</AideChamp></label>
              <div className="unite-eur"><AmountInput className="input" value={face} onChange={(n) => setFace(n)} /></div>
            </div>
            <div>
              <label className="label">Part de ma poche<AideChamp>Part employeur : {eur(employer)} ({fmt(employerPct)} %).</AideChamp></label>
              <div className="unite-eur"><AmountInput className="input" value={own} onChange={(n) => setOwn(n)} /></div>
            </div>
          </div>
        )}
        {enabled && (
          <div className="field-grid" style={{ marginTop: 12 }}>
            <div>
              <label className="label">Taux en vigueur depuis<AideChamp>Les tickets des mois antérieurs ne seront pas recalculés : leur taux d'époque n'est pas connu.</AideChamp></label>
              <MonthInputPicker
                value={since}
                onChange={(k) => { sinceTouched.current = true; setSince(k); }}
              />
            </div>
            <div />
          </div>
        )}
      </div>

      {/* Suppression du compte (mode multi uniquement) : la corbeille à droite d'« Enregistrer », comme un actif physique
          (26/11/2026, décision de l'utilisateur) ; l'encadré rouge de la v1185 est retiré, l'avertissement reste dans la
          confirmation. */}
      <div className="form-actions">
        <button type="submit" className="btn btn-accent btn-lg">Enregistrer</button>
        {isMultiMode && onDelete && (
          <button type="button" className="btn-delete-line" onClick={onDelete}><Icon name="trash" size={14} /> Supprimer</button>
        )}
      </div>
    </form>
  );
}

// Chip compacte de sélection du mois « ‹ Juillet 2026 ▾ › ».
// variant 'hero' = translucide (coin haut-droit de la hero card, desktop) ;
// variant 'light' = claire (ligne de titre mobile, via portal depuis
// CheckingView). Le popover calendrier n'est rendu que dans la chip qui
// l'a ouvert (pickerOpen === id).
function MonthChip({ id, variant, label, labelShort, onPrev, onNext, prevDisabled, nextDisabled, pickerOpen, togglePicker, popover, locked = false }) {
  // Chip ADAPTATIVE (maquette Mockup-Chip-Mois-Adaptatif) : quand
  // labelShort est fourni (chip de la ligne de titre mobile), on affiche
  // le mois COMPLET si « titre complet + chip complète » tiennent sans
  // troncature, sinon le raccourci. Le CSS ne sait pas exprimer cette
  // règle → mesure JS : largeur naturelle du titre (scrollWidth) + gap
  // + largeur d'un CLONE invisible de la chip en mois complet, comparées
  // à la largeur de la ligne. Recalcul à chaque rendu (changement de mois
  // ou de titre), via ResizeObserver sur la ligne (resize, rotation) et
  // au chargement de la police — même mécanique éprouvée que la goutte
  // de la barre d'onglets.
  // Majuscule posée en JS via `capFirst` (utils.js), qui porte le pourquoi :
  // WebKit ne réapplique pas `text-transform: capitalize` sur un span rendu
  // visible par rotation. Helper PARTAGÉ depuis le 07/08/2026 — la barre de
  // période de la recherche affiche le même libellé court.
  const [useShort, setUseShort] = useState(false);
  const rootRef = useRef(null);
  const measureRef = useRef(null);

  const compute = () => {
    const root = rootRef.current, meas = measureRef.current;
    if (!root || !meas) return; // chip hero : pas de mode adaptatif
    const row = root.closest('.title-row');
    const title = row && row.querySelector('.mobile-page-title');
    if (!row || !title || row.clientWidth === 0) return; // desktop : ligne masquée
    // gap flex de 8px entre titre et slot + 1px de marge d'arrondi
    const needed = title.scrollWidth + 8 + meas.offsetWidth + 1;
    setUseShort(needed > row.clientWidth);
  };
  // À chaque rendu : capte les changements de mois ET de titre (renommage
  // de compte). setState à valeur identique = pas de re-render → converge.
  // useLAYOUTEffect (et pas useEffect) : la mesure et la correction se
  // font AVANT la peinture du navigateur — sinon un mois qui ne tient
  // pas s'affiche d'abord en entier pendant une frame (titre écrasé),
  // puis se corrige en raccourci → « saut » visible au changement de mois.
  useLayoutEffect(compute);
  // Observateurs montés une fois
  useEffect(() => {
    if (!labelShort) return;
    const root = rootRef.current;
    const row = root && root.closest('.title-row');
    let ro;
    if (row && window.ResizeObserver) { ro = new ResizeObserver(compute); ro.observe(row); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(compute);
    window.addEventListener('orientationchange', compute);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('orientationchange', compute);
    };
  }, []); // eslint-disable-line

  const labelNode = labelShort && useShort ? capFirst(labelShort) : label;
  return (
    <span className={`month-chip month-chip-${variant}`} ref={rootRef}>
      {/* Clone invisible (hors flux) avec le mois COMPLET : donne la
          largeur que la chip occuperait en mode complet, mesurée avec
          les vraies règles CSS, quelle que soit la valeur affichée.
          🔴 LE CADENAS EN FAIT PARTIE — il manquait jusqu'au 07/08/2026, et
          c'était un vrai défaut : le clone sous-estimait de ~18 px sur un
          mois FIGÉ (icône 13 px + `margin-right: 5px`). Conséquence, relevée
          par l'utilisateur sur iPhone 17 Pro Max : quand le besoin réel était
          à moins de 18 px de la place disponible, la règle concluait « ça
          tient » à tort, gardait le mois complet — et c'est le TITRE qui se
          faisait tronquer, l'inverse exact de ce que ce mode évite.
          ⚠️ Le clone doit donc porter TOUT ce que la chip porte. La bonne
          formulation du besoin n'est pas « Septembre est trop long » mais
          « un Septembre VERROUILLÉ est trop long » : deux verdicts pour le
          même nom de mois, et c'est `locked` qui les sépare. */}
      {labelShort && (
        <span className="mc-measure" aria-hidden="true" ref={measureRef}>
          <span className="mc-chev">‹</span>
          <span className="mc-label">
            {locked && <span className="mc-lock"><Icon name="lock" size={13} /></span>}
            {label}<span className="mc-dd"><Icon name="chevronDown" size={11} /></span>
          </span>
          <span className="mc-chev">›</span>
        </span>
      )}
      <button className="mc-chev" onClick={onPrev} disabled={prevDisabled} aria-label="Mois précédent">‹</button>
      <span className="month-picker">
        {/* stopPropagation sur mousedown : sans ça, le handler de « clic
            extérieur » du popover (document, mousedown) ferme le calendrier
            juste avant que le click ne déclenche togglePicker — qui le
            rouvre aussitôt. Le re-clic ne fermait donc jamais. Ici, seul
            le toggle décide. */}
        <button
          className="mc-label"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => togglePicker(id)}
          aria-label="Choisir le mois"
          aria-expanded={pickerOpen === id}
        >
          {/* Le caret se retourne (rotation animée) quand le calendrier
              est ouvert — affordance classique des sélecteurs. Le cadenas
              (mois figé, v485) est INFORMATIF : la chip et le calendrier
              restent pleinement utilisables. */}
          {locked && <span className="mc-lock" aria-label="Mois figé"><Icon name="lock" size={13} /></span>}
          {labelNode}<span className={`mc-dd${pickerOpen === id ? ' mc-dd-open' : ''}`}><Icon name="chevronDown" size={11} /></span>
        </button>
        {pickerOpen === id && popover}
      </span>
      <button className="mc-chev" onClick={onNext} disabled={nextDisabled} aria-label="Mois suivant">›</button>
    </span>
  );
}

// ⚠️ `zIndex` : le popover ancré se pose à 2000 par défaut, ce qui suffit
// au-dessus d'une modale ordinaire (1000). La fenêtre de RECHERCHE est à 3000
// (cf. §7) : elle doit donc passer une valeur supérieure, sinon le popover
// s'ouvre DERRIÈRE elle et paraît ne pas s'ouvrir du tout.
function MonthPicker({ year, setYear, months, currentMonth, onPick, onClose, onToday = null, simple = false, anchorRect = null, zIndex = 2000 }) {
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    setTimeout(() => document.addEventListener('mousedown', handler), 0);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  usePopoverExclusif(true, onClose); // monté = ouvert (cf. ui.js)
  // Si anchorRect est fourni (depuis un MonthInputPicker dans une modale par exemple),
  // on bascule en position fixed pour ne pas être clippé par les overflow ancestors.
  // En modale (anchorRect fourni) : position fixe recalée pour rester dans
  // l'écran (largeur + centrage bornés), ouverture vers le haut si pas la
  // place en bas. Rendu via portal (cf. MonthInputPicker) pour échapper aux
  // overflow/contextes de la modale.
  // 🔴 PLUS AUCUNE HAUTEUR DEVINÉE (07/08/2026) : ce bloc estimait `estH = 260`,
  //  d'où une bascule vers le haut décidée sur une hauteur fausse. Même défaut
  //  et même correctif que `DatePickerPopover` — cf. son pavé, et `placerPopover`
  //  (utils.js), pure et testée. La LARGEUR, elle, reste bornée ici : c'est une
  //  contrainte qu'on impose, pas une estimation qu'on devine.
  const styleInitial = anchorRect ? {
    position: 'fixed',
    top: anchorRect.bottom + 8,
    left: 8,
    width: Math.min(360, window.innerWidth - 16),
    zIndex,
  } : null;
  const refPlacement = (node) => {
    ref.current = node;
    appliquerPlacement(node, anchorRect);
  };
  return (
    <div ref={refPlacement} className="month-picker-popover" style={styleInitial || undefined}>
      <div className="year-nav">
        <button className="btn-icon" type="button" onClick={() => setYear(year - 1)}>‹</button>
        <div className="year-label">{year}</div>
        <button className="btn-icon" type="button" onClick={() => setYear(year + 1)}>›</button>
      </div>
      <div className="month-grid">
        {Array.from({ length: 12 }, (_, m) => {
          const k = monthKey(year, m);
          // Le mois CALENDAIRE en cours (22/10/2026) : un trait sous le nom, en bas de la cellule — loin du cadenas, qui vit
          // en haut à droite. Pas en mode simple : un formulaire n'a pas de « mois en cours ».
          const isToday = !simple && k === currentMonthKey();
          // Mode simple (v533) : plus AUCUN costume « créé » — la notion
          // n'existe pas dans les formulaires (réglages, création de
          // compte). Cellules neutres (classe .plain), seule la sélection
          // est mise en avant (maquette Mockup-Picker-Simple.html).
          const isCreated = simple ? false : !!months[k];
          const isCurrent = k === currentMonth;
          // Mois figé (v485) : cadenas INFORMATIF — la cellule reste
          // sélectionnable comme les autres (ouvre la consultation).
          const isFrozen = !simple && isCreated && !!months[k].frozen;
          return (
            <button
              key={k}
              type="button"
              className={`month-cell ${simple ? 'plain' : ''} ${isCreated ? 'created' : ''} ${isCurrent ? 'current' : ''} ${isFrozen ? 'frozen' : ''} ${isToday ? 'today' : ''}`}
              onClick={() => onPick(k)}
              title={simple
                ? `${FRENCH_MONTHS[m]} ${year}`
                : `${FRENCH_MONTHS[m]} ${year}${isCreated ? (isFrozen ? ' — figé (consultation)' : '') : ' — Cliquer pour créer'}`}
            >
              {FRENCH_MONTHS[m].slice(0, 4)}
              {/* Cadenas VECTORIEL (icône du set, currentColor), en haut à
                  droite : indigo sur cellule claire, blanc sur le mois
                  affiché et au survol. */}
              {isFrozen && <span className="month-cell-lock" aria-hidden="true"><Icon name="lock" size={10} /></span>}
              {/* « + » des mois à créer : la même icône que la légende, sur le modèle du cadenas (22/10/2026). */}
              {!simple && !isCreated && <span className="month-cell-plus" aria-hidden="true"><Icon name="plus" size={10} /></span>}
            </button>
          );
        })}
      </div>
      {!simple && (
        <div className="picker-legend">
          {/* Dans l'ordre de la vie d'un mois (22/10/2026, choix de l'utilisateur) : à créer → créé → figé ; « Mois en
              cours », qui n'est pas une étape mais un repère, vient en dernier. */}
          <span className="picker-legend-item"><span className="picker-legend-plus"><Icon name="plus" size={10} /></span> Mois à créer</span>
          <span className="picker-legend-item"><span className="picker-legend-created" /> Mois créé</span>
          {/* v531 : le cadenas n'apparaît en légende que si au moins un
              mois est figé — inutile d'expliquer un symbole absent. */}
          {Object.values(months).some(m => m && m.frozen) && (
            <span className="picker-legend-item"><span className="picker-legend-lock"><Icon name="lock" size={10} /></span> Mois figé</span>
          )}
          <span className="picker-legend-item"><span className="picker-legend-trait" /> Mois en cours</span>
        </div>
      )}
      {/* « Aujourd'hui » (22/10/2026) : le pied du calendrier de date, même motif. Une NAVIGATION — l'appelant ne crée jamais
          le mois ; déjà sur la cible, il ferme seulement. Toujours visible : un bouton qui apparaît fait bouger la fenêtre. */}
      {!simple && onToday && (
        <div className="date-picker-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onToday}>Aujourd'hui</button>
        </div>
      )}
    </div>
  );
}

// Bouton-input qui ouvre un calendrier custom — pour les formulaires qui ont
// besoin de choisir une date complète (ex: "Date" d'une opération Investissements)
function DateInputPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState(null);
  const btnRef = useRef(null);
  const today = todayIso();
  const v = value || today;
  const [year, setYear] = useState(parseInt(v.slice(0, 4), 10));
  const [month, setMonth] = useState(parseInt(v.slice(5, 7), 10) - 1);
  useEffect(() => {
    if (value) {
      setYear(parseInt(value.slice(0, 4), 10));
      setMonth(parseInt(value.slice(5, 7), 10) - 1);
    }
  }, [value]);
  const handleOpen = () => {
    if (open) { setOpen(false); return; }
    if (btnRef.current) setAnchorRect(btnRef.current.getBoundingClientRect());
    setOpen(true);
  };
  return (
    <div style={{ width: '100%', position: 'relative' }}>
      <button
        ref={btnRef}
        type="button"
        className="input"
        style={{ textAlign: 'left', cursor: 'pointer', background: 'var(--surface)' }}
        // ⚠️ OBLIGATOIRE, cf. le pavé de MonthChip (même défaut, 07/08/2026).
        onMouseDown={(e) => e.stopPropagation()}
        onClick={handleOpen}
      >
        {value ? fmtDateLong(value) : 'Choisir une date'}
      </button>
      {open && (
        <DatePickerPopover
          year={year}
          month={month}
          setYear={setYear}
          setMonth={setMonth}
          selectedDate={value}
          onPick={(d) => { onChange(d); setOpen(false); }}
          onClose={() => setOpen(false)}
          anchorRect={anchorRect}
        />
      )}
    </div>
  );
}

function DatePickerPopover({ year, month, setYear, setMonth, selectedDate, onPick, onClose, anchorRect = null, lockedMonth = false, allowClear = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    setTimeout(() => document.addEventListener('mousedown', handler), 0);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  usePopoverExclusif(true, onClose); // monté = ouvert (cf. ui.js)
  // Positionnement du popover :
  //  1. On tente de l'ouvrir SOUS le bouton (cas par défaut).
  //  2. S'il déborde en bas du viewport ET qu'il y a la place au-dessus,
  //     on le bascule AU-DESSUS du bouton.
  //  3. Dans tous les cas, on clampe `top` pour qu'il reste visible dans
  //     le viewport. Évite que le popover s'affiche hors écran selon la
  //     position de scroll de la page.
  //  4. Idem horizontalement : on clampe `left` pour qu'il ne sorte pas
  //     par les bords gauche/droit.
  const MARGIN = 8;
  // 🔴 PLUS AUCUNE HAUTEUR DEVINÉE (07/08/2026). Ce bloc calculait sa position
  //  à partir d'un `POPOVER_HEIGHT = 340` écrit en dur : le recadrage
  //  garantissait donc que 340 px restaient à l'écran, pas la VRAIE hauteur.
  //  Un mois à 6 rangées plus le pied « Aujourd'hui » dépasse l'estimation, et
  //  le calendrier sortait de l'écran — signalé par l'utilisateur sur la modale
  //  d'une opération d'épargne. D'où le « parfois » : seuls les mois qui
  //  commencent tard débordaient.
  //  ⚠️ Et il manquait la TROISIÈME branche : quand ça ne tient ni dessous ni
  //  dessus, l'ancien code restait dessous et débordait. Voir `placerPopover`
  //  (utils.js), fonction pure et testée, et `appliquerPlacement` (ui.js) qui
  //  mesure le nœud avant la peinture.
  const styleInitial = anchorRect ? {
    position: 'fixed',
    top: anchorRect.bottom + MARGIN,
    left: MARGIN,
    maxWidth: `calc(100vw - ${2 * MARGIN}px)`,
    zIndex: 2000,
  } : null;
  // Le `ref` fait DEUX choses : garder le nœud pour le test de clic extérieur,
  // et poser le placement mesuré. React l'appelle pendant le commit, donc avant
  // la peinture : le popover n'est jamais vu à sa position provisoire.
  const refPlacement = (node) => {
    ref.current = node;
    appliquerPlacement(node, anchorRect);
  };
  const prevMonth = () => {
    if (lockedMonth) return;
    if (month === 0) { setMonth(11); setYear(year - 1); }
    else setMonth(month - 1);
  };
  const nextMonth = () => {
    if (lockedMonth) return;
    if (month === 11) { setMonth(0); setYear(year + 1); }
    else setMonth(month + 1);
  };
  // Lundi-Dimanche : on convertit getDay() (0=dimanche) vers offset 0=lundi
  const jsFirstDay = new Date(year, month, 1).getDay();
  const startOffset = jsFirstDay === 0 ? 6 : jsFirstDay - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthMaxDay = new Date(year, month, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const today = todayIso();
  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    let d, m, y, isCurrent = true;
    if (i < startOffset) {
      d = prevMonthMaxDay - startOffset + i + 1;
      m = month === 0 ? 11 : month - 1;
      y = month === 0 ? year - 1 : year;
      isCurrent = false;
    } else if (i < startOffset + daysInMonth) {
      d = i - startOffset + 1;
      m = month; y = year;
    } else {
      d = i - startOffset - daysInMonth + 1;
      m = month === 11 ? 0 : month + 1;
      y = month === 11 ? year + 1 : year;
      isCurrent = false;
    }
    const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      day: d, iso,
      isCurrentMonth: isCurrent,
      isSelected: iso === selectedDate,
      isToday: iso === today,
    });
  }
  const content = (
    <div ref={refPlacement} className="date-picker-popover" style={styleInitial || undefined}>
      <div className="year-nav">
        {lockedMonth ? <span style={{ width: 28 }} /> : <button className="btn-icon" type="button" onClick={prevMonth}>‹</button>}
        <div className="year-label" style={{ textTransform: 'capitalize' }}>{FRENCH_MONTHS[month]} {year}</div>
        {lockedMonth ? <span style={{ width: 28 }} /> : <button className="btn-icon" type="button" onClick={nextMonth}>›</button>}
      </div>
      <div className="date-grid-header">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <div key={i} className="date-header-cell">{d}</div>
        ))}
      </div>
      <div className="date-grid">
        {cells.map((c, i) => {
          // En lockedMonth, les jours hors mois sont visibles mais désactivés.
          const disabled = lockedMonth && !c.isCurrentMonth;
          return (
            <button
              key={i}
              type="button"
              disabled={disabled}
              className={`date-cell ${c.isCurrentMonth ? '' : 'outside'} ${c.isSelected ? 'selected' : ''} ${c.isToday ? 'today' : ''}`}
              onClick={() => { if (!disabled) onPick(c.iso); }}
            >
              {c.day}
            </button>
          );
        })}
      </div>
      <div className="date-picker-footer">
        {/* "Aujourd'hui" n'a de sens que si on peut naviguer librement.
            En mois verrouillé, on le masque (sinon on poserait une date
            hors du mois courant). */}
        {!lockedMonth && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPick(today)}>
            Aujourd'hui
          </button>
        )}
        {allowClear && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPick('')}>
            Effacer
          </button>
        )}
      </div>
    </div>
  );
  // Quand on a un anchorRect (positionnement fixed), on rend le popover
  // via un portal directement dans <body> pour échapper aux parents
  // problématiques (transform, overflow:hidden, etc.) — notamment la
  // .modal qui clippait le calendrier en bas. Sans anchor (fallback CSS
  // absolute), on garde le rendu inline classique.
  if (styleInitial && typeof ReactDOM !== 'undefined' && ReactDOM.createPortal) {
    return ReactDOM.createPortal(content, document.body);
  }
  return content;
}

// Bouton-input qui ouvre un MonthPicker en mode simple — pour les formulaires
// qui ont besoin de choisir un mois (ex: "Mois de référence" du Solde initial)
// `formatLabel` : comment écrire le mois sur le bouton. Par défaut `monthLabel`
// (« Septembre 2026 »), donc les appelants existants ne changent pas d'un
// caractère. La barre de période de la recherche y passe `monthLabelShort` quand
// la place manque (07/08/2026) — c'est l'appelant qui décide, pas le composant :
// lui n'a aucun moyen de connaître la largeur dont il dispose.
function MonthInputPicker({ value, onChange, placeholder = 'Choisir un mois', className = 'input', style = null, zIndex = 2000, formatLabel = null }) {
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState(null);
  const btnRef = useRef(null);
  const initialYear = value ? parseMonth(value).year : new Date().getFullYear();
  const [pickerYear, setPickerYear] = useState(initialYear);
  const handleOpen = () => {
    if (open) { setOpen(false); return; }
    if (btnRef.current) setAnchorRect(btnRef.current.getBoundingClientRect());
    setOpen(true);
  };
  return (
    <div style={{ width: style ? 'auto' : '100%', position: 'relative' }}>
      <button
        ref={btnRef}
        type="button"
        className={className}
        style={style || { textAlign: 'left', cursor: 'pointer', background: 'var(--surface)' }}
        // ⚠️ OBLIGATOIRE, cf. le pavé de MonthChip : sans ce stopPropagation, le
        // handler de « clic extérieur » du popover (document, mousedown) ferme le
        // calendrier juste avant que le click ne rappelle handleOpen — qui le
        // rouvre aussitôt, `open` étant déjà repassé à false. Le re-clic ne
        // fermait donc JAMAIS (signalé par l'utilisateur le 07/08/2026 sur les
        // bornes « début » / « fin » de la recherche). Seul le toggle décide.
        onMouseDown={(e) => e.stopPropagation()}
        onClick={handleOpen}
      >
        {value ? (formatLabel || monthLabel)(value) : placeholder}
      </button>
      {open && ReactDOM.createPortal(
        <MonthPicker
          year={pickerYear}
          setYear={setPickerYear}
          months={{}}
          currentMonth={value}
          onPick={(k) => { onChange(k); setOpen(false); }}
          onClose={() => setOpen(false)}
          simple
          anchorRect={anchorRect}
          zIndex={zIndex}
        />,
        document.body
      )}
    </div>
  );
}


// ============================================================
//  Helper d'affichage des lignes d'opération du compte courant.
//  Renvoie l'icône, les couleurs et le signe à utiliser pour une
//  opération donnée — dérivé de op.type et op.isTRRefund.
//  Aligné sur le helper getSavingsOpDisplay (savings.js).
// ============================================================
function getCheckingOpDisplay(op) {
  if (op.isTRRefund) {
    return { iconName: 'utensils', bg: 'var(--warning-light)', color: 'var(--warning-fonce)', amountColor: 'var(--tr-clair)', variant: 'tr' };
  }
  if (op.type === 'in') {
    return { iconName: 'arrowDown', bg: 'var(--success-light)', color: couleurIcone(COLORS.success), amountColor: 'var(--success-fonce)', variant: 'income' };
  }
  // 'out' par défaut
  return { iconName: 'arrowUp', bg: 'var(--danger-light)', color: couleurIcone(COLORS.danger), amountColor: 'var(--danger-fonce)', variant: 'expense' };
}

// ============================================================
//  OpsSection — Liste unifiée des opérations d'un mois
//  Remplace les 2 anciennes TxSection (Entrées/Sorties). Affiche
//  un seul tableau ordonné (insertion ou date selon le mode).
//  L'utilisateur ouvre la modale OperationForm via le crayon pour
//  modifier le type, le libellé, le montant, ou activer le composite.
//  Le pointage reste cliquable inline (case ✓).
// ============================================================
// v579 : largeur de la colonne « montant » calée sur le PLUS GROS montant
// RÉELLEMENT présent dans la liste, au lieu d'un 130px fixe. Renvoie une valeur
// CSS posée en variable --amt-w sur le conteneur .tx-list ; les grilles
// .tx-row / .composite-comp-row l'utilisent via var(--amt-w, 130px).
//
// On MESURE la largeur pixel réelle de chaque montant formaté (signe + nombre +
// « €ᵉ») avec un canvas réglé sur la police EXACTE des lignes affichées
// (500 14px Inter — les montants readonly restent à 14px, desktop comme mobile,
// cf. styles.css). L'ancienne estimation en `ch` (largeur d'un chiffre) était
// trop généreuse : elle comptait signe, espaces, point et € comme des chiffres
// pleins, puis ajoutait +22px → la colonne ressortait bien plus large que le
// montant, laissant un vide à gauche du nombre (aligné à droite). Ici on ajoute
// seulement le padding de l'input (6+6) + le gap du wrap (2) + une petite marge.
// 🔴 24/09/2026 — ON MESURE AVEC DES « 0 » À LA PLACE DES CHIFFRES. Le canvas
// ignore `tabular-nums` : il mesurait des chiffres proportionnels, où le « 1 »
// est étroit, alors que l'écran les affiche tous à la même largeur. La colonne
// dépendait donc de la VALEUR : « − 3 115.00 € » mesuré 78,5 px, « − 3 160.00 € »
// 82,1 px, pour 86,1 px affichés dans les deux cas — à 3 115, les montants à
// quatre chiffres perdaient leur dernier caractère (signalé sur octobre 2026).
// Le « 0 » proportionnel d'Inter vaut 85,8 px sur ce montant : l'écart restant
// est couvert par la marge.
const _amtCanvas = (typeof document !== 'undefined') ? document.createElement('canvas') : null;
const _amtCtx = _amtCanvas ? _amtCanvas.getContext('2d') : null;
if (_amtCtx) _amtCtx.font = '500 14px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

function amountColVar(items) {
  let maxW = 0;    // largeur texte max mesurée (px)
  let maxLen = 3;  // repli si canvas indisponible
  const consider = (n) => {
    const s = fmtSigned('out', n || 0) + ' €';
    if (s.length > maxLen) maxLen = s.length;
    if (_amtCtx) {
      const w = _amtCtx.measureText(s.replace(/\d/g, '0')).width;
      if (w > maxW) maxW = w;
    }
  };
  (items || []).forEach((it) => {
    consider(it.amount);
    if (Array.isArray(it.components)) it.components.forEach((c) => consider(c.amount));
  });
  // padding input (6+6) + gap wrap (2) + marge de sécurité (tabular-nums est un
  // poil plus large que la mesure canvas proportionnelle) ; bornes min/max.
  const px = _amtCtx ? Math.ceil(maxW) + 16 : maxLen * 8 + 14;
  return `clamp(64px, ${px}px, 200px)`;
}

function OpsSection({ items, onChange, mKey, datesMode, trEnabled, trRefundAmount = 0, openCreateSignal = 0, onAddTr, onMoveToTr, noDrag = false, frozen = false, hidePointed = false, onHidePointedChange, showToast }) {
  const [expanded, setExpanded] = useState({});

  // ============================================================
  //  ŒIL DE POINTAGE (v509, maquettes Mockup-Oeil-Pointage +
  //  Mockup-Oeil-B-Responsive, variante B). Sur un mois ACTIF, l'œil de
  //  l'en-tête masque/affiche les lignes déjà pointées (la liste devient
  //  le « reste à pointer »). DÉFAUT : tout affiché. L'état est CONTRÔLÉ
  //  par le parent et stocké SUR LE MOIS en base (month.hidePointed) —
  //  décision utilisateur : maintenu et synchronisé entre appareils.
  //  Mois figé : pas d'œil, tout visible. Le drag & drop RESTE actif en
  //  mode masqué : les lignes portant leur index RÉEL, un dépôt s'insère
  //  adjacent à sa voisine visible (sémantique validée par l'utilisateur).
  // ============================================================
  const setHidePointed = (v) => { if (onHidePointedChange) onHidePointedChange(!!v); };
  const hideActive = !!hidePointed && !frozen;
  const pointedCount = items.filter(it => it.pointed).length;
  // Squelette du compte courant (03/12/2026) : le nombre de lignes affichées (hors celles qui partent) et l'œil.
  const lignesAffichees = items.filter(it => !hideActive || !it.pointed).length;
  useEffect(() => { noterPageSquelette('checking', { lignes: lignesAffichees, masque: hideActive }); }, [lignesAffichees, hideActive]);

  // Pointage pendant le masquage (03/12/2026) : la ligne ne part pas tout de suite — 1 s entière et décochable, puis fondu,
  // puis sa place se referme (`etapesDepartLigne`, utils.js). `depart` : id → 'tenue' | 'sortie' | 'repli' ; une ligne
  // pointée reste rendue tant qu'elle y figure. Avant : un fondu immédiat de 380 ms (Set `fading`).
  // Le repli se fait « d'un bloc » (10/12/2026, `remonterDUnBloc`) : UN SEUL à la fois — `repliActif` garde les déplacements
  // posés, à effacer dans l'image où la ligne est retirée ; une ligne qui arrive au repli pendant un autre attend son tour
  // (`enAttenteDeRepli`, au plus 0,25 s, déjà effacée). Sinon deux décalages se cumuleraient sur les mêmes lignes.
  const [depart, setDepart] = useState(() => new Map());
  const departTimers = useRef({});
  const listeRef = useRef(null);
  useEffect(() => { poserRattrapageToucher(); }, []); // le toucher détourné par iOS (cf. poserRattrapageToucher)
  const repliActif = useRef(null);
  const enAttenteDeRepli = useRef([]);
  // Rien ne bouge tant qu'on pointe (10/12/2026, `resteAvantRepli` dans utils.js pour le pourquoi). Chaque geste de pointage
  // relance la seconde des lignes encore « tenues » (elles restent visibles et décochables), et aucun repli ne commence avant
  // PAUSE_AVANT_REPLI_MS sans geste. Une ligne déjà en fondu garde sa place, effacée, jusqu'à la pause.
  const PAUSE_AVANT_REPLI_MS = 1000;
  const tenues = useRef(new Map());          // id → { suivante, ms } des lignes encore dans leur seconde
  const dernierPointage = useRef(-Infinity); // performance.now() du dernier geste de pointage en mode masqué
  const noterPointage = () => {
    dernierPointage.current = performance.now();
    tenues.current.forEach((t, id) => {
      clearTimeout(departTimers.current[id]);
      departTimers.current[id] = setTimeout(t.suivante, t.ms);
    });
  };
  const arreterLeRepli = () => {
    if (repliActif.current) effacerDecalages(repliActif.current.poses);
    repliActif.current = null;
    enAttenteDeRepli.current = [];
    tenues.current.clear();
  };
  useEffect(() => () => { Object.values(departTimers.current).forEach(clearTimeout); arreterLeRepli(); }, []);
  const poserPhase = (id, phase) => setDepart(prev => {
    const n = new Map(prev);
    if (phase) n.set(id, phase); else n.delete(id);
    return n;
  });
  const elementDeLigne = (id) => {
    const cible = listeRef.current && listeRef.current.querySelector(`[data-locate="op-${id}"]`);
    return cible ? (cible.closest('.tx-composite-wrap') || cible) : null;
  };
  const lancerDepart = (id) => {
    const reduit = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const etapes = etapesDepartLigne(reduit);
    let i = 0;
    const suivante = () => {
      // Ce qui fait bouger la liste attend la fin de la rafale : le repli, ou le retrait direct si « Réduire les animations ».
      const bouge = i < etapes.length ? etapes[i].phase === 'repli' : reduit;
      const reste = bouge ? resteAvantRepli(dernierPointage.current, performance.now(), PAUSE_AVANT_REPLI_MS) : 0;
      if (reste > 0) { departTimers.current[id] = setTimeout(suivante, reste); return; }
      if (i >= etapes.length) { delete departTimers.current[id]; tenues.current.delete(id); poserPhase(id, null); return; }
      if (etapes[i].phase === 'repli' && repliActif.current) { enAttenteDeRepli.current.push(suivante); return; }
      const { phase, ms } = etapes[i++];
      if (phase === 'tenue') tenues.current.set(id, { suivante, ms }); else tenues.current.delete(id);
      poserPhase(id, phase);
      if (phase === 'repli') {
        const el = elementDeLigne(id);
        repliActif.current = { id, poses: el ? remonterDUnBloc(el, ms) : [] };
      }
      departTimers.current[id] = setTimeout(suivante, ms);
    };
    clearTimeout(departTimers.current[id]);
    suivante();
  };
  const annulerDepart = (id) => { clearTimeout(departTimers.current[id]); delete departTimers.current[id]; tenues.current.delete(id); poserPhase(id, null); };
  // Fin d'un repli : la ligne vient d'être retirée (commit React) — les déplacements s'effacent AVANT que l'image soit peinte,
  // donc rien ne bouge à l'écran. Puis le repli suivant, s'il attendait : il mesure la page telle qu'elle est maintenant.
  useLayoutEffect(() => {
    const r = repliActif.current;
    if (!r || depart.has(r.id)) return;
    effacerDecalages(r.poses);
    repliActif.current = null;
    const suivant = enAttenteDeRepli.current.shift();
    if (suivant) suivant();
  }, [depart]);
  // L'œil rouvert (ou le mois figé) pendant un départ : tout s'arrête, et ce qui avait commencé à remonter reprend sa place.
  useLayoutEffect(() => {
    if (hideActive) return;
    Object.keys(departTimers.current).forEach(id => clearTimeout(departTimers.current[id]));
    departTimers.current = {};
    arreterLeRepli();
    setDepart(prev => (prev.size ? new Map() : prev));
  }, [hideActive]);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null); // item en cours d'édition (null = création)

  // Ouverture pilotée depuis l'extérieur (kebab du compte courant) :
  // à chaque incrément du signal, on passe en mode création.
  useEffect(() => {
    if (openCreateSignal > 0) {
      setEditing(null);
      setShowForm(true);
    }
  }, [openCreateSignal]);

  const scope = `ops-${mKey}`;

  // Un TR auto est-il déjà présent dans le mois (ligne simple ou
  // composante dans un composite) ? Sert à n'afficher le bouton
  // "+ Tickets resto (auto)" que quand il manque encore.
  const hasTR = items.some(hasTRInItem);

  const updateItem = (idx, patch) => {
    const it = items[idx];
    if (hideActive && it && 'pointed' in patch) {
      const phase = depart.get(it.id);
      // En train de partir (fondu ou repli) : le geste n'a plus d'effet — la ligne ne revient pas à mi-chemin.
      if (phase && phase !== 'tenue') return;
      noterPointage(); // un geste de pointage : rien ne se replie avant la pause
      if (patch.pointed === true && !it.pointed) lancerDepart(it.id);
      else if (patch.pointed === false && phase === 'tenue') annulerDepart(it.id);
    }
    onChange(items.map((x, i) => i === idx ? { ...x, ...patch } : x));
  };
  const removeItem = (idx) => {
    // Les lignes TR auto peuvent être supprimées librement : le bouton
    // "+ Tickets resto (auto)" du footer permettra de les recréer.
    onChange(items.filter((_, i) => i !== idx));
  };
  const onDrop = (drop) => {
    let newRoot = performDrop(items, drop.source, drop);
    // v542 : si le retrait laisse le composite source avec UNE seule
    // composante, on PROPOSE sa dissolution en ligne simple (choix
    // utilisateur, comme dans le formulaire). Oui = dissout (la composante
    // devient une ligne simple) ; Non = garde le composite à 1 composante.
    const parent = drop.source.parentItem;
    if (parent) {
      const after = newRoot.find(x => x.id === parent.id);
      if (after && Array.isArray(after.components) && after.components.length === 1) {
        const only = after.components[0];
        if (confirm(`« ${after.label} » n'a plus qu'une seule ligne (${only.label || 'sans libellé'}).\n\nDissoudre le composite en ligne simple ?`)) {
          newRoot = newRoot.map(x => {
            if (x.id !== parent.id) return x;
            const s = { ...x, label: only.label, amount: only.amount };
            if (only.isTRRefund) s.isTRRefund = true; else delete s.isTRRefund;
            delete s.components;
            delete s.isComposite;
            return s;
          });
        }
      }
    }
    onChange(newRoot);
  };

  // Ajoute une ligne TR auto au mois courant. Le montant est pré-rempli
  // depuis trRefundAmount (calculé par le parent à partir du mois
  // précédent). updateTRRefundsForMonth confirmera/recalculera ensuite.
  const addTrRefund = () => {
    onChange([...items, { id: uid(), label: 'Tickets resto', amount: trRefundAmount, type: 'out', isTRRefund: true, pointed: false }]);
  };

  // Soumission de la modale OperationForm — création ou édition.
  const submitForm = (data) => {
    // Type "Paiement TR" choisi → la ligne va dans la liste des tickets resto.
    if (data.type === 'tr') {
      const trItem = { id: editing ? editing.id : uid(), label: data.label, amount: data.amount };
      if (data.date) trItem.date = data.date;
      if (data.note) trItem.note = data.note; // v596 : commentaire optionnel
      if (editing) {
        // Déplacement opération → TR : retrait des opérations + ajout aux TR,
        // en une seule mise à jour (atomique) côté parent.
        onMoveToTr && onMoveToTr(editing.id, trItem);
      } else if (onAddTr) {
        onAddTr(trItem);
      }
      setShowForm(false);
      setEditing(null);
      return;
    }
    if (editing) {
      // v542 : composite réduit à UNE composante via le formulaire → on
      // propose la dissolution en ligne simple (même choix qu'au glissé).
      const comps = data.components || [];
      const oneComp = data.isComposite && comps.length === 1;
      const dissolve = oneComp && confirm(`Ce composite n'a plus qu'une seule ligne (${comps[0].label || 'sans libellé'}).\n\nDissoudre en ligne simple ?`);
      // Édition : on cherche par id et on applique le patch.
      onChange(items.map(it => {
        if (it.id !== editing.id) return it;
        // Si le type change, on conserve pointed. Bascule composite/simple :
        // on réinitialise composants en cohérence.
        const next = { ...it, type: data.type, label: data.label };
        // v596 : commentaire optionnel — on l'écrit, ou on le retire si vidé.
        if (data.note) next.note = data.note;
        else delete next.note;
        // Date : soit on l'écrit, soit on la retire si vide (et datesMode actif)
        if (data.date) next.date = data.date;
        else delete next.date;
        if (oneComp && dissolve) {
          // Dissolution : la ligne reprend le nom + montant de la composante.
          delete next.isComposite;
          delete next.components;
          next.label = comps[0].label;
          next.amount = comps[0].amount;
        } else if (data.isComposite) {
          next.isComposite = true;
          next.components = comps;
          next.amount = r2(comps.reduce((s, c) => s + (c.amount || 0), 0));
        } else {
          delete next.isComposite;
          delete next.components;
          next.amount = data.amount;
        }
        return next;
      }));
      allumerLigne(`op-${editing.id}`); // la ligne modifiée s'allume (rang 3, 23/11/2026)
    } else {
      // Création : nouvel item en fin de liste.
      const base = { id: uid(), label: data.label, pointed: false, type: data.type };
      if (data.date) base.date = data.date;
      if (data.note) base.note = data.note; // v596 : commentaire optionnel
      const comps = data.components || [];
      const oneComp = data.isComposite && comps.length === 1;
      // v542 : un « composite » à une seule ligne créé au formulaire → on
      // propose de créer une ligne simple à la place.
      const dissolve = oneComp && confirm(`Ce composite n'a qu'une seule ligne (${comps[0].label || 'sans libellé'}).\n\nCréer une ligne simple à la place ?`);
      if (oneComp && dissolve) {
        base.label = comps[0].label;
        base.amount = comps[0].amount;
      } else if (data.isComposite) {
        base.isComposite = true;
        base.components = comps;
        base.amount = r2(comps.reduce((s, c) => s + (c.amount || 0), 0));
      } else {
        base.amount = data.amount;
      }
      onChange([...items, base]);
      allumerLigne(`op-${base.id}`); // la ligne créée s'allume, et la page défile vers elle si besoin (rang 3, 23/11/2026)
    }
    setShowForm(false);
    setEditing(null);
  };

  const openCreate = () => { setEditing(null); setShowForm(true); };
  const openEdit = (item) => { setEditing(item); setShowForm(true); };

  return (
    <div className={`section-block ops-c${datesMode ? ' mode-dates' : ''}`}>
      {/* MODERNISATION C' (maquette cartes2.html, écran « compte courant ») : la liste n'est plus dans une carte ; son
          titre « Opérations » porte l'œil et le bouton « + Nouvelle », qui remplace « + Nouvelle opération » du bas. */}
      <div className="section-header">
        <h2 className="ops-titre">Opérations</h2>
        <div className="ops-outils">
        {/* PASTILLE œil+compteur fusionnés (v515, maquette Mockup-Oeil-
            Compteur-Compact, forme B) : LE contrôle unique du masquage.
            TOUJOURS visible sur un mois actif (v516) : on peut ARMER le
            masquage dès la création du mois — au premier pointage, la
            ligne disparaît aussitôt. Le compteur ne s'affiche que quand
            des lignes sont effectivement masquées. Absente sur mois figé. */}
        {!frozen && (
          <button
            className={`ops-eye-pill${hideActive ? ' on' : ''}`}
            onClick={() => setHidePointed(!hidePointed)}
            title={hideActive ? 'Afficher les lignes pointées' : 'Masquer les lignes pointées'}
            aria-pressed={!hidePointed}
          >
            {/* v551 — aperçu au survol : au REPOS l'icône montre l'état
                courant, au SURVOL elle bascule vers le résultat du clic
                (accord avec l'infobulle). La commutation se fait en CSS,
                cantonnée aux appareils à survol réel (@media hover) : le
                tactile garde l'état courant, sans clignotement au tap. */}
            <span className="eye-ico eye-ico-rest"><Icon name={hideActive ? 'eyeOff' : 'eye'} size={13} /></span>
            <span className="eye-ico eye-ico-hover"><Icon name={hideActive ? 'eye' : 'eyeOff'} size={13} /></span>
            {/* Libellé sur ordinateur seulement (maquette C') : sur téléphone, l'icône seule tient dans la ligne. */}
            <span className="ops-eye-lib">{hideActive ? 'Afficher les pointées' : 'Masquer les pointées'}</span>
            {hideActive && pointedCount > 0 && <span className="num">{pointedCount}</span>}
          </button>
        )}
        {!frozen && (
          <button type="button" className="btn btn-accent ops-nouvelle" onClick={openCreate}>
            <Icon name="plus" size={15} /> Nouvelle
          </button>
        )}
        </div>
      </div>
      <div className="tx-list" ref={listeRef} style={{ '--amt-w': amountColVar(items) }}>
        {(datesMode ? sortItemsBySortKey(items, (it) => it.date || '') : items)
          .filter(item => !hideActive || !item.pointed || depart.has(item.id))
          .map((item) => {
          const idx = items.findIndex(x => x.id === item.id);
          const disp = getCheckingOpDisplay(item);
          const isComposite = item.isComposite || (item.components || []).length > 0;
          if (isComposite) {
            return (
              <CompositeTxRow
                key={item.id} item={item} variant={disp.variant}
                scope={scope} list={items} index={idx}
                expanded={!!expanded[item.id]}
                onToggle={() => setExpanded(p => ({ ...p, [item.id]: !p[item.id] }))}
                onUpdate={(patch) => updateItem(idx, patch)}
                onRemove={() => { if (confirm(`Supprimer "${item.label || 'cette ligne'}" et toutes ses composantes ?`)) removeItem(idx); }}
                onEdit={() => openEdit(item)}
                onDrop={onDrop}
                datesMode={datesMode}
                noDrag={noDrag}
                partant={hideActive && (depart.get(item.id) === 'sortie' || depart.get(item.id) === 'repli')}
                mKey={mKey}
              />
            );
          }
          return (
            <SimpleTxRow
              key={item.id}
              item={item}
              variant={disp.variant}
              scope={scope} list={items} index={idx}
              onUpdate={(patch) => updateItem(idx, patch)}
              onRemove={() => {
                const label = (item.label || '').trim() || 'cette ligne';
                if (confirm(`Supprimer "${label}" ?`)) removeItem(idx);
              }}
              onEdit={() => openEdit(item)}
              onDrop={onDrop}
              datesMode={datesMode}
              noDrag={noDrag}
              partant={hideActive && (depart.get(item.id) === 'sortie' || depart.get(item.id) === 'repli')}
              mKey={mKey}
            />
          );
        })}
        {items.length === 0 && (
          <EmptyState icon="list" title="Aucune opération pour ce mois" />
        )}
        {/* Tout est pointé : la liste masquée ne devient jamais un vide
            inquiétant (v509). */}
        {items.length > 0 && hideActive && items.every(it => it.pointed) && depart.size === 0 && (
          <div className="ops-all-done">
            <div className="ops-all-done-big">✓ Tout est pointé</div>
            {pointedCount} ligne{pointedCount > 1 ? 's' : ''} masquée{pointedCount > 1 ? 's' : ''} — la pastille en haut les affiche.
          </div>
        )}
      </div>
      {trEnabled && !hasTR && (
        <div className="section-footer" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn-add" onClick={addTrRefund}><Icon name="plus" size={14} /> Tickets resto (auto)</button>
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Modifier une opération' : 'Nouvelle opération'} icon="creditCard" subtitle={`Compte courant · ${monthLabel(mKey)}`} onClose={() => { setShowForm(false); setEditing(null); }}>
          <OperationForm
            showToast={showToast}
            initial={editing}
            onSubmit={submitForm}
            trEnabled={trEnabled}
            hasGlobalTRRefund={hasTR}
            trRefundAmount={trRefundAmount}
            datesMode={datesMode}
            mKey={mKey}
            initialType="out"
            allowTr={false}
            onDelete={editing ? () => {
              const label = (editing.label || '').trim() || 'cette ligne';
              const msg = editing.isComposite
                ? `Supprimer "${label}" et toutes ses composantes ?`
                : `Supprimer "${label}" ?`;
              if (!confirm(msg)) return;
              onChange(items.filter(it => it.id !== editing.id));
              setShowForm(false);
              setEditing(null);
            } : undefined}
          />
        </Modal>
      )}
    </div>
  );
}

// ============================================================
//  OperationForm — Modale création/édition d'une opération
//  Sélecteur Entrée/Sortie (icône colorée), libellé, montant,
//  toggle "Ligne composite". En composite, liste éditable de
//  composantes (label + montant) avec total calculé.
// ============================================================
// ⚠️ `showToast` est requis depuis le 10/08/2026 : c'est par lui que passent les
// refus de saisie (cf. `REFUS` dans utils.js). Il descend de `CheckingView` via
// `OpsSection`/`TrSection` — deux niveaux, aucun n'en disposait avant.
// `trSeul` (modernisation C', 14/11/2026) : la fenêtre « Nouveau paiement TR », ouverte depuis « Tickets resto payés ».
// Le type est fixé, donc pas de sélecteur. En MODIFICATION d'un paiement, le sélecteur revient : c'est lui qui permet de
// déplacer un paiement TR vers les opérations du mois.
function OperationForm({ initial, onSubmit, onDelete, trEnabled, hasGlobalTRRefund, trRefundAmount = 0, datesMode, mKey, initialType = 'out', allowTr = false, trSeul = false, showToast }) {
  const isEdit = !!initial;
  const isTRAuto = isEdit && initial.isTRRefund && !initial.isComposite;
  const initIsComposite = !!(initial?.isComposite || (initial?.components || []).length > 0);
  // L'opération en cours d'édition contient-elle déjà un TR auto ? Si oui,
  // on ne le compte pas comme "global" (sinon on ne pourrait jamais en
  // remettre un, même après l'avoir retiré ici).
  const editingHadTRComp = isEdit && (initial.components || []).some(c => c.isTRRefund);

  const [type, setType] = useState(initial?.type || initialType);
  // Le composite n'a pas de sens pour un paiement TR : on le masque dans ce mode.
  const isTr = type === 'tr';
  const [label, setLabel] = useState(initial?.label || '');
  const [amount, setAmount] = useState(initial?.amount ?? '');
  const [date, setDate] = useState(initial?.date || '');
  const [isComposite, setIsComposite] = useState(initIsComposite);
  const [components, setComponents] = useState(() => {
    if (initIsComposite && initial.components) {
      return initial.components.map(c => ({ ...c }));
    }
    return [{ id: uid(), label: '', amount: '' }];
  });
  const [note, setNote] = useState(initial?.note || ''); // v596 : note optionnelle
  // v599 : la zone de note grandit avec le texte (jusqu'à 40 % de la hauteur
  // d'écran, puis défilement interne) au lieu d'une petite fenêtre fixe.
  const noteRef = useRef(null);
  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, Math.round(window.innerHeight * 0.4)) + 'px';
  }, [note]);

  // Détection de modification pour la confirmation de fermeture du Modal : couvre
  // aussi les changements non captés par input/change (sélecteur de type, date,
  // ajout/suppression de composante…).
  // 🔴 COMPARAISON EXACTE plutôt qu'un marquage à SENS UNIQUE (09/08/2026) :
  // avant, revenir aux valeurs d'origine laissait la confirmation de fermeture
  // se déclencher quand même. C'est le formulaire le plus riche de l'app — type,
  // libellé, montant, date, note, et des COMPOSANTES.
  // ⚠️ Les composantes se comparent par une sérialisation qui EXCLUT leur `id` :
  // celui d'une composante neuve est un `uid()` aléatoire, donc le comparer
  // rendrait le formulaire « modifié » dès l'ouverture. Montants au centime.
  const markDirty = React.useContext(ModalDirtyContext);
  const serieComposantes = (arr) => JSON.stringify((arr || []).map(c => ({
    label: (c.label || '').trim(),
    amount: r2(parseFloat(c.amount) || 0),
    isTRRefund: !!c.isTRRefund,
  })));
  const departComposantes = (initIsComposite && initial.components)
    ? initial.components : [{ label: '', amount: '' }];
  const opDirty = type !== (initial?.type || initialType)
    || (label || '').trim() !== (initial?.label || '').trim()
    || r2(parseFloat(amount) || 0) !== r2(parseFloat(initial?.amount) || 0)
    || date !== (initial?.date || '')
    || (note || '').trim() !== (initial?.note || '').trim()
    || isComposite !== initIsComposite
    || serieComposantes(components) !== serieComposantes(departComposantes);
  useEffect(() => { if (markDirty) markDirty(opDirty); }, [opDirty]); // eslint-disable-line

  // 🔴 Un composite SANS AUCUNE composante utilisable ne peut pas être soumis :
  // le submit filtre les composantes vides et fait `return` si la liste est vide
  // — un refus SILENCIEUX, le « clic sans effet ni explication » que le §10
  // refuse ailleurs. On grise le bouton et on dit pourquoi. Le filtre est
  // exactement celui du submit : une composante compte si elle a un libellé, un
  // montant non nul, ou si c'est un remboursement TR.
  const composantesUtiles = (components || []).filter(
    c => (c.label || '').trim() || (parseFloat(c.amount) || 0) !== 0 || c.isTRRefund).length;
  const compositeVide = isComposite && composantesUtiles === 0;
  // 🔴 RÈGLE DU CHAMP PORTEUR (arbitrage de l'utilisateur, 10/08/2026) : une ligne
  // sans libellé ET sans montant ne porte aucune information — elle s'afficherait
  // « — · 0,00 € ». On grise, et on dit pourquoi.
  // ⚠️ Ce n'est PAS le critère « rien n'a changé », dont le §10 dit qu'il ne
  // s'applique jamais en création. Celui-ci dit « la ligne serait vide », et vaut
  // donc aussi en ÉDITION — vider les deux champs d'une ligne existante produirait
  // la même ligne creuse. Ne pas fondre les deux critères.
  // ⚠️ Le libellé SEUL reste suffisant : c'est un choix délibéré du code (« Montant
  // vide → 0 … permet de créer une ligne uniquement avec un libellé »). On exige
  // l'un OU l'autre, jamais les deux.
  // ⚠️ En composite, le montant du parent est DÉRIVÉ des composantes : c'est
  // `compositeVide` qui juge, jamais le montant du parent — d'où le `!isComposite`.
  // ⚠️ `isTRAuto` est EXCLU, même exception que `confirmZeroAmount` : son montant est
  // `readOnly` et un 0 y est légitime (mois précédent sans ticket). Griser
  // proposerait de corriger un champ verrouillé.
  const videDePorteur = !isTRAuto && !isComposite
    && !(label || '').trim() && (parseFloat(amount) || 0) === 0;
  const compTotal = r2(components.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0));
  const hasTRInComponents = components.some(c => c.isTRRefund);
  // Bouton "+ Tickets resto (auto)" : visible quand on est en composite,
  // TR activé, pas encore de TR dans cette composite, et pas déjà présent
  // ailleurs dans le mois (sauf si on édite l'op qui en contenait un).
  const canAddTRComp = trEnabled && isComposite && !hasTRInComponents
    && (!hasGlobalTRRefund || editingHadTRComp);

  const updateComp = (idx, patch) => setComponents(cs => cs.map((c, i) => i === idx ? { ...c, ...patch } : c));
  const removeComp = (idx) => setComponents(cs => cs.filter((_, i) => i !== idx));
  const addComp = () => setComponents(cs => [...cs, { id: uid(), label: '', amount: '' }]);
  const addTrComp = () => setComponents(cs => [...cs, { id: uid(), label: 'Tickets resto', amount: trRefundAmount, isTRRefund: true }]);

  const submit = (e) => {
    e.preventDefault();
    // 🔴 REFUS ANNONCÉS (chantier du 10/08/2026, cf. `REFUS` dans utils.js). Le
    // bouton reste ACTIF : on refuse ici, par un toast, plutôt que de griser.
    // ⚠️ L'ORDRE compte : « rien n'a changé » d'abord, parce que c'est le seul cas
    // où l'on n'a rien à corriger — annoncer « un libellé est obligatoire » sur un
    // formulaire qu'on vient d'ouvrir sans y toucher serait à côté.
    if (isEdit && !opDirty) return refuser(showToast, REFUS.rienChange);
    if (isComposite) {
      if (compositeVide) return refuser(showToast, REFUS.composanteVide);
    } else if (videDePorteur) {
      return refuser(showToast, REFUS.libelleOuMontant);
    }
    const cleanDate = datesMode ? (date || '') : '';
    if (isTr) {
      // Paiement TR : ligne simple, aiguillée vers la liste des tickets resto
      // par la section parente (jamais composite).
      const a = parseFloat(amount);
      const safeAmount = Number.isFinite(a) ? r2(a) : 0;
      // Signalement du 0 (cf. utils.js) : c'est ICI qu'il fait le plus de
      // dégâts — un ticket à 0 au lieu de 12,20 € rend le remboursement du
      // mois suivant trop faible, en silence.
      if (!confirmZeroAmount(label, 'tr', safeAmount, isTRAuto)) return;
      onSubmit({ type: 'tr', label: (label || '').trim(), isComposite: false, amount: safeAmount, date: cleanDate, note: (note || '').trim() });
      return;
    }
    if (isComposite) {
      const cleanComps = components
        .filter(c => (c.label || '').trim() || (parseFloat(c.amount) || 0) !== 0 || c.isTRRefund)
        .map(c => ({ id: c.id || uid(), label: (c.label || '').trim(), amount: r2(parseFloat(c.amount) || 0), ...(c.isTRRefund ? { isTRRefund: true } : {}) }));
      // Filet : `compositeVide` a déjà refusé plus haut avec son message. Ce
      // `return` nu ne peut donc plus être atteint — on le garde par sécurité,
      // les deux prédicats devant rester d'accord.
      if (cleanComps.length === 0) return refuser(showToast, REFUS.composanteVide);
      onSubmit({ type, label: (label || '').trim(), isComposite: true, components: cleanComps, date: cleanDate, note: (note || '').trim() });
    } else {
      // Montant vide → 0 (au lieu de bloquer silencieusement le submit).
      // Permet de créer une ligne uniquement avec un libellé.
      const a = parseFloat(amount);
      const safeAmount = Number.isFinite(a) ? r2(a) : 0;
      // Signalement du 0 (cf. utils.js). C'est le formulaire où il apporte le
      // MOINS — un 0 y est immédiatement visible et sans effet sur les totaux
      // — mais avertir dans un formulaire et pas dans le voisin apprend à ne
      // pas faire confiance au signal. ⚠️ Si la confirmation s'avère pénible,
      // c'est ICI qu'il faudra la retirer d'abord, ni sur les TR ni sur les
      // récurrents.
      // C'est cette branche qui porte les lignes TR AUTO (type 'out' +
      // isTRRefund) : leur montant est calculé et readOnly, d'où `isTRAuto`.
      if (!confirmZeroAmount(label, 'operation', safeAmount, isTRAuto)) return;
      onSubmit({ type, label: (label || '').trim(), isComposite: false, amount: safeAmount, date: cleanDate, note: (note || '').trim() });
    }
  };

  const types = [
    { id: 'in',  label: 'Entrée', icon: 'arrowDown', color: 'var(--success-fonce)', bg: 'var(--success-light)', desc: 'Cash entrant' },
    { id: 'out', label: 'Sortie', icon: 'arrowUp',   color: 'var(--danger-fonce)', bg: 'var(--danger-light)',  desc: 'Cash sortant' },
  ];
  // 3e type "Paiement TR" : seulement si les tickets resto sont activés ET que
  // le contexte l'autorise (création, pas édition d'une opération existante).
  if (trEnabled && allowTr) {
    types.push({ id: 'tr', label: 'Paiement TR', icon: 'utensils', color: 'var(--warning-fonce)', bg: 'var(--warning-light)', desc: 'Ticket resto payé' });
  }

  return (
    <form noValidate onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Sélecteur de type : grille 2 colonnes (Entrée/Sortie), « Paiement TR »
          en pleine largeur sur sa propre ligne. */}
      {!trSeul && <ChoixType types={types} value={type} onChange={setType} compact />}

      {/* Toggle composite — masqué en mode Paiement TR (composite sans objet). */}
      {!isTr ? (
        <div className="settings-groupe">
          <ModuleToggleRow label="Ligne composite" hint="Décompose la ligne en plusieurs composantes." enabled={isComposite} onChange={setIsComposite} disabled={isTRAuto} />
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--warning-fonce)', background: 'var(--warning-light)', border: '1px solid #fcd9a3', borderRadius: 'var(--r-touche)', padding: '9px 12px' }}>
          <Icon name="utensils" size={14} /> Comptabilisé dans les tickets resto du mois.
        </div>
      )}

      {/* Libellé */}
      <div>
        <label className="label">Libellé</label>
        <input
          type="text"
          className="input"
          value={label}
          placeholder={isTr ? 'ex: Carrefour, Boulangerie…' : (type === 'in' ? 'ex: Salaire, Remboursement…' : 'ex: Loyer, Courses…')}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>

      {/* Date (uniquement si la gestion des dates est activée). */}
      {datesMode && (
        <div>
          <label className="label">Date <span className="aide-c">facultative</span></label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <DateInputPicker value={date} onChange={setDate} />
            </div>
            {date && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDate('')}
                style={{ flexShrink: 0 }}
              >Effacer</button>
            )}
          </div>
        </div>
      )}

      {/* Montant ou Composantes (en mode TR : toujours montant simple) */}
      {(!isComposite || isTr) ? (
        <div>
          <label className="label">Montant<AideChamp>{isTRAuto && 'Cette ligne est calculée automatiquement à partir des tickets resto du mois précédent.'}</AideChamp></label>
          {isTr ? (
            <div className="unite-eur">
              <SignedAmountField
                value={amount}
                onChange={setAmount}
                naturalExpense={false}
                isTR
                readOnly={isTRAuto}
                block
              />
            </div>
          ) : (
            <div className="unite-eur">
              <AmountInput
                value={amount}
                onChange={setAmount}
                className="input"
                placeholder="0.00"
                readOnly={isTRAuto}
                noNegative
                title={isTRAuto ? 'Calculé automatiquement à partir des TR du mois précédent' : undefined}
              />
            </div>
          )}
        </div>
      ) : (
        <div>
          <label className="label">Composantes</label>
          <div className="modal-comp-list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {components.map((c, idx) => {
              // Couleur de la composante selon son SIGNE RÉEL : une composante
              // négative est un crédit (vert « + ») même dans une composite de
              // sortie ; positive = dépense (rouge « − »). TR auto = ambre.
              const cAmt = parseFloat(c.amount) || 0;
              const compIsCredit = (type !== 'in') ? (cAmt < 0) : (cAmt >= 0);
              const compVariant = c.isTRRefund ? 'tr' : (compIsCredit ? 'income' : 'expense');
              return (
              <div key={c.id || idx} className={`modal-comp-row modal-comp-row--${compVariant}`}>
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  value={c.label || ''}
                  placeholder={c.isTRRefund ? 'Tickets resto' : 'Libellé'}
                  onChange={(e) => updateComp(idx, { label: e.target.value })}
                />
                <SignedAmountField
                  value={c.amount ?? ''}
                  naturalExpense={type !== 'in'}
                  isTR={!!c.isTRRefund}
                  readOnly={!!c.isTRRefund}
                  noCurrency
                  onChange={(n) => updateComp(idx, { amount: n })}
                />
                <button
                  type="button"
                  className="tx-delete"
                  onClick={() => removeComp(idx)}
                  title="Supprimer la composante"
                  aria-label="Supprimer la composante"
                ><Icon name="trash" size={17} /></button>
              </div>
              );
            })}
            <div className="ajouts-comp">
              <button type="button" className="btn-add" onClick={addComp}><Icon name="plus" size={14} /> Composante</button>
              {canAddTRComp && (
                <button type="button" className="btn-add" onClick={addTrComp}><Icon name="plus" size={14} /> Tickets resto (auto)</button>
              )}
            </div>
          </div>
          <div className="total-fen"><span>Total calculé</span><b className="num">{eur(compTotal)}</b></div>
        </div>
      )}

      <div>
        <label className="label">Note <span className="aide-c">facultative</span></label>
        <div className="note-field">
          <textarea
            ref={noteRef}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Une note sur cette opération…"
            style={{ resize: 'none', minHeight: 56, maxHeight: '40vh', overflowY: 'auto' }}
          />
        </div>
      </div>

      <div className="form-actions">
        <button type="submit" className={`btn btn-accent btn-lg${isTr ? ' btn-tr' : ''}`}>{isEdit ? 'Modifier' : 'Ajouter'}</button>
        {isEdit && onDelete && (
          <button type="button" className="btn-delete-line" onClick={onDelete}>
            <Icon name="trash" size={14} /> Supprimer
          </button>
        )}
      </div>
    </form>
  );
}

// Plus d'ouverture de la modification au clic / toucher du libellé (15/11/2026, décision de l'utilisateur : « il y a un bouton
// crayon, ce n'est pas pour rien ») — elle datait de la v1140, quand la ligne n'avait plus de crayon. Seul le crayon modifie.

// RATTRAPAGE DU TOUCHER DÉTOURNÉ PAR iOS (10/12/2026). Quand on pointe très vite, iOS envoie parfois le clic d'un toucher sur
// la case du toucher PRÉCÉDENT : elle se recoche ou se redécoche, et la case visée ne bouge pas. Vu avec un témoin dans trois
// vidéos iPhone (anneaux violets) ; `touch-action: manipulation` (styles.css, `.tx-check-hit`) l'a rendu rare, pas nul.
// On NE remplace PAS le clic d'iOS — refusé par l'utilisateur : un raté de notre part cocherait la mauvaise ligne sans que ça se
// voie. On n'agit que dans le cas d'erreur, reconnaissable à coup sûr :
//   - le doigt s'est posé ET levé sur une case B, sans glisser (> 10 px) ni être repris par un défilement (pointercancel) ;
//   - le clic arrive sur une AUTRE case A, celle qui vient de recevoir le clic précédent, moins de 0,5 s avant.
// Alors ce clic est avalé et rejoué sur B : il passe par React et par le verrou du mois figé, comme un vrai clic. Hors de ce cas,
// rien ne change (souris, clavier, défilement, toucher hors d'une case, double toucher sur la même case). Hors de React à dessein :
// un écouteur posé une fois sur `document`, en capture, AVANT la racine de React.
// Vu sur l'iPhone avec un témoin (DEV v1361-v1362, retiré en v1363) : cinq clics détournés en deux vidéos, tous rattrapés.
const RATTRAPAGE = { pose: false, toucher: null, dernierClic: null, rejeu: false };
const RATTRAPAGE_FENETRE_MS = 500;
const RATTRAPAGE_GLISSE_PX = 10;
function caseDuToucher(cible) { return cible && cible.closest ? cible.closest('.tx-check-hit') : null; }
function poserRattrapageToucher() {
  if (RATTRAPAGE.pose || typeof document === 'undefined') return;
  RATTRAPAGE.pose = true;
  document.addEventListener('pointerdown', (e) => {
    RATTRAPAGE.toucher = e.pointerType !== 'touch' ? null
      : { id: e.pointerId, x: e.clientX, y: e.clientY, cible: caseDuToucher(e.target), leve: false, annule: false, servi: false, rejoue: false };
  }, true);
  document.addEventListener('pointermove', (e) => {
    const t = RATTRAPAGE.toucher;
    if (t && t.id === e.pointerId && Math.hypot(e.clientX - t.x, e.clientY - t.y) > RATTRAPAGE_GLISSE_PX) t.annule = true;
  }, true);
  document.addEventListener('pointercancel', (e) => {
    const t = RATTRAPAGE.toucher;
    if (t && t.id === e.pointerId) t.annule = true;
  }, true);
  document.addEventListener('pointerup', (e) => {
    const t = RATTRAPAGE.toucher;
    if (!t || t.id !== e.pointerId || t.annule || !t.cible) return;
    t.leve = true;
  }, true);
  document.addEventListener('click', (e) => {
    const h = caseDuToucher(e.target);
    if (!h || RATTRAPAGE.rejeu) return;
    const t = RATTRAPAGE.toucher, d = RATTRAPAGE.dernierClic;
    if (t && t.leve && !t.annule && !t.servi && t.cible && t.cible !== h && t.cible.isConnected
        && d && d.el === h && e.timeStamp - d.t < RATTRAPAGE_FENETRE_MS) {
      e.preventDefault();
      e.stopPropagation();
      t.servi = true;
      t.rejoue = true;
      RATTRAPAGE.rejeu = true;
      try { t.cible.click(); } finally { RATTRAPAGE.rejeu = false; }
      RATTRAPAGE.dernierClic = { el: t.cible, t: e.timeStamp };
      return;
    }
    // Si iOS envoyait EN PLUS le vrai clic sur B après le rejeu, il basculerait B une seconde fois : on l'avale.
    if (t && t.rejoue && h === t.cible) { e.preventDefault(); e.stopPropagation(); return; }
    if (t && h === t.cible) t.servi = true;
    RATTRAPAGE.dernierClic = { el: h, t: e.timeStamp };
  }, true);
}

// LE REPLI « D'UN BLOC » d'une ligne qui part (10/12/2026, `decalagesDuRepli` dans utils.js pour le pourquoi). La ligne, déjà
// effacée, garde sa place ; ce qui la suit remonte de sa hauteur RÉELLE (une ligne composée ouverte est plus haute qu'une ligne
// simple) — ou, page défilée jusqu'en bas, ce qui la précède descend. Seul `transform` change pendant les 0,25 s : la page n'est
// pas recalculée à chaque image, c'est ce qui manquait à l'iPhone en mode économie d'énergie.
// Ce qui se déplace : à chaque niveau, de la ligne jusqu'à ce qui fait défiler la page, les voisins d'avant ou d'après. Ce qui
// défile n'est pas le même partout (mesuré le 10/12/2026) : `html` à l'ordinateur, `main.main-container` au téléphone. Jamais un élément `fixed`,
// `sticky` ou `absolute` (la barre du bas, une fenêtre, un en-tête collé ne suivent pas le défilement), ni un voisin qui en
// CONTIENT un : un `transform` ferait de lui leur repère et les emporterait. Styles posés hors de React, gardés pour être rendus
// tels quels par `effacerDecalages`. Renvoie [{ el, dy, transform, transition }].
function hauteurDansLeFlux(el) {
  const r = el.getBoundingClientRect();
  const suivant = el.nextElementSibling;
  if (suivant) return suivant.getBoundingClientRect().top - r.top;
  const cs = getComputedStyle(el);
  return r.height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
}
function horsDuFlux(el) {
  const cs = getComputedStyle(el);
  return cs.display === 'none' || cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute';
}
function contientUnFixe(el) {
  const tous = el.getElementsByTagName('*');
  for (let i = 0; i < tous.length; i++) {
    const p = getComputedStyle(tous[i]).position;
    if (p === 'fixed' || p === 'sticky') return true;
  }
  return false;
}
function defileurDe(el) {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if (o === 'auto' || o === 'scroll') return n;
  }
  return document.scrollingElement || document.documentElement;
}
function remonterDUnBloc(el, ms) {
  const page = defileurDe(el);
  const { dessus, dessous } = decalagesDuRepli(hauteurDansLeFlux(el), page.scrollTop, page.scrollHeight - page.scrollTop - page.clientHeight);
  const poses = [];
  for (let n = el; n !== page && n.parentElement; n = n.parentElement) {
    let apres = false;
    for (let v = n.parentElement.firstElementChild; v; v = v.nextElementSibling) {
      if (v === n) { apres = true; continue; }
      const dy = apres ? dessous : dessus;
      if (!dy || horsDuFlux(v)) continue;
      // Les lignes de la liste n'ont ni fenêtre ni barre : pas besoin d'y chercher (une liste longue = beaucoup d'éléments).
      if (n !== el && contientUnFixe(v)) continue;
      poses.push({ el: v, dy, transform: v.style.transform, transition: v.style.transition });
    }
  }
  poses.forEach(p => { p.el.style.transition = 'none'; p.el.style.transform = 'translateY(0px)'; });
  void el.offsetHeight; // fixe le point de départ avant la transition
  poses.forEach(p => { p.el.style.transition = `transform ${ms}ms ease`; p.el.style.transform = `translateY(${p.dy}px)`; });
  return poses;
}
// Rend à chacun son style d'avant, SANS animation (`transition: none` le temps d'un recalcul) : appelé dans l'image où la ligne
// est retirée, il compense exactement le retrait.
function effacerDecalages(poses) {
  if (!poses || !poses.length) return;
  poses.forEach(p => { p.el.style.transition = 'none'; p.el.style.transform = p.transform; });
  void document.documentElement.offsetHeight;
  poses.forEach(p => { p.el.style.transition = p.transition; });
}

function SimpleTxRow({ item, variant, scope, list, index, onUpdate, onRemove, onEdit, onDrop, datesMode, mKey, noDrag = false, partant = false }) {
  // En mode dates OU mois figé (noDrag, v489) : pas de drag handle ni de
  // drop target — plus d'attribut draggable, de curseur de prise ni
  // d'info-bulle « Glisser pour réorganiser ».
  const dndOff = datesMode || noDrag;
  const dragRef = useDragHandle({ scope, list, index, item });
  const dropRef = useDropTarget({ scope, list, index, item }, onDrop);
  const rowRef = dndOff ? null : dropRef;
  const handleRef = dndOff ? null : dragRef;
  const labelText = (item.label || '').trim();
  return (
    <div ref={rowRef} data-locate={`op-${item.id}`} className={`tx-row ${onEdit ? 'with-edit' : ''} ${item.pointed ? '' : 'unpointed'} ${item.isTRRefund ? 'auto' : ''} ${partant ? 'depart-efface' : ''}`}>
      <span ref={handleRef} className={`tx-icon tx-grip ${variant} ${dndOff ? 'no-drag' : ''}`} title={dndOff ? '' : 'Glisser pour réorganiser'}><Icon name="poignee" size={14} /></span>
      {/* Zone de tap élargie (v538, idée 10) : toute la hauteur de la
          colonne, sans déborder sur la poignée — plus facile au pouce. */}
      <div className="tx-check-hit" onClick={() => onUpdate({ pointed: !item.pointed })} title={item.pointed ? 'Pointé' : 'Prévisionnel'}>
        <div className={`tx-check ${item.pointed ? 'checked' : ''}`} />
      </div>
      <div className="op-main" title={item.label || ''}>
        <span className="op-label">
          {labelText || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>(sans libellé)</span>}
        </span>
        {item.note && <InfoTip iconName="comment" size={13} label={item.note} className="op-note" popClassName="infotip-pop--wrap" />}
        {datesMode && item.date && (
          <span className="op-date">{fmtDate(item.date)}</span>
        )}
      </div>
      <div className="tx-amount-wrap">
        <input
          type="text"
          className="tx-amount"
          value={fmtSigned(variant, item.amount || 0)}
          readOnly
          title={item.isTRRefund ? 'Calculé automatiquement à partir des TR du mois précédent' : 'Cliquer sur le crayon pour modifier'}
          style={{ cursor: 'default' }}
          onMouseDown={(e) => e.preventDefault()}
        />
        <span className="tx-currency">€</span>
      </div>
      {onEdit && (
        <button className="tx-edit" onClick={onEdit} title="Modifier">
          <Icon name="pencil" size={12} />
        </button>
      )}
    </div>
  );
}

function CompositeTxRow({ item, variant, scope, list, index, expanded, onToggle, onUpdate, onRemove, onEdit, onDrop, datesMode, mKey, noDrag = false, partant = false }) {
  const total = r2((item.components || []).reduce((s, c) => s + (c.amount || 0), 0));
  // Sync amount si drift
  useEffect(() => {
    if (total !== item.amount) onUpdate({ amount: total });
  }, [total]);

  // Mode dates OU mois figé (noDrag, v489) : D&D entièrement désactivé.
  const dndOff = datesMode || noDrag;
  const dragRef = useDragHandle({ scope, list, index, item });
  const dropRef = useDropTarget({ scope, list, index, item }, onDrop);
  const rowRef = dndOff ? null : dropRef;
  const handleRef = dndOff ? null : dragRef;

  const labelText = (item.label || '').trim();
  return (
    <div className={`tx-composite-wrap ${expanded ? 'expanded' : ''} ${item.pointed ? '' : 'unpointed'} ${partant ? 'depart-efface' : ''}`}>
      <div ref={rowRef} data-locate={`op-${item.id}`} className={`tx-row composite-row ${onEdit ? 'with-edit' : ''} ${item.pointed ? '' : 'unpointed'}`}>
        <span ref={handleRef} className={`tx-icon tx-grip ${variant || 'expense'} ${dndOff ? 'no-drag' : ''}`} title={dndOff ? '' : 'Glisser pour réorganiser'}><Icon name="poignee" size={14} /></span>
        <div className="tx-check-hit" onClick={() => onUpdate({ pointed: !item.pointed })} title={item.pointed ? 'Pointé' : 'Prévisionnel'}>
          <div className={`tx-check ${item.pointed ? 'checked' : ''}`} />
        </div>
        <div className="op-main" title={item.label || ''}>
          <span className="op-label-chevron">
            <span className="op-label">
              {labelText || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>(sans libellé)</span>}
            </span>
            <button className="composite-chevron" onClick={onToggle} title={expanded ? 'Replier' : 'Déplier les composantes'}><Icon name="chevronDown" size={12} /></button>
          </span>
          {item.note && <InfoTip iconName="comment" size={13} label={item.note} className="op-note" popClassName="infotip-pop--wrap" />}
          <span className="composite-tag" title="Ligne composite">Composite</span>
          {datesMode && item.date && (
            <span className="op-date">{fmtDate(item.date)}</span>
          )}
        </div>
        <div className="tx-amount-wrap">
          <input type="text" className="tx-amount" value={fmtSigned(variant, total)} readOnly title="Calculé automatiquement" style={{ cursor: 'default' }} onMouseDown={(e) => e.preventDefault()} />
          <span className="tx-currency">€</span>
        </div>
        {onEdit && (
          <button className="tx-edit" onClick={onEdit} title="Modifier">
            <Icon name="pencil" size={12} />
          </button>
        )}
      </div>
      <div className="composite-comps">
        {(item.components || []).map((c, ci) => (
          <CompositeComponentRow
            key={c.id || ci}
            c={c} parent={item} variant={variant}
            scope={scope} list={item.components} index={ci}
            onDrop={onDrop}
            withEdit={!!onEdit}
            noDrag={dndOff}
          />
        ))}
        {/* L'ajout et la suppression de composantes se font via la modale
            d'édition (crayon sur la ligne parente). */}
      </div>
    </div>
  );
}

function CompositeComponentRow({ c, parent, variant, scope, list, index, onDrop, withEdit, noDrag = false }) {
  const dragRefRaw = useDragHandle({ scope, list, index, item: c, parentItem: parent });
  const dropRefRaw = useDropTarget({ scope, list, index, item: c, parentItem: parent, noNest: true }, onDrop);
  const dragRef = noDrag ? null : dragRefRaw;
  const dropRef = noDrag ? null : dropRefRaw;
  // Affichage selon le SIGNE RÉEL : une composante négative est un crédit
  // (icône verte, « + ») même dans une composite de sortie ; positive = dépense
  // (rouge, « − »). TR refund (négatif) → « + » en ambre.
  const a = c.amount || 0;
  const naturalExpense = (variant || 'expense') !== 'income';
  const effCredit = naturalExpense ? (a < 0) : (a >= 0);
  const signVariant = effCredit ? 'income' : 'expense';
  const compVariant = c.isTRRefund ? 'tr' : signVariant;
  return (
    <div ref={dropRef} className={`composite-comp-row ${withEdit ? 'with-edit' : ''}`}>
      <span ref={dragRef} className={`tx-icon tx-grip ${compVariant}${noDrag ? ' no-drag' : ''}`} title={noDrag ? '' : 'Glisser pour réorganiser'}><Icon name="poignee" size={14} /></span>
      <input
        type="text"
        value={c.label || ''}
        placeholder={c.isTRRefund ? 'Tickets resto' : 'Libellé'}
        readOnly
        style={{ cursor: 'default' }}
        title={c.label || 'Cliquer sur le crayon de la ligne parente pour modifier'}
      />
      <div className="tx-amount-wrap">
        <input
          type="text"
          className={`tx-amount ${c.isTRRefund ? 'tr-auto' : ''}`}
          value={fmtSigned(signVariant, c.amount || 0)}
          readOnly
          style={{ cursor: 'default' }}
          title={c.isTRRefund
            ? 'Calculé automatiquement à partir des TR du mois précédent'
            : 'Cliquer sur le crayon de la ligne parente pour modifier'}
          onMouseDown={(e) => e.preventDefault()}
        />
        <span className="tx-currency">€</span>
      </div>
      {/* Cellule fantôme pour aligner le montant de la composante sur celui de
          la ligne composite parente (qui a un crayon en dernière colonne).
          L'édition d'une composante se fait via la modale (crayon parent). */}
      {withEdit && <span aria-hidden="true" />}
    </div>
  );
}

function TrSection({ items, trStats, onChange, mKey, datesMode, openCreateSignal = 0, onAddOperation, onMoveToOps, noDrag = false, frozen = false, showToast }) {
  const scope = `tr-${mKey}`;
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);

  // Ouverture pilotée depuis l'extérieur (kebab du compte courant) :
  // à chaque incrément du signal, on passe en mode création.
  useEffect(() => {
    if (openCreateSignal > 0) {
      setEditing(null);
      setShowForm(true);
    }
  }, [openCreateSignal]);

  const updateItem = (idx, patch) => onChange(items.map((it, i) => i === idx ? { ...it, ...patch } : it));
  const removeItem = (idx) => onChange(items.filter((_, i) => i !== idx));
  const onDrop = (drop) => {
    const newRoot = performDrop(items, drop.source, drop);
    onChange(newRoot);
  };

  // Soumission de la modale unifiée OperationForm (création OU édition).
  // - type "tr" → reste dans la liste TR (mise à jour sur place ou ajout).
  // - type "in"/"out" → part dans les opérations classiques. En édition c'est
  //   un déplacement TR → opération (retrait des TR + ajout aux opérations en
  //   une seule mise à jour atomique côté parent).
  const submitForm = (data) => {
    const cleanDate = datesMode ? (data.date || '') : '';
    if (data.type === 'tr') {
      const trItem = { id: editing ? editing.id : uid(), label: data.label, amount: data.amount };
      if (cleanDate) trItem.date = cleanDate;
      if (data.note) trItem.note = data.note; // v596 : commentaire optionnel
      if (editing) {
        onChange(items.map(it => it.id === editing.id ? trItem : it));
      } else {
        onChange([...items, trItem]);
      }
      allumerLigne(`tr-${trItem.id}`); // dans la fenêtre des tickets resto (rang 3, 23/11/2026)
    } else {
      const opItem = { id: editing ? editing.id : uid(), label: data.label, pointed: false, type: data.type };
      if (cleanDate) opItem.date = cleanDate;
      if (data.note) opItem.note = data.note; // v596 : commentaire optionnel
      if (data.isComposite) {
        opItem.isComposite = true;
        opItem.components = data.components;
        opItem.amount = r2((data.components || []).reduce((s, c) => s + (c.amount || 0), 0));
      } else {
        opItem.amount = data.amount;
      }
      if (editing) {
        onMoveToOps && onMoveToOps(editing.id, opItem);
      } else if (onAddOperation) {
        onAddOperation(opItem);
      }
    }
    setShowForm(false);
    setEditing(null);
  };

  const openCreate = () => { setEditing(null); setShowForm(true); };
  const openEdit = (item) => { setEditing(item); setShowForm(true); };

  return (
    <div className={`section-block${datesMode ? ' mode-dates' : ''}`}>
      {/* v576 : pas d'en-tête interne — TrSection ne vit plus que dans la popup
          « Tickets resto payés — {mois} », dont le titre suffit (même principe
          que la modale des opérations récurrentes). */}
      <div className="tx-list" style={{ '--amt-w': amountColVar(items) }}>
        {(datesMode ? sortItemsBySortKey(items, (it) => it.date || '') : items).map((item) => {
          const idx = items.findIndex(x => x.id === item.id);
          return (
            <TrItemRow key={item.id} item={item} scope={scope} list={items} index={idx} noDrag={noDrag}
              onRemove={() => {
                const label = (item.label || '').trim() || 'ce paiement TR';
                if (confirm(`Supprimer "${label}" ?`)) removeItem(idx);
              }}
              onEdit={() => openEdit(item)}
              onDrop={onDrop}
              datesMode={datesMode}
            />
          );
        })}
        {items.length === 0 && <EmptyState icon="utensils" title="Aucun paiement de tickets resto ce mois" />}
      </div>
      {/* Mois figé : pas d'ajout. Le bouton était caché par `.frozen-month .btn-add`
          jusqu'au lot 4 (14/11/2026), où il est devenu `btn-fen` sans cette classe —
          il réapparaissait, et la saisie n'était refusée qu'à l'enregistrement. */}
      {!frozen && (
        <div className="section-footer">
          <button className="btn btn-accent btn-lg btn-tr btn-fen" onClick={openCreate}><Icon name="plus" size={16} /> Nouveau paiement TR</button>
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Modifier un paiement TR' : 'Nouveau paiement TR'} icon="utensils" tone="tr" subtitle={`Tickets resto · ${monthLabel(mKey)}`} onClose={() => { setShowForm(false); setEditing(null); }}>
          <OperationForm
            showToast={showToast}
            initial={editing ? { ...editing, type: 'tr' } : null}
            // Fenêtre TR en création COMME en modification (15/11/2026, demande de l'utilisateur) : plus de sélecteur de type.
            // ⚠️ Conséquence assumée : un paiement TR ne se déplace plus vers les opérations ; on le supprime et on le ressaisit.
            trSeul
            onSubmit={submitForm}
            trEnabled={true}
            hasGlobalTRRefund={false}
            datesMode={datesMode}
            mKey={mKey}
            initialType="tr"
            allowTr={true}
            onDelete={editing ? () => {
              const label = (editing.label || '').trim() || 'ce paiement TR';
              if (!confirm(`Supprimer "${label}" ?`)) return;
              onChange(items.filter(it => it.id !== editing.id));
              setShowForm(false);
              setEditing(null);
            } : undefined}
          />
        </Modal>
      )}
    </div>
  );
}

// ============================================================
//  TrItemRow — Ligne TR read-only, alignée sur le pattern op-main
//  des lignes du mois. L'édition passe par le crayon → OperationForm (TR).
// ============================================================
function TrItemRow({ item, scope, list, index, onRemove, onEdit, onDrop, datesMode, noDrag = false }) {
  // Mode dates OU mois figé (noDrag, v489) : D&D entièrement désactivé.
  const dndOff = datesMode || noDrag;
  const dragRef = useDragHandle({ scope, list, index, item });
  const dropRef = useDropTarget({ scope, list, index, item, noNest: true }, onDrop);
  const rowRef = dndOff ? null : dropRef;
  const handleRef = dndOff ? null : dragRef;
  const labelText = (item.label || '').trim();
  return (
    <div ref={rowRef} data-locate={`tr-${item.id}`} className={`tx-row tr-row ${onEdit ? 'with-edit' : ''}`}>
      <span ref={handleRef} className={`tx-icon tx-grip tr ${dndOff ? 'no-drag' : ''}`} title={dndOff ? '' : 'Glisser pour réorganiser'}><Icon name="poignee" size={14} /></span>
      {/* v577 : plus de cellule fantôme « case à cocher ». La classe .tr-row
          (CSS) retire la colonne de pointage de la grille — inutile hors des
          entrées/sorties (les TR ne se pointent pas), et TR vit dans sa popup. */}
      <div className="op-main" title={item.label || 'Cliquer sur le crayon pour modifier'}>
        <span className="op-label">
          {labelText || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>(sans libellé)</span>}
        </span>
        {item.note && <InfoTip iconName="comment" size={13} label={item.note} className="op-note" popClassName="infotip-pop--wrap" />}
        {datesMode && item.date && (
          <span className="op-date">{fmtDate(item.date)}</span>
        )}
      </div>
      <div className="tx-amount-wrap">
        <input
          type="text"
          className="tx-amount"
          value={fmtSigned('tr', item.amount || 0)}
          readOnly
          style={{ cursor: 'default' }}
          title="Cliquer sur le crayon pour modifier"
          onMouseDown={(e) => e.preventDefault()}
        />
        <span className="tx-currency">€</span>
      </div>
      {onEdit && (
        <button className="tx-edit" onClick={onEdit} title="Modifier">
          <Icon name="pencil" size={12} />
        </button>
      )}
    </div>
  );
}

// (TrForm supprimé : l'édition/création d'un paiement TR passe désormais par
//  la modale unifiée OperationForm, avec le type pré-sélectionné sur « TR ».)
