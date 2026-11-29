import { businessConfig } from './business-config'

// toLocaleString('fr-FR') separates thousands with U+202F (narrow no-break space) or U+00A0
// (non-breaking space) depending on the engine — both render as a stray glyph ("/" observed in
// jsPDF's built-in fonts) wherever the renderer's font/encoding doesn't support them. A plain
// ASCII space is safe everywhere: browsers, PDF exports, Excel cells.
const NON_BREAKING_SPACES = /[  ]/g

export function formatMoney(value: number, currency: string = businessConfig.currency) {
  const digits = Math.round(value).toLocaleString('fr-FR').replace(NON_BREAKING_SPACES, ' ')
  return `${digits} ${currency}`
}

export function formatQuantity(value: number, unit: string) {
  const digits = value.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(NON_BREAKING_SPACES, ' ')
  return `${digits} ${unit}`
}
