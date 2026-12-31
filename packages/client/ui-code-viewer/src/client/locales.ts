/** Locale-owned code viewer controls, status notices, and CodeMirror search phrases. */

/** Dictionary keys of the `codeViewer` locale namespace. */
export type CodeViewerLocaleKey = keyof typeof en

/** English dictionary and key source. */
export const en = {
  editor: 'Code',
  loading: 'Rendering document...',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Copy failed. Try again.',
  search: 'Find in file',
  find: 'Find',
  next: 'Next',
  previous: 'Previous',
  matchCase: 'Match case',
  regexp: 'Regular expression',
  wholeWord: 'Whole word',
  close: 'Close search',
  currentMatch: 'Current match',
  onLine: 'On line',
  matchCount: '{current} of {total}',
  noResults: 'No results',
  partial: 'Search includes loaded content only',
  highlightFailed: 'Syntax highlighting failed to load.',
} satisfies Record<string, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  editor: 'Código',
  loading: 'Representando el documento...',
  copy: 'Copiar',
  copied: 'Copiado',
  copyFailed: 'Error al copiar. Inténtalo de nuevo.',
  search: 'Buscar en el archivo',
  find: 'Buscar',
  next: 'Siguiente',
  previous: 'Anterior',
  matchCase: 'Coincidir mayúsculas y minúsculas',
  regexp: 'Expresión regular',
  wholeWord: 'Solo palabras completas',
  close: 'Cerrar búsqueda',
  currentMatch: 'Coincidencia actual',
  onLine: 'En la línea',
  matchCount: '{current} de {total}',
  noResults: 'Sin resultados',
  partial: 'La búsqueda solo incluye el contenido cargado',
  highlightFailed: 'No se pudo cargar el resaltado de sintaxis.',
} satisfies Record<CodeViewerLocaleKey, string>

/** Greek dictionary, checked against the English keys. */
export const el = {
  editor: 'Κώδικας',
  loading: 'Απόδοση εγγράφου...',
  copy: 'Αντιγραφή',
  copied: 'Αντιγράφηκε',
  copyFailed: 'Η αντιγραφή απέτυχε. Δοκιμάστε ξανά.',
  search: 'Εύρεση στο αρχείο',
  find: 'Εύρεση',
  next: 'Επόμενο',
  previous: 'Προηγούμενο',
  matchCase: 'Διάκριση πεζών-κεφαλαίων',
  regexp: 'Κανονική έκφραση',
  wholeWord: 'Ολόκληρη λέξη',
  close: 'Κλείσιμο αναζήτησης',
  currentMatch: 'Τρέχουσα αντιστοιχία',
  onLine: 'Στη γραμμή',
  matchCount: '{current} από {total}',
  noResults: 'Κανένα αποτέλεσμα',
  partial: 'Η αναζήτηση περιλαμβάνει μόνο το περιεχόμενο που έχει φορτωθεί',
  highlightFailed: 'Δεν ήταν δυνατή η φόρτωση της επισήμανσης σύνταξης.',
} satisfies Record<CodeViewerLocaleKey, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  editor: 'Code',
  loading: 'Rendu du document...',
  copy: 'Copier',
  copied: 'Copié',
  copyFailed: 'Échec de la copie. Réessayez.',
  search: 'Rechercher dans le fichier',
  find: 'Rechercher',
  next: 'Suivant',
  previous: 'Précédent',
  matchCase: 'Respecter la casse',
  regexp: 'Expression régulière',
  wholeWord: 'Mot entier',
  close: 'Fermer la recherche',
  currentMatch: 'Correspondance actuelle',
  onLine: 'À la ligne',
  matchCount: '{current} sur {total}',
  noResults: 'Aucun résultat',
  partial: 'La recherche porte uniquement sur le contenu chargé',
  highlightFailed: 'Impossible de charger la coloration syntaxique.',
} satisfies Record<CodeViewerLocaleKey, string>
