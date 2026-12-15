// Remplace le service worker de l'app sur l'ancienne adresse. Aucun `fetch` : tout passe par le réseau, donc par la page de
// renvoi. Une app restée ouverte voit « Nouvelle version disponible » et bascule quand son utilisateur le choisit, comme
// d'habitude (pas de skipWaiting d'office : ça rechargerait la page sous une saisie en cours).
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
