/** Web application arguments of the Desktop Host. */

/**
 * The Host listens on a port the OS assigns, so a busy port never blocks startup, and only on the address
 * Electron dials. Electron learns the port from the `ready` message.
 */
export const DESKTOP_WEB_ARGUMENTS: readonly string[] = ['--no-open', '--host', '127.0.0.1', '--port', '0']
