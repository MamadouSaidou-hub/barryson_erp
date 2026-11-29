import { NextRequest, NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canAccess } from '@/lib/permissions'
import { toApiErrorMessage } from '@/lib/api-error'
import { updateStatutLogistique } from '@/lib/db/mutations/commandes'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!canAccess(ctx.role, 'commander')) return NextResponse.json({ error: 'Réservé à Commander.' }, { status: 403 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const statutLogistique = typeof body.statutLogistique === 'string' ? body.statutLogistique : ''

  try {
    const commande = await updateStatutLogistique(Number(id), statutLogistique, { userId: ctx.userId, userName: ctx.userName })
    return NextResponse.json({ commande })
  } catch (error) {
    return NextResponse.json({ error: toApiErrorMessage(error) }, { status: 400 })
  }
}
