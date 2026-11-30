'use client'

import { useEffect, useState } from 'react'
import { AppShell } from '@/components/app-shell'
import { fetchJson } from '@/lib/fetch-json'
import { formatMoney } from '@/lib/format'
import { authClient } from '@/lib/auth-client'
import { STATUT_LOGISTIQUE_LABELS } from '@/lib/statut-logistique'

type CommandeLogistique = {
  id: number
  numero: string
  fournisseurName: string
  devise: string
  total: number
  etat: string
  dateArriveePrevue: string | null
  numeroBL: string | null
  numeroConteneur: string | null
  statutLogistique: string | null
}

const COLONNES: { key: string; label: string }[] = [
  { key: 'conteneur_pret', label: STATUT_LOGISTIQUE_LABELS.conteneur_pret },
  { key: 'en_mer', label: STATUT_LOGISTIQUE_LABELS.en_mer },
  { key: 'arrive_port', label: STATUT_LOGISTIQUE_LABELS.arrive_port },
  { key: 'reception_terminee', label: STATUT_LOGISTIQUE_LABELS.reception_terminee },
]

function CommandeCard({
  commande,
  draggable,
  onDragStart,
  onChangeStatut,
}: {
  commande: CommandeLogistique
  draggable: boolean
  onDragStart: (event: React.DragEvent) => void
  onChangeStatut: (statutLogistique: string) => void
}) {
  const receptionnable = commande.etat === 'commandee' || commande.etat === 'partiellement_recue'
  return (
    <div
      className="table-panel"
      draggable={draggable}
      onDragStart={onDragStart}
      style={{ padding: 12, marginBottom: 10, cursor: draggable ? 'grab' : 'default' }}
    >
      <strong style={{ display: 'block', marginBottom: 4 }}>{commande.numero}</strong>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>{commande.fournisseurName}</p>
      <p style={{ margin: '4px 0 0', fontSize: 12 }}>{formatMoney(commande.total, commande.devise)}</p>
      {commande.dateArriveePrevue && <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--faint)' }}>Arrivée prévue : {commande.dateArriveePrevue}</p>}
      {commande.numeroBL && <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--faint)' }}>BL : {commande.numeroBL}</p>}
      {commande.numeroConteneur && <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--faint)' }}>Conteneur : {commande.numeroConteneur}</p>}
      {draggable && (
        // Alternative au glisser-déposer (ne fonctionne pas au doigt sur mobile/tablette) —
        // même action, juste un autre déclencheur, toujours disponible.
        <select
          value={commande.statutLogistique ?? 'conteneur_pret'}
          onChange={(event) => onChangeStatut(event.target.value)}
          style={{ marginTop: 8, width: '100%', height: 32, fontSize: 11 }}
        >
          {COLONNES.map((colonne) => (
            <option key={colonne.key} value={colonne.key}>{colonne.label}</option>
          ))}
        </select>
      )}
      {receptionnable && (
        <a href={`/recevoir/${commande.id}`} className="btn-ghost" style={{ display: 'inline-block', marginTop: 8, padding: '4px 8px', fontSize: 11 }}>
          Réceptionner →
        </a>
      )}
    </div>
  )
}

export function SuiviExpeditionView() {
  const { data: session } = authClient.useSession()
  const role = (session?.user as { role?: string })?.role
  const readOnly = role === 'comptable'

  const [commandes, setCommandes] = useState<CommandeLogistique[]>([])
  const [loading, setLoading] = useState(true)
  const [dragOverCol, setDragOverCol] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchJson<{ commandes: CommandeLogistique[] }>('/api/commandes/logistique')
      .then((res) => setCommandes(res.commandes))
      .finally(() => setLoading(false))
  }, [])

  async function moveTo(id: number, statutLogistique: string) {
    const previous = commandes
    setCommandes((value) => value.map((c) => (c.id === id ? { ...c, statutLogistique } : c)))
    const res = await fetch(`/api/commandes/${id}/statut-logistique`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statutLogistique }),
    })
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      setError(json.error ?? 'Une erreur est survenue.')
      setCommandes(previous)
    }
  }

  return (
    <AppShell breadcrumb="Achats" section="Suivi expédition">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACHATS</p>
          <h1>Suivi expédition</h1>
          <p className="heading-subtitle">Glissez-déposez les commandes pour suivre leur avancement jusqu&apos;à l&apos;arrivée.</p>
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}
      {!loading && commandes.length === 0 && <p className="table-empty">Aucune commande en cours d&apos;expédition.</p>}
      <div style={{ display: 'flex', gap: 14, overflowX: 'auto', alignItems: 'flex-start' }}>
        {COLONNES.map((colonne) => {
          const items = commandes.filter((c) => (c.statutLogistique ?? 'conteneur_pret') === colonne.key)
          return (
            <div
              key={colonne.key}
              style={{
                flex: '1 0 260px',
                minWidth: 260,
                background: dragOverCol === colonne.key ? 'var(--tint-primary)' : 'transparent',
                borderRadius: 9,
                transition: 'background 120ms',
              }}
              onDragOver={(event) => {
                event.preventDefault()
                setDragOverCol(colonne.key)
              }}
              onDragLeave={() => setDragOverCol((value) => (value === colonne.key ? null : value))}
              onDrop={(event) => {
                event.preventDefault()
                setDragOverCol(null)
                const id = Number(event.dataTransfer.getData('text/plain'))
                if (id) moveTo(id, colonne.key)
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 2px 8px' }}>
                <strong style={{ fontSize: 13 }}>{colonne.label}</strong>
                <span className="badge badge-muted">{items.length}</span>
              </div>
              <div style={{ minHeight: 80, padding: 4, border: '1px dashed var(--border)', borderRadius: 9 }}>
                {loading &&
                  Array.from({ length: 2 }).map((_, index) => (
                    <div key={index} className="table-panel" style={{ padding: 12, marginBottom: 10 }}>
                      <span className="skeleton-block" style={{ width: '60%', height: 13, marginBottom: 8 }} />
                      <span className="skeleton-block" style={{ width: '40%', height: 10 }} />
                    </div>
                  ))}
                {!loading && items.length === 0 && <p className="table-empty" style={{ padding: 16 }}>Aucune commande</p>}
                {items.map((commande) => (
                  <CommandeCard
                    key={commande.id}
                    commande={commande}
                    draggable={!readOnly}
                    onDragStart={(event) => event.dataTransfer.setData('text/plain', String(commande.id))}
                    onChangeStatut={(statutLogistique) => moveTo(commande.id, statutLogistique)}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </AppShell>
  )
}
