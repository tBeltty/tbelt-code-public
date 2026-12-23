/** Agent teamwork Web dictionaries. */

/** Locale namespace owned by the Agent teamwork Web UI. */
export const NS = 'agent-team'

/** Agent teamwork locale key union. */
export type TeamKey = keyof typeof en

/** English dictionary and key source. */
export const en = {
  'command.title': 'Agent teamwork',
  'command.running': 'Running',
  'command.done': 'Completed',
  'command.failed': 'Failed',
  'command.failedReason': 'Failed: {reason}',
  'mode.label': 'Enable agent teamwork',
  'mode.on': 'On',
  'mode.off': 'Off',
  'mode.description': 'Coordinate work and progress across agents with a shared task board for better results on complex tasks, with correspondingly higher token costs.',
  'mode.failed': 'Could not confirm the agent teamwork setting was saved. Try again: {message}',
  'disable.title': 'Disable agent teamwork?',
  'disable.description': 'Disabling agent teamwork during a conversation stops the use of shared task tools and team coordination instructions.',
  'disable.warning': 'Disabling it may affect cache reuse, increase subsequent token usage and costs, and affect collaboration on the current task.',
  'disable.cancel': 'Cancel',
  'disable.confirm': 'Disable',
  'disable.close': 'Close',
  failure: 'Invalid persisted task record: {message}',
  tasks: 'Shared tasks',
  owner: 'Owner',
  unowned: 'Unowned',
  'hover.owner': 'Owner: {name}',
  blocked: 'Blocked by dependencies',
  'status.pending': 'Pending',
  'status.in_progress': 'In progress',
  'status.completed': 'Completed',
} satisfies Record<string, string>


/** Spanish dictionary, checked against the English keys. */
export const es = {
  'command.title': 'Colaboración entre agentes',
  'command.running': 'En ejecución',
  'command.done': 'Completado',
  'command.failed': 'Error',
  'command.failedReason': 'Error: {reason}',
  'mode.label': 'Activar colaboración entre agentes',
  'mode.on': 'Activada',
  'mode.off': 'Desactivada',
  'mode.description': 'Coordina el trabajo y el progreso de varios agentes mediante un tablero de tareas compartido, con mejores resultados en tareas complejas y un coste de tokens proporcionalmente mayor.',
  'mode.failed': 'No se pudo confirmar que se guardó la configuración de colaboración entre agentes. Inténtalo de nuevo: {message}',
  'disable.title': '¿Desactivar la colaboración entre agentes?',
  'disable.description': 'Desactivar la colaboración entre agentes durante una conversación detiene el uso de las herramientas de tareas compartidas y las instrucciones de coordinación del equipo.',
  'disable.warning': 'La desactivación puede afectar a la reutilización de la caché, aumentar el consumo posterior de tokens y los costes, y afectar a la colaboración en la tarea actual.',
  'disable.cancel': 'Cancelar',
  'disable.confirm': 'Confirmar desactivación',
  'disable.close': 'Cerrar',
  failure: 'Registro de tarea persistente no válido: {message}',
  tasks: 'Tareas compartidas',
  owner: 'propietario',
  unowned: 'Sin dueño',
  'hover.owner': 'Responsable: {name}',
  blocked: 'Bloqueado por dependencias',
  'status.pending': 'Pendiente',
  'status.in_progress': 'En progreso',
  'status.completed': 'Completado',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  'command.title': 'Collaboration entre agents',
  'command.running': 'En cours',
  'command.done': 'Terminé',
  'command.failed': 'Échec',
  'command.failedReason': 'Échec : {reason}',
  'mode.label': 'Activer la collaboration entre agents',
  'mode.on': 'Activée',
  'mode.off': 'Désactivée',
  'mode.description': 'Coordonnez la répartition du travail et la progression de plusieurs agents via un tableau de tâches partagé, pour de meilleurs résultats sur les tâches complexes, avec un coût en tokens plus élevé en contrepartie.',
  'mode.failed': 'Impossible de confirmer l’enregistrement du réglage de collaboration entre agents. Réessayez : {message}',
  'disable.title': 'Désactiver la collaboration entre agents ?',
  'disable.description': 'Désactiver la collaboration entre agents pendant une conversation arrête l’utilisation des outils de tâches partagées et des instructions de coordination de l’équipe.',
  'disable.warning': 'La désactivation peut affecter la réutilisation du cache, augmenter la consommation ultérieure de tokens et les coûts, et affecter la collaboration sur la tâche en cours.',
  'disable.cancel': 'Annuler',
  'disable.confirm': 'Confirmer la désactivation',
  'disable.close': 'Fermer',
  failure: 'Enregistrement de tâche persistant non valide : {message}',
  tasks: 'Tâches partagées',
  owner: 'Propriétaire',
  unowned: 'Sans propriétaire',
  'hover.owner': 'Responsable : {name}',
  blocked: 'Bloqué par les dépendances',
  'status.pending': 'En attente',
  'status.in_progress': 'En cours',
  'status.completed': 'Terminé',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked against the English keys. */
export const el = {
  'command.title': 'Ομαδική εργασία πρακτόρων',
  'command.running': 'Σε εκτέλεση',
  'command.done': 'Ολοκληρώθηκε',
  'command.failed': 'Απέτυχε',
  'command.failedReason': 'Απέτυχε: {reason}',
  'mode.label': 'Ενεργοποίηση ομαδικής εργασίας πρακτόρων',
  'mode.on': 'Ενεργό',
  'mode.off': 'Ανενεργό',
  'mode.description': 'Συντονίστε την εργασία και την πρόοδο μεταξύ πρακτόρων με έναν κοινό πίνακα εργασιών για καλύτερα αποτελέσματα σε σύνθετες εργασίες, με αντίστοιχα υψηλότερο κόστος tokens.',
  'mode.failed': 'Δεν ήταν δυνατή η επιβεβαίωση ότι αποθηκεύτηκε η ρύθμιση ομαδικής εργασίας πρακτόρων. Δοκιμάστε ξανά: {message}',
  'disable.title': 'Απενεργοποίηση της ομαδικής εργασίας πρακτόρων;',
  'disable.description': 'Η απενεργοποίηση της ομαδικής εργασίας πρακτόρων κατά τη διάρκεια μιας συζήτησης σταματά τη χρήση των κοινών εργαλείων εργασιών και των οδηγιών συντονισμού ομάδας.',
  'disable.warning': 'Η απενεργοποίηση μπορεί να επηρεάσει την επαναχρησιμοποίηση της cache, να αυξήσει τη μετέπειτα χρήση και το κόστος tokens και να επηρεάσει τη συνεργασία στην τρέχουσα εργασία.',
  'disable.cancel': 'Ακύρωση',
  'disable.confirm': 'Απενεργοποίηση',
  'disable.close': 'Κλείσιμο',
  failure: 'Μη έγκυρη αποθηκευμένη εγγραφή εργασίας: {message}',
  tasks: 'Κοινές εργασίες',
  owner: 'Κάτοχος',
  unowned: 'Χωρίς κάτοχο',
  'hover.owner': 'Κάτοχος: {name}',
  blocked: 'Αποκλείεται από εξαρτήσεις',
  'status.pending': 'Σε αναμονή',
  'status.in_progress': 'Σε εξέλιξη',
  'status.completed': 'Ολοκληρώθηκε',
} satisfies Record<keyof typeof en, string>
