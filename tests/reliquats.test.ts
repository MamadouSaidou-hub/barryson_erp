import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import { db } from '../lib/db/client'
import { articles, bobinesBopp, fabrications, modelesRuban, stockMouvements, stockNiveaux } from '../lib/db/schema'
import { createArticle } from '../lib/db/mutations/articles'
import { recordManualStockMovement } from '../lib/db/mutations/stock'
import { registerBobineBopp } from '../lib/db/mutations/bobines'
import { createFabrication, createModeleRuban, enregistrerResultatFabrication } from '../lib/db/mutations/production'

const runId = `reliqtest-${Date.now()}-${Math.floor(Math.random() * 1000)}`
const actor = { userId: `${runId}-user`, userName: 'Test Reliquats' }

let bobineArticleId: number
let tubeId: number
let cartonId: number
let produitFiniId: number
let modeleId: number
const fabricationIds: number[] = []

async function freshBobine() {
  const bobine = await registerBobineBopp(
    {
      articleId: bobineArticleId,
      numeroLot: `${runId}-lot`,
      numeroFournisseur: `${Math.random()}`,
      poidsKg: 50,
      metragePropre: 1000,
      finition: 'transparent_clair',
      module: '45',
      dateReception: '2026-01-01',
    },
    actor,
  )
  return bobine.id
}

beforeAll(async () => {
  const bobineArticle = await createArticle({ name: `Bobine reliquat ${runId}`, level: 'semi_fini', unit: 'rouleau' })
  const tube = await createArticle({ name: `Tube reliquat ${runId}`, level: 'semi_fini', unit: 'carton' })
  const carton = await createArticle({ name: `Carton reliquat ${runId}`, level: 'semi_fini', unit: 'carton' })
  const produitFini = await createArticle({ name: `Produit fini reliquat ${runId}`, level: 'produit_fini', unit: 'piece' })
  bobineArticleId = bobineArticle.id
  tubeId = tube.id
  cartonId = carton.id
  produitFiniId = produitFini.id

  await recordManualStockMovement({ articleId: tubeId, direction: 'entree', quantite: 10_000 }, actor)
  await recordManualStockMovement({ articleId: cartonId, direction: 'entree', quantite: 1000 }, actor)

  const modele = await createModeleRuban({
    name: `Modèle reliquat ${runId}`,
    famille: 'bopp',
    largeurMm: 45,
    longueurRouleauM: 25,
    piecesParTour: 28,
    piecesParCarton: 90,
    bobineArticleId,
    tubeArticleId: tubeId,
    cartonArticleId: cartonId,
    produitFiniArticleId: produitFiniId,
  })
  modeleId = modele.id
})

afterAll(async () => {
  if (fabricationIds.length > 0) await db.delete(fabrications).where(inArray(fabrications.id, fabricationIds))
  await db.delete(modelesRuban).where(eq(modelesRuban.id, modeleId))
  await db.delete(bobinesBopp).where(eq(bobinesBopp.articleId, bobineArticleId))
  await db.delete(stockMouvements).where(inArray(stockMouvements.articleId, [bobineArticleId, tubeId, cartonId, produitFiniId]))
  await db.delete(stockNiveaux).where(inArray(stockNiveaux.articleId, [bobineArticleId, tubeId, cartonId, produitFiniId]))
  await db.delete(articles).where(inArray(articles.id, [bobineArticleId, tubeId, cartonId, produitFiniId]))
})

describe('reliquat reporté d’une fabrication à l’autre (même modèle)', () => {
  it('la deuxième fabrication inclut le reliquat de la première dans son calcul de cartons', async () => {
    // 1 tour = 28 pièces, pieces par carton = 90.
    // Première fabrication : 3 tours → 84 pièces conformes → 0 carton complet, reliquat 84.
    const [pfAvant] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))

    const bobine1 = await freshBobine()
    const f1 = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine1, metrageEngage: 75, dateDebut: '2026-01-01' }, actor)
    fabricationIds.push(f1.id)
    const r1 = await enregistrerResultatFabrication(
      f1.id,
      { toursTotal: 3, toursDefectueux: 0, piecesDefectueusesSupp: 0, piecesDoctorRewinder: 0, piecesPerdues: 0, dateResultat: '2026-01-01', bobineEpuisee: true },
      actor,
    )
    expect(r1.reliquatAvant).toBe(0)

    const [modeleApres1] = await db.select().from(modelesRuban).where(eq(modelesRuban.id, modeleId))
    expect(modeleApres1.reliquatPieces).toBe(84)

    // 84 rouleaux conformes ne remplissent aucun carton (90/carton) → 0 carton en stock produit fini.
    const [pfApres1] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))
    expect(pfApres1?.quantite ?? 0).toBe(pfAvant?.quantite ?? 0)

    // Deuxième fabrication : 1 tour → 28 pièces conformes. Disponible pour cartons = 84 + 28 = 112.
    // 112 / 90 = 1 carton complet, reliquat 22.
    const bobine2 = await freshBobine()
    const f2 = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine2, metrageEngage: 25, dateDebut: '2026-01-02' }, actor)
    fabricationIds.push(f2.id)

    const [cartonAvant] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, cartonId))

    const r2 = await enregistrerResultatFabrication(
      f2.id,
      { toursTotal: 1, toursDefectueux: 0, piecesDefectueusesSupp: 0, piecesDoctorRewinder: 0, piecesPerdues: 0, dateResultat: '2026-01-02', bobineEpuisee: true },
      actor,
    )
    expect(r2.reliquatAvant).toBe(84)

    const [modeleApres2] = await db.select().from(modelesRuban).where(eq(modelesRuban.id, modeleId))
    expect(modeleApres2.reliquatPieces).toBe(22)

    // Un seul carton consommé pour cette deuxième fabrication (le reliquat a permis de le former).
    const [cartonApres] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, cartonId))
    expect(cartonAvant.quantite - cartonApres.quantite).toBe(1)

    // Et ce carton complet entre bien en stock produit fini (compté en cartons) : +1 au total.
    const [pfApres2] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, produitFiniId))
    expect(pfApres2.quantite).toBe((pfAvant?.quantite ?? 0) + 1)
  })
})
