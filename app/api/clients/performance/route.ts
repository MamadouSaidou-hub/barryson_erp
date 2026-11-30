import { NextResponse } from 'next/server'
import { getSessionContext } from '@/lib/session'
import { canReadVentes } from '@/lib/permissions'
import { getPerformanceClients } from '@/lib/db/queries/ventes'

export async function GET() {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: 'Non authentifié.' }, { status: 401 })
  // Même lecture seule que Ventes/Créances (§3) : le comptable suit l'encours par client sans
  // pouvoir créer de commande.
  if (!canReadVentes(ctx.role)) return NextResponse.json({ error: 'Réservé à Ventes.' }, { status: 403 })

  return NextResponse.json({ clients: await getPerformanceClients() })
}
