import { describe, expect, it, vi } from 'vitest'
import { TerminalSession } from '../src/terminal-session.ts'
import type { TerminalSessionOptions } from '../src/terminal-session.ts'
import { refusedMessages } from '../src/returned-messages.ts'
import { fakeBinding, fakeDeps, fakeIo, plain, visible } from './fakes.ts'

const ENTER = '\r'
const ESC = '\u001B'
const TAB = '\t'
const BACKSPACE = '\u007F'
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))
const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value })
const text = (value: string) => ({ type: 'text', text: value })

function open(overrides: Partial<TerminalSessionOptions> = {}) {
  const parts = fakeBinding()
  const io = fakeIo()
  const switches: unknown[] = []
  const deps = overrides.deps ?? fakeDeps()
  const terminal = new TerminalSession({
    binding: parts.binding, io, style: plain, cwd: '/work/app', home: '/home/me', resumed: false, deps,
    onExit: () => {}, onSwitch: target => switches.push(target), ...overrides,
  })
  terminal.start()
  return { ...parts, io, switches, deps: deps as ReturnType<typeof fakeDeps>, terminal }
}

const queued = { 'next-turn': [{ id: 'm1', content: [text('fix the build')], source: { kind: 'user' } }], 'next-step': [] }

describe('TerminalSession panels', () => {
  it('shows how many messages wait and lets the person edit one with /queue', async () => {
    const { terminal, io, session } = open()
    session.project('inbox', queued)
    expect(visible(io.text)).toContain('1 queued · /queue edits them')
    terminal.handleInput(`/queue${ENTER}`)
    await flush()
    expect(visible(io.text)).toContain('Queue')
    terminal.handleInput(ENTER)
    await flush()
    terminal.handleInput(ENTER)
    await flush()
    terminal.handleInput(`${BACKSPACE.repeat('fix the build'.length)}fix the tests${ENTER}`)
    await flush()
    expect(session.updateQueue).toHaveBeenCalledWith('m1', { kind: 'edit', content: [{ type: 'text', text: 'fix the tests' }] })
    const before = io.text.length
    session.project('inbox', { 'next-turn': [], 'next-step': [] })
    expect(visible(io.text.slice(before))).not.toContain('queued')
  })

  it('prints a report above the composer with /status', async () => {
    const { terminal, io, session } = open()
    session.project('title', 'Fix the login')
    session.setRunning(true)
    terminal.handleInput(`/status${ENTER}`)
    await flush()
    const report = visible(io.text)
    expect(report).toContain('Fix the login')
    expect(report).toContain('Session     3f9a0c1e')
    expect(report).toContain('State       working')
  })

  it('reads the events of the session and the projections for /deliverables and /plan show', async () => {
    const { terminal, io } = open()
    terminal.handleInput(`/deliverables${ENTER}`)
    await flush()
    expect(visible(io.text)).toContain('No turn has changed or presented files yet.')
    terminal.handleInput(`/plan show${ENTER}`)
    await flush()
    expect(visible(io.text)).toContain('The agent has not submitted a plan in the loaded history.')
  })

  it('runs a skill from /skills as a message', async () => {
    const deps = fakeDeps()
    vi.mocked(deps.client.skills.list).mockImplementation(() => ok({ skills: [{ name: 'review', description: 'Review changes' }] }))
    const { terminal, session } = open({ deps })
    terminal.handleInput(`/skills${ENTER}`)
    await flush()
    terminal.handleInput(ENTER)
    await flush()
    terminal.handleInput(`src/${ENTER}`)
    await flush()
    expect(session.prompt).toHaveBeenCalledWith([{ type: 'text', text: '/review src/' }], 'queue')
  })

  it('puts a command from /commands in the composer', async () => {
    const deps = fakeDeps()
    vi.mocked(deps.client.commands.list).mockImplementation(() => ok([{ name: 'review', description: 'Review changes' }]))
    const { terminal, io } = open({ deps })
    terminal.handleInput(`/commands${ENTER}`)
    await flush()
    terminal.handleInput(ENTER)
    await flush()
    expect(visible(io.text.slice(io.text.lastIndexOf('›')))).toContain('/review ')
  })

  it('opens an agent file in the editor and saves the new text', async () => {
    const deps = fakeDeps()
    const files = [{ id: 'reviewer', error: 'no description' }]
    vi.mocked(deps.client.agentPresets.listFiles).mockImplementation(() => ok({ files }))
    vi.mocked(deps.client.agentPresets.readFile).mockImplementation(id => ok({ id, text: 'old' }))
    const { terminal, io } = open({ deps })
    for (const keys of [`/agents${ENTER}`, ENTER, ENTER]) {
      terminal.handleInput(keys)
      await flush()
    }
    terminal.handleInput(`${BACKSPACE.repeat(3)}new${ENTER}`)
    await flush()
    expect(deps.client.agentPresets.writeFile).toHaveBeenCalledWith('reviewer', 'new')

    let release: () => void = () => {}
    vi.mocked(deps.client.agentPresets.readFile).mockImplementation(id => new Promise((resolve) => {
      release = () => { resolve({ ok: true, value: { id, text: 'new' } }) }
    }))
    for (const keys of [`/agents${ENTER}`, ENTER, ENTER]) {
      terminal.handleInput(keys)
      await flush()
    }
    terminal.dispose()
    const before = io.text
    release()
    await flush()
    expect(io.text).toBe(before)
    expect(deps.client.agentPresets.writeFile).toHaveBeenCalledTimes(1)
  })

  it('leaves for the copy a panel opens', async () => {
    const { terminal, switches } = open()
    terminal.handleInput(`/fork${ENTER}`)
    await flush()
    terminal.handleInput(ENTER)
    await flush()
    expect(switches).toEqual([{ kind: 'resume', sessionId: 'session-forked' }])
  })

  it('draws nothing more once a panel finishes after the session closed', async () => {
    const { terminal, io, deps } = open()
    let release: () => void = () => {}
    vi.mocked(deps.client.spendBudget.summary).mockImplementation(() => new Promise((resolve) => {
      release = () => { resolve({ ok: true, value: { session: { spentUsd: 0, unpricedCalls: 0 }, month: '2026-10', monthly: { spentUsd: 0, unpricedCalls: 0 } } }) }
    }))
    terminal.handleInput(`/budget${ENTER}`)
    terminal.dispose()
    const before = io.text
    release()
    await flush()
    expect(io.text).toBe(before)
  })
})

describe('TerminalSession references', () => {
  const rig = (files: { path: string; kind: 'file' | 'directory' }[] = [{ path: 'src/app.ts', kind: 'file' }]) => {
    const deps = fakeDeps()
    vi.mocked(deps.client.fileReferences.list).mockImplementation(() => ok(files))
    return open({ deps })
  }

  it('completes the file after @ with Tab', async () => {
    const { terminal, io, deps } = rig()
    terminal.handleInput('look at @sr')
    terminal.handleInput(TAB)
    await flush()
    expect(deps.client.fileReferences.list).toHaveBeenCalledWith('session-3f9a0c1e-0000', 'sr')
    expect(visible(io.text)).toContain('Reference')
    terminal.handleInput(ENTER)
    expect(visible(io.text.slice(io.text.lastIndexOf('›')))).toContain('look at @src/app.ts ')
  })

  it('lists sessions beside files and leaves a directory open', async () => {
    const { terminal, io, deps } = rig([{ path: 'src', kind: 'directory' }])
    vi.mocked(deps.client.sessionReferenceResolver.candidates).mockImplementation(() => ok([
      { sessionId: 'session-other', label: 'Other work', mention: '@session-other' },
    ]))
    terminal.handleInput('@')
    terminal.handleInput(TAB)
    await flush()
    expect(visible(io.text)).toContain('Other work')
    terminal.handleInput(ENTER)
    expect(visible(io.text.slice(io.text.lastIndexOf('›')))).toContain('@src/')
    expect(visible(io.text.slice(io.text.lastIndexOf('›')))).not.toContain('@src/ ')
  })

  it('says when nothing matches and when the list cannot be read', async () => {
    const empty = rig([])
    empty.terminal.handleInput('@zz')
    empty.terminal.handleInput(TAB)
    await flush()
    expect(visible(empty.io.text)).toContain('Nothing matches @zz.')
    const broken = rig()
    vi.mocked(broken.deps.client.fileReferences.list).mockImplementation(() => Promise.resolve({ ok: false, error: { code: 'x', message: 'offline' } }))
    broken.terminal.handleInput('@a')
    broken.terminal.handleInput(TAB)
    await flush()
    expect(visible(broken.io.text)).toContain('Could not list references: offline')
    const thrown = rig()
    vi.mocked(thrown.deps.client.fileReferences.list).mockImplementation(() => Promise.reject(new Error('gone')))
    vi.mocked(thrown.deps.client.sessionReferenceResolver.candidates).mockImplementation(() => Promise.reject(new Error('plain')))
    thrown.terminal.handleInput('@a')
    thrown.terminal.handleInput(TAB)
    await flush()
    expect(visible(thrown.io.text)).toContain('Could not list references: gone')
  })

  it('still offers files when the session lookup fails', async () => {
    const { terminal, io, deps } = rig()
    vi.mocked(deps.client.sessionReferenceResolver.candidates).mockImplementation(() => Promise.resolve({ ok: false, error: { code: 'x', message: 'no' } }))
    terminal.handleInput('@a')
    terminal.handleInput(TAB)
    await flush()
    expect(visible(io.text)).toContain('src/app.ts')
  })

  it('refuses a name that cannot be written as a reference', async () => {
    const { terminal, io } = rig([{ path: 'bad"name', kind: 'file' }])
    terminal.handleInput('@b')
    terminal.handleInput(TAB)
    await flush()
    terminal.handleInput(ENTER)
    expect(visible(io.text)).toContain('That name cannot be written as a reference.')
  })

  it('shows nothing when the answer arrives after another screen opened or the session closed', async () => {
    const { terminal, io, deps } = rig()
    let release: () => void = () => {}
    vi.mocked(deps.client.fileReferences.list).mockImplementation(() => new Promise((resolve) => {
      release = () => { resolve({ ok: true, value: [{ path: 'src/app.ts', kind: 'file' }] }) }
    }))
    terminal.handleInput('@a')
    terminal.handleInput(TAB)
    terminal.handleInput(`${BACKSPACE}${BACKSPACE}/sessions${ENTER}`)
    release()
    await flush()
    expect(visible(io.text)).not.toContain('Reference')
    terminal.handleInput(ESC)
    terminal.handleInput(TAB)
    terminal.dispose()
    release()
    await flush()
    expect(visible(io.text)).not.toContain('Reference')
  })
})

describe('TerminalSession files', () => {
  const pdf = { kind: 'file' as const, file: { name: 'report.pdf', data: Uint8Array.from([1, 2, 3]) } }

  it('uploads a file and sends its receipt with the next message', async () => {
    const deps = fakeDeps()
    deps.files.readAttachment.mockResolvedValueOnce(pdf)
    const { terminal, io, session } = open({ deps })
    terminal.handleInput(`/attach docs/report.pdf${ENTER}`)
    await flush()
    expect(deps.services.fileUpload.upload).toHaveBeenCalledWith('session-3f9a0c1e-0000', pdf.file.data, 'report.pdf')
    expect(visible(io.text)).toContain('Attached report.pdf. It goes with your next message (1 waiting).')
    terminal.handleInput(`summarise${ENTER}`)
    await flush()
    expect(session.prompt.mock.calls[0]![0]).toEqual([{ type: 'text', text: 'summarise' }, { type: 'file', receiptId: 'receipt-1' }])
  })

  it('says why an upload failed and attaches nothing', async () => {
    const deps = fakeDeps()
    deps.files.readAttachment.mockResolvedValueOnce(pdf)
    deps.services.fileUpload.upload.mockResolvedValueOnce({ ok: false, error: { code: 'x', message: 'too big for the host' } })
    const { terminal, io } = open({ deps })
    terminal.handleInput(`/attach report.pdf${ENTER}`)
    await flush()
    expect(visible(io.text)).toContain('Could not upload report.pdf: too big for the host')
    terminal.handleInput(`/detach${ENTER}`)
    expect(visible(io.text)).toContain('Nothing is attached.')
  })
})

describe('TerminalSession refused messages', () => {
  const refused = (...messages: { id: string; content: unknown[] }[]) => ({
    'next-turn': [], 'next-step': [], 'refused': messages.map(message => ({ ...message, source: { kind: 'user' } })),
  })
  const image = { type: 'image', attachment: { attachmentId: 'sha256:a', mediaType: 'image/png', bytes: 3, width: 1, height: 1 } }

  it('puts a refused message back in the composer and sends it only on Enter', async () => {
    const { terminal, session } = open()
    session.project('inbox', refused({ id: 'm1', content: [text('fix the build')] }))
    // The same value again, as after an unrelated queue change, adds nothing.
    session.project('inbox', refused({ id: 'm1', content: [text('fix the build')] }))
    await flush()
    expect(session.prompt).not.toHaveBeenCalled()
    terminal.handleInput(ENTER)
    await flush()
    expect(session.prompt.mock.calls).toEqual([[[{ type: 'text', text: 'fix the build' }], 'queue']])
  })

  it('keeps text already being written first and leaves the cursor there', async () => {
    const { terminal, session } = open()
    terminal.handleInput('and run')
    session.project('inbox', refused({ id: 'm1', content: [text('fix the build')] }, { id: 'm2', content: [text('then push')] }))
    await flush()
    terminal.handleInput(` lint${ENTER}`)
    await flush()
    expect(session.prompt.mock.calls[0]![0]).toEqual([{ type: 'text', text: 'and run lint\n\nfix the build\n\nthen push' }])
  })

  it('leaves a message to the client that sent it and returns the next one', async () => {
    const { terminal, session } = open()
    session.claimRefused.mockResolvedValueOnce(false)
    session.project('inbox', refused())
    session.project('inbox', refused({ id: 'm1', content: [image, text('from another client')] }, { id: 'm2', content: [text('fix the build')] }))
    await flush()
    expect(session.claimRefused.mock.calls.map(([message, found]) => [message.id, found])).toEqual([['m1', false], ['m2', false]])
    expect(session.readAttachment).not.toHaveBeenCalled()
    terminal.handleInput(ENTER)
    await flush()
    expect(session.prompt.mock.calls).toEqual([[[{ type: 'text', text: 'fix the build' }], 'queue']])
  })

  it('claims a message it finds on opening, and drops it when the session closes before the answer', async () => {
    const { terminal, session } = open()
    const answer = Promise.withResolvers<boolean>()
    session.claimRefused.mockReturnValueOnce(answer.promise)
    session.project('inbox', refused({ id: 'm1', content: [image, text('fix the build')] }))
    expect(session.claimRefused).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'm1', source: { kind: 'user' } }), true)
    terminal.dispose()
    answer.resolve(true)
    await flush()
    expect(session.readAttachment).not.toHaveBeenCalled()
  })

  it('waits for a command line to be sent before it uses the composer', async () => {
    const { terminal, io, session } = open()
    terminal.handleInput('/detach')
    session.project('inbox', refused({ id: 'm1', content: [text('fix the build')] }))
    await flush()
    terminal.handleInput(ENTER)
    await flush()
    expect(visible(io.text)).toContain('Nothing is attached.')
    terminal.handleInput(ENTER)
    await flush()
    expect(session.prompt.mock.calls[0]![0]).toEqual([{ type: 'text', text: 'fix the build' }])
  })

  it('brings back images and files with the message', async () => {
    const { terminal, io, session, deps } = open()
    session.project('inbox', refused({ id: 'm1', content: [
      image, { type: 'file', attachment: { attachmentId: 'sha256:b', name: 'plan.pdf', bytes: 3 } }, text('review'),
    ] }))
    await flush()
    expect(deps.services.fileUpload.restage).toHaveBeenCalledWith('session-3f9a0c1e-0000', 'm1')
    expect(visible(io.text)).toContain('Attached plan.pdf. It goes with your next message (2 waiting).')
    terminal.handleInput(ENTER)
    await flush()
    expect(session.prompt.mock.calls[0]![0]).toEqual([
      { type: 'text', text: 'review' },
      { type: 'image', mediaType: 'image/png', data: 'QUJD' },
      { type: 'file', receiptId: 'receipt-2' },
    ])
  })

  it('returns the text and says so when the attachments cannot be brought back', async () => {
    const lost = { ok: false as const, error: { code: 'x', message: 'gone' } }
    const { terminal, io, session, deps } = open()
    session.readAttachment.mockResolvedValueOnce(lost)
    session.project('inbox', refused({ id: 'm1', content: [image, text('look')] }))
    await flush()
    expect(visible(io.text)).toContain('Could not bring back the attachments of your message: gone')
    deps.services.fileUpload.restage.mockResolvedValueOnce(lost)
    session.project('inbox', refused({ id: 'm2', content: [{ type: 'file' }] }))
    await flush()
    deps.services.fileUpload.restage.mockRejectedValueOnce(new Error('offline'))
    session.project('inbox', refused({ id: 'm3', content: [{ type: 'file' }] }))
    await flush()
    expect(visible(io.text)).toContain('Could not bring back the attachments of your message: offline')
    terminal.handleInput(ENTER)
    await flush()
    expect(session.prompt.mock.calls[0]![0]).toEqual([{ type: 'text', text: 'look' }])
  })

  it('names a returned image and adds nothing after the session closes', async () => {
    const { terminal, io, session } = open()
    const answer = Promise.withResolvers<Awaited<ReturnType<typeof session.readAttachment>>>()
    session.readAttachment.mockReturnValueOnce(answer.promise)
    session.project('inbox', refused({ id: 'm1', content: [image] }))
    // Another change while the image loads neither loads it again nor returns the message early.
    session.project('inbox', refused({ id: 'm1', content: [image] }))
    await flush()
    expect(session.readAttachment).toHaveBeenCalledOnce()
    terminal.dispose()
    answer.resolve({ ok: true, value: {
      attachment: { mediaType: 'image/png', bytes: 3, width: 1, height: 1, name: 'shot.png' }, data: Uint8Array.from([65]),
    } })
    await flush()
    expect(visible(io.text)).not.toContain('shot.png')

    const next = open()
    next.session.readAttachment.mockResolvedValueOnce({ ok: true, value: {
      attachment: { mediaType: 'image/png', bytes: 3, width: 1, height: 1, name: 'shot.png' }, data: Uint8Array.from([65]),
    } })
    next.session.project('inbox', refused({ id: 'm1', content: [image] }))
    await flush()
    expect(visible(next.io.text)).toContain('Attached shot.png. It goes with your next message (1 waiting).')
  })

  it('skips refused entries that are not messages', () => {
    const m2 = { id: 'm2', source: { kind: 'user', rpcId: 'request-1' }, content: [null, { type: 'text' }] }
    expect(refusedMessages({ refused: [null, { id: 1, content: [] }, { id: 'm1' }, { id: 'm3', content: [] }, m2] }))
      .toEqual([{ id: 'm2', entry: m2, text: '', images: [], files: false }])
    expect(refusedMessages(undefined)).toEqual([])
  })
})

describe('TerminalSession unknown commands', () => {
  const unmatched = { ok: true as const, value: { matched: false } }

  it('sends a name that matches a skill as a message', async () => {
    const deps = fakeDeps()
    vi.mocked(deps.client.skills.list).mockImplementation(() => ok({ skills: [{ name: 'review', description: 'Review' }] }))
    const { terminal, session } = open({ deps })
    session.command.mockResolvedValueOnce(unmatched)
    terminal.handleInput(`/review src/${ENTER}`)
    await flush()
    expect(session.prompt).toHaveBeenCalledWith([{ type: 'text', text: '/review src/' }], 'queue')
  })

  it('says so for a name that is no command and no skill, and when skills cannot be listed', async () => {
    const deps = fakeDeps()
    vi.mocked(deps.client.skills.list).mockImplementation(() => ok({ skills: [{ name: 'review', description: 'Review' }] }))
    const { terminal, io, session } = open({ deps })
    session.command.mockResolvedValue(unmatched)
    terminal.handleInput(`/nope${ENTER}`)
    await flush()
    expect(visible(io.text)).toContain('There is no /nope command. Type /help for the commands.')
    vi.mocked(deps.client.skills.list).mockImplementation(() => Promise.reject(new Error('offline')))
    terminal.handleInput(`/review${ENTER}`)
    await flush()
    expect(visible(io.text)).toContain('There is no /review command.')
    expect(session.prompt).not.toHaveBeenCalled()
  })
})
