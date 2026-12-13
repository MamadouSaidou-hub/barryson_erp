import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db } from '../client'
import { articles, bobinesBopp, doctorRewinderDossiers, fabrications, modelesRuban, stockNiveaux } from '../schema'
import { calculerPrevision, calculerResultat } from '../mutations/production'

export async function getModelesRubanList() {
  const rows = await db
    .select({
      id: modelesRuban.id,
      name: modelesRuban.name,
      famille: modelesRuban.famille,
      largeurMm: modelesRuban.largeurMm,
      longueurRouleauM: modelesRuban.longueurRouleauM,
      piecesParTour: modelesRuban.piecesParTour,
      piecesParCarton: modelesRuban.piecesParCarton,
      piecesParPaquet: modelesRuban.piecesParPaquet,
      plastiqueKgParPaquet: modelesRuban.plastiqueKgParPaquet,
      reliquatPieces: modelesRuban.reliquatPieces,
      finish: modelesRuban.finish,
      moule: modelesRuban.moule,
      bobineArticleId: modelesRuban.bobineArticleId,
      tubeArticleId: modelesRuban.tubeArticleId,
      cartonArticleId: modelesRuban.cartonArticleId,
      plastiqueArticleId: modelesRuban.plastiqueArticleId,
      produitFiniArticleId: modelesRuban.produitFiniArticleId,
      active: modelesRuban.active,
    })
    .from(modelesRuban)
    .orderBy(asc(modelesRuban.name))
  return rows
}

export async function getActiveModeleRubanOptions() {
  const rows = await getModelesRubanList()
  return rows.filter((row) => row.active)
}

export async function getFabricationsList() {
  const rows = await db
    .select({
      id: fabrications.id,
      numero: fabrications.numero,
      modeleRubanId: fabrications.modeleRubanId,
      modeleNom: modelesRuban.name,
      famille: modelesRuban.famille,
      produitFiniArticleId: modelesRuban.produitFiniArticleId,
      tubeArticleId: modelesRuban.tubeArticleId,
      cartonArticleId: modelesRuban.cartonArticleId,
      plastiqueArticleId: modelesRuban.plastiqueArticleId,
      piecesParTour: modelesRuban.piecesParTour,
      piecesParCarton: modelesRuban.piecesParCarton,
      piecesParPaquet: modelesRuban.piecesParPaquet,
      plastiqueKgParPaquet: modelesRuban.plastiqueKgParPaquet,
      longueurRouleauM: modelesRuban.longueurRouleauM,
      metrageEngage: fabrications.metrageEngage,
      bobineId: fabrications.bobineId,
      bobineIdentifiant: bobinesBopp.identifiantInterne,
      reliquatAvant: fabrications.reliquatAvant,
      modeleReliquatPieces: modelesRuban.reliquatPieces,
      dateDebut: fabrications.dateDebut,
      etat: fabrications.etat,
      toursTotal: fabrications.toursTotal,
      toursDefectueux: fabrications.toursDefectueux,
      piecesDefectueusesSupp: fabrications.piecesDefectueusesSupp,
      piecesDoctorRewinder: fabrications.piecesDoctorRewinder,
      piecesPerdues: fabrications.piecesPerdues,
      dateResultat: fabrications.dateResultat,
    })
    .from(fabrications)
    .innerJoin(modelesRuban, eq(fabrications.modeleRubanId, modelesRuban.id))
    .leftJoin(bobinesBopp, eq(fabrications.bobineId, bobinesBopp.id))
    .orderBy(desc(fabrications.dateDebut))

  return rows.map((row) => {
    const prevision = calculerPrevision({
      famille: row.famille,
      metrageEngage: row.metrageEngage,
      longueurRouleauM: row.longueurRouleauM,
      piecesParTour: row.piecesParTour,
      piecesParCarton: row.piecesParCarton,
    })

    const resultat =
      row.etat === 'terminee' &&
      row.toursTotal !== null &&
      row.toursDefectueux !== null &&
      row.piecesDefectueusesSupp !== null &&
      row.piecesDoctorRewinder !== null &&
      row.piecesPerdues !== null
        ? calculerResultat({
            toursTotal: row.toursTotal,
            toursDefectueux: row.toursDefectueux,
            piecesDefectueusesSupp: row.piecesDefectueusesSupp,
            piecesDoctorRewinder: row.piecesDoctorRewinder,
            piecesPerdues: row.piecesPerdues,
            piecesParTour: row.piecesParTour,
            piecesParCarton: row.piecesParCarton,
            piecesTheoriques: prevision.piecesTheoriques,
            piecesParPaquet: row.piecesParPaquet,
            plastiqueKgParPaquet: row.plastiqueKgParPaquet,
            // Fait historique : le reliquat au moment de CETTE séance, pas la valeur courante du
            // modèle (qui a continué d'évoluer depuis) — cf. `fabrications.reliquatAvant`.
            reliquatAvant: row.reliquatAvant ?? 0,
          })
        : null

    return { ...row, prevision, resultat }
  })
}

export async function getFabricationDetail(id: number) {
  const list = await getFabricationsList()
  return list.find((row) => row.id === id) ?? null
}

export async function getDoctorRewinderDossiers() {
  const rows = await db
    .select({
      id: doctorRewinderDossiers.id,
      fabricationId: doctorRewinderDossiers.fabricationId,
      fabricationNumero: fabrications.numero,
      quantiteEnvoyee: doctorRewinderDossiers.quantiteEnvoyee,
      quantiteRecuperee: doctorRewinderDossiers.quantiteRecuperee,
      quantitePerdue: doctorRewinderDossiers.quantitePerdue,
      dateEnvoi: doctorRewinderDossiers.dateEnvoi,
      dateRetour: doctorRewinderDossiers.dateRetour,
      statut: doctorRewinderDossiers.statut,
    })
    .from(doctorRewinderDossiers)
    .innerJoin(fabrications, eq(doctorRewinderDossiers.fabricationId, fabrications.id))
    .orderBy(desc(doctorRewinderDossiers.dateEnvoi))
  return rows
}

export async function getDoctorRewinderIndicateurs() {
  const dossiers = await getDoctorRewinderDossiers()
  const enCours = dossiers.filter((d) => d.statut === 'en_cours')
  const clotures = dossiers.filter((d) => d.statut === 'cloture')

  const totalEnvoyeClotures = clotures.reduce((sum, d) => sum + d.quantiteEnvoyee, 0)
  const totalRecupereClotures = clotures.reduce((sum, d) => sum + (d.quantiteRecuperee ?? 0), 0)
  const tauxRecuperation = totalEnvoyeClotures > 0 ? totalRecupereClotures / totalEnvoyeClotures : null

  const today = Date.now()
  const anciennetesJours = enCours.map((d) => Math.max(0, Math.floor((today - new Date(d.dateEnvoi).getTime()) / 86_400_000)))
  const ancienneteMoyenne = anciennetesJours.length > 0 ? Math.round(anciennetesJours.reduce((a, b) => a + b, 0) / anciennetesJours.length) : null

  return {
    encoursCount: enCours.length,
    tauxRecuperation,
    ancienneteMoyenneJours: ancienneteMoyenne,
  }
}

// Utilisé par le formulaire "+ Nouvelle fabrication" / Réglages → Modèles de ruban pour choisir
// les articles liés (bobine, tube, carton, produit fini).
export async function getArticleOptionsByLevel() {
  return db.select({ id: articles.id, name: articles.name, level: articles.level, unit: articles.unit, active: articles.active }).from(articles)
}

// Bobines sélectionnables pour une nouvelle fabrication BOPP : jamais 'en_fabrication' (déjà
// engagée ailleurs) ni 'epuisee' — triées par date de réception croissante (premier arrivé,
// premier engagé), cohérent avec une logique FIFO de stock physique.
export async function getBobinesDisponibles(articleId: number) {
  return db
    .select()
    .from(bobinesBopp)
    .where(and(eq(bobinesBopp.articleId, articleId), inArray(bobinesBopp.statut, ['disponible', 'entamee'])))
    .orderBy(asc(bobinesBopp.dateReception))
}

export async function getBobinesList() {
  const rows = await db
    .select({
      id: bobinesBopp.id,
      articleId: bobinesBopp.articleId,
      articleName: articles.name,
      identifiantInterne: bobinesBopp.identifiantInterne,
      numeroLot: bobinesBopp.numeroLot,
      numeroFournisseur: bobinesBopp.numeroFournisseur,
      poidsKg: bobinesBopp.poidsKg,
      metragePropre: bobinesBopp.metragePropre,
      finition: bobinesBopp.finition,
      couleurImpression: bobinesBopp.couleurImpression,
      module: bobinesBopp.module,
      statut: bobinesBopp.statut,
      dateReception: bobinesBopp.dateReception,
      commentaire: bobinesBopp.commentaire,
    })
    .from(bobinesBopp)
    .innerJoin(articles, eq(bobinesBopp.articleId, articles.id))
    .orderBy(desc(bobinesBopp.dateReception))
  return rows
}

// Calculateur inverse PVC électrique (§ cahier des charges) : à partir d'un nombre de cartons
// souhaités, déduit les barres et emballages nécessaires et signale ce qui manque en stock. Pure
// lecture — aucun mouvement de stock, même esprit que `getBesoinsFabricationList`.
export async function getPlanificationPvc(modeleId: number, cartonsSouhaites: number) {
  const [modele] = await db.select().from(modelesRuban).where(eq(modelesRuban.id, modeleId))
  if (!modele) throw new Error('Modèle introuvable.')
  if (modele.famille !== 'pvc_electrique') throw new Error('Ce calculateur ne concerne que la famille PVC électrique.')

  const piecesNecessaires = cartonsSouhaites * modele.piecesParCarton
  const barresNecessaires = Math.ceil(piecesNecessaires / modele.piecesParTour)
  const cartonsEmballageNecessaires = cartonsSouhaites

  const [stockBarres, stockEmballage] = await Promise.all([
    db.select({ quantite: stockNiveaux.quantite }).from(stockNiveaux).where(eq(stockNiveaux.articleId, modele.bobineArticleId)),
    db.select({ quantite: stockNiveaux.quantite }).from(stockNiveaux).where(eq(stockNiveaux.articleId, modele.cartonArticleId)),
  ])
  const stockBarresDisponible = stockBarres[0]?.quantite ?? 0
  const stockEmballageDisponible = stockEmballage[0]?.quantite ?? 0

  return {
    piecesNecessaires,
    barresNecessaires,
    cartonsEmballageNecessaires,
    stockBarresDisponible,
    manqueBarres: Math.max(0, barresNecessaires - stockBarresDisponible),
    stockEmballageDisponible,
    manqueEmballage: Math.max(0, cartonsEmballageNecessaires - stockEmballageDisponible),
  }
}

// Types de bobines sélectionnables à l'enregistrement : articles référencés comme `bobineArticleId`
// par un modèle de ruban actif de famille 'bopp' — évite d'enregistrer une bobine pour un article
// qui ne sert à aucune fabrication BOPP.
export async function getBobineArticleOptions() {
  const rows = await db
    .selectDistinct({ id: articles.id, name: articles.name })
    .from(modelesRuban)
    .innerJoin(articles, eq(modelesRuban.bobineArticleId, articles.id))
    .where(and(eq(modelesRuban.famille, 'bopp'), eq(modelesRuban.active, true)))
    .orderBy(asc(articles.name))
  return rows
}
