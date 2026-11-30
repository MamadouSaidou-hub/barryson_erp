import type { jsPDF } from 'jspdf'
import { companyInfo } from './company-info'

export const INVOICE_GREEN: [number, number, number] = [91, 129, 52] // var(--primary)
export const INVOICE_ACCENT: [number, number, number] = [140, 199, 80] // var(--brand-accent), le vert du logo
export const INVOICE_MUTED: [number, number, number] = [111, 125, 144] // var(--muted)
export const INVOICE_INK: [number, number, number] = [21, 23, 26] // var(--ink)

export async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

/**
 * Logo + bloc société (gauche) et titre du document + lignes méta (droite) — la largeur dispo pour
 * le nom de la société s'adapte à ce qui reste libre à côté du titre plutôt qu'une taille de police
 * fixe, pour éviter que les deux blocs se chevauchent sur un titre long. Retourne où se termine
 * l'en-tête pour que l'appelant positionne son premier tableau juste en dessous.
 */
export async function drawInvoiceHeader(doc: jsPDF, opts: { title: string; metaLines: string[] }) {
  const pageWidth = doc.internal.pageSize.getWidth()

  const logoDataUrl = await loadImageAsDataUrl(companyInfo.logoPath)
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'JPEG', 14, 14, 20, 20)
    } catch {
      // Image illisible/non supportée — on continue sans logo plutôt que de bloquer tout l'export.
    }
  }
  const textX = logoDataUrl ? 38 : 14

  doc.setFontSize(16)
  const titleWidth = doc.getTextWidth(opts.title)
  const titleLeftX = pageWidth - 14 - titleWidth
  const maxNameWidth = Math.max(titleLeftX - textX - 6, 40)

  let nameFontSize = 13
  doc.setFontSize(nameFontSize)
  let nameLines = doc.splitTextToSize(companyInfo.name, maxNameWidth) as string[]
  if (nameLines.length > 2) {
    nameFontSize = 10.5
    doc.setFontSize(nameFontSize)
    nameLines = doc.splitTextToSize(companyInfo.name, maxNameWidth) as string[]
  }
  doc.setTextColor(...INVOICE_GREEN)
  nameLines.forEach((line, index) => doc.text(line, textX, 20 + index * 5))
  const afterNameY = 20 + (nameLines.length - 1) * 5

  doc.setFontSize(8.5)
  doc.setTextColor(...INVOICE_ACCENT)
  doc.text(companyInfo.tagline.toUpperCase(), textX, afterNameY + 5)
  // Adresse, téléphone, e-mail chacun sur leur propre ligne plutôt qu'entassés sur une seule —
  // plus lisible, surtout avec deux numéros de téléphone.
  doc.setTextColor(...INVOICE_MUTED)
  const contactLines = [companyInfo.address, companyInfo.phone, companyInfo.email]
  contactLines.forEach((line, index) => doc.text(line, textX, afterNameY + 10 + index * 4.5))
  const afterContactY = afterNameY + 10 + (contactLines.length - 1) * 4.5

  doc.setFontSize(16)
  doc.setTextColor(...INVOICE_INK)
  doc.text(opts.title, pageWidth - 14, 20, { align: 'right' })
  doc.setFontSize(9)
  doc.setTextColor(...INVOICE_MUTED)
  opts.metaLines.forEach((line, index) => doc.text(line, pageWidth - 14, 26 + index * 5, { align: 'right' }))

  const headerBottomY = Math.max(afterContactY, 26 + opts.metaLines.length * 5)
  return { pageWidth, headerBottomY }
}

/**
 * Pied de page légal (siège social, RCCM, NIF, numéro de compte) — toujours ancré en bas de page
 * quelle que soit la longueur du contenu au-dessus.
 */
export function drawInvoiceFooter(doc: jsPDF, pageWidth: number, firstLine: string) {
  doc.setFontSize(8.5)
  doc.setTextColor(...INVOICE_MUTED)
  doc.text(firstLine, pageWidth / 2, 278, { align: 'center' })
  doc.setFontSize(7.5)
  doc.text(`Siège social : ${companyInfo.headOffice}`, pageWidth / 2, 283, { align: 'center' })
  doc.text(`E-mail : ${companyInfo.email} · Tél : ${companyInfo.phone} / ${companyInfo.phone2}`, pageWidth / 2, 287, { align: 'center' })
  doc.text(`RCCM ${companyInfo.rccm} · Code NIF : ${companyInfo.nif} · Numéro de compte : ${companyInfo.accountNumber}`, pageWidth / 2, 291, { align: 'center' })
}
