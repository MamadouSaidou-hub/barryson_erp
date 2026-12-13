'use client'

import { useEffect, useState } from 'react'
import { Plus, Disc3 } from 'lucide-react'
import { AppShell } from '@/components/app-shell'
import { Modal } from '@/components/modal'
import { fetchJson } from '@/lib/fetch-json'

type Finition = 'jaune_transparent' | 'transparent_clair' | 'or_transparent' | 'kaki_simple' | 'imprime'
type CouleurImpression = 'rouge' | 'noir' | 'bleu'
type Statut = 'disponible' | 'en_fabrication' | 'entamee' | 'epuisee'

type Bobine = {
  id: number
  articleId: number
  articleName: string
  identifiantInterne: string
  numeroLot: string
  numeroFournisseur: string
  poidsKg: number
  metragePropre: number
  finition: Finition
  couleurImpression: CouleurImpression | null
  module: string
  statut: Statut
  dateReception: string
  commentaire: string | null
}

type ArticleOption = { id: number; name: string }

const FINITION_LABELS: Record<Finition, string> = {
  jaune_transparent: 'Jaune transparent',
  transparent_clair: 'Transparent clair',
  or_transparent: 'Or transparent',
  kaki_simple: 'Kaki simple',
  imprime: 'Imprimé',
}

const COULEUR_LABELS: Record<CouleurImpression, string> = { rouge: 'Rouge', noir: 'Noir', bleu: 'Bleu' }

const STATUT_LABELS: Record<Statut, string> = { disponible: 'Disponible', en_fabrication: 'En fabrication', entamee: 'Entamée', epuisee: 'Épuisée' }
const STATUT_BADGES: Record<Statut, string> = { disponible: 'badge-green', en_fabrication: 'badge-blue', entamee: 'badge-muted', epuisee: 'badge-muted' }

function NewBobineForm({ articleOptions, onCreated }: { articleOptions: ArticleOption[]; onCreated: () => void }) {
  const [articleId, setArticleId] = useState(articleOptions[0]?.id ?? 0)
  const [numeroLot, setNumeroLot] = useState('')
  const [numeroFournisseur, setNumeroFournisseur] = useState('')
  const [poidsKg, setPoidsKg] = useState('')
  const [metragePropre, setMetragePropre] = useState('')
  const [finition, setFinition] = useState<Finition>('transparent_clair')
  const [couleurImpression, setCouleurImpression] = useState<CouleurImpression>('rouge')
  const [module, setModule] = useState('45')
  const [dateReception, setDateReception] = useState(new Date().toISOString().slice(0, 10))
  const [commentaire, setCommentaire] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/bobines-bopp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articleId,
          numeroLot,
          numeroFournisseur,
          poidsKg,
          metragePropre,
          finition,
          couleurImpression: finition === 'imprime' ? couleurImpression : undefined,
          module,
          dateReception,
          commentaire,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Une erreur est survenue.')
        return
      }
      onCreated()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <p className="form-error">{error}</p>}
      <div className="form-field">
        <label>Type de bobine (article)</label>
        <select value={articleId} onChange={(event) => setArticleId(Number(event.target.value))}>
          {articleOptions.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      <div className="form-row">
        <div className="form-field"><label>N° de lot (conteneur)</label><input required value={numeroLot} onChange={(event) => setNumeroLot(event.target.value)} /></div>
        <div className="form-field"><label>N° fournisseur de la bobine</label><input required value={numeroFournisseur} onChange={(event) => setNumeroFournisseur(event.target.value)} /></div>
      </div>
      <div className="form-row">
        <div className="form-field"><label>Poids (kg)</label><input required type="number" step="0.01" value={poidsKg} onChange={(event) => setPoidsKg(event.target.value)} /></div>
        <div className="form-field"><label>Métrage propre (m)</label><input required type="number" step="0.01" value={metragePropre} onChange={(event) => setMetragePropre(event.target.value)} /></div>
      </div>
      <div className="form-row">
        <div className="form-field">
          <label>Finition</label>
          <select value={finition} onChange={(event) => setFinition(event.target.value as Finition)}>
            {Object.entries(FINITION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="form-field"><label>Module</label><input required value={module} onChange={(event) => setModule(event.target.value)} placeholder="45, 48, 70…" /></div>
      </div>
      {finition === 'imprime' && (
        <div className="form-field">
          <label>Couleur d&apos;impression</label>
          <select value={couleurImpression} onChange={(event) => setCouleurImpression(event.target.value as CouleurImpression)}>
            {Object.entries(COULEUR_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      )}
      <div className="form-field"><label>Date de réception</label><input required type="date" value={dateReception} onChange={(event) => setDateReception(event.target.value)} /></div>
      <div className="form-field"><label>Commentaire</label><textarea value={commentaire} onChange={(event) => setCommentaire(event.target.value)} /></div>
      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting || !articleId}>{submitting ? 'Enregistrement...' : 'Enregistrer la bobine'}</button>
      </div>
    </form>
  )
}

export function BobinesBoppView() {
  const [bobines, setBobines] = useState<Bobine[]>([])
  const [articleOptions, setArticleOptions] = useState<ArticleOption[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [newOpen, setNewOpen] = useState(false)

  useEffect(() => {
    setLoading(true)
    fetchJson<{ bobines: Bobine[]; articleOptions: ArticleOption[] }>('/api/bobines-bopp')
      .then((data) => {
        setBobines(data.bobines)
        setArticleOptions(data.articleOptions)
      })
      .finally(() => setLoading(false))
  }, [refreshKey])

  function refresh() {
    setNewOpen(false)
    setRefreshKey((value) => value + 1)
  }

  return (
    <AppShell breadcrumb="Bobines BOPP" section="Stock">
      <div className="page-heading">
        <div>
          <p className="eyebrow">STOCK</p>
          <h1>Bobines BOPP</h1>
          <p className="heading-subtitle">Suivi individuel des bobines reçues (lot, n° fournisseur, poids, métrage réel).</p>
        </div>
      </div>

      <div className="toolbar-panel" style={{ justifyContent: 'flex-end' }}>
        <button className="btn-primary" onClick={() => setNewOpen(true)}><Plus size={14} /> Nouvelle bobine</button>
      </div>

      <div className="store-card-grid">
        {loading && Array.from({ length: 6 }).map((_, index) => (
          <article className="store-card skeleton-card" key={index}>
            <div className="store-card-head">
              <span className="skeleton-block" style={{ width: 36, height: 36, borderRadius: 9 }} />
              <div style={{ flex: 1 }}>
                <span className="skeleton-block" style={{ width: '70%', height: 13 }} />
                <span className="skeleton-block" style={{ width: '50%', height: 10, marginTop: 6 }} />
              </div>
            </div>
          </article>
        ))}
        {!loading && bobines.length === 0 && <p className="table-empty">Aucune bobine enregistrée pour l&apos;instant.</p>}
        {bobines.map((bobine) => (
          <article className="store-card" key={bobine.id}>
            <div className="store-card-head">
              <span className="store-card-icon"><Disc3 aria-hidden="true" /></span>
              <div><strong>{bobine.identifiantInterne}</strong><span>{bobine.articleName} · module {bobine.module}</span></div>
            </div>
            <div className="store-card-stats">
              <div><label>Statut</label><b><span className={`badge ${STATUT_BADGES[bobine.statut]}`}>{STATUT_LABELS[bobine.statut]}</span></b></div>
              <div><label>Poids</label><b>{bobine.poidsKg} kg</b></div>
              <div><label>Métrage propre</label><b>{bobine.metragePropre} m{bobine.statut !== 'disponible' ? ' (indicatif)' : ''}</b></div>
              <div><label>Finition</label><b>{FINITION_LABELS[bobine.finition]}{bobine.couleurImpression ? ` (${COULEUR_LABELS[bobine.couleurImpression]})` : ''}</b></div>
            </div>
          </article>
        ))}
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Nouvelle bobine BOPP">
        <NewBobineForm articleOptions={articleOptions} onCreated={refresh} />
      </Modal>
    </AppShell>
  )
}
