import { NextRequest, NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canAccess } from '@/lib/permissions'
import { toApiErrorMessage } from '@/lib/api-error'
import { getPlanificationPvc } from '@/lib/db/queries/production'

export async function GET(request: NextRequest) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!canAccess(ctx.role, 'production')) return NextResponse.json({ error: 'Réservé à Production.' }, { status: 403 })

  const url = new URL(request.url)
  const modeleId = Number(url.searchParams.get('modeleId'))
  const cartonsSouhaites = Number(url.searchParams.get('cartonsSouhaites'))

  if (!Number.isFinite(modeleId)) return NextResponse.json({ error: 'Choisissez un modèle.' }, { status: 400 })
  if (!Number.isFinite(cartonsSouhaites) || cartonsSouhaites <= 0) return NextResponse.json({ error: 'Le nombre de cartons souhaités doit être positif.' }, { status: 400 })

  try {
    const planification = await getPlanificationPvc(modeleId, cartonsSouhaites)
    return NextResponse.json(planification)
  } catch (error) {
    return NextResponse.json({ error: toApiErrorMessage(error) }, { status: 400 })
  }
}
