// @vitest-environment jsdom
/** The conversation header's directory control resolves the viewed Session and leaves opening to the shared button. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  allowAllAccess, bindSnapshotSelector, contextMenuHook, makeTranslate, responsiveHooks, themeHooks,
} from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionDirectoryAction, type SessionDirectoryActionProps } from '../src/client/SessionDirectoryAction.tsx'
import { OpenInAppController } from '../src/client/controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const SESSION = 's-test' as SessionId
const unused = (): never => { throw new Error('This isolated component does not consume framework hooks') }

/** Mount the header entry for a Session whose list row has the given directory. */
function mountAction(cwd: string | undefined) {
  const launch = vi.fn(async () => ({ kind: 'opened' as const }))
  const list: SessionListState = { ids: [SESSION], phase: 'ready', projectionsBySession: {}, byId: { [SESSION]: {
    id: SESSION, displayTitle: 'Test', running: false, blank: false, updatedAt: 0, retainedBy: { mainView: 1 },
    ...(cwd === undefined ? {} : { cwd }),
  } } }
  const props: SessionDirectoryActionProps = {
    sessionId: SESSION, useSession: unused, useProjection: unused, useConversation: unused,
    useInput: unused, useChat: unused, useTrajectory: unused, usePanelInfo: unused, useSessionStatus: unused,
    useSessionRetainInfo: unused, useResource: unused, useWorkspaces: unused,
    inputActions: { insertQuote: () => false, captureInsertion: unused, insertText: unused, setDraft: unused, persistDraft: unused,
      addAttachments: unused, removeAttachment: unused, pruneAttachments: unused, submit: unused },
    ...allowAllAccess, useContextMenu: contextMenuHook(), ...responsiveHooks(), ...themeHooks(),
    useSessions: selector => selector(list),
    useOpenInAppApps: bindSnapshotSelector(createSnapshotStore<readonly string[] | null>(['finder'])),
    useOpenInAppChoice: bindSnapshotSelector(createSnapshotStore('finder')),
    useOpenInAppLaunch: bindSnapshotSelector(new OpenInAppController().operation),
    useShortcuts: selector => selector([]),
    launch, choose: vi.fn(), report: vi.fn(), iconUrl: appId => `open-in-app/icon/${appId}`, t: makeTranslate(en),
  }
  return { launch, view: render(<SessionDirectoryAction {...props} />) }
}

it('opens the viewed Session\'s own directory in the chosen application', () => {
  const { launch } = mountAction('/workspace/project')
  fireEvent.click(screen.getAllByRole('button')[0]!)
  expect(launch).toHaveBeenCalledExactlyOnceWith('finder', '/workspace/project')
})

it('renders nothing for a Session without a known directory', () => {
  expect(mountAction(undefined).view.container.childNodes).toHaveLength(0)
})
