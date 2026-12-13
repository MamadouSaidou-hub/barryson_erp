import { eq } from 'drizzle-orm'
import { db } from '../client'
import { bobinesBopp, type BobineCouleurImpression, type BobineFinition } from '../schema'
import { insertStockMouvement } from './stock'
import type { Actor } from './audit'

export async function registerBobineBopp(
  input: {
    articleId: number
    numeroLot: string
    numeroFournisseur: string
    poidsKg: number
    metragePropre: number
    finition: BobineFinition
    couleurImpression?: BobineCouleurImpression
    module: string
    dateReception: string
    commentaire?: string
  },
  actor: Actor,
) {
  if (input.poidsKg <= 0) throw new Error('Le poids doit être strictement positif.')
  if (input.metragePropre <= 0) throw new Error('Le métrage doit être strictement positif.')
  if (!input.numeroLot.trim() || !input.numeroFournisseur.trim()) throw new Error('Le lot et le numéro fournisseur sont obligatoires.')
  if (input.finition === 'imprime' && !input.couleurImpression) throw new Error('Une finition imprimée doit préciser la couleur d’impression.')
  if (input.finition !== 'imprime' && input.couleurImpression) throw new Error('La couleur d’impression ne s’applique qu’à une finition imprimée.')

  const identifiantInterne = `${input.numeroLot}-${input.numeroFournisseur}`

  return db.transaction(async (tx) => {
    const [bobine] = await tx
      .insert(bobinesBopp)
      .values({
        articleId: input.articleId,
        numeroLot: input.numeroLot,
        numeroFournisseur: input.numeroFournisseur,
        identifiantInterne,
        poidsKg: input.poidsKg,
        metragePropre: input.metragePropre,
        finition: input.finition,
        couleurImpression: input.couleurImpression ?? null,
        module: input.module,
        dateReception: input.dateReception,
        commentaire: input.commentaire ?? null,
        statut: 'disponible',
      })
      .returning()

    await insertStockMouvement(tx, {
      articleId: input.articleId,
      type: 'entree_manuelle',
      quantite: 1,
      motif: `Bobine ${identifiantInterne} reçue`,
      actor,
      date: input.dateReception,
    })

    return bobine
  })
}

export async function getBobineById(id: number) {
  const [bobine] = await db.select().from(bobinesBopp).where(eq(bobinesBopp.id, id))
  return bobine
}
