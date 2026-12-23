/** Locale-owned source preview controls and CodeMirror search phrases. */
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** New file preview editor controls and its General settings switch. */
    sidebarSourcePreview: keyof typeof en
  }
}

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
  all: 'Select all matches',
  matchCase: 'Match case',
  regexp: 'Regular expression',
  wholeWord: 'Whole word',
  close: 'Close search',
  currentMatch: 'Current match',
  onLine: 'On line',
  partial: 'Search includes loaded content only',
  highlightFailed: 'Syntax highlighting failed to load.',
  selectionLimited: 'Selected the first {count} matches only.',
  'settings.title': 'Enable new file preview',
  'settings.error': "Couldn't save this setting. Try again.",
}

/** Spanish dictionary, checked against the English keys. */
export const es = {
  editor: 'Código',
  loading: 'Representando el documento...',
  copy: 'Copiar',
  copied: 'Copiado',
  copyFailed: 'Error al copiar. Inténtelo de nuevo.',
  search: 'Buscar en el archivo',
  find: 'Buscar',
  next: 'Siguiente',
  previous: 'Anterior',
  all: 'Seleccionar todas las coincidencias',
  matchCase: 'Coincidir mayúsculas y minúsculas',
  regexp: 'Expresión regular',
  wholeWord: 'Solo palabras completas',
  close: 'Cerrar búsqueda',
  currentMatch: 'Coincidencia actual',
  onLine: 'En la línea',
  partial: 'La búsqueda solo incluye el contenido cargado',
  highlightFailed: 'No se pudo cargar el resaltado de sintaxis.',
  selectionLimited: 'Solo se seleccionaron las primeras {count} coincidencias.',
  'settings.title': 'Habilitar la nueva vista previa de archivos',
  'settings.error': 'No se pudo guardar esta configuración. Inténtelo de nuevo.',
} satisfies Record<keyof typeof en, string>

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
  all: 'Επιλογή όλων των αντιστοιχιών',
  matchCase: 'Διάκριση πεζών-κεφαλαίων',
  regexp: 'Κανονική έκφραση',
  wholeWord: 'Ολόκληρη λέξη',
  close: 'Κλείσιμο αναζήτησης',
  currentMatch: 'Τρέχουσα αντιστοιχία',
  onLine: 'Στη γραμμή',
  partial: 'Η αναζήτηση περιλαμβάνει μόνο το περιεχόμενο που έχει φορτωθεί',
  highlightFailed: 'Δεν ήταν δυνατή η φόρτωση της επισήμανσης σύνταξης.',
  selectionLimited: 'Επιλέχθηκαν μόνο οι πρώτες {count} αντιστοιχίες.',
  'settings.title': 'Ενεργοποίηση της νέας προεπισκόπησης αρχείων',
  'settings.error': 'Δεν ήταν δυνατή η αποθήκευση αυτής της ρύθμισης. Δοκιμάστε ξανά.',
} satisfies Record<keyof typeof en, string>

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
  all: 'Sélectionner toutes les correspondances',
  matchCase: 'Respecter la casse',
  regexp: 'Expression régulière',
  wholeWord: 'Mot entier',
  close: 'Fermer la recherche',
  currentMatch: 'Correspondance actuelle',
  onLine: 'À la ligne',
  partial: 'La recherche porte uniquement sur le contenu chargé',
  highlightFailed: 'Impossible de charger la coloration syntaxique.',
  selectionLimited: 'Seules les {count} premières correspondances ont été sélectionnées.',
  'settings.title': 'Activer le nouvel aperçu des fichiers',
  'settings.error': "Impossible d'enregistrer ce paramètre. Réessayez.",
} satisfies Record<keyof typeof en, string>
