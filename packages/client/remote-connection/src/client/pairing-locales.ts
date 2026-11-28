/** Copy for Remote connection settings and owner approval. */
export const en = {
  'pairing.title': 'Pairing requests',
  'pairing.description': 'Open this app on the other device and request pairing. Compare the codes before approving.',
  'pairing.permission': 'Approval gives that browser full access to this app, including approving other devices.',
  'pairing.code': 'Pairing code',
  'pairing.sourceIp': 'Source IP',
  'pairing.sourceIpUnknown': 'Unknown',
  'pairing.approve': 'Approve',
  'pairing.deny': 'Deny',
  'pairing.retry': 'Retry',
  'pairing.loading': 'Loading pairing requests',
  'pairing.readFailed': 'Could not load requests. Retry to refresh the list.',
  'pairing.approved': 'Request approved',
  'pairing.denied': 'Request denied',
  'pairing.unavailable': 'This request is no longer awaiting approval',
  'pairing.failed': 'Could not confirm your decision. Refresh the list before trying again.',
} as const

/** Keys shared by the pairing dictionaries. */
export type PairingLocaleKey = keyof typeof en

/** Spanish pairing copy. */
export const es: Record<PairingLocaleKey, string> = {
  'pairing.sourceIp': 'IP de origen', 'pairing.sourceIpUnknown': 'Desconocida',
  'pairing.title': 'Solicitudes de vinculación', 'pairing.description': 'Abre esta aplicación en el otro dispositivo y solicita la vinculación. Compara los códigos antes de aprobar.',
  'pairing.permission': 'La aprobación concede a ese navegador acceso completo a esta aplicación, incluida la capacidad de aprobar otros dispositivos.',
  'pairing.code': 'Código de vinculación', 'pairing.approve': 'Aprobar', 'pairing.deny': 'Rechazar', 'pairing.retry': 'Reintentar', 'pairing.loading': 'Cargando solicitudes de vinculación',
  'pairing.readFailed': 'No se pudieron cargar las solicitudes. Reinténtalo para actualizar la lista.', 'pairing.approved': 'Solicitud aprobada', 'pairing.denied': 'Solicitud rechazada',
  'pairing.unavailable': 'Esta solicitud ya no está pendiente de aprobación', 'pairing.failed': 'No se pudo confirmar tu decisión. Actualiza la lista antes de volver a intentarlo.',
}

/** French pairing copy. */
export const fr: Record<PairingLocaleKey, string> = {
  'pairing.sourceIp': 'IP source', 'pairing.sourceIpUnknown': 'Inconnue',
  'pairing.title': 'Demandes d’association', 'pairing.description': 'Ouvrez cette application sur l’autre appareil et demandez une association. Comparez les codes avant d’approuver.',
  'pairing.permission': 'L’approbation donne à ce navigateur un accès complet à cette application, y compris la possibilité d’approuver d’autres appareils.',
  'pairing.code': 'Code d’association', 'pairing.approve': 'Approuver', 'pairing.deny': 'Refuser', 'pairing.retry': 'Réessayer', 'pairing.loading': 'Chargement des demandes d’association',
  'pairing.readFailed': 'Impossible de charger les demandes. Réessayez pour actualiser la liste.', 'pairing.approved': 'Demande approuvée', 'pairing.denied': 'Demande refusée',
  'pairing.unavailable': 'Cette demande n’est plus en attente d’approbation', 'pairing.failed': 'Impossible de confirmer votre décision. Actualisez la liste avant de réessayer.',
}

/** Greek pairing copy. */
export const el: Record<PairingLocaleKey, string> = {
  'pairing.sourceIp': 'IP προέλευσης', 'pairing.sourceIpUnknown': 'Άγνωστη',
  'pairing.title': 'Αιτήματα σύζευξης', 'pairing.description': 'Ανοίξτε αυτή την εφαρμογή στην άλλη συσκευή και ζητήστε σύζευξη. Συγκρίνετε τους κωδικούς πριν εγκρίνετε.',
  'pairing.permission': 'Η έγκριση δίνει σε αυτό το πρόγραμμα περιήγησης πλήρη πρόσβαση στην εφαρμογή, μαζί με τη δυνατότητα έγκρισης άλλων συσκευών.',
  'pairing.code': 'Κωδικός σύζευξης', 'pairing.approve': 'Έγκριση', 'pairing.deny': 'Απόρριψη', 'pairing.retry': 'Επανάληψη', 'pairing.loading': 'Φόρτωση αιτημάτων σύζευξης',
  'pairing.readFailed': 'Δεν ήταν δυνατή η φόρτωση των αιτημάτων. Δοκιμάστε ξανά για να ανανεωθεί η λίστα.', 'pairing.approved': 'Το αίτημα εγκρίθηκε', 'pairing.denied': 'Το αίτημα απορρίφθηκε',
  'pairing.unavailable': 'Αυτό το αίτημα δεν αναμένει πλέον έγκριση', 'pairing.failed': 'Δεν ήταν δυνατή η επιβεβαίωση της απόφασής σας. Ανανεώστε τη λίστα πριν δοκιμάσετε ξανά.',
}
