import { companyInfo } from './company-info'
import { formatMoney, formatQuantity } from './format'
import { drawInvoiceFooter, drawInvoiceHeader, INVOICE_GREEN } from './pdf-invoice'

export type VenteExportLigne = {
  nomAffiche: string
  quantite: number
  prixUnitaire: number
  articleUnit: string
}

export type VenteExport = {
  numero: string
  clientName: string
  dateCommande: string
  reference: string | null
  lignes: VenteExportLigne[]
}

function ligneTotal(ligne: VenteExportLigne) {
  return ligne.quantite * ligne.prixUnitaire
}

function totalVente(vente: VenteExport) {
  return vente.lignes.reduce((sum, ligne) => sum + ligneTotal(ligne), 0)
}

// Export Excel : même logique que l'export des commandes fournisseur (lib/commande-export.ts),
// adapté aux ventes (toujours en GNF, pas de taux de change ni de finition).
export async function exportVenteExcel(vente: VenteExport) {
  const XLSX = await import('xlsx')
  const total = totalVente(vente)

  const rows: (string | number)[][] = [
    [`Facture ${vente.numero}`],
    [`Client : ${vente.clientName}`],
    [`Date : ${vente.dateCommande}`],
    [],
    ['Produit', 'Quantité', 'Unité', 'Prix unitaire', 'Total'],
    ...vente.lignes.map((ligne) => [ligne.nomAffiche, ligne.quantite, ligne.articleUnit, ligne.prixUnitaire, ligneTotal(ligne)]),
    [],
    ['', '', '', 'Total', total],
  ]

  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 8 }, { wch: 14 }, { wch: 14 }]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'Facture')
  XLSX.writeFile(workbook, `${vente.numero}.xlsx`)
}

// Export PDF : même base jsPDF + jspdf-autotable que le bon de commande fournisseur.
export async function exportVentePdf(vente: VenteExport) {
  const { jsPDF } = await import('jspdf')
  const autoTableModule = await import('jspdf-autotable')
  const autoTable = autoTableModule.default

  const doc = new jsPDF()
  const total = totalVente(vente)

  const { pageWidth, headerBottomY } = await drawInvoiceHeader(doc, {
    title: 'FACTURE',
    metaLines: [`N° ${vente.numero}`, `Date : ${vente.dateCommande}`, vente.reference ? `Référence : ${vente.reference}` : ''],
  })

  autoTable(doc, {
    startY: Math.max(44, headerBottomY + 8),
    body: [[`Facturé par\n${companyInfo.name}\n${companyInfo.address}`, `Facturé à\n${vente.clientName}`]],
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: (pageWidth - 28) / 2 }, 1: { cellWidth: (pageWidth - 28) / 2 } },
    margin: { left: 14, right: 14 },
  })

  const afterInfo = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4

  autoTable(doc, {
    startY: afterInfo,
    head: [['Produit', 'Qté', 'P.U.', 'Total']],
    body: vente.lignes.map((ligne) => [ligne.nomAffiche, formatQuantity(ligne.quantite, ligne.articleUnit), formatMoney(ligne.prixUnitaire), formatMoney(ligneTotal(ligne))]),
    theme: 'striped',
    headStyles: { fillColor: INVOICE_GREEN },
    styles: { fontSize: 9 },
    margin: { left: 14, right: 14 },
  })

  const afterItems = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6

  doc.setFillColor(...INVOICE_GREEN)
  doc.rect(pageWidth - 90, afterItems, 76, 10, 'F')
  doc.setFontSize(10)
  doc.setTextColor(255, 255, 255)
  doc.text('Total', pageWidth - 86, afterItems + 6.5)
  doc.text(formatMoney(total), pageWidth - 18, afterItems + 6.5, { align: 'right' })

  drawInvoiceFooter(doc, pageWidth, `Facture générée par ${companyInfo.name}`)

  doc.save(`${vente.numero}.pdf`)
}
