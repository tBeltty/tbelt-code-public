/** Localized copy for the floating Host CPU capture launcher. */

/** English labels and key source of the launcher dictionary. */
export const en = {
  launcher: 'NodeJS inspector and Host CPU captures',
  launcherUnread: 'NodeJS inspector and Host CPU captures, {count} not viewed',
  heading: 'Captured stalls',
  empty: 'No captured stalls',
  loading: 'Loading captures',
  failed: 'Could not load captures',
  refresh: 'Refresh',
  openPanel: 'Open NodeJS inspector',
  capturedAt: '{date} {time}',
  date: '{year}-{month}-{day}',
  time: '{hour}:{minute}:{second}',
  milliseconds: 'ms',
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Host CPU capture launcher copy. */
    inspectorLauncher: keyof typeof en
  }
}

/** Spanish dictionary, checked against the English keys. */
export const es = {
  launcher: 'Inspector NodeJS y capturas de CPU del Host',
  launcherUnread: 'Inspector NodeJS y capturas de CPU del Host, {count} sin ver',
  heading: 'Bloqueos capturados',
  empty: 'No hay bloqueos capturados',
  loading: 'Cargando capturas',
  failed: 'No se pudieron cargar las capturas',
  refresh: 'Actualizar',
  openPanel: 'Abrir inspector NodeJS',
  capturedAt: '{date} {time}',
  date: '{day}/{month}/{year}',
  time: '{hour}:{minute}:{second}',
  milliseconds: 'ms',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked against the English keys. */
export const el = {
  launcher: 'Επιθεωρητής NodeJS και καταγραφές CPU του Host',
  launcherUnread: 'Επιθεωρητής NodeJS και καταγραφές CPU του Host, {count} χωρίς προβολή',
  heading: 'Καταγεγραμμένα κολλήματα',
  empty: 'Κανένα καταγεγραμμένο κόλλημα',
  loading: 'Φόρτωση καταγραφών',
  failed: 'Δεν ήταν δυνατή η φόρτωση των καταγραφών',
  refresh: 'Ανανέωση',
  openPanel: 'Άνοιγμα επιθεωρητή NodeJS',
  capturedAt: '{date} {time}',
  date: '{day}/{month}/{year}',
  time: '{hour}:{minute}:{second}',
  milliseconds: 'ms',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  launcher: 'Inspecteur NodeJS et captures CPU du Host',
  launcherUnread: 'Inspecteur NodeJS et captures CPU du Host, non consultées : {count}',
  heading: 'Blocages capturés',
  empty: 'Aucun blocage capturé',
  loading: 'Chargement des captures',
  failed: 'Impossible de charger les captures',
  refresh: 'Actualiser',
  openPanel: "Ouvrir l'inspecteur NodeJS",
  capturedAt: '{date} {time}',
  date: '{day}/{month}/{year}',
  time: '{hour}:{minute}:{second}',
  milliseconds: 'ms',
} satisfies Record<keyof typeof en, string>
