import { NextRequest, NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canAccess } from '@/lib/permissions'
import { toApiErrorMessage } from '@/lib/api-error'
import { confirmerFactureCommerciale, type ConfirmationLigneInput } from '@/lib/db/mutations/commandes'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!canAccess(ctx.role, 'commander')) return NextResponse.json({ error: 'Réservé à Commander.' }, { status: 403 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const lignesInput = Array.isArray(body.lignes) ? body.lignes : []
  const lignes: ConfirmationLigneInput[] = lignesInput.map((ligne: Record<string, unknown>) => ({
    commandeLigneId: Number(ligne.commandeLigneId),
    quantite: Number(ligne.quantite),
    prixUnitaire: ligne.prixUnitaire !== undefined && ligne.prixUnitaire !== '' ? Number(ligne.prixUnitaire) : undefined,
  }))

  try {
    const lignesConfirmees = await confirmerFactureCommerciale(Number(id), lignes, { userId: ctx.userId, userName: ctx.userName })
    return NextResponse.json({ lignes: lignesConfirmees })
  } catch (error) {
    return NextResponse.json({ error: toApiErrorMessage(error) }, { status: 400 })
  }
}
