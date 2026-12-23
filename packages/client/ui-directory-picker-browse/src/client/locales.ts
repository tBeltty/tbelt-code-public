/** Copy of the Select Workspace Directory dialog. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'directory-browser'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Select Workspace Directory dialog copy. */
    'directory-browser': DirectoryBrowserLocaleKey
  }
}

/** English dictionary and key-set source of truth. */
export const en = {
  'browser.title': 'Select Workspace Directory',
  'browser.home': 'Home',
  'browser.newFolder': 'New folder',
  'browser.folderName': 'Folder name',
  'browser.createIn': 'New folder in "{name}"',
  'browser.untitledFolder': 'Untitled folder',
  'browser.create': 'Create',
  'browser.cancel': 'Cancel',
  'browser.open': 'Open',
  'browser.editPath': 'Edit path',
  'browser.loading': 'Loading…',
  'browser.truncated': 'Too many folders to list; only the beginning is shown.',
  'browser.showHidden': 'Show hidden files',
} satisfies Record<string, string>

/** Every key the dialog translates. */
export type DirectoryBrowserLocaleKey = keyof typeof en

/** Spanish dictionary. */
export const es: Record<DirectoryBrowserLocaleKey, string> = {
  'browser.title': 'Elegir carpeta del espacio de trabajo',
  'browser.home': 'Inicio',
  'browser.newFolder': 'Nueva carpeta',
  'browser.folderName': 'Nombre de la carpeta',
  'browser.createIn': 'Nueva carpeta en "{name}"',
  'browser.untitledFolder': 'Carpeta sin título',
  'browser.create': 'Crear',
  'browser.cancel': 'Cancelar',
  'browser.open': 'Abrir',
  'browser.editPath': 'Editar ruta',
  'browser.loading': 'Cargando…',
  'browser.truncated': 'Hay demasiadas carpetas para listarlas; solo se muestra el principio.',
  'browser.showHidden': 'Mostrar archivos ocultos',
}

/** Greek dictionary. */
export const el: Record<DirectoryBrowserLocaleKey, string> = {
  'browser.title': 'Επιλογή φακέλου χώρου εργασίας',
  'browser.home': 'Αρχική',
  'browser.newFolder': 'Νέος φάκελος',
  'browser.folderName': 'Όνομα φακέλου',
  'browser.createIn': 'Νέος φάκελος στο «{name}»',
  'browser.untitledFolder': 'Φάκελος χωρίς όνομα',
  'browser.create': 'Δημιουργία',
  'browser.cancel': 'Ακύρωση',
  'browser.open': 'Άνοιγμα',
  'browser.editPath': 'Επεξεργασία διαδρομής',
  'browser.loading': 'Φόρτωση…',
  'browser.truncated': 'Υπάρχουν πάρα πολλοί φάκελοι για να εμφανιστούν· εμφανίζεται μόνο η αρχή.',
  'browser.showHidden': 'Εμφάνιση κρυφών αρχείων',
}

/** French dictionary. */
export const fr: Record<DirectoryBrowserLocaleKey, string> = {
  'browser.title': 'Choisir le dossier de l’espace de travail',
  'browser.home': 'Accueil',
  'browser.newFolder': 'Nouveau dossier',
  'browser.folderName': 'Nom du dossier',
  'browser.createIn': 'Nouveau dossier dans «\u00a0{name}\u00a0»',
  'browser.untitledFolder': 'Dossier sans titre',
  'browser.create': 'Créer',
  'browser.cancel': 'Annuler',
  'browser.open': 'Ouvrir',
  'browser.editPath': 'Modifier le chemin',
  'browser.loading': 'Chargement…',
  'browser.truncated': 'Trop de dossiers pour les lister\u00a0; seul le début est affiché.',
  'browser.showHidden': 'Afficher les fichiers masqués',
}
