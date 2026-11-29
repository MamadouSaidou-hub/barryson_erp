import { NextRequest, NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canAccess } from '@/lib/permissions'
import { toApiErrorMessage } from '@/lib/api-error'
import { updateSuiviLogistique } from '@/lib/db/mutations/commandes'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!canAccess(ctx.role, 'commander')) return NextResponse.json({ error: 'Réservé à Commander.' }, { status: 403 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))

  try {
    const commande = await updateSuiviLogistique(
      Number(id),
      {
        factureProformaRef: typeof body.factureProformaRef === 'string' ? body.factureProformaRef.trim() || undefined : undefined,
        factureCommercialeRef: typeof body.factureCommercialeRef === 'string' ? body.factureCommercialeRef.trim() || undefined : undefined,
        numeroBL: typeof body.numeroBL === 'string' ? body.numeroBL.trim() || undefined : undefined,
        numeroConteneur: typeof body.numeroConteneur === 'string' ? body.numeroConteneur.trim() || undefined : undefined,
      },
      { userId: ctx.userId, userName: ctx.userName },
    )
    return NextResponse.json({ commande })
  } catch (error) {
    return NextResponse.json({ error: toApiErrorMessage(error) }, { status: 400 })
  }
}
