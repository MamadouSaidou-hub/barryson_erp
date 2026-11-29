import { companyInfo } from './company-info'
import { formatMoney, formatQuantity } from './format'
import { drawInvoiceFooter, drawInvoiceHeader, INVOICE_GREEN } from './pdf-invoice'

export type CommandeExportLigne = {
  nomAffiche: string
  description: string | null
  finish: string | null
  quantite: number
  prixUnitaire: number | null
  articleUnit: string
}

export type CommandeExport = {
  numero: string
  fournisseurName: string
  devise: string
  tauxChange: number | null
  dateArriveePrevue: string | null
  reference: string | null
  lignes: CommandeExportLigne[]
}

function ligneTotal(ligne: CommandeExportLigne) {
  return ligne.quantite * (ligne.prixUnitaire ?? 0)
}

function totalCommande(commande: CommandeExport) {
  return commande.lignes.reduce((sum, ligne) => sum + ligneTotal(ligne), 0)
}

// Export Excel (SheetJS déjà présent dans les dépendances) : une ligne par produit, total en bas —
// pensé pour être réouvert/retravaillé par le fournisseur, pas juste consulté.
export async function exportCommandeExcel(commande: CommandeExport) {
  const XLSX = await import('xlsx')
  const total = totalCommande(commande)

  const rows: (string | number)[][] = [
    [`Bon de commande ${commande.numero}`],
    [`Fournisseur : ${commande.fournisseurName}`],
    [`Devise : ${commande.devise}${commande.tauxChange ? ` (taux du jour : ${commande.tauxChange} GNF)` : ''}`],
    commande.dateArriveePrevue ? [`Arrivée prévue : ${commande.dateArriveePrevue}`] : [],
    [],
    ['Produit', 'Description', 'Finition', 'Quantité', 'Unité', 'Prix unitaire', 'Total'],
    ...commande.lignes.map((ligne) => [
      ligne.nomAffiche,
      ligne.description ?? '',
      ligne.finish ?? '',
      ligne.quantite,
      ligne.articleUnit,
      ligne.prixUnitaire ?? 0,
      ligneTotal(ligne),
    ]),
    [],
    ['', '', '', '', '', 'Total', total],
  ]

  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = [{ wch: 28 }, { wch: 28 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 14 }, { wch: 14 }]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'Commande')
  XLSX.writeFile(workbook, `${commande.numero}.xlsx`)
}

// Export PDF : même base que les documents légaux de bilms (jsPDF + autoTable) — logo et bloc
// société en en-tête, pied de page avec les mentions légales, plutôt qu'un simple rendu imprimable.
export async function exportCommandePdf(commande: CommandeExport) {
  const { jsPDF } = await import('jspdf')
  const autoTableModule = await import('jspdf-autotable')
  const autoTable = autoTableModule.default

  const doc = new jsPDF()
  const total = totalCommande(commande)
  const totalGnf = commande.tauxChange ? total * commande.tauxChange : null

  const { pageWidth, headerBottomY } = await drawInvoiceHeader(doc, {
    title: 'BON DE COMMANDE',
    metaLines: [
      `N° ${commande.numero}`,
      `Devise : ${commande.devise}${commande.tauxChange ? ` (1 ${commande.devise} = ${commande.tauxChange} GNF)` : ''}`,
      commande.dateArriveePrevue ? `Arrivée prévue : ${commande.dateArriveePrevue}` : 'Arrivée prévue : —',
    ],
  })

  autoTable(doc, {
    startY: Math.max(44, headerBottomY + 8),
    body: [[`Commandé par\n${companyInfo.name}\n${companyInfo.address}`, `Fournisseur\n${commande.fournisseurName}`]],
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: (pageWidth - 28) / 2 }, 1: { cellWidth: (pageWidth - 28) / 2 } },
    margin: { left: 14, right: 14 },
  })

  const afterInfo = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4

  autoTable(doc, {
    startY: afterInfo,
    head: [['Produit', 'Finition', 'Qté', 'P.U.', 'Total']],
    body: commande.lignes.map((ligne) => [
      ligne.description ? `${ligne.nomAffiche}\n${ligne.description}` : ligne.nomAffiche,
      ligne.finish || '—',
      formatQuantity(ligne.quantite, ligne.articleUnit),
      formatMoney(ligne.prixUnitaire ?? 0, commande.devise),
      formatMoney(ligneTotal(ligne), commande.devise),
    ]),
    theme: 'striped',
    headStyles: { fillColor: INVOICE_GREEN },
    styles: { fontSize: 9 },
    // Largeurs explicites : "Qté" embarque l'unité ("1 000 rouleau") et déborde sinon sur "P.U.".
    columnStyles: {
      0: { cellWidth: 62 },
      1: { cellWidth: 28 },
      2: { cellWidth: 30, halign: 'right' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 28, halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  })

  const afterItems = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6

  doc.setFillColor(...INVOICE_GREEN)
  doc.rect(pageWidth - 90, afterItems, 76, 10, 'F')
  doc.setFontSize(10)
  doc.setTextColor(255, 255, 255)
  doc.text('Total', pageWidth - 86, afterItems + 6.5)
  doc.text(formatMoney(total, commande.devise), pageWidth - 18, afterItems + 6.5, { align: 'right' })

  let afterTotal = afterItems + 14
  if (totalGnf) {
    doc.setFontSize(9)
    doc.setTextColor(111, 125, 144)
    // "≈" n'est pas dans l'encodage WinAnsi des polices standards de jsPDF (rendu en glyphe
    // cassé) — "~" est de l'ASCII pur, lisible dans n'importe quelle police PDF.
    doc.text(`~ ${formatMoney(totalGnf, 'GNF')}`, pageWidth - 18, afterTotal, { align: 'right' })
    afterTotal += 6
  }

  drawInvoiceFooter(doc, pageWidth, `Bon de commande généré par ${companyInfo.name}`)

  doc.save(`${commande.numero}.pdf`)
}
