import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import { db } from '../lib/db/client'
import { articles, bobinesBopp, fabrications, modelesRuban, stockMouvements, stockNiveaux } from '../lib/db/schema'
import { createArticle } from '../lib/db/mutations/articles'
import { registerBobineBopp } from '../lib/db/mutations/bobines'
import { recordManualStockMovement } from '../lib/db/mutations/stock'
import { annulerFabrication, createFabrication, createModeleRuban, enregistrerResultatFabrication } from '../lib/db/mutations/production'

// Préfixe distinct de tests/production.test.ts (qui utilise aussi "Bobine ${runId}") : évite une
// collision de code article si les deux fichiers démarrent dans la même fenêtre de quelques ms —
// le code est tronqué à 24 caractères (cf. slugCode), donc deux runId très proches peuvent sinon
// produire exactement le même code malgré des noms "différents".
const runId = `btest-${Date.now()}-${Math.floor(Math.random() * 1000)}`
const actor = { userId: `${runId}-user`, userName: 'Test Bobines' }

let bobineArticleId: number
let tubeId: number
let cartonId: number
let produitFiniId: number
let modeleId: number
const fabricationIds: number[] = []

beforeAll(async () => {
  const bobineArticle = await createArticle({ name: `Bobine ${runId}`, level: 'semi_fini', unit: 'rouleau' })
  const tube = await createArticle({ name: `Tube ${runId}`, level: 'semi_fini', unit: 'carton' })
  const carton = await createArticle({ name: `Carton ${runId}`, level: 'semi_fini', unit: 'carton' })
  const produitFini = await createArticle({ name: `Produit fini ${runId}`, level: 'produit_fini', unit: 'piece' })
  bobineArticleId = bobineArticle.id
  tubeId = tube.id
  cartonId = carton.id
  produitFiniId = produitFini.id

  const modele = await createModeleRuban({
    name: `Modèle bobines ${runId}`,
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

  await recordManualStockMovement({ articleId: tubeId, direction: 'entree', quantite: 50_000 }, actor)
  await recordManualStockMovement({ articleId: cartonId, direction: 'entree', quantite: 1000 }, actor)
})

afterAll(async () => {
  if (fabricationIds.length > 0) await db.delete(fabrications).where(inArray(fabrications.id, fabricationIds))
  await db.delete(modelesRuban).where(eq(modelesRuban.id, modeleId))
  await db.delete(bobinesBopp).where(eq(bobinesBopp.articleId, bobineArticleId))
  await db.delete(stockMouvements).where(inArray(stockMouvements.articleId, [bobineArticleId, tubeId, cartonId, produitFiniId]))
  await db.delete(stockNiveaux).where(inArray(stockNiveaux.articleId, [bobineArticleId, tubeId, cartonId, produitFiniId]))
  await db.delete(articles).where(inArray(articles.id, [bobineArticleId, tubeId, cartonId, produitFiniId]))
})

describe('registerBobineBopp', () => {
  it('enregistre une bobine disponible et incrémente le stock agrégé de l’article', async () => {
    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineArticleId))
    const bobine = await registerBobineBopp(
      {
        articleId: bobineArticleId,
        numeroLot: `${runId}-A`,
        numeroFournisseur: '1',
        poidsKg: 48.5,
        metragePropre: 3950,
        finition: 'transparent_clair',
        module: '45',
        dateReception: '2026-01-01',
      },
      actor,
    )
    expect(bobine.identifiantInterne).toBe(`${runId}-A-1`)
    expect(bobine.statut).toBe('disponible')

    const [after] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineArticleId))
    expect(after.quantite).toBe((before?.quantite ?? 0) + 1)
  })

  it('refuse deux bobines avec le même lot et le même numéro fournisseur', async () => {
    await registerBobineBopp(
      { articleId: bobineArticleId, numeroLot: `${runId}-DUP`, numeroFournisseur: '1', poidsKg: 50, metragePropre: 3900, finition: 'kaki_simple', module: '45', dateReception: '2026-01-01' },
      actor,
    )
    await expect(
      registerBobineBopp(
        { articleId: bobineArticleId, numeroLot: `${runId}-DUP`, numeroFournisseur: '1', poidsKg: 50, metragePropre: 3900, finition: 'kaki_simple', module: '45', dateReception: '2026-01-01' },
        actor,
      ),
    ).rejects.toThrow()
  })

  it('exige une couleur d’impression pour une finition imprimée, et aucune sinon', async () => {
    await expect(
      registerBobineBopp(
        { articleId: bobineArticleId, numeroLot: `${runId}-IMP`, numeroFournisseur: '1', poidsKg: 50, metragePropre: 3900, finition: 'imprime', module: '45', dateReception: '2026-01-01' },
        actor,
      ),
    ).rejects.toThrow(/couleur d.impression/i)

    await expect(
      registerBobineBopp(
        {
          articleId: bobineArticleId,
          numeroLot: `${runId}-NOIMP`,
          numeroFournisseur: '1',
          poidsKg: 50,
          metragePropre: 3900,
          finition: 'kaki_simple',
          couleurImpression: 'rouge',
          module: '45',
          dateReception: '2026-01-01',
        },
        actor,
      ),
    ).rejects.toThrow(/ne s.applique qu.à/i)
  })
})

describe('cycle de statut d’une bobine à travers une fabrication', () => {
  it('disponible → en_fabrication → entamee (non épuisée), réutilisable dans une nouvelle fabrication', async () => {
    const bobine = await registerBobineBopp(
      { articleId: bobineArticleId, numeroLot: `${runId}-CYCLE`, numeroFournisseur: '1', poidsKg: 50, metragePropre: 3900, finition: 'transparent_clair', module: '45', dateReception: '2026-01-01' },
      actor,
    )

    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine.id, metrageEngage: 2000, dateDebut: '2026-01-02' }, actor)
    fabricationIds.push(fabrication.id)

    const [enFabrication] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, bobine.id))
    expect(enFabrication.statut).toBe('en_fabrication')

    await enregistrerResultatFabrication(
      fabrication.id,
      { toursTotal: 10, toursDefectueux: 0, piecesDefectueusesSupp: 0, piecesDoctorRewinder: 0, piecesPerdues: 0, dateResultat: '2026-01-02', bobineEpuisee: false },
      actor,
    )

    const [entamee] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, bobine.id))
    expect(entamee.statut).toBe('entamee')

    // Réutilisable : une deuxième fabrication peut engager la même bobine entamée, sans mouvement
    // de stock supplémentaire (elle est déjà sortie du compte "disponible").
    const [before] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineArticleId))
    const seconde = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine.id, metrageEngage: 1500, dateDebut: '2026-01-03' }, actor)
    fabricationIds.push(seconde.id)
    const [after] = await db.select().from(stockNiveaux).where(eq(stockNiveaux.articleId, bobineArticleId))
    expect(after.quantite).toBe(before.quantite)

    await enregistrerResultatFabrication(
      seconde.id,
      { toursTotal: 5, toursDefectueux: 0, piecesDefectueusesSupp: 0, piecesDoctorRewinder: 0, piecesPerdues: 0, dateResultat: '2026-01-03', bobineEpuisee: true },
      actor,
    )
    const [epuisee] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, bobine.id))
    expect(epuisee.statut).toBe('epuisee')
  })

  it('refuse d’engager une bobine déjà en_fabrication ou épuisée', async () => {
    const bobine = await registerBobineBopp(
      { articleId: bobineArticleId, numeroLot: `${runId}-REFUS`, numeroFournisseur: '1', poidsKg: 50, metragePropre: 3900, finition: 'or_transparent', module: '48', dateReception: '2026-01-01' },
      actor,
    )
    const fabrication = await createFabrication({ modeleRubanId: modeleId, bobineId: bobine.id, metrageEngage: 1000, dateDebut: '2026-01-02' }, actor)
    fabricationIds.push(fabrication.id)

    await expect(createFabrication({ modeleRubanId: modeleId, bobineId: bobine.id, metrageEngage: 500, dateDebut: '2026-01-02' }, actor)).rejects.toThrow(/n.est pas disponible/i)

    await annulerFabrication(fabrication.id, actor)
  })
})
