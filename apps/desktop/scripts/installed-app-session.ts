/** Open an installed Desktop application and use it through its own page, as the application window does. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { PRODUCT_NAME } from './desktop-product.mjs'
import { openingState } from './smoke-installed-update.ts'

const OPEN_TIMEOUT_MS = 180_000
const CALL_TIMEOUT_MS = 60_000
const EXIT_TIMEOUT_MS = 60_000

/** How to start one installed version. */
export interface InstalledAppOptions {
  readonly executable: string
  /** Version that must report itself as open. */
  readonly version: string
  /** Name of this start in the file names of its log and journal. */
  readonly stage: string
  /** Folder for logs, journals and temporary files; its name identifies the processes to wait for. */
  readonly folder: string
  /** Home folder of the person; the application keeps its data in `.tbelt-code` inside it. */
  readonly home: string
}

interface CdpReply {
  readonly id?: number
  readonly error?: { readonly message: string }
  readonly result?: {
    readonly data?: string
    readonly result?: { readonly value?: string }
    readonly exceptionDetails?: { readonly text: string }
  }
}

/**
 * Build the environment of a person who sets no `DSH_HOME`. Variables that would move application data out of
 * `home` are removed, and proxies point at a closed port, so only local addresses answer.
 * @param home - Home folder of the person.
 * @param folder - Folder for temporary files on Linux.
 * @returns The environment for the application and for the commands of the guide.
 */
export function personEnvironment(home: string, folder: string): NodeJS.ProcessEnv {
  const removed = /^(?:CI|GITHUB_TOKEN|NODE_OPTIONS|DSH_.*|XDG_(?:CONFIG|DATA|CACHE|STATE)_HOME)$/iu
  const kept = Object.entries(process.env).filter(([name]) => !removed.test(name))
  return {
    ...Object.fromEntries(kept),
    ...(process.platform === 'win32'
      ? { USERPROFILE: home }
      // A build machine has neither FUSE nor the setuid sandbox helper of an installed Linux application. NO_CLEANUP keeps
      // the extracted files until the Host, which outlives the window process in `stop`, has finished with them.
      : { HOME: home, APPIMAGE_EXTRACT_AND_RUN: '1', NO_CLEANUP: '1', ELECTRON_DISABLE_SANDBOX: '1', TMPDIR: folder }),
    HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost',
  }
}

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  if (address === null || typeof address === 'string') throw new Error('installed app: no free port')
  return address.port
}

/** One running installed application, connected to the page of its main window. */
export class InstalledApp {
  private sequence = 0
  private readonly waiting = new Map<number, (reply: CdpReply) => void>()

  private constructor(
    private readonly options: InstalledAppOptions,
    private readonly application: ChildProcess,
    private readonly port: number,
    private readonly socket: WebSocket,
  ) {
    socket.on('message', (data) => {
      // The default binaryType of ws delivers every message as one Buffer.
      const reply = JSON.parse((data as Buffer).toString()) as CdpReply
      if (reply.id === undefined) return
      this.waiting.get(reply.id)?.(reply)
      this.waiting.delete(reply.id)
    })
  }

  /**
   * Start the application and wait until it records that its workspace loaded and its page answers.
   * @param options - Executable, expected version and folders.
   * @returns The connected application; the caller stops it.
   * @throws {Error} When another version starts, or this one does not open in three minutes.
   */
  static async open(options: InstalledAppOptions): Promise<InstalledApp> {
    const { executable, version, stage, folder, home } = options
    if (!existsSync(executable)) throw new Error(`installed app: ${stage} left no ${executable}`)
    const journal = join(folder, `journal-${stage}`), port = await freePort()
    const log = openSync(join(folder, `${stage}.log`), 'a')
    const application = spawn(executable, [`--remote-debugging-port=${String(port)}`], {
      cwd: home, stdio: ['ignore', log, log],
      env: { ...personEnvironment(home, folder), DSH_DESKTOP_UPDATE_JOURNAL_DIR: journal },
    })
    closeSync(log)
    let failure: Error | undefined
    application.once('error', (error) => { failure = error })
    const running = (): boolean => failure === undefined && application.exitCode === null && application.signalCode === null
    try {
      const deadline = Date.now() + OPEN_TIMEOUT_MS
      let state = 'waiting'
      while (state === 'waiting' && running() && Date.now() < deadline) {
        await delay(1000)
        const records = existsSync(journal) ? readdirSync(journal).sort().map(name => readFileSync(join(journal, name), 'utf8')).join('') : ''
        state = openingState(records, version)
      }
      if (state !== 'opened') throw new Error(`installed app: ${stage}: ${state === 'waiting' ? `version ${version} did not open` : state}`, { cause: failure })
      const app = new InstalledApp(options, application, port, await InstalledApp.connect(port, deadline))
      await app.call('session/list', { _request: {} })
      return app
    } catch (error) {
      await InstalledApp.end(options, application, port)
      throw error
    }
  }

  private static async connect(port: number, deadline: number): Promise<WebSocket> {
    while (Date.now() < deadline) {
      const response = await fetch(`http://127.0.0.1:${String(port)}/json/list`).catch(() => undefined)
      const pages = response?.ok === true ? await response.json() as { type: string; url: string; webSocketDebuggerUrl: string }[] : []
      const page = pages.find(({ type, url }) => type === 'page' && url.startsWith('dsh-app://app/'))
      if (page !== undefined) {
        const socket = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise<void>((resolve, reject) => { socket.once('open', () => { resolve() }); socket.once('error', reject) })
        return socket
      }
      await delay(500)
    }
    throw new Error('installed app: its window has no page to connect to')
  }

  private async send(method: string, params: object): Promise<NonNullable<CdpReply['result']>> {
    const id = ++this.sequence
    const reply = await Promise.race([
      new Promise<CdpReply>((resolve) => {
        this.waiting.set(id, resolve)
        this.socket.send(JSON.stringify({ id, method, params }))
      }),
      delay(CALL_TIMEOUT_MS, undefined, { ref: false }),
    ])
    if (reply?.result === undefined) throw new Error(`installed app: ${method}: ${reply?.error?.message ?? 'no answer'}`)
    return reply.result
  }

  private async evaluate(expression: string): Promise<string> {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails !== undefined || result?.value === undefined) throw new Error(`installed app: page script failed: ${exceptionDetails?.text ?? 'no value'}`)
    return result.value
  }

  /**
   * Call one Host method the way the application's page does.
   * @param endpoint - Host method, such as `workspace/create`.
   * @param args - Named arguments of the method.
   * @returns The method's value.
   * @throws {Error} With the Host's own message when it refuses the call.
   */
  async call<T>(endpoint: string, args: object): Promise<T> {
    const message = JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method: endpoint, payload: { args } })
    const text = await this.evaluate(`fetch(${JSON.stringify(`/api/${endpoint}`)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(message)} }).then(response => response.text())`)
    let reply: { readonly result?: { readonly ok: boolean; readonly value: T; readonly error?: { readonly message: string } } }
    try {
      reply = JSON.parse(text) as typeof reply
    } catch (error) {
      throw new Error(`installed app: ${endpoint} answered ${text.slice(0, 300)}`, { cause: error })
    }
    if (reply.result?.ok !== true) throw new Error(`installed app: ${endpoint}: ${reply.result?.error?.message ?? text.slice(0, 300)}`)
    return reply.result.value
  }

  /**
   * Read the text that the window shows.
   * @returns The visible text of the page.
   */
  text(): Promise<string> { return this.evaluate('document.body.innerText') }

  /**
   * Open every closed group of the sidebar.
   * @returns The name of the group without a workspace, absent while the sidebar has none, and how many groups were closed.
   */
  async openGroups(): Promise<{ readonly ungrouped?: string; readonly closed: number }> {
    // The row key of a workspace ends with its id; the group without a workspace has none.
    return JSON.parse(await this.evaluate(`(() => {
      const closed = [...document.querySelectorAll('[data-row-key^="workspace:"][aria-expanded="false"]')]
      const ungrouped = document.querySelector('[data-row-key="workspace:"]')?.innerText.trim().split('\\n')[0]
      for (const row of closed) row.click()
      return JSON.stringify({ ungrouped, closed: closed.length })
    })()`)) as { ungrouped?: string; closed: number }
  }

  /**
   * Save a picture of the window.
   * @param file - PNG path.
   * @returns Completion of the write.
   */
  async picture(file: string): Promise<void> {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' })
    if (data !== undefined) writeFileSync(file, Buffer.from(data, 'base64'))
  }

  /**
   * End the application and wait until its Host has closed its files.
   *
   * The menu's Quit asks about scheduled tasks in a native dialog that no script answers here. This ends the window
   * process instead; the Host then sees its connection close and runs the same shutdown that Quit starts.
   * @returns Completion once no process of the application remains.
   * @throws {Error} When the Host is still running after one minute, because its files may be incomplete.
   */
  async stop(): Promise<void> {
    this.socket.close()
    if (!await InstalledApp.end(this.options, this.application, this.port)) throw new Error(`installed app: ${this.options.stage}: the Host did not finish in one minute`)
  }

  /** End the window process and wait for the rest; what remains after the deadline is killed and reported as `false`. */
  private static async end({ folder }: InstalledAppOptions, application: ChildProcess, port: number): Promise<boolean> {
    const windows = process.platform === 'win32', image = `${PRODUCT_NAME}.exe`
    const running = (): boolean => windows
      ? spawnSync('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/NH'], { encoding: 'utf8' }).stdout.includes(image)
      : spawnSync('pgrep', ['-f', `${folder}/`]).status === 0
    if (windows) spawnSync('taskkill', ['/F', '/PID', String(application.pid)], { stdio: 'ignore' })
    else spawnSync('pkill', ['-KILL', '-f', `remote-debugging-port=${String(port)}`])
    const deadline = Date.now() + EXIT_TIMEOUT_MS
    while (running() && Date.now() < deadline) await delay(500)
    if (!running()) return true
    if (windows) spawnSync('taskkill', ['/F', '/T', '/IM', image], { stdio: 'ignore' })
    else spawnSync('pkill', ['-KILL', '-f', `${folder}/`])
    await delay(2000)
    return false
  }
}
