# Comptes de démo — Barryson ERP

Mot de passe identique pour tous les comptes : **ChangeMoi123!**
(à changer avant toute mise en production réelle)

| Rôle | E-mail | Accès |
|---|---|---|
| Administrateur | `admin.demo@barryson.local` | Tout, sauf les salaires (confidentiels même pour admin) |
| Directeur général | `dg.demo@barryson.local` | Tout, y compris Cockpit DG et salaires |
| Responsable stock | `stock.demo@barryson.local` | Commander, Recevoir, Stock |
| Chef de production | `prod.demo@barryson.local` | Stock, Production, Doctor Rewinder |
| Directeur commercial | `commercial.demo@barryson.local` | Devis, Ventes, Clients, Créances |
| Comptable | `compta.demo@barryson.local` | Ventes/Commander en lecture seule, Créances, Trésorerie |

> Les comptes RH (accès Employés + Salaires) ne sont pas créés par le script de seed actuel — à créer manuellement via l'interface admin si besoin pour la démo.

## Créer/recréer ces comptes

```bash
npx tsx lib/db/seed-admin.ts   # crée admin.demo
npx tsx lib/db/seed.ts         # crée les 5 comptes de rôle + données de démo (articles, modèles, stock, client)
```

Ces scripts sont idempotents (ils sautent les comptes déjà existants).

## Serveurs locaux pour la présentation

- `http://localhost:3000` — version actuelle (`main`), nouveau design (vert Barryson).
- `http://localhost:3002` — version de démo figée avant le rebranding (commit `56182cb`), ancien design bleu marine, dossier `barryson-usine-demo`.
