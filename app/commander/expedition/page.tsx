import { notFound } from 'next/navigation'
import { getSessionContext } from '@/lib/session'
import { canReadAchats } from '@/lib/permissions'
import { SuiviExpeditionView } from '@/components/suivi-expedition-view'

export default async function Page() {
  const ctx = await getSessionContext()
  if (!ctx || !canReadAchats(ctx.role)) notFound()
  return <SuiviExpeditionView />
}
