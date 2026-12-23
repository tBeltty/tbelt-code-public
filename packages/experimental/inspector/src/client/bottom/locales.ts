/** English labels for the NodeJS Inspector bottom panel and command; key-set source of truth. */
export const en = {
  title: 'NodeJS inspector',
  toggle: 'Toggle NodeJS inspector',
  close: 'Collapse',
  resize: 'Resize NodeJS inspector panel',
  frameTitle: 'NodeJS inspector',
  tabsLabel: 'Developer tools views',
  tabError: 'This tab failed to render.',
  panelError: 'This panel failed to render.',
  retry: 'Retry',
} satisfies Record<string, string>

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Shared Inspector frontend copy. */
    inspectorPanel: keyof typeof en
  }
}

/** Spanish dictionary, checked against the English keys. */
export const es = {
  title: 'Inspector NodeJS',
  toggle: 'Alternar inspector NodeJS',
  close: 'Contraer',
  resize: 'Cambiar el tamaño del panel inspector NodeJS',
  frameTitle: 'Inspector NodeJS',
  tabsLabel: 'Vistas de herramientas de desarrollo',
  tabError: 'No se pudo representar esta pestaña.',
  panelError: 'No se pudo representar este panel.',
  retry: 'Reintentar',
} satisfies Record<keyof typeof en, string>

/** Greek labels, checked complete against the English key set. */
export const el = {
  title: 'Επιθεωρητής NodeJS',
  toggle: 'Εναλλαγή επιθεωρητή NodeJS',
  close: 'Σύμπτυξη',
  resize: 'Αλλαγή μεγέθους πίνακα επιθεωρητή NodeJS',
  frameTitle: 'Επιθεωρητής NodeJS',
  tabsLabel: 'Προβολές εργαλείων προγραμματιστή',
  tabError: 'Δεν ήταν δυνατή η απόδοση αυτής της καρτέλας.',
  panelError: 'Δεν ήταν δυνατή η απόδοση αυτού του πίνακα.',
  retry: 'Επανάληψη',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  title: 'Inspecteur NodeJS',
  toggle: "Basculer l'inspecteur NodeJS",
  close: 'Réduire',
  resize: "Redimensionner le panneau d'inspection NodeJS",
  frameTitle: 'Inspecteur NodeJS',
  tabsLabel: 'Vues des outils de développement',
  tabError: "Impossible d'afficher cet onglet.",
  panelError: "Impossible d'afficher ce panneau.",
  retry: 'Réessayer',
} satisfies Record<keyof typeof en, string>
