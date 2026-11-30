// ⚠️ Les champs marqués "fictif" ci-dessous (RCCM, NIF, compte bancaire — absents de la page
// Facebook de l'entreprise, seule source disponible pour l'instant) sont des valeurs de
// démonstration à remplacer avant tout envoi réel de document à un fournisseur (imprimer un faux
// RCCM/NIF sur une pièce officielle serait trompeur).
export const companyInfo = {
  name: 'GROUP BARRYSON SARL',
  displayName: 'Group Barryson',
  shortName: 'Barryson',
  tagline: 'La Superpuissance en Colle',
  address: 'Gomboyah, Conakry, Guinée',
  // Adresse légale complète — distincte de `address` ci-dessus, qui reste la version courte
  // affichée dans l'en-tête ; celle-ci n'apparaît que dans le pied de page du PDF. Seul "Gomboyah"
  // est confirmé (page Facebook) — à préciser (quartier/commune exacts) si disponible.
  headOffice: 'Gomboyah, Conakry, République de Guinée',
  phone: '627 08 08 58 / 669 02 42 42',
  phone2: '620 86 64 84',
  phoneIntl: '+224627080858',
  email: 'barrysongroup.1@gmail.com',
  rccm: 'GN.TCC.2026.B.00000', // fictif
  nif: '000000000', // fictif
  accountNumber: '0000000000', // fictif
  logoPath: '/brand/logo-barryson.jpg',
}
