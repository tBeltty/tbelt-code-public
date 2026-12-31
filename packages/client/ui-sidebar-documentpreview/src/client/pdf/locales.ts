import { zoomEn, zoomEs, zoomEl, zoomFr } from '../zoom/locales.ts'

/** PDF translation keys shared by both dictionaries. */
export type PdfLocaleKey = keyof typeof en

/** English PDF-renderer dictionary. */
export const en = {
  ...zoomEn,
  title: 'PDF',
  pageImage: 'PDF page {page}',
  pageFailed: 'PDF page {page} could not be displayed',
  viewFailedPages: 'Pages that could not be displayed: {count}. Click to view.',
  failedPagesTitle: 'Pages that could not be displayed',
  failedPagesDescription: 'These pages could not be rendered. Other pages remain available.',
  failedPagesCount: 'Pages: {count}',
  closeDetails: 'Close page details',
  loading: 'Rendering document...',
  failed: 'Cannot display PDF: {message}',
  password: 'This PDF requires a password; password-protected previews are not supported.',
  workerFailed: 'The PDF rendering process could not continue. Please retry.',
  unsupported: 'PDF preview requires the complete file contents.',
  retry: 'Retry',
} satisfies Record<string, string>

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** PDF page, loading, and failure messages. */
    sidebarPdf: PdfLocaleKey
  }
}

/** Spanish dictionary, checked against the English keys. */
export const es = {
  ...zoomEs,
  title: 'PDF',
  pageImage: 'Página {page} del PDF',
  pageFailed: 'No se pudo mostrar la página {page} del PDF',
  viewFailedPages: 'Páginas que no se pudieron mostrar: {count}. Haz clic para verlas.',
  failedPagesTitle: 'Páginas que no se pudieron mostrar',
  failedPagesDescription: 'No se pudieron renderizar estas páginas. Las demás siguen disponibles.',
  failedPagesCount: 'Páginas: {count}',
  closeDetails: 'Cerrar los detalles de las páginas',
  loading: 'Renderizando documento...',
  failed: 'No se puede mostrar el PDF: {message}',
  password: 'Este PDF requiere contraseña; no se admiten vistas previas de PDF protegidos.',
  workerFailed: 'El proceso de renderizado del PDF no pudo continuar. Inténtalo de nuevo.',
  unsupported: 'La vista previa de PDF necesita el contenido completo del archivo.',
  retry: 'Reintentar',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked complete against the English key set. */
export const el = {
  ...zoomEl,
  title: 'PDF',
  pageImage: 'Σελίδα PDF {page}',
  pageFailed: 'Δεν ήταν δυνατή η εμφάνιση της σελίδας PDF {page}',
  viewFailedPages: 'Σελίδες που δεν εμφανίστηκαν: {count}. Κάντε κλικ για προβολή.',
  failedPagesTitle: 'Σελίδες που δεν εμφανίστηκαν',
  failedPagesDescription: 'Δεν ήταν δυνατή η απόδοση αυτών των σελίδων. Οι υπόλοιπες παραμένουν διαθέσιμες.',
  failedPagesCount: 'Σελίδες: {count}',
  closeDetails: 'Κλείσιμο λεπτομερειών σελίδων',
  loading: 'Απόδοση εγγράφου...',
  failed: 'Δεν είναι δυνατή η εμφάνιση του PDF: {message}',
  password: 'Αυτό το PDF απαιτεί κωδικό πρόσβασης· οι προεπισκοπήσεις με προστασία κωδικού δεν υποστηρίζονται.',
  workerFailed: 'Η διεργασία απόδοσης PDF δεν μπόρεσε να συνεχίσει. Δοκιμάστε ξανά.',
  unsupported: 'Η προεπισκόπηση PDF απαιτεί το πλήρες περιεχόμενο του αρχείου.',
  retry: 'Επανάληψη',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  ...zoomFr,
  title: 'PDF',
  pageImage: 'Page {page} du PDF',
  pageFailed: 'Impossible d’afficher la page {page} du PDF',
  viewFailedPages: 'Pages impossibles à afficher\u00a0: {count}. Cliquez pour les voir.',
  failedPagesTitle: 'Pages impossibles à afficher',
  failedPagesDescription: 'Le rendu de ces pages a échoué. Les autres pages restent disponibles.',
  failedPagesCount: 'Pages\u00a0: {count}',
  closeDetails: 'Fermer les détails des pages',
  loading: 'Rendu du document...',
  failed: 'Impossible d’afficher le PDF\u00a0: {message}',
  password: 'Ce PDF nécessite un mot de passe\u00a0; les aperçus protégés par mot de passe ne sont pas pris en charge.',
  workerFailed: 'Le processus de rendu du PDF n’a pas pu continuer. Veuillez réessayer.',
  unsupported: 'L’aperçu du PDF nécessite le contenu complet du fichier.',
  retry: 'Réessayer',
} satisfies Record<keyof typeof en, string>
