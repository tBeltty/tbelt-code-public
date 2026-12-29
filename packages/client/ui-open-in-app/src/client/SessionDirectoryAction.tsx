/** The conversation header's "Open in your editor" control for the Session's own directory. */
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { selectSessionDirectory } from '@deepseek-ai/dsh-api-session-controller/client/directories'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { NS } from './locales.ts'
import { OpenInAppAction, type OpenInAppActionInjected } from './OpenInAppAction.tsx'

/** The header seat's props with the directory operations it shares with the file browser's control. */
export type SessionDirectoryActionProps =
  PropsRuntime<'conversation.session.header.utilities'> & InjectFace<OpenInAppActionInjected> & PropsLocale<typeof NS>

/**
 * Resolve the Session's directory and offer it to the installed applications.
 * @param props - the viewed Session, its list snapshot, and the shared opening operations.
 * @returns the control, or null while the Session has no local directory or no installed application can open it.
 */
export function SessionDirectoryAction({ sessionId, useSessions, ...props }: SessionDirectoryActionProps): React.JSX.Element | null {
  const directory = useSessions(state => selectSessionDirectory(state, sessionId))
  return directory === undefined ? null : <OpenInAppAction {...props} absolutePath={directory} />
}
