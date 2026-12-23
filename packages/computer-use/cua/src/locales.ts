/** Locale-owned application-access approval messages. */

/** English application-access messages. */
export const en = {
  question: 'Allow agent to control this application via computer use?',
  detail: 'Once allowed, the agent can view and operate this app. You can manage app permissions anytime in plugin settings.',
  sessionDetail: 'Once allowed, the agent can view and operate this app for this session.',
  approve: 'Allow for this session',
} satisfies Record<string, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  question: '¿Permitir que el agente controle esta aplicación mediante Computer Use?',
  detail: 'Si lo permites, el agente podrá ver y controlar esta aplicación. Puedes gestionar los permisos de las aplicaciones en cualquier momento en la configuración del complemento.',
  sessionDetail: 'Si lo permites, el agente podrá ver y controlar esta aplicación durante esta sesión.',
  approve: 'Permitir durante esta sesión',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked against the English keys. */
export const el = {
  question: 'Να επιτραπεί στον πράκτορα να ελέγχει αυτήν την εφαρμογή μέσω της χρήσης υπολογιστή;',
  detail: 'Μόλις επιτραπεί, ο πράκτορας μπορεί να βλέπει και να χειρίζεται αυτήν την εφαρμογή. Μπορείτε να διαχειρίζεστε τα δικαιώματα των εφαρμογών ανά πάσα στιγμή στις ρυθμίσεις του πρόσθετου.',
  sessionDetail: 'Μόλις επιτραπεί, ο πράκτορας μπορεί να βλέπει και να χειρίζεται αυτήν την εφαρμογή για αυτή τη συνεδρία.',
  approve: 'Να επιτρέπεται για αυτήν τη συνεδρία',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  question: 'Autoriser l’agent à contrôler cette application via Computer Use ?',
  detail: 'Une fois autorisé, l’agent peut consulter et utiliser cette application. Vous pouvez gérer les autorisations des applications à tout moment dans les paramètres du plugin.',
  sessionDetail: 'Une fois autorisé, l’agent peut consulter et utiliser cette application pendant cette session.',
  approve: 'Autoriser pour cette session',
} satisfies Record<keyof typeof en, string>

/** Display translations resolved by the Client; wire choices stay unchanged. */
export const applicationAccessDisplay = {
  question: { en: en.question, es: es.question, el: el.question, fr: fr.question },
  detail: { en: en.detail, es: es.detail, el: el.detail, fr: fr.detail },
}
/** Session-only application-access display translations when persistent decisions are unavailable. */
export const sessionApplicationAccessDisplay = {
  ...applicationAccessDisplay,
  detail: {
    en: en.sessionDetail, es: es.sessionDetail, el: el.sessionDetail, fr: fr.sessionDetail,
  },
  approve: { en: en.approve, es: es.approve, el: el.approve, fr: fr.approve },
}

/** Window consent never grants access to sibling windows or application launch. */
export const windowAccessQuestion = {
  en: 'Allow computer use to read, capture and control this window?',
  es: '¿Permitir leer, capturar y controlar esta ventana?',
  el: 'Να επιτραπεί η ανάγνωση, η καταγραφή και ο έλεγχος αυτού του παραθύρου;',
  fr: 'Autoriser la lecture, la capture et le contrôle de cette fenêtre ?',
}
/** Launch consent does not grant access to resulting windows. */
export const launchAccessQuestion = {
  en: 'Allow computer use to launch this entry? Window access is requested separately.',
  es: '¿Permitir iniciar esta entrada? El acceso a ventanas se solicita por separado.',
  el: 'Να επιτραπεί η εκκίνηση αυτής της καταχώρισης; Η πρόσβαση στα παράθυρα ζητείται ξεχωριστά.',
  fr: 'Autoriser le lancement de cette entrée ? L’accès aux fenêtres sera demandé séparément.',
}
