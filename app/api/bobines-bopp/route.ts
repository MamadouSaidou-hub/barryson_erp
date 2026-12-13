import { NextRequest, NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canAccess } from '@/lib/permissions'
import { toApiErrorMessage } from '@/lib/api-error'
import { getBobineArticleOptions, getBobinesDisponibles, getBobinesList } from '@/lib/db/queries/production'
import { registerBobineBopp } from '@/lib/db/mutations/bobines'
import { bobineCouleursImpression, bobineFinitions } from '@/lib/db/schema'

export async function GET(request: NextRequest) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!canAccess(ctx.role, 'stock')) return NextResponse.json({ error: 'Réservé à Stock.' }, { status: 403 })

  const url = new URL(request.url)
  const disponiblesPourArticleId = url.searchParams.get('disponiblesPour')
  if (disponiblesPourArticleId) {
    return NextResponse.json({ bobines: await getBobinesDisponibles(Number(disponiblesPourArticleId)) })
  }

  const [bobines, articleOptions] = await Promise.all([getBobinesList(), getBobineArticleOptions()])
  return NextResponse.json({ bobines, articleOptions })
}

// Enregistrer une bobine reçue est un acte de stock, pas de production — restreint à resp_stock/
// dg/admin, contrairement à la lecture (ouverte à chef_prod pour qu'il puisse choisir une bobine
// à l'écran Production).
export async function POST(request: NextRequest) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!['resp_stock', 'dg', 'admin'].includes(ctx.role)) return NextResponse.json({ error: 'Réservé au responsable stock.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const articleId = Number(body.articleId)
  const numeroLot = typeof body.numeroLot === 'string' ? body.numeroLot.trim() : ''
  const numeroFournisseur = typeof body.numeroFournisseur === 'string' ? body.numeroFournisseur.trim() : ''
  const poidsKg = Number(body.poidsKg)
  const metragePropre = Number(body.metragePropre)
  const finition = body.finition
  const couleurImpression = body.couleurImpression || undefined
  const module = typeof body.module === 'string' ? body.module.trim() : ''
  const dateReception = typeof body.dateReception === 'string' && body.dateReception ? body.dateReception : new Date().toISOString().slice(0, 10)
  const commentaire = typeof body.commentaire === 'string' ? body.commentaire.trim() || undefined : undefined

  if (!Number.isFinite(articleId)) return NextResponse.json({ error: 'Choisissez un article.' }, { status: 400 })
  if (!numeroLot || !numeroFournisseur) return NextResponse.json({ error: 'Le lot et le numéro fournisseur sont obligatoires.' }, { status: 400 })
  if (!Number.isFinite(poidsKg) || poidsKg <= 0) return NextResponse.json({ error: 'Le poids doit être positif.' }, { status: 400 })
  if (!Number.isFinite(metragePropre) || metragePropre <= 0) return NextResponse.json({ error: 'Le métrage doit être positif.' }, { status: 400 })
  if (!bobineFinitions.includes(finition)) return NextResponse.json({ error: 'Finition invalide.' }, { status: 400 })
  if (couleurImpression && !bobineCouleursImpression.includes(couleurImpression)) return NextResponse.json({ error: 'Couleur d’impression invalide.' }, { status: 400 })
  if (!module) return NextResponse.json({ error: 'Le module est obligatoire.' }, { status: 400 })

  try {
    const bobine = await registerBobineBopp(
      { articleId, numeroLot, numeroFournisseur, poidsKg, metragePropre, finition, couleurImpression, module, dateReception, commentaire },
      { userId: ctx.userId, userName: ctx.userName },
    )
    return NextResponse.json({ bobine }, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: toApiErrorMessage(error) }, { status: 400 })
  }
}
