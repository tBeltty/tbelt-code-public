/** Scope and interruption shown before the user approves one system input. */
export const systemInputControlPrompt = {
  question: {
    en: 'Allow the agent to use your keyboard or mouse for one action?',
    es: '¿Permitir que el agente use tu teclado o tu ratón para una acción?',
    el: 'Να επιτραπεί στον πράκτορα να χρησιμοποιήσει το πληκτρολόγιο ή το ποντίκι σας για μία ενέργεια;',
    fr: 'Autoriser l’agent à utiliser votre clavier ou votre souris pour une action ?',
  },
  detail: {
    en: 'The agent will press a key, or move or click the mouse, which may interrupt what you are doing. It asks again before each action. If you deny it, the agent does not ask again in this session.',
    es: 'El agente pulsará una tecla, o moverá o hará clic con el ratón, lo que puede interrumpir lo que haces. Volverá a preguntar antes de cada acción. Si lo rechazas, no volverá a preguntar en esta sesión.',
    el: 'Ο πράκτορας θα πατήσει ένα πλήκτρο ή θα μετακινήσει το ποντίκι ή θα κάνει κλικ με αυτό, κάτι που μπορεί να διακόψει ό,τι κάνετε. Ρωτά ξανά πριν από κάθε ενέργεια. Αν το απορρίψετε, δεν ξαναρωτά σε αυτήν τη συνεδρία.',
    fr: 'L’agent va appuyer sur une touche, déplacer la souris ou cliquer, ce qui peut interrompre votre activité en cours. Il demande à nouveau avant chaque action. Si vous refusez, il ne demande plus pendant cette session.',
  },
  approve: { en: 'Allow once', es: 'Permitir una vez', el: 'Να επιτραπεί μία φορά', fr: 'Autoriser une fois' },
}
