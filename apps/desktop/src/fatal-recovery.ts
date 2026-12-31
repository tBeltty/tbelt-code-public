/** Native recovery for the first fatal failure in one Desktop process. */

import { win32 } from 'node:path'
import type { MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import { credentialsDocumentFailureOf, type CredentialsDocumentFailure, type CredentialsDocumentIssue } from '@deepseek-ai/dsh-credentials-local/document-recovery'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { CrashReportSource } from './crash-report.ts'
import { formatDesktopMessage, type DesktopMessages } from './locale.ts'
import { desktopErrorState } from './startup-error.ts'

interface RecoveryOperations {
  messages(): DesktopMessages
  show(options: MessageBoxOptions): Promise<MessageBoxReturnValue>
  stop(): Promise<void>
  disablePlugins(): Promise<void>
  exit(): void
  restart(): void
  /** Reveal the credentials document in the system file manager; reject if it cannot be shown. */
  revealCredentialsDocument(path: string): Promise<void>
  /** Move the credentials document aside so the next start finds an empty store; a rejection leaves it in place. */
  resetCredentials(path: string): Promise<void>
  /** Remove every other user's access to the credentials document, keeping its content; a rejection leaves it as it was. */
  protectCredentials(path: string): Promise<void>
  /** Persist the complete diagnostic; resolves with the file path, or `undefined` when nothing was written. */
  writeReport(error: unknown, source: CrashReportSource): Promise<string | undefined>
  /** Put the complete report file text on the clipboard. */
  copyReport(path: string): Promise<void>
}

type ReportState = { kind: 'pending' } | { kind: 'failed' } | { kind: 'ready'; path: string }

/** One button of the recovery dialog; the dialog's button order is the order of its action list. */
type RecoveryAction = 'exit' | 'restart' | 'disable-plugins' | 'reveal-credentials' | 'protect-credentials'
  | 'reset-credentials' | 'retry-credentials-reset' | 'report'

/** Upper bound on waiting for the crash report before the dialog opens. */
export const CRASH_REPORT_WAIT_MS = 1_000

/** The dialog's `detail` budget in characters, within which the native message box stays readable. */
const DETAIL_BUDGET = 1200

/** Tail lines of the error kept in the dialog; the report file holds the rest. */
const DETAIL_TAIL_LINES = 8

/**
 * Compose the dialog detail: the error's last lines (prefixed by the
 * shortening notice when they are not the whole error), then the report status
 * (its path once written), then the reinstall advice. The report line does not
 * depend on shortening: a short error that was persisted names its file too.
 */
function dialogDetail(error: string, messages: DesktopMessages, reportState: ReportState, adviceText: string | undefined): string {
  const advice = adviceText === undefined ? '' : `\n\n${adviceText}`
  const report = reportLine(messages, reportState)
  const tail = error.split(/\r\n|[\n\r\u2028\u2029]/u).slice(-DETAIL_TAIL_LINES).join('\n')
  const budget = DETAIL_BUDGET - advice.length - report.length - messages.diagnosticTruncated.length - 1
  const shortened = tail.slice(-budget).replace(/^[\uDC00-\uDFFF]/u, '')
  return `${shortened === error ? error : `${messages.diagnosticTruncated}\n${shortened}`}${report}${advice}`
}

function reportLine(messages: DesktopMessages, state: ReportState): string {
  if (state.kind === 'pending') return `\n${messages.reportPending}`
  if (state.kind === 'failed') return `\n${messages.reportUnavailable}`
  return `\n${formatDesktopMessage(messages.reportWrittenTo, { path: state.path })}`
}

/** The rejection reason in the dialog's language. An entry name reaches here only after it matched its section's grammar. */
function credentialsReason(issue: Exclude<CredentialsDocumentIssue, { kind: 'permissions' }>, messages: DesktopMessages): string {
  switch (issue.kind) {
    case 'syntax':
      return issue.line === undefined || issue.column === undefined ? messages.credentialsReasonContent
        : formatDesktopMessage(messages.credentialsReasonSyntax, { line: String(issue.line), column: String(issue.column) })
    case 'version':
      return messages.credentialsReasonVersion
    case 'entry':
      if (issue.key !== undefined) {
        return formatDesktopMessage(messages.credentialsReasonEntry, { section: issue.section, key: JSON.stringify(issue.key) })
      }
      // An entry without a name has one that may be a secret; only its position is shown.
      if (issue.line !== undefined) {
        return formatDesktopMessage(messages.credentialsReasonEntryAt, { section: issue.section, line: String(issue.line) })
      }
      return messages.credentialsReasonContent
    case 'content':
      return messages.credentialsReasonContent
    default:
      return assertNever(issue)
  }
}

/** Where the rejected document is, why it was rejected, and the ways out. The heading already states an exposed file's reason. */
function credentialsDetail(failure: CredentialsDocumentFailure, messages: DesktopMessages, reportState: ReportState): string {
  const file = formatDesktopMessage(messages.credentialsFile, { path: failure.path })
  if (failure.issue.kind === 'permissions') {
    return `${file}\n\n${messages.credentialsProtectAdvice}${reportLine(messages, reportState)}`
  }
  return [
    file,
    formatDesktopMessage(messages.credentialsReason, { reason: credentialsReason(failure.issue, messages) }),
    '',
    messages.credentialsRecoveryAdvice,
  ].join('\n') + reportLine(messages, reportState)
}

/** The buttons of one recovery dialog as the message box receives them. */
interface RecoveryChoices {
  readonly actions: readonly RecoveryAction[]
  /** Index of the button Return presses. */
  readonly defaultId: number
  /** Index of the button Escape and the close button press. */
  readonly cancelId: number
}

/**
 * The recovery a dialog offers: general, listener conflict, a credentials document other users can read,
 * or a credentials document with rejected content before and after a failed reset.
 */
type RecoveryKind = 'general' | 'address-in-use' | 'credentials-exposed' | 'credentials' | 'credentials-reset-failed'

/**
 * Order for `dialog.showMessageBox` of buttons listed as they appear on screen from the leading edge.
 * macOS lays an alert's buttons out from the trailing edge, so it receives them reversed.
 */
function messageBoxOrder<T>(onScreen: readonly T[]): T[] {
  return process.platform === 'darwin' ? [...onScreen].reverse() : [...onScreen]
}

/**
 * The buttons a failure offers. A rejected credentials document has no restart button: restarting with the
 * document unchanged fails the same way. Its default button resets the credentials, after a confirmation, and
 * comes first on screen; once a reset has failed that button retries it without asking again. A document that
 * other users can read keeps its content: its default button removes their access, and the reset comes second.
 * @param kind - which recovery the dialog offers.
 * @param report - whether the diagnostic report can still be retrieved.
 */
function recoveryChoices(kind: RecoveryKind, report: boolean): RecoveryChoices {
  if (kind === 'credentials' || kind === 'credentials-reset-failed' || kind === 'credentials-exposed') {
    const reset: RecoveryAction = kind === 'credentials-reset-failed' ? 'retry-credentials-reset' : 'reset-credentials'
    const exposed = kind === 'credentials-exposed'
    const primary: RecoveryAction = exposed ? 'protect-credentials' : reset
    const onScreen: RecoveryAction[] = [primary, exposed ? reset : 'reveal-credentials']
    if (report) onScreen.push('report')
    onScreen.push('exit')
    const actions = messageBoxOrder(onScreen)
    return { actions, defaultId: actions.indexOf(primary), cancelId: actions.indexOf('exit') }
  }
  const actions: RecoveryAction[] = kind === 'address-in-use' ? ['exit', 'restart'] : ['exit', 'restart', 'disable-plugins']
  if (report) actions.push('report')
  return { actions, defaultId: 1, cancelId: 0 }
}

const ACTION_LABELS = {
  'exit': 'exitApplication',
  'restart': 'restartApplication',
  'disable-plugins': 'disableThirdPartyPlugins',
  'reveal-credentials': 'showCredentialsFile',
  'protect-credentials': 'protectCredentials',
  'reset-credentials': 'resetCredentials',
  'retry-credentials-reset': 'retryCredentialsReset',
  'report': 'copyReport',
} as const satisfies Record<RecoveryAction, keyof DesktopMessages>

/** Deduplicates fatal reports while keeping explicit recovery-operation failures actionable. */
export class DesktopFatalRecovery {
  private reported = false
  private reportState: ReportState = { kind: 'pending' }

  /** @param operations - Native presentation, report persistence, and application-owned shutdown operations. */
  constructor(private readonly operations: RecoveryOperations) {}

  /** Whether this process requires a native recovery action before further plugin changes. */
  get active(): boolean { return this.reported }

  /**
   * Show the first fatal error; later reports cannot replace it or open another dialog.
   * The crash report is written first, bounded by {@link CRASH_REPORT_WAIT_MS}, so the dialog can name it;
   * a slow or failed write shows its status, and Copy report rechecks the same write.
   *
   * A failure caused by a rejected credentials document replaces restart and the plugin recovery with
   * two actions on that document: reveal it, or move it aside after a confirmation and restart.
   * Declining the confirmation returns to the dialog with the document untouched. When moving the
   * document fails, the dialog reports that failure and its default button retries without another confirmation.
   * A document that other users can read offers first to remove their access and restart, which keeps every credential.
   * @param error - Fatal failure, including nested diagnostic causes.
   * @param source - Where the failure surfaced, recorded in the report.
   * @returns Completion of the user's recovery action; duplicate reports resolve immediately.
   */
  async report(error: unknown, source: CrashReportSource): Promise<void> {
    if (this.reported) return
    this.reported = true
    const messages = this.operations.messages()
    const report = this.persist(error, source)
    await this.waitForReport(report)
    const credentials = credentialsDocumentFailureOf(error)
    let detail = desktopErrorState(error).message
    const exposed = credentials?.issue.kind === 'permissions'
    let message = messages.fatalSummary
    if (credentials !== undefined) message = exposed ? messages.credentialsExposedSummary : messages.credentialsInvalidSummary
    // After a failed recovery operation the dialog shows that failure instead of the original one.
    let operationFailed = false
    let resetFailed = false
    let copied = false
    for (;;) {
      const addressInUse = credentials === undefined && /\blisten EADDRINUSE\b/u.test(detail)
      let kind: RecoveryKind = 'general'
      if (addressInUse) kind = 'address-in-use'
      else if (resetFailed) kind = 'credentials-reset-failed'
      else if (credentials !== undefined) kind = exposed ? 'credentials-exposed' : 'credentials'
      const { actions, defaultId, cancelId } = recoveryChoices(kind, this.reportState.kind !== 'failed')
      let body: string
      if (addressInUse) body = `${messages.startupAddressInUse}${reportLine(messages, this.reportState)}`
      else if (credentials === undefined) body = dialogDetail(detail, messages, this.reportState, messages.startupReinstallAdvice)
      else if (operationFailed) body = dialogDetail(detail, messages, this.reportState, undefined)
      else body = credentialsDetail(credentials, messages, this.reportState)
      const { response } = await this.operations.show({
        type: 'error',
        title: messages.startupFailed,
        message,
        detail: `${body}${copied ? `\n${messages.reportCopied}` : ''}`,
        buttons: actions.map(action => messages[ACTION_LABELS[action]]),
        defaultId,
        cancelId,
        noLink: true,
      })
      const action = actions[response]
      if (action === 'report') {
        await this.waitForReport(report)
        if (this.reportState.kind === 'ready') {
          try {
            await this.operations.copyReport(this.reportState.path)
            copied = true
          } catch (failure) { console.error(failure) }
        }
        continue
      }
      if (action === 'reveal-credentials' && credentials !== undefined) {
        try {
          await this.operations.revealCredentialsDocument(credentials.path)
        } catch (failure) {
          console.error('dsh desktop: could not reveal the credentials document', failure)
          message = messages.credentialsRevealFailed
        }
        continue
      }
      if (action === undefined || action === 'exit') {
        try { await this.operations.stop() } catch (failure) { console.error(failure) }
        this.operations.exit()
        return
      }
      const resetting = action === 'reset-credentials' || action === 'retry-credentials-reset'
      const reset = resetting && credentials !== undefined ? credentials : undefined
      // A retry repeats a reset the person has already confirmed.
      if (action === 'reset-credentials' && reset !== undefined && !await this.confirmCredentialsReset(reset, messages)) continue
      try {
        await this.operations.stop()
        if (action === 'disable-plugins') await this.operations.disablePlugins()
        if (action === 'protect-credentials' && credentials !== undefined) await this.operations.protectCredentials(credentials.path)
        if (reset !== undefined) await this.operations.resetCredentials(reset.path)
        this.operations.restart()
        return
      } catch (failure) {
        console.error(failure)
        message = messages.recoveryOperationFailed
        detail = desktopErrorState(failure).message
        operationFailed = true
        resetFailed = reset !== undefined
      }
    }
  }

  /**
   * Ask before moving the document aside. Cancel is the default button, so Return leaves the document alone.
   * On macOS Electron binds Escape to the `cancelId` button after binding Return to the default one, which
   * leaves an alert without a default button when the two are the same; an out-of-range `cancelId` skips
   * that binding there, and the system places the Cancel button itself. Escape then does nothing in this
   * confirmation on macOS, while Return and a click on Cancel still cancel.
   */
  private async confirmCredentialsReset(failure: CredentialsDocumentFailure, messages: DesktopMessages): Promise<boolean> {
    const { response } = await this.operations.show({
      type: 'warning',
      title: messages.resetCredentialsTitle,
      message: messages.resetCredentialsQuestion,
      // The document may sit under a Windows path while this code runs anywhere; `win32.basename` splits on both separators.
      detail: formatDesktopMessage(messages.resetCredentialsDetail, { name: win32.basename(failure.path) }),
      buttons: [messages.resetCredentialsConfirm, messages.cancel],
      defaultId: 1,
      cancelId: process.platform === 'darwin' ? -1 : 1,
      noLink: true,
    })
    return response === 0
  }

  private async persist(error: unknown, source: CrashReportSource): Promise<void> {
    try {
      const path = await this.operations.writeReport(error, source)
      this.reportState = path === undefined ? { kind: 'failed' } : { kind: 'ready', path }
    } catch (failure) {
      console.error('dsh desktop: crash report failed', failure)
      this.reportState = { kind: 'failed' }
    }
  }

  private async waitForReport(report: Promise<void>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        report,
        new Promise<void>((resolve) => { timer = setTimeout(resolve, CRASH_REPORT_WAIT_MS) }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
}
