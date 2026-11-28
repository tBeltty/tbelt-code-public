/** The account copy of a custom MCP server, which names the server where a connector names its service. */
import type { LocalizedText } from '@deepseek-ai/dsh-package-manifest'
import type { McpAccountCopy } from '@deepseek-ai/dsh-mcp-account'

type Templates = McpAccountCopy<string>

/** Each language's copy; `{name}` stands for the server name. */
const TEMPLATES = {
  en: {
    title: 'Account',
    connect: 'Connect',
    activation: { title: 'Connect {name}', body: 'Connect an account to use the tools of {name} in conversations.' },
    detail: {
      disconnected: 'Connect an account to use the tools of {name} in conversations.',
      waitingBrowser: 'The authorization page of {name} is open. Confirm there, then come back here to see the result.',
      authorizing: 'Finishing authorization with {name}.',
      connecting: 'Connecting to {name}.',
      connected: 'Ask the agent to use the tools of {name} in a conversation.',
      rejected: '{name} no longer accepts the current authorization. Connect again.',
      scope: 'The current authorization lacks permissions {name} requires. Confirm them when you connect again.',
    },
    signOut: { title: 'Sign out of {name}?', body: 'This deletes the authorization of {name} that tBelt Code saved, so conversations can no longer use its tools.' },
    notice: { connected: '{name} connected', signedOut: 'Signed out of {name}' },
  },
  es: {
    title: 'Cuenta',
    connect: 'Conectar',
    activation: { title: 'Conectar {name}', body: 'Conecta una cuenta para usar las herramientas de {name} en las conversaciones.' },
    detail: {
      disconnected: 'Conecta una cuenta para usar las herramientas de {name} en las conversaciones.',
      waitingBrowser: 'La página de autorización de {name} está abierta. Confirma allí y luego vuelve aquí para ver el resultado.',
      authorizing: 'Completando la autorización con {name}.',
      connecting: 'Conectando con {name}.',
      connected: 'Pide al agente que use las herramientas de {name} en una conversación.',
      rejected: '{name} ya no acepta la autorización actual. Vuelve a conectar.',
      scope: 'A la autorización actual le faltan permisos que {name} requiere. Confírmalos cuando vuelvas a conectar.',
    },
    signOut: {
      title: '¿Cerrar sesión en {name}?',
      body: 'Se eliminará la autorización de {name} que guardó tBelt Code, por lo que las conversaciones ya no podrán usar las herramientas de ese servidor.',
    },
    notice: { connected: '{name} conectado', signedOut: 'Sesión de {name} cerrada' },
  },
  el: {
    title: 'Λογαριασμός',
    connect: 'Σύνδεση',
    activation: { title: 'Σύνδεση του {name}', body: 'Σύνδεσε έναν λογαριασμό για να χρησιμοποιείς τα εργαλεία του {name} στις συνομιλίες.' },
    detail: {
      disconnected: 'Σύνδεσε έναν λογαριασμό για να χρησιμοποιείς τα εργαλεία του {name} στις συνομιλίες.',
      waitingBrowser: 'Η σελίδα εξουσιοδότησης του {name} είναι ανοιχτή. Επιβεβαίωσε εκεί και μετά γύρισε εδώ για να δεις το αποτέλεσμα.',
      authorizing: 'Ολοκλήρωση της εξουσιοδότησης με το {name}.',
      connecting: 'Σύνδεση με το {name}.',
      connected: 'Ζήτησε από τον πράκτορα να χρησιμοποιήσει τα εργαλεία του {name} σε μια συνομιλία.',
      rejected: 'Το {name} δεν δέχεται πλέον την τρέχουσα εξουσιοδότηση. Σύνδεσε ξανά.',
      scope: 'Στην τρέχουσα εξουσιοδότηση λείπουν δικαιώματα που απαιτεί το {name}. Επιβεβαίωσέ τα όταν συνδεθείς ξανά.',
    },
    signOut: {
      title: 'Αποσύνδεση από το {name};',
      body: 'Αυτό διαγράφει την εξουσιοδότηση του {name} που έχει αποθηκεύσει το tBelt Code, οπότε οι συνομιλίες δεν θα μπορούν πια να χρησιμοποιούν τα εργαλεία του.',
    },
    notice: { connected: 'Το {name} συνδέθηκε', signedOut: 'Αποσυνδέθηκες από το {name}' },
  },
  fr: {
    title: 'Compte',
    connect: 'Connecter',
    activation: { title: 'Connecter {name}', body: 'Connectez un compte pour utiliser les outils de {name} dans les conversations.' },
    detail: {
      disconnected: 'Connectez un compte pour utiliser les outils de {name} dans les conversations.',
      waitingBrowser: 'La page d’autorisation de {name} est ouverte. Confirmez sur cette page, puis revenez ici pour voir le résultat.',
      authorizing: 'Finalisation de l’autorisation avec {name}.',
      connecting: 'Connexion à {name} en cours.',
      connected: 'Demandez à l’agent d’utiliser les outils de {name} dans une conversation.',
      rejected: '{name} n’accepte plus l’autorisation actuelle. Reconnectez-vous.',
      scope: 'L’autorisation actuelle ne dispose pas des permissions requises par {name}. Confirmez-les lors de la reconnexion.',
    },
    signOut: {
      title: 'Se déconnecter de {name} ?',
      body: 'Cela supprime l’autorisation de {name} enregistrée par tBelt Code : les conversations ne pourront plus utiliser ses outils.',
    },
    notice: { connected: '{name} connecté', signedOut: 'Déconnecté de {name}' },
  },
} satisfies Record<'en' | 'es' | 'el' | 'fr', Templates>

/**
 * Build the copy of one configured server's account in every language this file carries.
 * @param name - the server name the copy shows.
 * @returns the account copy, which the Plugins page resolves to the active language.
 */
export function serverCopy(name: string): McpAccountCopy {
  const { en, ...others } = TEMPLATES
  const text = (pick: (copy: Templates) => string): LocalizedText => {
    const fill = (copy: Templates): string => pick(copy).replaceAll('{name}', name)
    return { en: fill(en), ...Object.fromEntries(Object.entries(others).map(([locale, copy]) => [locale, fill(copy)] as const)) }
  }
  return {
    title: text(copy => copy.title),
    connect: text(copy => copy.connect),
    activation: { title: text(copy => copy.activation.title), body: text(copy => copy.activation.body) },
    detail: {
      disconnected: text(copy => copy.detail.disconnected),
      waitingBrowser: text(copy => copy.detail.waitingBrowser),
      authorizing: text(copy => copy.detail.authorizing),
      connecting: text(copy => copy.detail.connecting),
      connected: text(copy => copy.detail.connected),
      rejected: text(copy => copy.detail.rejected),
      scope: text(copy => copy.detail.scope),
    },
    signOut: { title: text(copy => copy.signOut.title), body: text(copy => copy.signOut.body) },
    notice: { connected: text(copy => copy.notice.connected), signedOut: text(copy => copy.notice.signedOut) },
  }
}
