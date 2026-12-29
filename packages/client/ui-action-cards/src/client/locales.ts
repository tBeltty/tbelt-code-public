/** English card frame, fallback and settings copy. */
export const en = {
  expandBrief: 'Show more', collapseBrief: 'Show less',
  dismiss: 'Not now', dismissed: 'Dismissed',
  unavailable: 'This action is unavailable. Check the plugin in Plugins.',
  transport: 'Could not confirm the result. Reconnect and check the card before retrying.',
  'settings.title': 'Personalized recommendations',
  'settings.description': 'Shows recommendation cards below the answer for what you want from tBelt Code',
  'settings.details': 'When you want a page or small tool you can keep, it proposes a new personalized page, built in the background after you click Create; when you ask how to do something in this app or say a capability is missing, it recommends the built-in plugin that provides it, turned on when you click Enable.',
  'settings.detailsLabel': 'About personalized recommendations',
  'settings.error': 'Could not save. Please try again.',
}

/** Keys shared by every dictionary. */
export type ActionCardKey = keyof typeof en

/** Spanish card frame, fallback and settings copy. */
export const es: Record<ActionCardKey, string> = {
  expandBrief: 'Mostrar más', collapseBrief: 'Mostrar menos',
  dismiss: 'Ahora no', dismissed: 'Descartado',
  unavailable: 'Esta acción no está disponible. Revisa el complemento en Complementos.',
  transport: 'No se pudo confirmar el resultado. Vuelve a conectarte y revisa la tarjeta antes de reintentar.',
  'settings.title': 'Recomendaciones personalizadas',
  'settings.description': 'Muestra tarjetas de recomendación debajo de la respuesta para tus necesidades personalizadas en tBelt Code',
  'settings.details': 'Cuando quieres una página o una pequeña herramienta para conservar, propone una nueva página personalizada, que se genera en segundo plano al hacer clic en Crear; cuando preguntas cómo hacer algo en esta aplicación o dices que falta una función, recomienda el complemento integrado que la ofrece, que se activa al hacer clic en Habilitar.',
  'settings.detailsLabel': 'Acerca de las recomendaciones personalizadas',
  'settings.error': 'No se pudo guardar. Por favor inténtalo de nuevo.',
}

/** French card frame, fallback and settings copy. */
export const fr: Record<ActionCardKey, string> = {
  expandBrief: 'Afficher plus', collapseBrief: 'Afficher moins',
  dismiss: 'Pas maintenant', dismissed: 'Ignoré',
  unavailable: "Cette action n'est pas disponible. Vérifiez le plugin dans Plugins.",
  transport: 'Impossible de confirmer le résultat. Reconnectez-vous et vérifiez la carte avant de réessayer.',
  'settings.title': 'Recommandations personnalisées',
  'settings.description': 'Affiche des cartes de recommandation sous la réponse pour vos besoins personnalisés dans tBelt Code',
  'settings.details': 'Lorsque vous voulez une page ou un petit outil à conserver, propose une nouvelle page personnalisée, générée en arrière-plan après un clic sur Créer ; lorsque vous demandez comment faire quelque chose dans cette application ou signalez qu’une fonctionnalité manque, recommande le plugin intégré qui la fournit, activé lorsque vous cliquez sur Activer.',
  'settings.detailsLabel': 'À propos des recommandations personnalisées',
  'settings.error': "Impossible d'enregistrer. Veuillez réessayer.",
}

/** Greek card frame, fallback and settings copy. */
export const el: Record<ActionCardKey, string> = {
  expandBrief: 'Εμφάνιση περισσότερων', collapseBrief: 'Εμφάνιση λιγότερων',
  dismiss: 'Όχι τώρα', dismissed: 'Απορρίφθηκε',
  unavailable: 'Αυτή η ενέργεια δεν είναι διαθέσιμη. Ελέγξτε το πρόσθετο στα Πρόσθετα.',
  transport: 'Δεν ήταν δυνατή η επιβεβαίωση του αποτελέσματος. Επανασυνδεθείτε και ελέγξτε την κάρτα πριν προσπαθήσετε ξανά.',
  'settings.title': 'Εξατομικευμένες προτάσεις',
  'settings.description': 'Εμφανίζει κάρτες προτάσεων κάτω από την απάντηση για τις εξατομικευμένες ανάγκες σας στο tBelt Code',
  'settings.details': 'Όταν θέλετε μια σελίδα ή ένα μικρό εργαλείο που θα κρατήσετε, προτείνει μια νέα εξατομικευμένη σελίδα, η οποία δημιουργείται στο παρασκήνιο μετά το κλικ στο Δημιουργία· όταν ρωτάτε πώς γίνεται κάτι σε αυτή την εφαρμογή ή αναφέρετε ότι λείπει μια δυνατότητα, προτείνει το ενσωματωμένο πρόσθετο που την παρέχει, το οποίο ενεργοποιείται με κλικ στο Ενεργοποίηση.',
  'settings.detailsLabel': 'Σχετικά με τις εξατομικευμένες προτάσεις',
  'settings.error': 'Δεν ήταν δυνατή η αποθήκευση. Δοκιμάστε ξανά.',
}
