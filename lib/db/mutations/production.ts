import { eq } from 'drizzle-orm'
import { db } from '../client'
import { bobinesBopp, doctorRewinderDossiers, fabrications, modelesRuban, type ModeleRubanFamille } from '../schema'
import { finalNumero, placeholderNumero } from '../numero'
import { insertStockMouvement } from './stock'
import type { Actor } from './audit'

// ---------------------------------------------------------------------------
// Modèles de ruban — simplement modifiables (§12 : "Production en version simple d'emblée"),
// même anatomie que lib/db/mutations/articles.ts.
// ---------------------------------------------------------------------------

export async function createModeleRuban(input: {
  name: string
  famille: ModeleRubanFamille
  largeurMm: number
  // N'a de sens que pour 'bopp' (longueur de la pièce finie à refendre depuis la bobine mère) —
  // obligatoire pour cette famille, ignoré/null sinon (MSK/PVC n'ont pas de notion de refendage
  // continu, cf. commentaire sur la table `modelesRuban`).
  longueurRouleauM?: number
  piecesParTour: number
  piecesParCarton: number
  piecesParPaquet?: number
  plastiqueKgParPaquet?: number
  finish?: string
  moule?: string
  bobineArticleId: number
  tubeArticleId: number
  cartonArticleId: number
  plastiqueArticleId?: number
  produitFiniArticleId: number
}) {
  if (input.famille === 'bopp' && !(input.longueurRouleauM && input.longueurRouleauM > 0)) {
    throw new Error('La longueur de rouleau est obligatoire pour la famille BOPP.')
  }

  const [modele] = await db
    .insert(modelesRuban)
    .values({
      name: input.name,
      famille: input.famille,
      largeurMm: input.largeurMm,
      longueurRouleauM: input.famille === 'bopp' ? input.longueurRouleauM : null,
      piecesParTour: input.piecesParTour,
      piecesParCarton: input.piecesParCarton,
      piecesParPaquet: input.piecesParPaquet ?? null,
      plastiqueKgParPaquet: input.plastiqueKgParPaquet ?? null,
      finish: input.finish ?? null,
      moule: input.moule ?? null,
      bobineArticleId: input.bobineArticleId,
      tubeArticleId: input.tubeArticleId,
      cartonArticleId: input.cartonArticleId,
      plastiqueArticleId: input.plastiqueArticleId ?? null,
      produitFiniArticleId: input.produitFiniArticleId,
    })
    .returning()
  return modele
}

export async function updateModeleRuban(
  id: number,
  input: {
    name?: string
    largeurMm?: number
    longueurRouleauM?: number | null
    piecesParTour?: number
    piecesParCarton?: number
    piecesParPaquet?: number | null
    plastiqueKgParPaquet?: number | null
    plastiqueArticleId?: number | null
    finish?: string | null
    moule?: string | null
  },
) {
  const [modele] = await db.update(modelesRuban).set(input).where(eq(modelesRuban.id, id)).returning()
  if (!modele) throw new Error('Modèle de ruban introuvable.')
  return modele
}

export async function setModeleRubanActive(id: number, active: boolean) {
  const [modele] = await db.update(modelesRuban).set({ active }).where(eq(modelesRuban.id, id)).returning()
  if (!modele) throw new Error('Modèle de ruban introuvable.')
  return modele
}

// ---------------------------------------------------------------------------
// Fabrications (§5.5, §8)
// ---------------------------------------------------------------------------

export function calculerPrevision(input: {
  famille: ModeleRubanFamille
  // BOPP : métrage réel engagé (m) de la bobine sélectionnée. MSK/PVC : nombre d'unités engagées
  // (bobines standards ou barres) — même champ, sens différent par famille (cf. commentaire sur
  // `modelesRuban` dans schema.ts).
  metrageEngage: number
  longueurRouleauM: number | null
  piecesParTour: number
  piecesParCarton: number
}) {
  // BOPP refend une bobine mère en continu (tours = métrage / longueur de pièce finie). MSK/PVC
  // n'ont pas de refendage : chaque unité engagée (bobine standard ou barre) produit directement
  // un "tour" de pièces — le compte d'unités EST le nombre de tours.
  const toursComplets = input.famille === 'bopp' ? Math.floor(input.metrageEngage / (input.longueurRouleauM as number)) : Math.floor(input.metrageEngage)
  const piecesTheoriques = toursComplets * input.piecesParTour
  const cartonsPrevision = Math.floor(piecesTheoriques / input.piecesParCarton)
  const piecesRestantesPrevision = piecesTheoriques - cartonsPrevision * input.piecesParCarton
  return { toursComplets, piecesTheoriques, cartonsPrevision, piecesRestantesPrevision }
}

export function calculerResultat(input: {
  toursTotal: number
  toursDefectueux: number
  piecesDefectueusesSupp: number
  piecesDoctorRewinder: number
  piecesPerdues: number
  piecesParTour: number
  piecesParCarton: number
  piecesTheoriques: number
  // Étape de groupage (§ réel usine) : paquets de pièces filmés au plastique rétractable avant
  // mise en carton. Nullable — tant que l'usine n'a pas renseigné ces deux réglages sur le
  // modèle, aucune consommation de plastique n'est calculée (pas de valeur inventée).
  piecesParPaquet?: number | null
  plastiqueKgParPaquet?: number | null
  // Pièces conformes non conditionnées en carton complet lors d'une production précédente du même
  // modèle, qui viennent compléter les cartons de cette séance (§ cahier des charges — "les pièces
  // conformes restantes peuvent compléter des cartons lors des prochaines productions"). Défaut 0.
  reliquatAvant?: number
}) {
  const piecesBrutes = input.toursTotal * input.piecesParTour
  const piecesNonConformes = input.toursDefectueux * input.piecesParTour + input.piecesDefectueusesSupp

  // Contrôle bloquant (§8) : un double comptage ou une omission se détecte immédiatement, avant
  // toute écriture en base, plutôt que de laisser un résultat incohérent entrer en stock.
  if (piecesNonConformes !== input.piecesDoctorRewinder + input.piecesPerdues) {
    throw new Error(
      `Écart de comptage : ${piecesNonConformes} pièce(s) non conforme(s) attendue(s) (tours défectueux + pièces défectueuses en plus), ` +
        `mais ${input.piecesDoctorRewinder} envoyée(s) au Doctor Rewinder + ${input.piecesPerdues} perdue(s) = ${input.piecesDoctorRewinder + input.piecesPerdues}. ` +
        `Vérifiez les quatre nombres (double comptage ou omission).`,
    )
  }

  const piecesConformes = piecesBrutes - piecesNonConformes
  const piecesDisponiblesPourCartons = (input.reliquatAvant ?? 0) + piecesConformes
  const cartonsReel = Math.floor(piecesDisponiblesPourCartons / input.piecesParCarton)
  const nouveauReliquat = piecesDisponiblesPourCartons - cartonsReel * input.piecesParCarton
  const ecart = piecesConformes - input.piecesTheoriques
  const rendement = input.piecesTheoriques > 0 ? piecesConformes / input.piecesTheoriques : 0

  // Seules les pièces conformes sont groupées et filmées (celles envoyées au Doctor Rewinder ou
  // perdues ne sont jamais emballées). `ceil` : un paquet entamé consomme quand même son film.
  // Volontairement basé sur `piecesConformes` de cette seule séance (pas le reliquat) — le cahier
  // des charges ne demande le report que pour les cartons, pas pour l'étape de groupage.
  const paquetsReel = input.piecesParPaquet ? Math.ceil(piecesConformes / input.piecesParPaquet) : 0
  const plastiqueKgConsomme = input.plastiqueKgParPaquet ? paquetsReel * input.plastiqueKgParPaquet : 0

  return { piecesBrutes, piecesNonConformes, piecesConformes, cartonsReel, nouveauReliquat, ecart, rendement, paquetsReel, plastiqueKgConsomme }
}

export async function createFabrication(input: { modeleRubanId: number; bobineId?: number; metrageEngage: number; dateDebut: string }, actor: Actor) {
  if (input.metrageEngage <= 0) throw new Error('Le métrage engagé doit être strictement positif.')

  return db.transaction(async (tx) => {
    const [modele] = await tx.select().from(modelesRuban).where(eq(modelesRuban.id, input.modeleRubanId))
    if (!modele) throw new Error('Modèle de ruban introuvable.')

    // MSK/PVC : `metrageEngage` est un compte d'unités (bobines standards ou barres), forcément
    // entier — contrairement au BOPP où c'est un vrai métrage, potentiellement fractionnaire.
    if (modele.famille !== 'bopp' && !Number.isInteger(input.metrageEngage)) {
      throw new Error('Le nombre de bobines/barres engagées doit être un nombre entier.')
    }

    // Seule la famille BOPP engage une bobine individuellement suivie (lot/n° fournisseur/métrage
    // réel) — les autres familles restent sur le comptage agrégé historique, comportement inchangé.
    if (modele.famille === 'bopp') {
      if (!input.bobineId) throw new Error('Choisissez la bobine engagée.')

      const [bobine] = await tx.select().from(bobinesBopp).where(eq(bobinesBopp.id, input.bobineId)).for('update')
      if (!bobine) throw new Error('Bobine introuvable.')
      if (bobine.articleId !== modele.bobineArticleId) throw new Error('Cette bobine ne correspond pas au type attendu par ce modèle.')
      if (bobine.statut !== 'disponible' && bobine.statut !== 'entamee') throw new Error('Cette bobine n’est pas disponible pour une nouvelle fabrication.')

      const premiereUtilisation = bobine.statut === 'disponible'

      // Une bobine fraîche sort du compte "disponible" de l'article ; une bobine déjà entamée en
      // est déjà sortie, donc aucun mouvement supplémentaire n'est émis pour elle.
      if (premiereUtilisation) {
        await insertStockMouvement(tx, {
          articleId: modele.bobineArticleId,
          type: 'sortie_manuelle',
          quantite: 1,
          motif: `Bobine ${bobine.identifiantInterne} engagée en fabrication`,
          actor,
        })
      }

      await tx.update(bobinesBopp).set({ statut: 'en_fabrication' }).where(eq(bobinesBopp.id, bobine.id))

      const [fabrication] = await tx
        .insert(fabrications)
        .values({
          numero: placeholderNumero(),
          modeleRubanId: input.modeleRubanId,
          bobineId: bobine.id,
          bobinePremiereUtilisation: premiereUtilisation,
          metrageEngage: input.metrageEngage,
          dateDebut: input.dateDebut,
          etat: 'ouverte',
        })
        .returning()

      fabrication.numero = finalNumero('FAB', fabrication.id)
      await tx.update(fabrications).set({ numero: fabrication.numero }).where(eq(fabrications.id, fabrication.id))

      return fabrication
    }

    // Consomme autant d'unités (bobines standards MSK ou barres PVC) que saisi, dès l'ouverture de
    // la fabrication — c'est le moment où la matière est réellement engagée sur la machine.
    await insertStockMouvement(tx, {
      articleId: modele.bobineArticleId,
      type: 'sortie_manuelle',
      quantite: input.metrageEngage,
      motif: 'Engagée en fabrication',
      actor,
    })

    const [fabrication] = await tx
      .insert(fabrications)
      .values({
        numero: placeholderNumero(),
        modeleRubanId: input.modeleRubanId,
        metrageEngage: input.metrageEngage,
        dateDebut: input.dateDebut,
        etat: 'ouverte',
      })
      .returning()

    fabrication.numero = finalNumero('FAB', fabrication.id)
    await tx.update(fabrications).set({ numero: fabrication.numero }).where(eq(fabrications.id, fabrication.id))

    return fabrication
  })
}

export async function annulerFabrication(id: number, actor: Actor, reason?: string) {
  return db.transaction(async (tx) => {
    const [fabrication] = await tx.select().from(fabrications).where(eq(fabrications.id, id)).for('update')
    if (!fabrication) throw new Error('Fabrication introuvable.')
    if (fabrication.etat !== 'ouverte') throw new Error('Seule une fabrication ouverte peut être annulée.')

    const [modele] = await tx.select().from(modelesRuban).where(eq(modelesRuban.id, fabrication.modeleRubanId))
    if (!modele) throw new Error('Modèle de ruban introuvable.')

    if (fabrication.bobineId) {
      // Remet la bobine à son statut d'avant engagement : seule une bobine qui sortait du compte
      // "disponible" à l'engagement y retourne (avec le mouvement compensatoire qui va avec) —
      // une bobine déjà entamée avant cette séance redevient simplement "entamee", sans mouvement.
      if (fabrication.bobinePremiereUtilisation) {
        await insertStockMouvement(tx, {
          articleId: modele.bobineArticleId,
          type: 'entree_manuelle',
          quantite: 1,
          motif: reason ?? 'Fabrication annulée',
          actor,
        })
      }
      await tx
        .update(bobinesBopp)
        .set({ statut: fabrication.bobinePremiereUtilisation ? 'disponible' : 'entamee' })
        .where(eq(bobinesBopp.id, fabrication.bobineId))
    } else {
      // Restitue les unités consommées à l'ouverture — jamais d'édition du mouvement d'origine,
      // toujours un mouvement compensatoire qui garde la trace des deux événements.
      await insertStockMouvement(tx, {
        articleId: modele.bobineArticleId,
        type: 'entree_manuelle',
        quantite: fabrication.metrageEngage,
        motif: reason ?? 'Fabrication annulée',
        actor,
      })
    }

    const [updated] = await tx.update(fabrications).set({ etat: 'annulee' }).where(eq(fabrications.id, id)).returning()
    return updated
  })
}

export async function enregistrerResultatFabrication(
  id: number,
  input: {
    toursTotal: number
    toursDefectueux: number
    piecesDefectueusesSupp: number
    piecesDoctorRewinder: number
    piecesPerdues: number
    dateResultat: string
    // Pertinent seulement si la fabrication a engagé une bobine individuelle (famille BOPP) ;
    // ignoré sinon. Pas de valeur par défaut ici — la route API tranche l'absence (cf. commentaire
    // dans app/api/fabrications/[id]/resultat/route.ts).
    bobineEpuisee?: boolean
  },
  actor: Actor,
) {
  return db.transaction(async (tx) => {
    const [fabrication] = await tx.select().from(fabrications).where(eq(fabrications.id, id)).for('update')
    if (!fabrication) throw new Error('Fabrication introuvable.')
    if (fabrication.etat !== 'ouverte') throw new Error('Le résultat de cette fabrication a déjà été saisi.')

    const [modele] = await tx.select().from(modelesRuban).where(eq(modelesRuban.id, fabrication.modeleRubanId))
    if (!modele) throw new Error('Modèle de ruban introuvable.')

    const { piecesTheoriques } = calculerPrevision({
      famille: modele.famille,
      metrageEngage: fabrication.metrageEngage,
      longueurRouleauM: modele.longueurRouleauM,
      piecesParTour: modele.piecesParTour,
      piecesParCarton: modele.piecesParCarton,
    })

    // Lève avant toute écriture si le compte n'y est pas (contrôle bloquant §8).
    const { piecesBrutes, piecesConformes, cartonsReel, nouveauReliquat, plastiqueKgConsomme } = calculerResultat({
      toursTotal: input.toursTotal,
      toursDefectueux: input.toursDefectueux,
      piecesDefectueusesSupp: input.piecesDefectueusesSupp,
      piecesDoctorRewinder: input.piecesDoctorRewinder,
      piecesPerdues: input.piecesPerdues,
      piecesParTour: modele.piecesParTour,
      piecesParCarton: modele.piecesParCarton,
      piecesTheoriques,
      piecesParPaquet: modele.piecesParPaquet,
      plastiqueKgParPaquet: modele.plastiqueKgParPaquet,
      reliquatAvant: modele.reliquatPieces,
    })

    await insertStockMouvement(tx, {
      articleId: modele.tubeArticleId,
      type: 'consommation',
      quantite: piecesBrutes,
      motif: `Fabrication ${fabrication.numero}`,
      actor,
      date: input.dateResultat,
    })

    if (cartonsReel > 0) {
      await insertStockMouvement(tx, {
        articleId: modele.cartonArticleId,
        type: 'consommation',
        quantite: cartonsReel,
        motif: `Fabrication ${fabrication.numero}`,
        actor,
        date: input.dateResultat,
      })
    }

    if (plastiqueKgConsomme > 0 && modele.plastiqueArticleId) {
      await insertStockMouvement(tx, {
        articleId: modele.plastiqueArticleId,
        type: 'consommation',
        quantite: plastiqueKgConsomme,
        motif: `Fabrication ${fabrication.numero}`,
        actor,
        date: input.dateResultat,
      })
    }

    // Le produit fini se compte en CARTONS complets (§ cahier des charges). Les rouleaux conformes
    // qui ne remplissent pas un carton restent en « produits non conditionnés » (le reliquat du
    // modèle), reportés à la prochaine fabrication — ils n'entrent pas en stock produit fini.
    if (cartonsReel > 0) {
      await insertStockMouvement(tx, {
        articleId: modele.produitFiniArticleId,
        type: 'transformation',
        quantite: cartonsReel,
        motif: `Fabrication ${fabrication.numero}`,
        actor,
        date: input.dateResultat,
      })
    }

    if (input.piecesDoctorRewinder > 0) {
      await tx.insert(doctorRewinderDossiers).values({
        fabricationId: id,
        quantiteEnvoyee: input.piecesDoctorRewinder,
        dateEnvoi: input.dateResultat,
        statut: 'en_cours',
      })
    }

    if (fabrication.bobineId) {
      await tx
        .update(bobinesBopp)
        .set({ statut: input.bobineEpuisee ? 'epuisee' : 'entamee' })
        .where(eq(bobinesBopp.id, fabrication.bobineId))
    }

    // Reporte le reliquat pour la prochaine fabrication de ce modèle, et garde une trace du
    // reliquat d'entrée sur cette fabrication (fait d'entrée, pas une valeur dérivée — cf.
    // commentaire sur `fabrications.reliquatAvant` dans schema.ts).
    await tx.update(modelesRuban).set({ reliquatPieces: nouveauReliquat }).where(eq(modelesRuban.id, modele.id))

    const [updated] = await tx
      .update(fabrications)
      .set({
        etat: 'terminee',
        toursTotal: input.toursTotal,
        toursDefectueux: input.toursDefectueux,
        piecesDefectueusesSupp: input.piecesDefectueusesSupp,
        piecesDoctorRewinder: input.piecesDoctorRewinder,
        piecesPerdues: input.piecesPerdues,
        reliquatAvant: modele.reliquatPieces,
        dateResultat: input.dateResultat,
      })
      .where(eq(fabrications.id, id))
      .returning()

    return updated
  })
}

// ---------------------------------------------------------------------------
// Doctor Rewinder (§5.6)
// ---------------------------------------------------------------------------

export async function enregistrerRetourDoctorRewinder(dossierId: number, input: { quantiteRecuperee: number; quantitePerdue: number }, actor: Actor) {
  if (input.quantiteRecuperee < 0 || input.quantitePerdue < 0) throw new Error('Les quantités ne peuvent pas être négatives.')

  return db.transaction(async (tx) => {
    const [dossier] = await tx.select().from(doctorRewinderDossiers).where(eq(doctorRewinderDossiers.id, dossierId)).for('update')
    if (!dossier) throw new Error('Dossier Doctor Rewinder introuvable.')
    if (dossier.statut !== 'en_cours') throw new Error('Ce dossier a déjà été clôturé.')

    if (input.quantiteRecuperee + input.quantitePerdue !== dossier.quantiteEnvoyee) {
      throw new Error(
        `Le total ne correspond pas : ${dossier.quantiteEnvoyee} pièce(s) envoyée(s), mais ${input.quantiteRecuperee} récupérée(s) + ` +
          `${input.quantitePerdue} perdue(s) = ${input.quantiteRecuperee + input.quantitePerdue}.`,
      )
    }

    const [fabrication] = await tx.select().from(fabrications).where(eq(fabrications.id, dossier.fabricationId))
    if (!fabrication) throw new Error('Fabrication d’origine introuvable.')
    const [modele] = await tx.select().from(modelesRuban).where(eq(modelesRuban.id, fabrication.modeleRubanId))
    if (!modele) throw new Error('Modèle de ruban introuvable.')

    const dateRetour = new Date().toISOString().slice(0, 10)

    // Les rouleaux récupérés sont des rouleaux non conditionnés : ils rejoignent le reliquat du
    // modèle, et seuls les cartons complets ainsi formés entrent en stock produit fini (qui se
    // compte en cartons). Le reste reste en reliquat pour la prochaine fois.
    if (input.quantiteRecuperee > 0) {
      const total = modele.reliquatPieces + input.quantiteRecuperee
      const cartonsFormes = Math.floor(total / modele.piecesParCarton)
      const reste = total - cartonsFormes * modele.piecesParCarton

      if (cartonsFormes > 0) {
        await insertStockMouvement(tx, {
          articleId: modele.produitFiniArticleId,
          type: 'transformation',
          quantite: cartonsFormes,
          motif: `Retour Doctor Rewinder — ${fabrication.numero}`,
          actor,
          date: dateRetour,
        })
      }

      await tx.update(modelesRuban).set({ reliquatPieces: reste }).where(eq(modelesRuban.id, modele.id))
    }

    const [updated] = await tx
      .update(doctorRewinderDossiers)
      .set({ quantiteRecuperee: input.quantiteRecuperee, quantitePerdue: input.quantitePerdue, dateRetour, statut: 'cloture' })
      .where(eq(doctorRewinderDossiers.id, dossierId))
      .returning()

    return updated
  })
}
