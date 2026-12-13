import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import { db } from '../lib/db/client'
import { articles, fabrications, modelesRuban, stockMouvements, stockNiveaux } from '../lib/db/schema'
import { createArticle } from '../lib/db/mutations/articles'
import { recordManualStockMovement } from '../lib/db/mutations/stock'
import { calculerPrevision, createFabrication, createModeleRuban } from '../lib/db/mutations/production'
import { getPlanificationPvc } from '../lib/db/queries/production'

const runId = `pvctest-${Date.now()}-${Math.floor(Math.random() * 1000)}`
const actor = { userId: `${runId}-user`, userName: 'Test PVC' }

let barreId: number
let tubeId: number
let cartonId: number
let produitFiniId: number
let modeleId: number
const fabricationIds: number[] = []

beforeAll(async () => {
  const barre = await createArticle({ name: `Barre PVC ${runId}`, level: 'semi_fini', unit: 'piece' })
  const tube = await createArticle({ name: `Tube PVC ${runId}`, level: 'semi_fini', unit: 'carton' })
  const carton = await createArticle({ name: `Carton PVC ${runId}`, level: 'semi_fini', unit: 'carton' })
  const produitFini = await createArticle({ name: `Produit fini PVC ${runId}`, level: 'produit_fini', unit: 'piece' })
  barreId = barre.id
  tubeId = tube.id
  cartonId = carton.id
  produitFiniId = produitFini.id

  await recordManualStockMovement({ articleId: barreId, direction: 'entree', quantite: 10 }, actor)
  await recordManualStockMovement({ articleId: tubeId, direction: 'entree', quantite: 10_000 }, actor)
  await recordManualStockMovement({ articleId: cartonId, direction: 'entree', quantite: 5 }, actor)

  // Famille 'pvc_electrique' : pas de longueur de rouleau — on compte en barres, "pieces par tour"
  // représente ici les pièces obtenues par barre.
  const modele = await createModeleRuban({
    name: `PVC 17mm ${runId}`,
    famille: 'pvc_electrique',
    largeurMm: 17.15,
    piecesParTour: 500,
    piecesParCarton: 1000,
    bobineArticleId: barreId,
    tubeArticleId: tubeId,
    cartonArticleId: cartonId,
    produitFiniArticleId: produitFiniId,
  })
  modeleId = modele.id
})

afterAll(async () => {
  if (fabricationIds.length > 0) await db.delete(fabrications).where(inArray(fabrications.id, fabricationIds))
  await db.delete(modelesRuban).where(eq(modelesRuban.id, modeleId))
  await db.delete(stockMouvements).where(inArray(stockMouvements.articleId, [barreId, tubeId, cartonId, produitFiniId]))
  await db.delete(stockNiveaux).where(inArray(stockNiveaux.articleId, [barreId, tubeId, cartonId, produitFiniId]))
  await db.delete(articles).where(inArray(articles.id, [barreId, tubeId, cartonId, produitFiniId]))
})

describe('calculerPrevision — famille pvc_electrique', () => {
  it('ignore longueurRouleauM (null) et calcule directement depuis le nombre de barres', () => {
    const prevision = calculerPrevision({ famille: 'pvc_electrique', metrageEngage: 4, longueurRouleauM: null, piecesParTour: 500, piecesParCarton: 1000 })
    expect(prevision.toursComplets).toBe(4)
    expect(prevision.piecesTheoriques).toBe(2000)
    expect(prevision.cartonsPrevision).toBe(2)
    expect(prevision.piecesRestantesPrevision).toBe(0)
  })
})

describe('createFabrication — famille pvc_electrique', () => {
  it('crée un modèle PVC sans longueur de rouleau, et décrémente le nombre de barres engagées', async () => {
    const [modeleRow] = await db.select().from(modelesRuban).where(eq(modelesRuban.id, modeleId))
    expect(modeleRow.longueurRouleauM).toBeNull()

    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, barreId))
    const fabrication = await createFabrication({ modeleRubanId: modeleId, metrageEngage: 3, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(fabrication.id)

    const [after] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, barreId))
    expect(after.quantite).toBe(before.quantite - 3)
  })
})

describe('getPlanificationPvc — calculateur inverse', () => {
  it('signale le manque de barres et d’emballages, puis ne signale plus rien une fois le stock suffisant', async () => {
    // Stock dispo : 10 barres (moins 3 déjà engagées ci-dessus = 7), 5 cartons d'emballage.
    // Pour 10 cartons souhaités : 10000 pièces nécessaires / 500 par barre = 20 barres nécessaires.
    const plan = await getPlanificationPvc(modeleId, 10)
    expect(plan.piecesNecessaires).toBe(10_000)
    expect(plan.barresNecessaires).toBe(20)
    expect(plan.cartonsEmballageNecessaires).toBe(10)
    expect(plan.manqueBarres).toBeGreaterThan(0)
    expect(plan.manqueEmballage).toBe(5)

    await recordManualStockMovement({ articleId: barreId, direction: 'entree', quantite: 50 }, actor)
    await recordManualStockMovement({ articleId: cartonId, direction: 'entree', quantite: 50 }, actor)

    const planApresReappro = await getPlanificationPvc(modeleId, 10)
    expect(planApresReappro.manqueBarres).toBe(0)
    expect(planApresReappro.manqueEmballage).toBe(0)
  })

  it('refuse un modèle qui n’est pas de la famille pvc_electrique', async () => {
    const autreModele = await createModeleRuban({
      name: `BOPP pour refus ${runId}`,
      famille: 'bopp',
      largeurMm: 45,
      longueurRouleauM: 25,
      piecesParTour: 28,
      piecesParCarton: 90,
      bobineArticleId: barreId,
      tubeArticleId: tubeId,
      cartonArticleId: cartonId,
      produitFiniArticleId: produitFiniId,
    })
    await expect(getPlanificationPvc(autreModele.id, 5)).rejects.toThrow(/pvc électrique/i)
    await db.delete(modelesRuban).where(eq(modelesRuban.id, autreModele.id))
  })
})
