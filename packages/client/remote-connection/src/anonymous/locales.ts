/** Anonymous pairing copy available before the application locale service. */

const en = {
  pairTitle: 'Pair this device',
  pairHint: 'After requesting, open Settings → Remote connection on another signed-in device. Match the pairing code and approve to sign in here automatically.',
  pairCreating: 'Requesting approval…',
  pairWaiting: 'Waiting for approval…',
  pairCancelling: 'Cancelling this request…',
  pairReplacing: 'Cancelling the previous request before requesting again…',
  pairChecking: 'Checking sign-in status…',
  pairRecovering: 'Reconnecting automatically…',
  pairRateLimited: 'Too many requests. Retrying shortly…',
  pairRateLimitError: 'Too many requests. Wait a moment, then request again.',
  pairCheckError: 'Could not confirm sign-in. Check your connection, then request again.',
  pairCode: 'Pairing code',
  pairRemaining: 'Expires in {time}',
  pairDenied: 'The request was denied. You can request again.',
  pairExpired: 'The request expired. Request again.',
  pairError: 'Could not complete pairing. Check your connection, then request again.',
  pairCreateError: 'Could not request pairing. Check your connection, then request again.',
  pairCancel: 'Cancel request',
  pairAgain: 'Request again',
} as const

/** Stable keys shared by the anonymous pairing translations. */
export type PairingLocaleKey = keyof typeof en

const es: Record<PairingLocaleKey, string> = {
  pairTitle: 'Vincular este dispositivo',
  pairHint: 'Tras la solicitud, abre Ajustes → Conexión remota en otro dispositivo con la sesión iniciada. Compara el código de vinculación y aprueba para iniciar sesión aquí automáticamente.',
  pairCreating: 'Solicitando aprobación…',
  pairWaiting: 'Esperando aprobación…',
  pairCancelling: 'Cancelando esta solicitud…',
  pairReplacing: 'Cancelando la solicitud anterior antes de volver a solicitar…',
  pairChecking: 'Comprobando el estado del inicio de sesión…',
  pairRecovering: 'Reconectando automáticamente…',
  pairRateLimited: 'Demasiadas solicitudes. Se reintentará en breve…',
  pairRateLimitError: 'Demasiadas solicitudes. Espera un momento y vuelve a solicitar.',
  pairCheckError: 'No se pudo confirmar el inicio de sesión. Revisa tu conexión y vuelve a solicitar.',
  pairCode: 'Código de vinculación',
  pairRemaining: 'Caduca en {time}',
  pairDenied: 'Se rechazó la solicitud. Puedes volver a solicitar.',
  pairExpired: 'La solicitud caducó. Vuelve a solicitar.',
  pairError: 'No se pudo completar la vinculación. Revisa tu conexión y vuelve a solicitar.',
  pairCreateError: 'No se pudo solicitar la vinculación. Revisa tu conexión y vuelve a solicitar.',
  pairCancel: 'Cancelar solicitud',
  pairAgain: 'Volver a solicitar',
}

const el: Record<PairingLocaleKey, string> = {
  pairTitle: 'Σύζευξη αυτής της συσκευής',
  pairHint: 'Μετά το αίτημα, ανοίξτε Ρυθμίσεις → Απομακρυσμένη σύνδεση σε μια άλλη συσκευή όπου έχετε συνδεθεί. Ταιριάξτε τον κωδικό σύζευξης και εγκρίνετε για αυτόματη σύνδεση εδώ.',
  pairCreating: 'Αίτημα έγκρισης…',
  pairWaiting: 'Αναμονή έγκρισης…',
  pairCancelling: 'Ακύρωση αυτού του αιτήματος…',
  pairReplacing: 'Ακύρωση του προηγούμενου αιτήματος πριν από νέο αίτημα…',
  pairChecking: 'Έλεγχος της κατάστασης σύνδεσης…',
  pairRecovering: 'Αυτόματη επανασύνδεση…',
  pairRateLimited: 'Πάρα πολλά αιτήματα. Νέα προσπάθεια σε λίγο…',
  pairRateLimitError: 'Πάρα πολλά αιτήματα. Περιμένετε λίγο και υποβάλετε ξανά αίτημα.',
  pairCheckError: 'Δεν ήταν δυνατή η επιβεβαίωση της σύνδεσης. Ελέγξτε τη σύνδεσή σας και υποβάλετε ξανά αίτημα.',
  pairCode: 'Κωδικός σύζευξης',
  pairRemaining: 'Λήγει σε {time}',
  pairDenied: 'Το αίτημα απορρίφθηκε. Μπορείτε να υποβάλετε ξανά αίτημα.',
  pairExpired: 'Το αίτημα έληξε. Υποβάλετε ξανά αίτημα.',
  pairError: 'Δεν ήταν δυνατή η ολοκλήρωση της σύζευξης. Ελέγξτε τη σύνδεσή σας και υποβάλετε ξανά αίτημα.',
  pairCreateError: 'Δεν ήταν δυνατή η υποβολή αιτήματος σύζευξης. Ελέγξτε τη σύνδεσή σας και υποβάλετε ξανά αίτημα.',
  pairCancel: 'Ακύρωση αιτήματος',
  pairAgain: 'Νέο αίτημα',
}

const fr: Record<PairingLocaleKey, string> = {
  pairTitle: 'Associer cet appareil',
  pairHint: 'Après la demande, ouvrez Paramètres → Connexion à distance sur un autre appareil connecté. Comparez le code d’association et approuvez pour vous connecter ici automatiquement.',
  pairCreating: 'Demande d’approbation…',
  pairWaiting: 'En attente d’approbation…',
  pairCancelling: 'Annulation de cette demande…',
  pairReplacing: 'Annulation de la demande précédente avant une nouvelle demande…',
  pairChecking: 'Vérification de l’état de la connexion…',
  pairRecovering: 'Reconnexion automatique…',
  pairRateLimited: 'Trop de demandes. Nouvelle tentative dans un instant…',
  pairRateLimitError: 'Trop de demandes. Patientez un instant, puis refaites la demande.',
  pairCheckError: 'Impossible de confirmer la connexion. Vérifiez votre connexion réseau, puis refaites la demande.',
  pairCode: 'Code d’association',
  pairRemaining: 'Expire dans {time}',
  pairDenied: 'La demande a été refusée. Vous pouvez la refaire.',
  pairExpired: 'La demande a expiré. Refaites la demande.',
  pairError: 'Impossible de terminer l’association. Vérifiez votre connexion réseau, puis refaites la demande.',
  pairCreateError: 'Impossible de demander l’association. Vérifiez votre connexion réseau, puis refaites la demande.',
  pairCancel: 'Annuler la demande',
  pairAgain: 'Refaire la demande',
}

/** Public dictionaries embedded in the anonymous script before application startup. */
export const pairingLocales = { en, es, el, fr }

/** Labels for the anonymous method and its initial request action. */
export const pairingMethodLabels: Readonly<Record<string, string> & { en: string }> = {
  en: 'Request to pair', es: 'Solicitar vinculación', el: 'Αίτημα σύζευξης', fr: 'Demander l’association',
}
