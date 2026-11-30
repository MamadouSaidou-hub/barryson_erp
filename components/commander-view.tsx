'use client'

import { useEffect, useRef, useState } from 'react'
import { MoreVertical, Plus, X } from 'lucide-react'
import { AppShell } from '@/components/app-shell'
import { Modal } from '@/components/modal'
import { SkeletonRows } from '@/components/skeleton-rows'
import { fetchJson } from '@/lib/fetch-json'
import { formatMoney } from '@/lib/format'
import { authClient } from '@/lib/auth-client'
import { STATUT_LOGISTIQUE_LABELS, STATUT_LOGISTIQUE_BADGES } from '@/lib/statut-logistique'
import { exportCommandeExcel, exportCommandePdf } from '@/lib/commande-export'

type CommandeRow = {
  id: number
  numero: string
  fournisseurName: string
  devise: string
  tauxChange: number | null
  etat: string
  statutLogistique: string | null
  dateArriveePrevue: string | null
  total: number
  totalPaye: number
  solde: number
}

type CatalogueOption = {
  id: number
  articleId: number
  label: string
  finish: string | null
  usualPrice: number | null
  usualCurrency: string | null
  articleUnit: string
}

type ArticleOption = { id: number; name: string; unit: string; active: boolean }
type FournisseurOption = { id: number; name: string }

type Ligne = {
  key: string
  articleId: number
  catalogueProduitId?: number
  nomAffiche: string
  description: string
  quantite: string
  prixUnitaire: string
  finish: string
  unit: string
}

const ETAT_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  commandee: 'Commandée',
  partiellement_recue: 'Partiellement reçue',
  recue: 'Reçue',
  soldee: 'Soldée',
  annulee: 'Annulée',
}
const ETAT_BADGES: Record<string, string> = {
  brouillon: 'badge-muted',
  commandee: 'badge-blue',
  partiellement_recue: 'badge-orange',
  recue: 'badge-green',
  soldee: 'badge-green',
  annulee: 'badge-red',
}

function NewFournisseurMiniForm({ onCreated }: { onCreated: (fournisseur: FournisseurOption) => void }) {
  const [name, setName] = useState('')
  const [country, setCountry] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/fournisseurs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, country: country || undefined }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Une erreur est survenue.')
        return
      }
      onCreated(json.fournisseur)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <p className="form-error">{error}</p>}
      <div className="form-field"><label>Nom du fournisseur</label><input required value={name} onChange={(event) => setName(event.target.value)} /></div>
      <div className="form-field"><label>Pays (optionnel)</label><input value={country} onChange={(event) => setCountry(event.target.value)} /></div>
      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>{submitting ? 'Création...' : 'Créer et utiliser'}</button>
      </div>
    </form>
  )
}

function CommandeForm({
  initial,
  onSubmit,
  submitLabel,
}: {
  initial?: { fournisseurId: number; devise: string; tauxChange?: number | null; dateArriveePrevue?: string | null; reference?: string | null; commentaire?: string | null; lignes: Ligne[] }
  onSubmit: (payload: Record<string, unknown>) => Promise<string | void>
  submitLabel: string
}) {
  const [catalogue, setCatalogue] = useState<CatalogueOption[]>([])
  const [articles, setArticles] = useState<ArticleOption[]>([])
  const [fournisseurs, setFournisseurs] = useState<FournisseurOption[]>([])
  const [lignes, setLignes] = useState<Ligne[]>(initial?.lignes ?? [])
  const [catalogueChoice, setCatalogueChoice] = useState(0)
  const [articleChoice, setArticleChoice] = useState(0)
  const [fournisseurId, setFournisseurId] = useState(initial?.fournisseurId ?? 0)
  const [devise, setDevise] = useState(initial?.devise ?? 'USD')
  const [moreOpen, setMoreOpen] = useState(false)
  const [tauxChange, setTauxChange] = useState(initial?.tauxChange?.toString() ?? '')
  const [dateArriveePrevue, setDateArriveePrevue] = useState(initial?.dateArriveePrevue ?? '')
  const [reference, setReference] = useState(initial?.reference ?? '')
  const [commentaire, setCommentaire] = useState(initial?.commentaire ?? '')
  const [newProduitOpen, setNewProduitOpen] = useState(false)
  const [newFournisseurOpen, setNewFournisseurOpen] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    Promise.all([
      fetchJson<{ catalogue: CatalogueOption[] }>('/api/catalogue?actifs=1'),
      fetchJson<{ articles: ArticleOption[] }>('/api/articles'),
      fetchJson<{ fournisseurs: FournisseurOption[] }>('/api/fournisseurs?actifs=1'),
    ]).then(([catalogueRes, articlesRes, fournisseursRes]) => {
      setCatalogue(catalogueRes.catalogue)
      setArticles(articlesRes.articles.filter((a) => a.active))
      setFournisseurs(fournisseursRes.fournisseurs)
      if (catalogueRes.catalogue[0]) setCatalogueChoice(catalogueRes.catalogue[0].id)
      if (articlesRes.articles[0]) setArticleChoice(articlesRes.articles[0].id)
    })
  }, [])

  function addFromCatalogue() {
    const item = catalogue.find((c) => c.id === catalogueChoice)
    if (!item) return
    setLignes((value) => [
      ...value,
      {
        key: `${Date.now()}-${Math.random()}`,
        articleId: item.articleId,
        catalogueProduitId: item.id,
        nomAffiche: item.label,
        description: '',
        quantite: '1',
        prixUnitaire: item.usualPrice?.toString() ?? '',
        finish: item.finish ?? '',
        unit: item.articleUnit,
      },
    ])
  }

  function addFromArticle() {
    const item = articles.find((a) => a.id === articleChoice)
    if (!item) return
    setLignes((value) => [
      ...value,
      { key: `${Date.now()}-${Math.random()}`, articleId: item.id, nomAffiche: item.name, description: '', quantite: '1', prixUnitaire: '', finish: '', unit: item.unit },
    ])
  }

  function updateLigne(key: string, patch: Partial<Ligne>) {
    setLignes((value) => value.map((ligne) => (ligne.key === key ? { ...ligne, ...patch } : ligne)))
  }

  function removeLigne(key: string) {
    setLignes((value) => value.filter((ligne) => ligne.key !== key))
  }

  const total = lignes.reduce((sum, ligne) => sum + (Number(ligne.quantite) || 0) * (Number(ligne.prixUnitaire) || 0), 0)
  const hasMissingPrice = lignes.some((ligne) => !ligne.prixUnitaire)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (lignes.length === 0) {
      setError('Ajoutez au moins une ligne.')
      return
    }
    if (!fournisseurId) {
      setError('Choisissez un fournisseur.')
      return
    }
    if (!tauxChange || Number(tauxChange) <= 0) {
      setError('Indiquez le taux du jour en GNF.')
      return
    }
    setSubmitting(true)
    try {
      const result = await onSubmit({
        fournisseurId,
        devise,
        tauxChange: tauxChange || undefined,
        dateArriveePrevue: dateArriveePrevue || undefined,
        reference: reference || undefined,
        commentaire: commentaire || undefined,
        lignes: lignes.map((ligne) => ({
          articleId: ligne.articleId,
          catalogueProduitId: ligne.catalogueProduitId,
          nomAffiche: ligne.nomAffiche,
          description: ligne.description || undefined,
          quantite: Number(ligne.quantite),
          prixUnitaire: ligne.prixUnitaire ? Number(ligne.prixUnitaire) : undefined,
          finish: ligne.finish || undefined,
        })),
      })
      if (result) setError(result)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
    <form onSubmit={handleSubmit} className="invoice-doc">
      {error && <p className="form-error">{error}</p>}

      <div className="invoice-doc-header">
        <div className="form-row">
          <div className="form-field">
            <label>Fournisseur</label>
            <select value={fournisseurId} onChange={(event) => setFournisseurId(Number(event.target.value))}>
              <option value={0}>— Choisir —</option>
              {fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <button type="button" className="item-add-link" style={{ padding: '2px 0 0' }} onClick={() => setNewFournisseurOpen(true)}>
              <Plus size={12} /> Nouveau fournisseur
            </button>
          </div>
          <div className="form-field">
            <label>Devise</label>
            <select value={devise} onChange={(event) => setDevise(event.target.value)}>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="CNY">CNY</option>
            </select>
          </div>
          <div className="form-field">
            <label>Taux du jour (1 {devise} = ? GNF)</label>
            <input required type="number" value={tauxChange} onChange={(event) => setTauxChange(event.target.value)} />
          </div>
          <div className="form-field">
            <label>Arrivée prévue (optionnel)</label>
            <input type="date" value={dateArriveePrevue} onChange={(event) => setDateArriveePrevue(event.target.value)} />
          </div>
        </div>
      </div>

      <div className="invoice-toolbar">
        <div className="form-field">
          <label>Ajouter depuis le catalogue</label>
          <select value={catalogueChoice} onChange={(event) => setCatalogueChoice(Number(event.target.value))}>
            {catalogue.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <button type="button" className="btn-secondary" onClick={addFromCatalogue}>Ajouter</button>
        <div className="form-field">
          <label>Ou un autre article existant</label>
          <select value={articleChoice} onChange={(event) => setArticleChoice(Number(event.target.value))}>
            {articles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
        <button type="button" className="btn-secondary" onClick={addFromArticle}>Ajouter</button>
        <button type="button" className="item-add-link" onClick={() => setNewProduitOpen(true)}><Plus size={13} /> Autre produit</button>
      </div>

      <div className="invoice-lines-wrap">
        <div className="table-scroll">
          <table className="invoice-lines">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Finition</th>
                <th>Qté</th>
                <th>Prix unitaire</th>
                <th>Total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((ligne) => (
                <tr key={ligne.key}>
                  <td data-label="Produit">
                    <input className="invoice-input" value={ligne.nomAffiche} onChange={(event) => updateLigne(ligne.key, { nomAffiche: event.target.value })} />
                    <input
                      className="invoice-input invoice-input-sub"
                      placeholder="Description (optionnel)"
                      value={ligne.description}
                      onChange={(event) => updateLigne(ligne.key, { description: event.target.value })}
                    />
                  </td>
                  <td data-label="Finition">
                    <input className="invoice-input" placeholder="—" value={ligne.finish} onChange={(event) => updateLigne(ligne.key, { finish: event.target.value })} />
                  </td>
                  <td data-label="Quantité" className="invoice-col-num">
                    <input
                      className="invoice-input invoice-input-num"
                      type="number"
                      value={ligne.quantite}
                      onChange={(event) => updateLigne(ligne.key, { quantite: event.target.value })}
                    />
                    <span className="invoice-input-unit">{ligne.unit}</span>
                  </td>
                  <td data-label="Prix unitaire" className="invoice-col-num">
                    <input
                      className="invoice-input invoice-input-num"
                      type="number"
                      value={ligne.prixUnitaire}
                      onChange={(event) => updateLigne(ligne.key, { prixUnitaire: event.target.value })}
                    />
                  </td>
                  <td data-label="Total" className="invoice-col-total">
                    {formatMoney((Number(ligne.quantite) || 0) * (Number(ligne.prixUnitaire) || 0), devise)}
                  </td>
                  <td data-label="" className="invoice-col-action">
                    <button type="button" className="invoice-remove-btn" title="Retirer cette ligne" onClick={() => removeLigne(ligne.key)}>
                      <X size={14} />
                    </button>
                  </td>
                </tr>
              ))}
              {lignes.length === 0 && (
                <tr><td colSpan={6} className="table-empty">Aucune ligne pour l&apos;instant.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="invoice-summary">
        <div className="invoice-summary-row">
          <span className="muted-label">Sous-total {hasMissingPrice ? '(prix manquant)' : ''}</span>
          <strong>{formatMoney(total, devise)}</strong>
        </div>
        {Number(tauxChange) > 0 && (
          <div className="invoice-summary-row">
            <span className="muted-label">≈ en GNF</span>
            <span>{formatMoney(total * Number(tauxChange), 'GNF')}</span>
          </div>
        )}
      </div>

      <button type="button" className="btn-ghost" onClick={() => setMoreOpen((value) => !value)} style={{ display: 'block', marginBottom: 10 }}>
        {moreOpen ? 'Moins d’options' : 'Plus d’options'}
      </button>
      {moreOpen && (
        <div className="form-row">
          <div className="form-field"><label>Référence fournisseur (optionnel)</label><input value={reference} onChange={(event) => setReference(event.target.value)} /></div>
          <div className="form-field"><label>Commentaire (optionnel)</label><input value={commentaire} onChange={(event) => setCommentaire(event.target.value)} /></div>
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>{submitting ? 'Enregistrement...' : submitLabel}</button>
      </div>
    </form>

      <Modal open={newProduitOpen} onClose={() => setNewProduitOpen(false)} title="Autre produit">
        <NewProduitMiniForm
          onCreated={(article, catalogueProduit, ligne) => {
            setNewProduitOpen(false)
            setLignes((value) => [
              ...value,
              {
                key: `${Date.now()}-${Math.random()}`,
                articleId: article.id,
                catalogueProduitId: catalogueProduit?.id,
                nomAffiche: article.name,
                description: ligne.description,
                quantite: ligne.quantite || '1',
                prixUnitaire: ligne.prixUnitaire,
                finish: '',
                unit: article.unit,
              },
            ])
          }}
        />
      </Modal>
      <Modal open={newFournisseurOpen} onClose={() => setNewFournisseurOpen(false)} title="Nouveau fournisseur">
        <NewFournisseurMiniForm
          onCreated={(f) => {
            setFournisseurs((value) => [...value, f])
            setFournisseurId(f.id)
            setNewFournisseurOpen(false)
          }}
        />
      </Modal>
    </>
  )
}

function NewProduitMiniForm({
  onCreated,
}: {
  onCreated: (
    article: { id: number; name: string; unit: string },
    catalogueProduit: { id: number } | undefined,
    ligne: { description: string; quantite: string; prixUnitaire: string },
  ) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [level, setLevel] = useState('matiere_premiere')
  const [unit, setUnit] = useState('kg')
  const [quantite, setQuantite] = useState('1')
  const [prixUnitaire, setPrixUnitaire] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/catalogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, level, unit, label: name }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Une erreur est survenue.')
        return
      }
      onCreated(json.article, json.catalogueProduit, { description, quantite, prixUnitaire })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <p className="form-error">{error}</p>}
      <div className="form-field"><label>Nom du produit</label><input required value={name} onChange={(event) => setName(event.target.value)} /></div>
      <div className="form-field"><label>Description (optionnel)</label><input value={description} onChange={(event) => setDescription(event.target.value)} /></div>
      <div className="form-row">
        <div className="form-field"><label>Quantité</label><input required type="number" value={quantite} onChange={(event) => setQuantite(event.target.value)} /></div>
        <div className="form-field"><label>Prix unitaire</label><input type="number" value={prixUnitaire} onChange={(event) => setPrixUnitaire(event.target.value)} /></div>
      </div>
      <div className="form-row">
        <div className="form-field">
          <label>Type</label>
          <select value={level} onChange={(event) => setLevel(event.target.value)}>
            <option value="matiere_premiere">Matière première</option>
            <option value="semi_fini">Semi-fini</option>
            <option value="produit_fini">Produit fini</option>
          </select>
        </div>
        <div className="form-field">
          <label>Unité</label>
          <select value={unit} onChange={(event) => setUnit(event.target.value)}>
            {['kg', 'm', 'rouleau', 'piece', 'panier', 'carton'].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>{submitting ? 'Création...' : 'Ajouter à la commande'}</button>
      </div>
    </form>
  )
}

type CommandeDetail = {
  numero: string
  fournisseurName: string
  fournisseurId: number
  devise: string
  tauxChange: number | null
  dateArriveePrevue: string | null
  reference: string | null
  factureProformaRef: string | null
  factureCommercialeRef: string | null
  numeroBL: string | null
  numeroConteneur: string | null
  commentaire: string | null
  lignes: {
    id: number
    articleId: number
    catalogueProduitId: number | null
    articleUnit: string
    nomAffiche: string
    description: string | null
    quantite: number
    prixUnitaire: number | null
    finish: string | null
    quantiteConfirmee: number | null
    prixUnitaireConfirme: number | null
  }[]
}

// Ce que la facture commerciale définitive du fournisseur dit avoir réellement embarqué, par
// ligne — sert ensuite de référence à la réception pour vérifier que le conteneur correspond
// exactement à ce document, sans jamais modifier la commande d'origine (§ discussion process).
function ConfirmerFactureCommercialeForm({ commandeId, onDone }: { commandeId: number; onDone: () => void }) {
  const [detail, setDetail] = useState<CommandeDetail | null>(null)
  const [valeurs, setValeurs] = useState<Record<number, { quantite: string; prixUnitaire: string }>>({})
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    fetchJson<{ commande: CommandeDetail }>(`/api/commandes/${commandeId}`).then((res) => {
      setDetail(res.commande)
      setValeurs(
        Object.fromEntries(
          res.commande.lignes.map((ligne) => [
            ligne.id,
            {
              quantite: String(ligne.quantiteConfirmee ?? ligne.quantite),
              prixUnitaire: (ligne.prixUnitaireConfirme ?? ligne.prixUnitaire ?? '').toString(),
            },
          ]),
        ),
      )
    })
  }, [commandeId])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const lignes = Object.entries(valeurs).map(([commandeLigneId, valeur]) => ({
        commandeLigneId: Number(commandeLigneId),
        quantite: Number(valeur.quantite),
        prixUnitaire: valeur.prixUnitaire ? Number(valeur.prixUnitaire) : undefined,
      }))
      const res = await fetch(`/api/commandes/${commandeId}/facture-commerciale`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lignes }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Une erreur est survenue.')
        return
      }
      onDone()
    } finally {
      setSubmitting(false)
    }
  }

  if (!detail) return <p className="table-empty">Chargement...</p>

  return (
    <form onSubmit={handleSubmit}>
      {error && <p className="form-error">{error}</p>}
      <p className="section-subtitle">
        Quantité et prix réellement confirmés par la facture commerciale du fournisseur — sert de référence à la réception pour vérifier la conformité du conteneur.
      </p>
      <div className="table-panel" style={{ marginBottom: 14 }}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Produit</th><th>Commandé</th><th>Confirmé — Qté</th><th>Confirmé — P.U.</th></tr>
            </thead>
            <tbody>
              {detail.lignes.map((ligne) => (
                <tr key={ligne.id}>
                  <td>{ligne.nomAffiche}</td>
                  <td>{ligne.quantite} {ligne.articleUnit}</td>
                  <td>
                    <input
                      type="number"
                      style={{ width: 90 }}
                      value={valeurs[ligne.id]?.quantite ?? ''}
                      onChange={(event) => setValeurs((value) => ({ ...value, [ligne.id]: { ...value[ligne.id], quantite: event.target.value } }))}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      style={{ width: 90 }}
                      value={valeurs[ligne.id]?.prixUnitaire ?? ''}
                      onChange={(event) => setValeurs((value) => ({ ...value, [ligne.id]: { ...value[ligne.id], prixUnitaire: event.target.value } }))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>{submitting ? 'Enregistrement...' : 'Confirmer'}</button>
      </div>
    </form>
  )
}

function SuiviLogistiqueForm({ commandeId, onDone }: { commandeId: number; onDone: () => void }) {
  const [detail, setDetail] = useState<CommandeDetail | null>(null)
  const [factureProformaRef, setFactureProformaRef] = useState('')
  const [factureCommercialeRef, setFactureCommercialeRef] = useState('')
  const [numeroBL, setNumeroBL] = useState('')
  const [numeroConteneur, setNumeroConteneur] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    fetchJson<{ commande: CommandeDetail }>(`/api/commandes/${commandeId}`).then((res) => {
      setDetail(res.commande)
      setFactureProformaRef(res.commande.factureProformaRef ?? '')
      setFactureCommercialeRef(res.commande.factureCommercialeRef ?? '')
      setNumeroBL(res.commande.numeroBL ?? '')
      setNumeroConteneur(res.commande.numeroConteneur ?? '')
    })
  }, [commandeId])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch(`/api/commandes/${commandeId}/suivi-logistique`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          factureProformaRef: factureProformaRef || undefined,
          factureCommercialeRef: factureCommercialeRef || undefined,
          numeroBL: numeroBL || undefined,
          numeroConteneur: numeroConteneur || undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Une erreur est survenue.')
        return
      }
      onDone()
    } finally {
      setSubmitting(false)
    }
  }

  if (!detail) return <p className="table-empty">Chargement...</p>

  return (
    <form onSubmit={handleSubmit}>
      {error && <p className="form-error">{error}</p>}
      <p className="section-subtitle">Références à renseigner au fil de l&apos;avancement de l&apos;expédition.</p>
      <div className="form-field"><label>N° facture proforma (optionnel)</label><input value={factureProformaRef} onChange={(event) => setFactureProformaRef(event.target.value)} /></div>
      <div className="form-field"><label>N° facture commerciale (optionnel)</label><input value={factureCommercialeRef} onChange={(event) => setFactureCommercialeRef(event.target.value)} /></div>
      <div className="form-row">
        <div className="form-field"><label>N° BL (optionnel)</label><input value={numeroBL} onChange={(event) => setNumeroBL(event.target.value)} /></div>
        <div className="form-field"><label>N° conteneur (optionnel)</label><input value={numeroConteneur} onChange={(event) => setNumeroConteneur(event.target.value)} /></div>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>{submitting ? 'Enregistrement...' : 'Enregistrer le suivi'}</button>
      </div>
    </form>
  )
}

function PayerFournisseurForm({ commandeId, solde, devise, onDone }: { commandeId: number; solde: number; devise: string; onDone: () => void }) {
  const [montant, setMontant] = useState(solde > 0 ? String(solde) : '')
  const [methode, setMethode] = useState('Virement')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [reference, setReference] = useState('')
  const [tauxChange, setTauxChange] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch(`/api/commandes/${commandeId}/paiements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ montant, methode, date, reference: reference || undefined, tauxChange: tauxChange || undefined }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Une erreur est survenue.')
        return
      }
      onDone()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <p className="form-error">{error}</p>}
      <p className="section-subtitle">Solde restant dû : {formatMoney(solde, devise)}</p>
      <div className="form-row">
        <div className="form-field"><label>Montant ({devise})</label><input required type="number" value={montant} onChange={(event) => setMontant(event.target.value)} /></div>
        <div className="form-field">
          <label>Mode de règlement</label>
          <select value={methode} onChange={(event) => setMethode(event.target.value)}>
            <option value="Virement">Virement</option>
            <option value="Espèces">Espèces</option>
            <option value="Mobile money">Mobile money</option>
            <option value="Chèque">Chèque</option>
          </select>
        </div>
      </div>
      <div className="form-row">
        <div className="form-field"><label>Date</label><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
        <div className="form-field">
          <label>Taux du jour (1 {devise} = ? GNF, optionnel)</label>
          <input type="number" placeholder="Si différent du taux à la commande" value={tauxChange} onChange={(event) => setTauxChange(event.target.value)} />
        </div>
      </div>
      <div className="form-field">
        <label>Référence / preuve (optionnel)</label>
        <input placeholder="N° virement, ID transaction Mobile Money..." value={reference} onChange={(event) => setReference(event.target.value)} />
      </div>
      <div className="form-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>{submitting ? 'Enregistrement...' : 'Payer'}</button>
      </div>
    </form>
  )
}

function EditCommandeModal({ commandeId, onClose, onDone }: { commandeId: number; onClose: () => void; onDone: () => void }) {
  const [detail, setDetail] = useState<CommandeDetail | null>(null)

  useEffect(() => {
    fetchJson<{ commande: CommandeDetail }>(`/api/commandes/${commandeId}`).then((res) => setDetail(res.commande))
  }, [commandeId])

  if (!detail) return <p className="table-empty">Chargement...</p>

  return (
    <CommandeForm
      submitLabel="Enregistrer les modifications"
      initial={{
        fournisseurId: detail.fournisseurId,
        devise: detail.devise,
        tauxChange: detail.tauxChange,
        dateArriveePrevue: detail.dateArriveePrevue,
        reference: detail.reference,
        commentaire: detail.commentaire,
        lignes: detail.lignes.map((ligne) => ({
          key: `${ligne.articleId}-${Math.random()}`,
          articleId: ligne.articleId,
          catalogueProduitId: ligne.catalogueProduitId ?? undefined,
          nomAffiche: ligne.nomAffiche,
          description: ligne.description ?? '',
          quantite: String(ligne.quantite),
          prixUnitaire: ligne.prixUnitaire?.toString() ?? '',
          finish: ligne.finish ?? '',
          unit: ligne.articleUnit,
        })),
      }}
      onSubmit={async (payload) => {
        const res = await fetch(`/api/commandes/${commandeId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        const json = await res.json()
        if (!res.ok) return json.error ?? 'Une erreur est survenue.'
        onDone()
      }}
    />
  )
}

// Pas de partage automatique (WhatsApp/WeChat/Email) : on génère un fichier (Excel pour retravailler,
// PDF pour un rendu facture propre) que l'utilisateur joint lui-même où il veut.
function ExportCommandeForm({ commandeId }: { commandeId: number }) {
  const [detail, setDetail] = useState<CommandeDetail | null>(null)
  const [busy, setBusy] = useState<'pdf' | 'excel' | null>(null)

  useEffect(() => {
    fetchJson<{ commande: CommandeDetail }>(`/api/commandes/${commandeId}`).then((res) => setDetail(res.commande))
  }, [commandeId])

  if (!detail) return <p className="table-empty">Chargement...</p>

  return (
    <div>
      <p className="section-subtitle">Génère un fichier que tu peux ensuite joindre toi-même sur WhatsApp, WeChat, email...</p>
      <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy !== null}
          onClick={async () => {
            setBusy('pdf')
            try {
              await exportCommandePdf(detail)
            } finally {
              setBusy(null)
            }
          }}
        >
          {busy === 'pdf' ? 'Génération...' : 'Télécharger en PDF'}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy !== null}
          onClick={async () => {
            setBusy('excel')
            try {
              await exportCommandeExcel(detail)
            } finally {
              setBusy(null)
            }
          }}
        >
          {busy === 'excel' ? 'Génération...' : 'Télécharger en Excel'}
        </button>
      </div>
    </div>
  )
}

// Regroupe les actions secondaires (documents/suivi, pas le flux principal Modifier/Passer/Payer)
// dans un seul menu — sinon la cellule finit avec jusqu'à 4 boutons "ghost" à plat, dense sur
// desktop et qui déborde une fois la table empilée en cartes sur mobile.
function RowActionsMenu({ items }: { items: { label: string; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  if (items.length === 0) return null

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button type="button" className="btn-ghost" onClick={() => setOpen((value) => !value)} aria-label="Plus d'actions">
        <MoreVertical size={14} />
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            zIndex: 20,
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 6,
            marginTop: 4,
            overflow: 'hidden',
            boxShadow: '0 4px 14px rgba(16,25,41,.18)',
            minWidth: 220,
          }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              className="nav-link"
              style={{ borderRadius: 0, whiteSpace: 'nowrap' }}
              onClick={() => {
                setOpen(false)
                item.onClick()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function CommanderView() {
  const { data: session } = authClient.useSession()
  const role = (session?.user as { role?: string })?.role
  const readOnly = role === 'comptable'

  const [commandes, setCommandes] = useState<CommandeRow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [newOpen, setNewOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [payerFor, setPayerFor] = useState<CommandeRow | null>(null)
  const [suiviFor, setSuiviFor] = useState<CommandeRow | null>(null)
  const [exportFor, setExportFor] = useState<CommandeRow | null>(null)
  const [factureCommercialeFor, setFactureCommercialeFor] = useState<CommandeRow | null>(null)

  useEffect(() => {
    setLoading(true)
    fetchJson<{ commandes: CommandeRow[] }>('/api/commandes')
      .then((res) => setCommandes(res.commandes))
      .finally(() => setLoading(false))
  }, [refreshKey])

  function refresh() {
    setNewOpen(false)
    setEditingId(null)
    setPayerFor(null)
    setSuiviFor(null)
    setFactureCommercialeFor(null)
    setRefreshKey((value) => value + 1)
  }

  async function handlePasser(id: number) {
    if (!confirm('Passer cette commande au fournisseur ? Les lignes ne seront plus modifiables.')) return
    const res = await fetch(`/api/commandes/${id}/passer`, { method: 'POST' })
    const json = await res.json()
    if (!res.ok) alert(json.error ?? 'Une erreur est survenue.')
    refresh()
  }

  async function handleAnnuler(id: number) {
    if (!confirm('Annuler cette commande ?')) return
    const res = await fetch(`/api/commandes/${id}/annuler`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })
    const json = await res.json()
    if (!res.ok) alert(json.error ?? 'Une erreur est survenue.')
    refresh()
  }

  return (
    <AppShell breadcrumb="Achats" section="Commander">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACHATS</p>
          <h1>Commander</h1>
          <p className="heading-subtitle">Préparez une commande pour un fournisseur.</p>
        </div>
      </div>
      {!readOnly && (
        <div className="toolbar-panel" style={{ justifyContent: 'flex-end' }}>
          <button className="btn-primary" onClick={() => setNewOpen(true)}><Plus size={14} /> Nouvelle commande</button>
        </div>
      )}
      <div className="table-panel">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Numéro</th><th>Fournisseur</th><th>Total</th><th>Solde dû</th><th>Arrivée prévue</th><th>État</th><th>Expédition</th><th></th></tr>
            </thead>
            <tbody>
              {loading && <SkeletonRows columns={8} />}
              {!loading && commandes.length === 0 && <tr><td colSpan={8} className="table-empty">Aucune commande.</td></tr>}
              {commandes.map((commande) => (
                <tr key={commande.id}>
                  <td>{commande.numero}</td>
                  <td>{commande.fournisseurName}</td>
                  <td>
                    {formatMoney(commande.total, commande.devise)}
                    {commande.tauxChange && <div style={{ fontSize: 10, color: 'var(--faint)' }}>≈ {formatMoney(commande.total * commande.tauxChange, 'GNF')}</div>}
                  </td>
                  <td>{formatMoney(commande.solde, commande.devise)}</td>
                  <td>{commande.dateArriveePrevue ?? '—'}</td>
                  <td><span className={`badge ${ETAT_BADGES[commande.etat]}`}>{ETAT_LABELS[commande.etat]}</span></td>
                  <td>
                    {commande.statutLogistique && (
                      <span className={`badge ${STATUT_LOGISTIQUE_BADGES[commande.statutLogistique]}`}>
                        {STATUT_LOGISTIQUE_LABELS[commande.statutLogistique]}
                      </span>
                    )}
                    {!commande.statutLogistique && '—'}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {!readOnly && commande.etat === 'brouillon' && (
                      <>
                        <button className="btn-ghost" onClick={() => setEditingId(commande.id)}>Modifier</button>
                        <button className="btn-ghost" onClick={() => handlePasser(commande.id)}>Passer la commande</button>
                        <button className="btn-ghost" onClick={() => handleAnnuler(commande.id)}>Annuler</button>
                      </>
                    )}
                    {!readOnly && commande.etat !== 'brouillon' && commande.etat !== 'annulee' && commande.solde > 0 && (
                      <button className="btn-ghost" onClick={() => setPayerFor(commande)}>Payer</button>
                    )}
                    <RowActionsMenu
                      items={[
                        ...(!readOnly && commande.etat !== 'brouillon' && commande.etat !== 'annulee'
                          ? [
                              { label: 'Références expédition', onClick: () => setSuiviFor(commande) },
                              { label: 'Confirmer la facture commerciale', onClick: () => setFactureCommercialeFor(commande) },
                            ]
                          : []),
                        { label: 'Exporter', onClick: () => setExportFor(commande) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {!readOnly && (
        <>
          <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Nouvelle commande" wide>
            <CommandeForm
              submitLabel="Enregistrer la commande"
              onSubmit={async (payload) => {
                const res = await fetch('/api/commandes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
                const json = await res.json()
                if (!res.ok) return json.error ?? 'Une erreur est survenue.'
                refresh()
              }}
            />
          </Modal>
          <Modal open={editingId !== null} onClose={() => setEditingId(null)} title="Modifier la commande" wide>
            {editingId !== null && <EditCommandeModal commandeId={editingId} onClose={() => setEditingId(null)} onDone={refresh} />}
          </Modal>
          <Modal open={payerFor !== null} onClose={() => setPayerFor(null)} title={`Payer — ${payerFor?.numero ?? ''}`}>
            {payerFor && <PayerFournisseurForm commandeId={payerFor.id} solde={payerFor.solde} devise={payerFor.devise} onDone={refresh} />}
          </Modal>
          <Modal open={suiviFor !== null} onClose={() => setSuiviFor(null)} title={`Références expédition — ${suiviFor?.numero ?? ''}`}>
            {suiviFor && <SuiviLogistiqueForm commandeId={suiviFor.id} onDone={refresh} />}
          </Modal>
          <Modal
            open={factureCommercialeFor !== null}
            onClose={() => setFactureCommercialeFor(null)}
            title={`Confirmer la facture commerciale — ${factureCommercialeFor?.numero ?? ''}`}
            wide
          >
            {factureCommercialeFor && <ConfirmerFactureCommercialeForm commandeId={factureCommercialeFor.id} onDone={refresh} />}
          </Modal>
        </>
      )}
      <Modal open={exportFor !== null} onClose={() => setExportFor(null)} title={`Exporter — ${exportFor?.numero ?? ''}`}>
        {exportFor && <ExportCommandeForm commandeId={exportFor.id} />}
      </Modal>
    </AppShell>
  )
}
