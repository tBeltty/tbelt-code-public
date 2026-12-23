/** Locale-owned application casting controls. */
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { AppCastFailureCode } from '../types.ts'

/** en preview controls. */
export const en = {
  title: 'Application cast',
  active: 'Operating',
  close: 'Close {name}',
  openPermissions: 'Open permissions',
  retry: 'Retry',
  failureScreenRecordingRequired: 'Allow Screen Recording for tBelt Code to preview windows',
  failureUnavailable: 'Live previews are unavailable in this Desktop',
  failureCapture: 'The preview could not start',
  failureDisplay: 'The preview picture could not be shown',
}
/** Registered preview strings. */
export type AppCastKey = keyof typeof en
/** es preview controls. */
export const es: Record<AppCastKey, string> = {
  title: 'Vista de aplicación',
  active: 'En uso',
  close: 'Cerrar {name}',
  openPermissions: 'Abrir permisos',
  retry: 'Reintentar',
  failureScreenRecordingRequired: 'Permite la grabación de pantalla de tBelt Code para ver ventanas',
  failureUnavailable: 'Las vistas previas en vivo no están disponibles en este Desktop',
  failureCapture: 'La vista previa no pudo iniciarse',
  failureDisplay: 'No se pudo mostrar la imagen de la vista previa',
}
/** el preview controls. */
export const el: Record<AppCastKey, string> = {
  title: 'Προβολή εφαρμογής',
  active: 'Σε λειτουργία',
  close: 'Κλείσιμο {name}',
  openPermissions: 'Άνοιγμα αδειών',
  retry: 'Επανάληψη',
  failureScreenRecordingRequired: 'Επιτρέψτε την εγγραφή οθόνης στο tBelt Code για να εμφανίζεται προεπισκόπηση των παραθύρων',
  failureUnavailable: 'Οι ζωντανές προεπισκοπήσεις δεν είναι διαθέσιμες σε αυτό το Desktop',
  failureCapture: 'Δεν ήταν δυνατή η έναρξη της προεπισκόπησης',
  failureDisplay: 'Δεν ήταν δυνατή η εμφάνιση της εικόνας προεπισκόπησης',
}
/** fr preview controls. */
export const fr: Record<AppCastKey, string> = {
  title: 'Aperçu de l’application',
  active: 'En cours',
  close: 'Fermer {name}',
  openPermissions: 'Ouvrir les autorisations',
  retry: 'Réessayer',
  failureScreenRecordingRequired: 'Autorisez l’enregistrement d’écran de tBelt Code pour afficher des fenêtres',
  failureUnavailable: 'Les aperçus en direct ne sont pas disponibles dans ce Desktop',
  failureCapture: 'L’aperçu n’a pas pu démarrer',
  failureDisplay: 'L’image de l’aperçu n’a pas pu être affichée',
}

/**
 * Locale key naming what the person has to do about a failed capture.
 * @param code Classification of the failure.
 * @returns The key of the failure notice.
 */
export function failureKey(code: AppCastFailureCode): AppCastKey {
  switch (code) {
    case 'screen-recording-required': return 'failureScreenRecordingRequired'
    case 'capture-unavailable': return 'failureUnavailable'
    case 'capture-failed': return 'failureCapture'
    /* v8 ignore next -- the generated Remote codec validates this closed union. */
    default: return assertNever(code)
  }
}
