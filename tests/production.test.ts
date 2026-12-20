import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import { db } from '../lib/db/client'
import {
  articles,
  bobinesBopp,
  doctorRewinderDossiers,
  fabrications,
  modelesRuban,
  stockMouvements,
  stockNiveaux,
} from '../lib/db/schema'
import { createArticle } from '../lib/db/mutations/articles'
import { recordManualStockMovement } from '../lib/db/mutations/stock'
import { registerBobineBopp } from '../lib/db/mutations/bobines'
import {
  annulerFabrication,
  createFabrication,
  createModeleRuban,
  enregistrerResultatFabrication,
  enregistrerRetourDoctorRewinder,
} from '../lib/db/mutations/production'

const runId = `test-${Date.now()}-${Math.floor(Math.random() * 1000)}`
const actor = { userId: `${runId}-user`, userName: 'Test Production' }

// Famille 'bopp' exige désormais une bobine individuellement suivie (cf. createFabrication) — un
// numéro de lot distinct à chaque appel pour ne jamais réutiliser une bobine déjà engagée.
let bobineCounter = 0
async function freshBobine(articleId: number) {
  bobineCounter += 1
  const bobine = await registerBobineBopp(
    {
      articleId,
      numeroLot: `${runId}-lot`,
      numeroFournisseur: `${bobineCounter}`,
      poidsKg: 50,
      metragePropre: 3900,
      finition: 'transparent_clair',
      module: '45',
      dateReception: '2026-01-01',
    },
    actor,
  )
  return bobine.id
}

let bobineId: number
let tubeId: number
let cartonId: number
let produitFiniId: number
let modeleId: number
const fabricationIds: number[] = []

beforeAll(async () => {
  const bobine = await createArticle({ name: `Bobine ${runId}`, level: 'semi_fini', unit: 'rouleau' })
  const tube = await createArticle({ name: `Tube ${runId}`, level: 'semi_fini', unit: 'carton' })
  const carton = await createArticle({ name: `Carton ${runId}`, level: 'semi_fini', unit: 'carton' })
  const produitFini = await createArticle({ name: `BSG test ${runId}`, level: 'produit_fini', unit: 'piece' })
  bobineId = bobine.id
  tubeId = tube.id
  cartonId = carton.id
  produitFiniId = produitFini.id

  await recordManualStockMovement({ articleId: bobineId, direction: 'entree', quantite: 10 }, actor)
  await recordManualStockMovement({ articleId: tubeId, direction: 'entree', quantite: 50_000 }, actor)
  await recordManualStockMovement({ articleId: cartonId, direction: 'entree', quantite: 1000 }, actor)

  const modele = await createModeleRuban({
    name: `BSG 30 ${runId}`,
    famille: 'bopp',
    largeurMm: 45,
    longueurRouleauM: 25,
    piecesParTour: 28,
    piecesParCarton: 90,
    bobineArticleId: bobineId,
    tubeArticleId: tubeId,
    cartonArticleId: cartonId,
    produitFiniArticleId: produitFiniId,
  })
  modeleId = modele.id
})

afterAll(async () => {
  await db.delete(doctorRewinderDossiers).where(inArray(doctorRewinderDossiers.fabricationId, fabricationIds))
  if (fabricationIds.length > 0) await db.delete(fabrications).where(inArray(fabrications.id, fabricationIds))
  await db.delete(modelesRuban).where(eq(modelesRuban.id, modeleId))
  await db.delete(bobinesBopp).where(eq(bobinesBopp.articleId, bobineId))
  await db.delete(stockMouvements).where(inArray(stockMouvements.articleId, [bobineId, tubeId, cartonId, produitFiniId]))
  await db.delete(stockNiveaux).where(inArray(stockNiveaux.articleId, [bobineId, tubeId, cartonId, produitFiniId]))
  await db.delete(articles).where(inArray(articles.id, [bobineId, tubeId, cartonId, produitFiniId]))
})

describe('calcul de prévision (§8, cas de test §15.7)', () => {
  it.each([
    { metrage: 3900, toursComplets: 156, piecesTheoriques: 4368, cartons: 48, restantes: 48 },
    { metrage: 4000, toursComplets: 160, piecesTheoriques: 4480, cartons: 49, restantes: 70 },
    { metrage: 4100, toursComplets: 164, piecesTheoriques: 4592, cartons: 51, restantes: 2 },
  ])('$metrage m → $toursComplets tours, $piecesTheoriques pièces, $cartons cartons + $restantes', async ({ metrage, toursComplets, piecesTheoriques, cartons, restantes }) => {
    const bobine = await freshBobine(bobineId)
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: metrage, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)

    const { calculerPrevision } = await import('../lib/db/mutations/production')
    const prevision = calculerPrevision({ famille: 'bopp', metrageEngage: metrage, longueurRouleauM: 25, piecesParTour: 28, piecesParCarton: 90 })

    expect(prevision.toursComplets).toBe(toursComplets)
    expect(prevision.piecesTheoriques).toBe(piecesTheoriques)
    expect(prevision.cartonsPrevision).toBe(cartons)
    expect(prevision.piecesRestantesPrevision).toBe(restantes)
  })
})

describe('createFabrication', () => {
  it('consomme un rouleau de la bobine à la création', async () => {
    const bobine = await freshBobine(bobineId)
    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 3900, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)
    const [after] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    expect(after.quantite).toBe(before.quantite - 1)
  })
})

describe('annulerFabrication', () => {
  it('restitue le rouleau consommé et remet la bobine disponible', async () => {
    const bobine = await freshBobine(bobineId)
    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 3900, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)
    await annulerFabrication(fabrication.id, actor)
    const [after] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    expect(after.quantite).toBe(before.quantite)

    const [bobineRow] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, bobine))
    expect(bobineRow.statut).toBe('disponible')
  })

  it('une bobine déjà entamée avant la séance redevient "entamee" sans mouvement de stock à l’annulation', async () => {
    const bobine = await freshBobine(bobineId)
    const premiere = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 2000, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(premiere.id)
    await enregistrerResultatFabrication(
      premiere.id,
      { toursTotal: 10, toursDefectueux: 0, piecesDefectueusesSupp: 0, piecesDoctorRewinder: 0, piecesPerdues: 0, dateResultat: '2026-01-01', bobineEpuisee: false },
      actor,
    )
    const [entameeRow] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, bobine))
    expect(entameeRow.statut).toBe('entamee')

    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    const seconde = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 500, dateDebut: '2026-01-02' }, actor)
    fabricationIds.push(seconde.id)
    await annulerFabrication(seconde.id, actor)
    const [after] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    expect(after.quantite).toBe(before.quantite)

    const [bobineRow] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, bobine))
    expect(bobineRow.statut).toBe('entamee')
  })
})

describe('enregistrerResultatFabrication', () => {
  it("refuse un résultat incohérent (double comptage ou omission) et n'écrit rien", async () => {
    const bobine = await freshBobine(bobineId)
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 3900, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)

    await expect(
      enregistrerResultatFabrication(
        fabrication.id,
        { toursTotal: 156, toursDefectueux: 2, piecesDefectueusesSupp: 5, piecesDoctorRewinder: 40, piecesPerdues: 20, dateResultat: '2026-01-02' },
        actor,
      ),
    ).rejects.toThrow(/Écart de comptage/i)

    const [stillOpen] = await db.select().from(fabrications).where(eq(fabrications.id, fabrication.id))
    expect(stillOpen.etat).toBe('ouverte')
  })

  it('un résultat cohérent met à jour le stock et crée un dossier Doctor Rewinder', async () => {
    const bobine = await freshBobine(bobineId)
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 3900, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)

    const [produitAvant] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))
    // Le produit fini se compte en cartons : l'entrée dépend du reliquat courant du modèle (qui a
    // pu bouger lors des tests précédents), donc on le lit pour calculer l'attendu de façon robuste.
    const [modeleAvant] = await db.select().from(modelesRuban).where(eq(modelesRuban.id, modeleId))

    const updated = await enregistrerResultatFabrication(
      fabrication.id,
      { toursTotal: 156, toursDefectueux: 2, piecesDefectueusesSupp: 5, piecesDoctorRewinder: 40, piecesPerdues: 21, dateResultat: '2026-01-02' },
      actor,
    )
    expect(updated.etat).toBe('terminee')

    const [produitApres] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))
    // piecesBrutes = 156*28 = 4368 ; nonConformes = 2*28+5 = 61 ; conformes = 4307
    const cartonsAttendus = Math.floor((modeleAvant.reliquatPieces + 4307) / 90)
    expect(produitApres.quantite).toBe((produitAvant?.quantite ?? 0) + cartonsAttendus)

    const [dossier] = await db.select().from(doctorRewinderDossiers).where(eq(doctorRewinderDossiers.fabricationId, fabrication.id))
    expect(dossier).toBeDefined()
    expect(dossier.quantiteEnvoyee).toBe(40)
    expect(dossier.statut).toBe('en_cours')
  })
})

describe('enregistrerRetourDoctorRewinder', () => {
  it('refuse un retour dont le total ne correspond pas, puis accepte le retour correct et incrémente le stock', async () => {
    const bobine = await freshBobine(bobineId)
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine, metrageEngage: 3900, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)
    await enregistrerResultatFabrication(
      fabrication.id,
      { toursTotal: 156, toursDefectueux: 2, piecesDefectueusesSupp: 5, piecesDoctorRewinder: 40, piecesPerdues: 21, dateResultat: '2026-01-02' },
      actor,
    )
    const [dossier] = await db.select().from(doctorRewinderDossiers).where(eq(doctorRewinderDossiers.fabricationId, fabrication.id))

    await expect(enregistrerRetourDoctorRewinder(dossier.id, { quantiteRecuperee: 25, quantitePerdue: 10 }, actor)).rejects.toThrow(/total ne correspond pas/i)

    const [produitAvant] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))
    // Les rouleaux récupérés passent par le reliquat ; seuls les cartons complets ainsi formés
    // entrent en stock produit fini (compté en cartons).
    const [modeleAvantRetour] = await db.select().from(modelesRuban).where(eq(modelesRuban.id, modeleId))
    const cartonsFormes = Math.floor((modeleAvantRetour.reliquatPieces + 30) / 90)
    const closed = await enregistrerRetourDoctorRewinder(dossier.id, { quantiteRecuperee: 30, quantitePerdue: 10 }, actor)
    expect(closed.statut).toBe('cloture')

    const [produitApres] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))
    expect(produitApres.quantite).toBe(produitAvant.quantite + cartonsFormes)
  })
})

describe('groupage et consommation de plastique rétractable', () => {
  let plastiqueId: number
  let modeleGroupageId: number
  const fabricationGroupageIds: number[] = []

  beforeAll(async () => {
    const plastique = await createArticle({ name: `Plastique rétractable ${runId}`, level: 'semi_fini', unit: 'kg' })
    plastiqueId = plastique.id
    await recordManualStockMovement({ articleId: plastiqueId, direction: 'entree', quantite: 500 }, actor)

    const modele = await createModeleRuban({
      name: `BSG 30 groupage ${runId}`,
      famille: 'bopp',
      largeurMm: 45,
      longueurRouleauM: 25,
      piecesParTour: 28,
      piecesParCarton: 90,
      bobineArticleId: bobineId,
      tubeArticleId: tubeId,
      cartonArticleId: cartonId,
      produitFiniArticleId: produitFiniId,
      piecesParPaquet: 10,
      plastiqueKgParPaquet: 0.25,
      plastiqueArticleId: plastiqueId,
    })
    modeleGroupageId = modele.id
  })

  afterAll(async () => {
    await db.delete(doctorRewinderDossiers).where(inArray(doctorRewinderDossiers.fabricationId, fabricationGroupageIds))
    if (fabricationGroupageIds.length > 0) await db.delete(fabrications).where(inArray(fabrications.id, fabricationGroupageIds))
    await db.delete(modelesRuban).where(eq(modelesRuban.id, modeleGroupageId))
    await db.delete(stockMouvements).where(eq(stockMouvements.articleId, plastiqueId))
    await db.delete(stockNiveaux).where(eq(stockNiveaux.articleId, plastiqueId))
    await db.delete(articles).where(eq(articles.id, plastiqueId))
  })

  it('consomme le plastique rétractable au prorata des paquets réellement formés avec les pièces conformes', async () => {
    const bobine = await freshBobine(bobineId)
    const fabrication = await createFabrication({ modeleRubanId: modeleGroupageId, bobineId: bobine, metrageEngage: 3900, dateDebut: '2026-01-01' }, actor)
    fabricationGroupageIds.push(fabrication.id)

    const [plastiqueAvant] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, plastiqueId))

    // toursTotal 156, toursDefectueux 2 → piecesTheoriques 4368 (28 pièces/tour)
    // conformes = (156-2)*28 - 5 (défectueuses supp) - 40 (doctor rewinder) - 21 (perdues) = 3246
    await enregistrerResultatFabrication(
      fabrication.id,
      { toursTotal: 156, toursDefectueux: 2, piecesDefectueusesSupp: 5, piecesDoctorRewinder: 40, piecesPerdues: 21, dateResultat: '2026-01-02' },
      actor,
    )

    const piecesConformes = 156 * 28 - (2 * 28 + 5)
    const paquetsAttendus = Math.ceil(piecesConformes / 10)
    const plastiqueAttendu = paquetsAttendus * 0.25

    const [plastiqueApres] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, plastiqueId))
    expect(plastiqueApres.quantite).toBeCloseTo(plastiqueAvant.quantite - plastiqueAttendu, 6)
  })
})
