import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import { db } from '../lib/db/client'
import { articles, fabrications, modelesRuban, stockMouvements, stockNiveaux } from '../lib/db/schema'
import { createArticle } from '../lib/db/mutations/articles'
import { recordManualStockMovement } from '../lib/db/mutations/stock'
import { annulerFabrication, calculerPrevision, createFabrication, createModeleRuban, enregistrerResultatFabrication } from '../lib/db/mutations/production'

const runId = `msktest-${Date.now()}-${Math.floor(Math.random() * 1000)}`
const actor = { userId: `${runId}-user`, userName: 'Test Masquage' }

let bobineId: number
let tubeId: number
let cartonId: number
let produitFiniId: number
let modeleId: number
const fabricationIds: number[] = []

beforeAll(async () => {
  const bobine = await createArticle({ name: `Bobine MSK ${runId}`, level: 'semi_fini', unit: 'rouleau' })
  const tube = await createArticle({ name: `Tube MSK ${runId}`, level: 'semi_fini', unit: 'carton' })
  const carton = await createArticle({ name: `Carton MSK ${runId}`, level: 'semi_fini', unit: 'carton' })
  const produitFini = await createArticle({ name: `Produit fini MSK ${runId}`, level: 'produit_fini', unit: 'piece' })
  bobineId = bobine.id
  tubeId = tube.id
  cartonId = carton.id
  produitFiniId = produitFini.id

  await recordManualStockMovement({ articleId: bobineId, direction: 'entree', quantite: 20 }, actor)
  await recordManualStockMovement({ articleId: tubeId, direction: 'entree', quantite: 10_000 }, actor)
  await recordManualStockMovement({ articleId: cartonId, direction: 'entree', quantite: 200 }, actor)

  // Famille 'masquage' : pas de longueur de rouleau (pas de refendage continu) — bobines standards
  // préenregistrées, on engage un NOMBRE de bobines, pas un métrage.
  const modele = await createModeleRuban({
    name: `Masquage 24mm ${runId}`,
    famille: 'masquage',
    largeurMm: 24,
    piecesParTour: 10,
    piecesParCarton: 12,
    bobineArticleId: bobineId,
    tubeArticleId: tubeId,
    cartonArticleId: cartonId,
    produitFiniArticleId: produitFiniId,
  })
  modeleId = modele.id
})

afterAll(async () => {
  if (fabricationIds.length > 0) await db.delete(fabrications).where(inArray(fabrications.id, fabricationIds))
  await db.delete(modelesRuban).where(eq(modelesRuban.id, modeleId))
  await db.delete(stockMouvements).where(inArray(stockMouvements.articleId, [bobineId, tubeId, cartonId, produitFiniId]))
  await db.delete(stockNiveaux).where(inArray(stockNiveaux.articleId, [bobineId, tubeId, cartonId, produitFiniId]))
  await db.delete(articles).where(inArray(articles.id, [bobineId, tubeId, cartonId, produitFiniId]))
})

describe('calculerPrevision — famille masquage', () => {
  it('ignore longueurRouleauM et traite le compte de bobines comme le nombre de tours', () => {
    const prevision = calculerPrevision({ famille: 'masquage', metrageEngage: 5, longueurRouleauM: null, piecesParTour: 10, piecesParCarton: 12 })
    expect(prevision.toursComplets).toBe(5)
    expect(prevision.piecesTheoriques).toBe(50)
    expect(prevision.cartonsPrevision).toBe(4)
    expect(prevision.piecesRestantesPrevision).toBe(2)
  })
})

describe('createFabrication — famille masquage', () => {
  it('décrémente le stock du nombre exact de bobines engagées, et le restitue à l’annulation', async () => {
    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    const fabrication = await createFabrication({ modeleRubanId: modeleId, metrageEngage: 4, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)

    const [apresCreation] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    expect(apresCreation.quantite).toBe(before.quantite - 4)

    await annulerFabrication(fabrication.id, actor)
    const [apresAnnulation] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineId))
    expect(apresAnnulation.quantite).toBe(before.quantite)
  })

  it('refuse un nombre de bobines non entier', async () => {
    await expect(createFabrication({ modeleRubanId: modeleId, metrageEngage: 2.5, dateDebut: '2026-01-01' }, actor)).rejects.toThrow(/entier/i)
  })
})

describe('enregistrerResultatFabrication — famille masquage', () => {
  it('calcule le résultat à partir du nombre de bobines utilisées, sans notion de métrage', async () => {
    const fabrication = await createFabrication({ modeleRubanId: modeleId, metrageEngage: 3, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)

    const updated = await enregistrerResultatFabrication(
      fabrication.id,
      { toursTotal: 3, toursDefectueux: 0, piecesDefectueusesSupp: 0, piecesDoctorRewinder: 0, piecesPerdues: 0, dateResultat: '2026-01-02' },
      actor,
    )
    expect(updated.etat).toBe('terminee')
  })
})
