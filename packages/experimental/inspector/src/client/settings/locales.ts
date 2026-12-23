/** Localized copy for the Inspector settings page. */

import type { SettingsFormLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Locale keys the settings page renders. */
export type InspectorSettingsLocaleKey = keyof typeof en

/** English copy; its keys define the settings dictionary. */
export const en = {
  summary: 'Choose what the inspector records and how it captures Host stalls.',
  networkSection: 'Network',
  stallSection: 'Stall capture',
  invalidHeartbeatOrder: 'Must be smaller than the stall threshold. Lower this value or raise the threshold.',
  invalidThresholdOrder: 'Must be larger than the heartbeat interval. Raise this value or lower the interval.',
  captureFetch: 'Record Host fetch requests',
  captureFetchHint: 'Records every Host fetch call with its request and response headers and bodies for the Network panel; turning it off keeps the requests already recorded.',
  traceSkill: 'Offer the inspector-trace skill',
  traceSkillHint: 'Adds the inspector-trace skill, which reads captured stalls, to the skill catalog of every Agent.',
  profileStalls: 'Capture Host stalls',
  profileStallsHint: 'Continuously profiles the Host main thread and keeps the CPU profile that covers each stall as a capture. The limits below apply only while this is on; turning it off deletes the captures already kept.',
  stallThreshold: 'Stall threshold (ms)',
  stallThresholdHint: 'A Host main thread that does not respond for longer than this counts as stalled.',
  stallHeartbeat: 'Heartbeat interval (ms)',
  stallHeartbeatHint: 'How often the Host main thread is checked for a stall. Must be smaller than the stall threshold; a smaller interval measures stall length more precisely.',
  stallWindow: 'Profile window (ms)',
  stallWindowHint: 'While no stall occurs, the profile restarts after this long, so a capture includes at most about this much time before its stall.',
  stallMaxCapture: 'Capture ongoing stalls after (ms)',
  stallMaxCaptureHint: 'A stall is normally captured when it ends. One still in progress after this long is captured at that point, without waiting for it to end.',
  maxStallProfiles: 'Retained captures',
  maxStallProfilesHint: 'How many captures the inspector keeps, at most {max}; lowering it removes the oldest captures.',
  invalidDuration: 'Enter a whole number of milliseconds, at least 1, or leave blank to use the default.',
  invalidMaxProfiles: 'Enter a whole number from 1 to {max}, or leave blank to use the default.',
  overridden: 'Overridden',
  reset: 'Reset to default',
  readOnly: 'This deployment stores settings read-only.',
  unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
  save: 'Save',
  saving: 'Saving…',
  saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Inspector settings page copy. */
    inspectorSettings: InspectorSettingsLocaleKey
  }
}

/**
 * The form frame's copy, read from this page's dictionary.
 * @param t - The page's locale reader.
 * @returns The labels the shared settings form renders.
 */
export function formLabels(t: (key: InspectorSettingsLocaleKey) => string): SettingsFormLabels {
  return { unavailable: t('unavailable'), readOnly: t('readOnly'), saveFailed: t('saveFailed'), save: t('save'), saving: t('saving') }
}

/** Spanish dictionary, checked against the English keys. */
export const es = {
  summary: 'Elija qué registra el inspector y cómo captura los bloqueos del Host.',
  networkSection: 'Red',
  stallSection: 'Captura de bloqueos',
  invalidHeartbeatOrder: 'Debe ser menor que el umbral de bloqueo. Reduzca este valor o aumente el umbral.',
  invalidThresholdOrder: 'Debe ser mayor que el intervalo de latido. Aumente este valor o reduzca el intervalo.',
  captureFetch: 'Registrar las solicitudes fetch del Host',
  captureFetchHint: 'Registra cada llamada fetch del Host con los encabezados y cuerpos de su solicitud y su respuesta para el panel Network; al desactivarlo se conservan las solicitudes ya registradas.',
  traceSkill: 'Ofrecer la habilidad inspector-trace',
  traceSkillHint: 'Añade la habilidad inspector-trace, que lee los bloqueos capturados, al catálogo de habilidades de cada Agent.',
  profileStalls: 'Capturar los bloqueos del Host',
  profileStallsHint: 'Perfila continuamente el hilo principal del Host y conserva como captura el perfil de CPU que cubre cada bloqueo. Los límites de abajo solo se aplican mientras está activado; al desactivarlo se eliminan las capturas ya conservadas.',
  stallThreshold: 'Umbral de bloqueo (ms)',
  stallThresholdHint: 'El hilo principal del Host se considera bloqueado cuando no responde durante más de este tiempo.',
  stallHeartbeat: 'Intervalo de latido (ms)',
  stallHeartbeatHint: 'Frecuencia con la que se comprueba si el hilo principal del Host está bloqueado. Debe ser menor que el umbral de bloqueo; un intervalo menor mide la duración del bloqueo con más precisión.',
  stallWindow: 'Ventana del perfil (ms)',
  stallWindowHint: 'Mientras no hay bloqueos, el perfil se reinicia tras este tiempo, por lo que una captura incluye como máximo aproximadamente este tiempo anterior a su bloqueo.',
  stallMaxCapture: 'Capturar bloqueos en curso tras (ms)',
  stallMaxCaptureHint: 'Normalmente un bloqueo se captura cuando termina. Uno que sigue en curso tras este tiempo se captura en ese momento, sin esperar a que termine.',
  maxStallProfiles: 'Capturas conservadas',
  maxStallProfilesHint: 'Número de capturas que conserva el inspector, como máximo {max}; al reducirlo se eliminan las capturas más antiguas.',
  invalidDuration: 'Introduzca un número entero de milisegundos, 1 como mínimo, o déjelo en blanco para usar el valor predeterminado.',
  invalidMaxProfiles: 'Introduzca un número entero de 1 a {max} o déjelo en blanco para usar el valor predeterminado.',
  overridden: 'Anulado',
  reset: 'Restablecer los valores predeterminados',
  readOnly: 'Esta implementación almacena configuraciones de solo lectura.',
  unavailable: 'Este complemento no está cargado, por lo que no se puede configurar en este momento.',
  save: 'Guardar',
  saving: 'Guardando…',
  saveFailed: 'El despliegue no aceptó estos valores; quedaron para que usted los corrigiera.',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked against the English keys. */
export const el = {
  summary: 'Επιλέξτε τι καταγράφει ο επιθεωρητής και πώς καταγράφει τα κολλήματα του Host.',
  networkSection: 'Δίκτυο',
  stallSection: 'Καταγραφή κολλημάτων',
  invalidHeartbeatOrder: 'Πρέπει να είναι μικρότερο από το όριο κολλήματος. Μειώστε αυτήν την τιμή ή αυξήστε το όριο.',
  invalidThresholdOrder: 'Πρέπει να είναι μεγαλύτερο από το διάστημα παλμού. Αυξήστε αυτήν την τιμή ή μειώστε το διάστημα.',
  captureFetch: 'Καταγραφή των αιτημάτων fetch του Host',
  captureFetchHint: 'Καταγράφει κάθε κλήση fetch του Host με τις κεφαλίδες και τα σώματα του αιτήματος και της απόκρισης για τον πίνακα Network· η απενεργοποίηση διατηρεί τα αιτήματα που έχουν ήδη καταγραφεί.',
  traceSkill: 'Παροχή της δεξιότητας inspector-trace',
  traceSkillHint: 'Προσθέτει τη δεξιότητα inspector-trace, που διαβάζει τα καταγεγραμμένα κολλήματα, στον κατάλογο δεξιοτήτων κάθε Agent.',
  profileStalls: 'Καταγραφή κολλημάτων του Host',
  profileStallsHint: 'Δημιουργεί συνεχώς προφίλ του κύριου νήματος του Host και κρατά ως καταγραφή το προφίλ CPU που καλύπτει κάθε κόλλημα. Τα παρακάτω όρια ισχύουν μόνο όσο είναι ενεργό· η απενεργοποίηση διαγράφει τις καταγραφές που έχουν ήδη διατηρηθεί.',
  stallThreshold: 'Όριο κολλήματος (ms)',
  stallThresholdHint: 'Το κύριο νήμα του Host θεωρείται κολλημένο όταν δεν αποκρίνεται για περισσότερο από αυτό το διάστημα.',
  stallHeartbeat: 'Διάστημα παλμού (ms)',
  stallHeartbeatHint: 'Πόσο συχνά ελέγχεται αν το κύριο νήμα του Host έχει κολλήσει. Πρέπει να είναι μικρότερο από το όριο κολλήματος· ένα μικρότερο διάστημα μετρά τη διάρκεια του κολλήματος με μεγαλύτερη ακρίβεια.',
  stallWindow: 'Παράθυρο προφίλ (ms)',
  stallWindowHint: 'Όσο δεν συμβαίνει κόλλημα, το προφίλ ξεκινά ξανά μετά από αυτό το διάστημα, οπότε μια καταγραφή περιλαμβάνει το πολύ περίπου τόσο χρόνο πριν από το κόλλημά της.',
  stallMaxCapture: 'Καταγραφή κολλημάτων σε εξέλιξη μετά από (ms)',
  stallMaxCaptureHint: 'Ένα κόλλημα καταγράφεται κανονικά όταν τελειώσει. Ένα που συνεχίζεται μετά από αυτό το διάστημα καταγράφεται εκείνη τη στιγμή, χωρίς αναμονή για το τέλος του.',
  maxStallProfiles: 'Διατηρούμενες καταγραφές',
  maxStallProfilesHint: 'Πόσες καταγραφές κρατά ο επιθεωρητής, το πολύ {max}· η μείωσή του αφαιρεί τις παλαιότερες καταγραφές.',
  invalidDuration: 'Εισαγάγετε έναν ακέραιο αριθμό χιλιοστών του δευτερολέπτου, τουλάχιστον 1, ή αφήστε το κενό για την προεπιλογή.',
  invalidMaxProfiles: 'Εισαγάγετε έναν ακέραιο αριθμό από 1 έως {max} ή αφήστε το κενό για την προεπιλογή.',
  overridden: 'Παρακάμφθηκε',
  reset: 'Επαναφορά προεπιλογής',
  readOnly: 'Αυτή η εγκατάσταση αποθηκεύει τις ρυθμίσεις μόνο για ανάγνωση.',
  unavailable: 'Αυτό το πρόσθετο δεν έχει φορτωθεί, οπότε δεν μπορεί να ρυθμιστεί αυτήν τη στιγμή.',
  save: 'Αποθήκευση',
  saving: 'Αποθήκευση…',
  saveFailed: 'Η εγκατάσταση δεν αποδέχτηκε αυτές τις τιμές· παρέμειναν για να τις διορθώσετε.',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  summary: "Choisissez ce que l'inspecteur enregistre et comment il capture les blocages du Host.",
  networkSection: 'Réseau',
  stallSection: 'Capture des blocages',
  invalidHeartbeatOrder: 'Doit être inférieur au seuil de blocage. Réduisez cette valeur ou augmentez le seuil.',
  invalidThresholdOrder: "Doit être supérieur à l'intervalle de pulsation. Augmentez cette valeur ou réduisez l'intervalle.",
  captureFetch: 'Enregistrer les requêtes fetch du Host',
  captureFetchHint: 'Enregistre chaque appel fetch du Host avec les en-têtes et les corps de sa requête et de sa réponse pour le panneau Network ; la désactivation conserve les requêtes déjà enregistrées.',
  traceSkill: 'Proposer la compétence inspector-trace',
  traceSkillHint: 'Ajoute la compétence inspector-trace, qui lit les blocages capturés, au catalogue de compétences de chaque Agent.',
  profileStalls: 'Capturer les blocages du Host',
  profileStallsHint: "Profile en continu le thread principal du Host et conserve comme capture le profil CPU couvrant chaque blocage. Les limites ci-dessous ne s'appliquent que lorsque cette option est activée ; la désactiver supprime les captures déjà conservées.",
  stallThreshold: 'Seuil de blocage (ms)',
  stallThresholdHint: "Le thread principal du Host est considéré comme bloqué lorsqu'il ne répond pas pendant plus longtemps que cette durée.",
  stallHeartbeat: 'Intervalle de pulsation (ms)',
  stallHeartbeatHint: 'Fréquence à laquelle le thread principal du Host est vérifié pour détecter un blocage. Elle doit être inférieure au seuil de blocage ; un intervalle plus court mesure plus précisément la durée du blocage.',
  stallWindow: 'Fenêtre de profil (ms)',
  stallWindowHint: "Tant qu'aucun blocage ne se produit, le profil redémarre après cette durée ; une capture inclut donc au plus environ cette durée avant son blocage.",
  stallMaxCapture: 'Capturer les blocages en cours après (ms)',
  stallMaxCaptureHint: "Un blocage est normalement capturé lorsqu'il se termine. S'il est toujours en cours après cette durée, il est capturé à ce moment-là, sans attendre sa fin.",
  maxStallProfiles: 'Captures conservées',
  maxStallProfilesHint: "Nombre de captures que l'inspecteur conserve, {max} au maximum ; le réduire supprime les captures les plus anciennes.",
  invalidDuration: 'Entrez un nombre entier de millisecondes, au moins 1, ou laissez ce champ vide pour utiliser la valeur par défaut.',
  invalidMaxProfiles: 'Entrez un nombre entier de 1 à {max}, ou laissez ce champ vide pour utiliser la valeur par défaut.',
  overridden: 'Remplacé',
  reset: 'Réinitialiser aux valeurs par défaut',
  readOnly: 'Ce déploiement stocke les paramètres en lecture seule.',
  unavailable: "Ce plugin n'est pas chargé, il ne peut donc pas être configuré pour le moment.",
  save: 'Enregistrer',
  saving: 'Sauvegarde…',
  saveFailed: "Le déploiement n'a pas accepté ces valeurs ; ils vous ont été laissés à corriger.",
} satisfies Record<keyof typeof en, string>
