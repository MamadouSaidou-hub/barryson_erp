import { NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canReadAchats } from '@/lib/permissions'
import { getCommandesLogistique } from '@/lib/db/queries/commandes'

export async function GET() {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  if (!canReadAchats(ctx.role)) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })

  const commandes = await getCommandesLogistique()
  return NextResponse.json({ commandes })
}
