// Libellés/couleurs partagés entre Commander, Recevoir et le Kanban "Suivi expédition" — un seul
// endroit à modifier si un statut change de nom, pour que les trois écrans restent cohérents.
export const STATUT_LOGISTIQUE_LABELS: Record<string, string> = {
  conteneur_pret: 'Conteneur prêt',
  en_mer: 'En mer',
  arrive_port: 'Arrivé au port',
  reception_terminee: 'Réception terminée',
}

export const STATUT_LOGISTIQUE_BADGES: Record<string, string> = {
  conteneur_pret: 'badge-muted',
  en_mer: 'badge-blue',
  arrive_port: 'badge-orange',
  reception_terminee: 'badge-green',
}
