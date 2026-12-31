/**
 * Rehearse the go-back guide with real installers: install the previous version, use it, update to a new build, use
 * that too, follow `docs/user/guide/previous-version.md` exactly, and compare what remains with what the guide says.
 *
 * Usage: tsx scripts/rehearse-go-back.ts <linux-x64|win-x64> <folder with the new installer> <folder for the report>
 *
 * The commands and the previous installer come from the guide itself, and that installer must match the public update
 * feed. The person has an empty home folder and sets no DSH_HOME. A local server stands in for the model provider and
 * answers each message with its own marker; nothing else is replaced. The report folder receives `report.json`,
 * `report.md`, a picture of the window at each stage and the application logs. The exit code is 1 when any observation
 * differs from the guide, the release notes, or normal use of the application.
 *
 * Differences from a person: installers run silently, workspaces are created by path instead of the native folder
 * dialog, and the application ends as `InstalledApp.stop` describes instead of through its menu.
 *
 * On Windows it installs into the current user's profile and uninstalls at the end, so run it only on a build machine.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { PRODUCT_NAME } from './desktop-product.mjs'
import { readGoBackGuide, type GoBackTarget } from './go-back-guide.ts'
import { InstalledApp, personEnvironment } from './installed-app-session.ts'
import { download, fetchPublishedInstaller, findBuiltInstaller, install, windowsFolder } from './smoke-installed-update.ts'

const PROVIDER = 'rehearsal'
const MODEL = 'rehearsal-model'
const KEY_NAME = 'REHEARSAL_API_KEY'
const WEEK_SECONDS = 604_800
const ANSWER_TIMEOUT_MS = 90_000
const GUIDE = resolve(import.meta.dirname, '../../../docs/user/guide/previous-version.md')

/** One claim compared with the installed application. */
interface Check {
  /** Who makes the claim: the guide, the release notes, or `app` for normal use that both take for granted. */
  readonly source: 'guide' | 'notes' | 'app'
  readonly claim: string
  readonly ok: boolean
  readonly observed: string
}

interface Workspace {
  readonly workspaceId: string
  readonly defaultEnvironmentId?: string
  readonly path: string
  readonly title: string
  readonly sessionIds: readonly string[]
}

interface Task {
  readonly id: string
  readonly title: string
  readonly target: object
  readonly status: string
}

interface Conversation {
  readonly sessionId: string
  readonly title: string
  /** Markers of the messages sent so far; each has an answer. */
  readonly markers: string[]
}

/** Answer every chat request with the last marker that the conversation holds. */
async function startModel(): Promise<{ readonly server: Server; readonly baseURL: string }> {
  const server = createServer((request, response) => {
    const parts: Buffer[] = []
    request.on('data', (part: Buffer) => { parts.push(part) })
    request.on('end', () => {
      const marker = Buffer.concat(parts).toString().match(/marker-[a-z0-9-]+/gu)?.at(-1) ?? 'none'
      const chunk = (delta: object, reason: string | null): string =>
        `data: ${JSON.stringify({ id: 'rehearsal', object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: reason }] })}\n\n`
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.end(`${chunk({ role: 'assistant', content: `Answer to ${marker}.` }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`)
    })
  })
  await new Promise<void>((ready, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', ready) })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('go-back rehearsal: the model server did not listen')
  return { server, baseURL: `http://127.0.0.1:${String(address.port)}/v1` }
}

async function addWorkspace(app: InstalledApp, path: string): Promise<{ readonly workspace: Workspace; readonly created: boolean }> {
  return app.call('workspace/create', { request: { path } })
}

/** The first page of tasks holds up to 100, more than this rehearsal creates. */
async function listTasks(app: InstalledApp): Promise<readonly Task[]> {
  return (await app.call<{ items: readonly Task[] }>('schedule/list', { request: {} })).items
}

async function addTask(app: InstalledApp, title: string, target: object): Promise<Task> {
  return app.call('schedule/create', { request: { title, prompt: `Prompt of ${title}`, timing: { kind: 'every', every_seconds: WEEK_SECONDS }, target } })
}

async function history(app: InstalledApp, sessionId: string): Promise<string> {
  return JSON.stringify(await app.call<object>('session/events', { request: { address: { kind: 'session', sessionId } } }))
}

async function say(app: InstalledApp, conversation: Conversation, marker: string): Promise<void> {
  const { sessionId } = conversation
  await app.call('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: `Please answer ${marker}.` }] } })
  const deadline = Date.now() + ANSWER_TIMEOUT_MS
  while (!(await history(app, sessionId)).includes(`Answer to ${marker}.`)) {
    if (Date.now() > deadline) throw new Error(`go-back rehearsal: no answer to ${marker} in ${conversation.title}`)
    await delay(500)
  }
  conversation.markers.push(marker)
}

async function startConversation(app: InstalledApp, workspaceId: string, title: string, marker: string): Promise<Conversation> {
  const { sessionId } = await app.call<{ sessionId: string }>('session/create', { request: { workspaceId } })
  const conversation = { sessionId, title, markers: [] }
  // The sidebar's saved title is written when an answer ends, or up to 5 s after a change; this name must not depend on the latter.
  await app.call('session/rename', { request: { sessionId, title } })
  await say(app, conversation, marker)
  return conversation
}

class Rehearsal {
  readonly checks: Check[] = []
  private readonly storages: string

  constructor(private readonly folder: string, private readonly home: string, private readonly report: string) {
    this.storages = join(home, '.tbelt-code', 'storages')
  }

  check(source: Check['source'], claim: string, ok: boolean, observed: string): void {
    this.checks.push({ source, claim, ok, observed })
    console.log(`${ok ? 'ok      ' : 'DIFFERS '} [${source}] ${claim}: ${observed}`)
  }

  /** Record a claim whose check calls the application; a refusal is an observation, not the end of the rehearsal. */
  async observe(source: Check['source'], claim: string, read: () => Promise<{ readonly ok: boolean; readonly observed: string }>): Promise<void> {
    try {
      const { ok, observed } = await read()
      this.check(source, claim, ok, observed)
    } catch (error) {
      this.check(source, claim, false, error instanceof Error ? error.message : String(error))
    }
  }

  file(name: string): Buffer | undefined {
    const path = join(this.storages, name)
    return existsSync(path) ? readFileSync(path) : undefined
  }

  copies(unit: string): readonly string[] {
    const directory = join(this.storages, 'migration-copies')
    return existsSync(directory) ? readdirSync(directory).filter(name => name.startsWith(`${unit}.`)).sort() : []
  }

  /** Use one installed version; its window is pictured before it ends, also after a failure. */
  async use(stage: string, executable: string, version: string, work: (app: InstalledApp) => Promise<void>): Promise<void> {
    console.log(`--- ${stage}: ${version}`)
    const app = await InstalledApp.open({ executable, version, stage, folder: this.folder, home: this.home })
    try {
      await work(app)
    } finally {
      await app.picture(join(this.report, `${stage}.png`)).catch((error: unknown) => { console.error(error) })
      await app.stop()
    }
  }

  /** Every message of a conversation and its answer can be read. */
  async checkConversation(app: InstalledApp, source: Check['source'], claim: string, conversation: Conversation): Promise<void> {
    await this.observe(source, claim, async () => {
      const { items } = await app.call<{ items: readonly { sessionId: string }[] }>('session/list', { _request: {} })
      const listed = items.some(item => item.sessionId === conversation.sessionId)
      const text = listed ? await history(app, conversation.sessionId) : ''
      const read = conversation.markers.filter(marker => text.includes(`Answer to ${marker}.`))
      return { ok: listed && read.length === conversation.markers.length, observed: `listed: ${String(listed)}, answers read: ${String(read.length)} of ${String(conversation.markers.length)}` }
    })
  }

  /** The window shows a name; the sidebar fills after the workspace loads. */
  async checkVisible(app: InstalledApp, source: Check['source'], claim: string, name: string): Promise<void> {
    await this.observe(source, claim, async () => {
      const deadline = Date.now() + 20_000
      let shown = (await app.text()).includes(name)
      while (!shown && Date.now() < deadline) {
        await delay(1000)
        shown = (await app.text()).includes(name)
      }
      return { ok: shown, observed: shown ? `the window shows ${name}` : `the window does not show ${name}` }
    })
  }

  write(versions: object, failure: string | undefined): void {
    writeFileSync(join(this.report, 'report.json'), `${JSON.stringify({ versions, failure, checks: this.checks }, null, 2)}\n`)
    const rows = this.checks.map(({ source, claim, ok, observed }) => `| ${ok ? 'yes' : '**no**'} | ${source} | ${claim} | ${observed.replaceAll(/[|\n]/gu, ' ').slice(0, 300)} |`)
    writeFileSync(join(this.report, 'report.md'), `# Go-back rehearsal\n\n${failure === undefined ? '' : `**Stopped:** ${failure}\n\n`}| As stated | Source | Claim | Observed |\n|---|---|---|---|\n${rows.join('\n')}\n`)
    for (const name of readdirSync(this.folder)) if (name.endsWith('.log')) copyFileSync(join(this.folder, name), join(this.report, name))
  }
}

/** The name and every earlier conversation are there; the window may add an empty conversation of its own when it opens. */
function sameWorkspace(found: Workspace, expected: Workspace): boolean {
  return found.title === expected.title && expected.sessionIds.every(id => found.sessionIds.includes(id))
}

function followGuide(commands: string, home: string, folder: string): void {
  const windows = process.platform === 'win32'
  const script = join(folder, windows ? 'guide.ps1' : 'guide.sh')
  writeFileSync(script, commands)
  const result = windows
    ? spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { cwd: home, env: personEnvironment(home, folder), encoding: 'utf8' })
    : spawnSync('sh', [script], { cwd: home, env: personEnvironment(home, folder), encoding: 'utf8' })
  if (result.error !== undefined) throw result.error
  const output = `${result.stdout}${result.stderr}`.trim()
  if (result.status !== 0 || output !== '') throw new Error(`go-back rehearsal: the guide's commands ended with ${String(result.status)} and printed: ${output || 'nothing'}`)
}

async function rehearse(target: GoBackTarget, artifacts: string, report: string): Promise<boolean> {
  const guide = readGoBackGuide(readFileSync(GUIDE, 'utf8'), target)
  const next = findBuiltInstaller(target, artifacts)
  const previous = await fetchPublishedInstaller(target, new URL(guide.installer).origin)
  if (previous.url !== guide.installer) throw new Error(`go-back rehearsal: the guide links ${guide.installer} but the update feed offers ${previous.url}`)
  if (target === 'win-x64' && existsSync(windowsFolder())) throw new Error(`go-back rehearsal: ${windowsFolder()} already exists; uninstall that version first`)

  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-back-')))
  const home = join(folder, 'home'), applications = join(folder, 'app'), projects = join(home, 'projects')
  // Every Windows profile has these folders, and Electron does not start without the first one.
  const profile = target === 'win-x64' ? ['Roaming', 'Local'].map(name => join(home, 'AppData', name)) : []
  for (const path of [applications, projects, report, ...profile]) mkdirSync(path, { recursive: true })
  const place = (name: string): string => { const path = join(projects, name); mkdirSync(path, { recursive: true }); return path }
  const rehearsal = new Rehearsal(folder, home, report)
  const versions = { previous: previous.version, next: next.version }
  const model = await startModel()
  let failure: string | undefined
  try {
    const previousFile = join(folder, target === 'win-x64' ? 'previous.exe' : 'previous.AppImage')
    await download(previous, previousFile)

    // 1. The previous version, with two workspaces, two conversations and two kinds of scheduled task.
    let alpha!: Workspace, beta!: Workspace, first!: Conversation, second!: Conversation, tasks!: readonly Task[]
    await rehearsal.use('1-previous', install(target, previousFile, applications, false), previous.version, async (app) => {
      await app.call('settings/mutate', { ns: 'llm-pi-ai', ops: [{ op: 'set', path: ['providers', PROVIDER],
        value: { apiKeyEnv: KEY_NAME, api: 'openai-completions', baseURL: model.baseURL, models: [{ id: MODEL }] } }] })
      await app.call('credentials/set', { ref: KEY_NAME, value: 'local-rehearsal' })
      await app.call('session/setDefaultModel', { request: { provider: PROVIDER, model: MODEL } })
      alpha = (await addWorkspace(app, place('alpha-project'))).workspace
      beta = (await addWorkspace(app, place('beta-project'))).workspace
      first = await startConversation(app, alpha.workspaceId, 'First talk', 'marker-first-before')
      second = await startConversation(app, beta.workspaceId, 'Second talk', 'marker-second-before')
      await addTask(app, 'Task in a conversation', { kind: 'session', sessionId: first.sessionId })
      await addTask(app, 'Task in a folder', { kind: 'new', create: { cwd: beta.path } })
      tasks = await listTasks(app)
      alpha = (await addWorkspace(app, alpha.path)).workspace
      beta = (await addWorkspace(app, beta.path)).workspace
    })
    const workspaceBefore = rehearsal.file('workspace.json'), scheduleBefore = rehearsal.file('schedule.json')
    if (workspaceBefore === undefined || scheduleBefore === undefined) throw new Error('go-back rehearsal: the previous version saved no workspace.json or schedule.json')
    const before = { workspace: workspaceBefore, schedule: scheduleBefore }

    // 2. The update, then changes of every kind that the guide names.
    const updated = install(target, next.file, applications, true)
    let late!: Conversation, moved!: Conversation
    await rehearsal.use('2-updated', updated, next.version, async (app) => {
      for (const workspace of [alpha, beta]) {
        await rehearsal.observe('app', `The update keeps workspace ${workspace.title} and its conversations`, async () => {
          const found = await addWorkspace(app, workspace.path)
          return { ok: !found.created && sameWorkspace(found.workspace, workspace),
            observed: `created again: ${String(found.created)}, conversations: ${String(found.workspace.sessionIds.length)} (before: ${String(workspace.sessionIds.length)})` }
        })
      }
      await rehearsal.checkConversation(app, 'app', 'The update keeps the first conversation', first)
      await rehearsal.checkConversation(app, 'app', 'The update keeps the second conversation', second)
      await rehearsal.observe('app', 'The update keeps the scheduled tasks', async () => {
        const titles = (await listTasks(app)).map(task => task.title).sort()
        return { ok: JSON.stringify(titles) === JSON.stringify(tasks.map(task => task.title).sort()), observed: titles.join(', ') }
      })
      for (const unit of ['workspace', 'schedule'] as const) {
        const [copy, ...more] = rehearsal.copies(unit)
        const same = copy !== undefined && rehearsal.file(join('migration-copies', copy))?.equals(before[unit]) === true
        rehearsal.check('guide', `The update saves a checked copy of ${unit}.json before it rewrites it`, same && more.length === 0, `copies: ${[copy, ...more].join(', ')}; same bytes: ${String(same)}`)
      }

      const gamma = (await addWorkspace(app, place('gamma-project'))).workspace
      moved = await startConversation(app, gamma.workspaceId, 'Talk in the new workspace', 'marker-moved-after')
      late = await startConversation(app, alpha.workspaceId, 'Late talk in an old workspace', 'marker-late-after')
      await say(app, first, 'marker-first-after')
      await app.call('workspace/rename', { request: { workspaceId: beta.workspaceId, title: 'Beta renamed after the update' } })
      const { defaultEnvironmentId } = (await addWorkspace(app, alpha.path)).workspace
      await app.call('workspace/updateEnvironment', { request: { environmentId: defaultEnvironmentId,
        resources: [{ kind: 'dir', path: alpha.path }, { kind: 'dir', path: place('second-folder') }] } })
      await addTask(app, 'Task made after the update', { kind: 'session', sessionId: late.sessionId })
      const changed = tasks.find(task => task.title === 'Task in a folder')
      await app.call('schedule/edit', { request: { id: changed?.id, action: 'update', patch: { title: 'Task changed after the update' } } })
    })

    // 3. The guide, as printed.
    followGuide(guide.commands, home, folder)
    for (const unit of ['workspace', 'schedule'] as const) {
      const restored = rehearsal.file(`${unit}.json`)?.equals(before[unit]) === true, kept = rehearsal.file(`${unit}.json.v3`) !== undefined
      rehearsal.check('guide', `The commands put back ${unit}.json and keep the newer file beside it`, restored && kept, `as before the update: ${String(restored)}, .v3 kept: ${String(kept)}`)
    }
    await rehearsal.use('3-back', install(target, previousFile, applications, false), previous.version, async (app) => {
      const saved = rehearsal.file('workspace.json')?.toString() ?? ''
      for (const [workspace, claim] of [[alpha, 'Workspace alpha is as it was before the update'], [beta, 'Workspace beta has its earlier name again']] as const) {
        await rehearsal.observe('guide', claim, async () => {
          const found = await addWorkspace(app, workspace.path)
          return { ok: !found.created && sameWorkspace(found.workspace, workspace),
            observed: `created again: ${String(found.created)}, title: ${found.workspace.title}, conversations: ${String(found.workspace.sessionIds.length)} (before: ${String(workspace.sessionIds.length)})` }
        })
        await rehearsal.checkVisible(app, 'app', `The window lists workspace ${workspace.title}`, workspace.title)
      }
      rehearsal.check('guide', 'The workspace made after the update is lost', !saved.includes('gamma-project'), saved.includes('gamma-project') ? 'still saved' : 'not saved')
      rehearsal.check('notes', 'Later changes to a workspace are lost', !saved.includes('second-folder') && !saved.includes('Beta renamed'), 'second folder and new name looked up in workspace.json')
      await rehearsal.observe('guide', 'The scheduled tasks are as they were, without later tasks or changes', async () => {
        const view = (list: readonly Task[]): string => JSON.stringify(list
          .map(({ id, title, target: destination, status }) => ({ id, title, destination, status }))
          .sort((a, b) => a.id.localeCompare(b.id)))
        const now = await listTasks(app)
        return { ok: view(now) === view(tasks), observed: now.map(task => `${task.title} (${task.status})`).join(', ') }
      })
      await rehearsal.checkConversation(app, 'notes', 'A conversation from before stays, with the messages added after the update', first)
      await rehearsal.checkConversation(app, 'notes', 'An untouched conversation from before stays', second)
      await rehearsal.checkConversation(app, 'guide', 'A conversation started after the update in a new workspace stays', moved)
      await rehearsal.checkConversation(app, 'guide', 'A conversation started after the update in an old workspace stays', late)
      rehearsal.check('guide', 'Conversations started after the update belong to no workspace', !saved.includes(moved.sessionId) && !saved.includes(late.sessionId), 'both looked up in workspace.json')
      await rehearsal.observe('guide', 'Conversations started after the update are under Ungrouped, and selecting a closed group opens it', async () => {
        const deadline = Date.now() + 20_000
        let groups = await app.openGroups()
        while ((groups.ungrouped === undefined || groups.closed > 0) && Date.now() < deadline) {
          await delay(1000)
          groups = await app.openGroups()
        }
        return { ok: groups.ungrouped === 'Ungrouped' && groups.closed === 0,
          observed: `group: ${groups.ungrouped ?? 'none'}, groups still closed: ${String(groups.closed)}` }
      })
      for (const { title } of [first, moved, late]) await rehearsal.checkVisible(app, 'app', `The window lists the conversation "${title}"`, title)
      for (const [conversation, marker] of [[first, 'marker-first-back'], [moved, 'marker-moved-back']] as const) {
        await rehearsal.observe('app', `The previous version continues "${conversation.title}"`, async () => {
          await say(app, conversation, marker)
          return { ok: true, observed: 'answered' }
        })
      }
      await rehearsal.observe('app', 'The previous version still creates workspaces', async () => {
        const { created } = await addWorkspace(app, place('delta-project'))
        return { ok: created, observed: `created: ${String(created)}` }
      })
    })

    // 4. "If you update again later".
    const beforeAgain = rehearsal.file('workspace.json')
    await rehearsal.use('4-updated-again', install(target, next.file, applications, true), next.version, async (app) => {
      const copies = rehearsal.copies('workspace')
      const read = (name: string | undefined): Buffer | undefined => name === undefined ? undefined : rehearsal.file(join('migration-copies', name))
      const oldest = read(copies[0])?.equals(before.workspace) === true
      const newest = beforeAgain !== undefined && read(copies.at(-1))?.equals(beforeAgain) === true
      rehearsal.check('guide', 'A second update saves a new copy and keeps the first', copies.length === 2 && oldest && newest, `copies: ${copies.join(', ')}; first kept: ${String(oldest)}, new one matches: ${String(newest)}`)
      await rehearsal.checkConversation(app, 'app', 'The first conversation survives the second update', first)
      await rehearsal.checkConversation(app, 'app', 'The later conversation survives the second update', moved)
    })
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    console.error(error)
  } finally {
    model.server.close()
    model.server.closeAllConnections()
    rehearsal.write(versions, failure)
    const uninstaller = target === 'win-x64' ? join(windowsFolder(), `Uninstall ${PRODUCT_NAME}.exe`) : undefined
    if (uninstaller !== undefined && existsSync(uninstaller)) spawnSync(uninstaller, ['/S'], { stdio: 'inherit', timeout: 120_000 })
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
  const differing = rehearsal.checks.filter(check => !check.ok).length
  console.log(`go-back rehearsal: ${target}, ${previous.version} to ${next.version} and back: ${String(rehearsal.checks.length)} checks, ${String(differing)} differ${failure === undefined ? '' : `; stopped: ${failure}`}`)
  return failure === undefined && differing === 0
}

const [target, artifacts, report] = process.argv.slice(2)
if ((target !== 'linux-x64' && target !== 'win-x64') || artifacts === undefined || report === undefined) {
  throw new Error('usage: rehearse-go-back.ts <linux-x64|win-x64> <folder with the new installer> <folder for the report>')
}
if (!await rehearse(target, resolve(artifacts), resolve(report))) process.exitCode = 1
