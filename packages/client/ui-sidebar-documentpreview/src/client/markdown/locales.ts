/** Markdown implementation labels and primitive chrome. */

/** Markdown namespace keys. */
export type MarkdownPreviewKey = keyof typeof en

/** English dictionary and key-set source of truth. */
export const en = {
  'viewer.label': 'Markdown',
  'summary.title': 'Context summary',
  'summary.expired': 'This preview is no longer available. Content from a previous window is not kept after reload.',
  'code.copy': 'Copy',
  'code.copied': 'Copied',
  'footnotes': 'Footnotes',
} satisfies Record<string, string>

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Markdown document renderer and its code/footnote controls. */
    documentMarkdown: MarkdownPreviewKey
  }
}

/** Spanish dictionary, checked against the English keys. */
export const es = {
  'viewer.label': 'Markdown',
  'summary.title': 'Resumen del contexto',
  'summary.expired': 'Esta vista previa ya no está disponible. El contenido de una ventana anterior no se conserva al recargar.',
  'code.copy': 'Copiar',
  'code.copied': 'Copiado',
  'footnotes': 'Notas al pie',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked complete against the English key set. */
export const el = {
  'viewer.label': 'Markdown',
  'summary.title': 'Περίληψη περιβάλλοντος',
  'summary.expired': 'Αυτή η προεπισκόπηση δεν είναι πλέον διαθέσιμη. Το περιεχόμενο από προηγούμενο παράθυρο δεν διατηρείται μετά την επαναφόρτωση.',
  'code.copy': 'Αντιγραφή',
  'code.copied': 'Αντιγράφηκε',
  'footnotes': 'Υποσημειώσεις',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  'viewer.label': 'Markdown',
  'summary.title': 'Résumé du contexte',
  'summary.expired': 'Cet aperçu n’est plus disponible. Le contenu d’une fenêtre précédente n’est pas conservé après un rechargement.',
  'code.copy': 'Copier',
  'code.copied': 'Copié',
  'footnotes': 'Notes de bas de page',
} satisfies Record<keyof typeof en, string>
