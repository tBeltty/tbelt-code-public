/** "Allow for this session" from the question of a tool to the key that the terminal client reads. */
import { mkdir, mkdtemp, realpath, rm, symlink, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry, { type Agent } from '@deepseek-ai/dsh-agent'
import { createLiveSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import SandboxPolicyService from '@deepseek-ai/dsh-sandbox-policy'
import type { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { ShellExecutor } from '@deepseek-ai/dsh-shell'
import type { ShellExecRequest, ShellExecSpec, ShellExecution } from '@deepseek-ai/dsh-shell'
import * as ShellEnv from '@deepseek-ai/dsh-shell-env'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as ToolBash from '@deepseek-ai/dsh-tool-bash'
import * as ToolFs from '@deepseek-ai/dsh-tool-fs'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import ApprovalService, { type ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'
import WorkingDirectory from '@deepseek-ai/dsh-working-directory'
import * as PermissionRules from '@deepseek-ai/dsh-permission-rules'
import type { PermissionRule } from '@deepseek-ai/dsh-permission-rules'
import { TerminalSession } from '../../../terminal-client/runtime/src/terminal-session.ts'
import { fakeBinding, fakeDeps, fakeIo, plain } from '../../../terminal-client/runtime/tests/fakes.ts'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

const silent = { readFrom: (fromByte: number) => ({ text: '', nextOffset: fromByte, lossy: false }) }

/** A confining executor that runs nothing and answers every command with an empty success. */
class IdleExecutor extends ShellExecutor {
  override get sandboxMode() { return 'workspace-write' as const }

  resolve(request: ShellExecRequest): ShellExecSpec {
    return {
      command: request.command, workdir: request.workdir ?? process.cwd(), stdoutMaxBytes: request.stdoutMaxBytes ?? 64_000,
      timeoutMs: request.timeoutMs ?? 1000, onExpiry: request.onExpiry ?? 'kill', sandboxPolicy: request.sandboxPolicy,
    }
  }

  execute(spec: ShellExecSpec): Promise<ShellExecution> {
    const sandbox = { mode: spec.sandboxPolicy?.mode ?? 'read-only' as const, denied: false }
    const empty = { text: '', truncated: false }
    return Promise.resolve({
      status: 'completed', exitCode: 0, signal: null, done: Promise.resolve(), sandbox,
      readOutput: () => ({ delta: '', lossy: false }), observed: { stdout: silent, stderr: silent }, kill: () => false,
      result: () => Promise.resolve({
        exitCode: 0, signal: null, timedOut: false, aborted: false, timeoutMs: spec.timeoutMs, stdout: empty, stderr: empty, sandbox,
      }),
    })
  }
}

/** The shipped tools, rules and terminal client; the person allows every question for the session when it is offered. */
async function boot(rules: PermissionRule[] = []) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-session-permission-')))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  for (const name of ['one', 'two']) await mkdir(join(root, name))
  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose())
  await ctx.plugin(SessionStore)
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(LocalFileSystem, { cwd: root })
  await ctx.plugin(WorkingDirectory, { defaultDirectory: root })
  await ctx.plugin(SandboxPolicyService, { mode: 'workspace-write', workspaceRoot: root })
  await ctx.plugin(IdleExecutor)
  await ctx.plugin(ApprovalService, { policy: 'ask' })
  await ctx.plugin(ShellEnv)
  await ctx.plugin(ToolBash)
  await ctx.plugin(ToolFs)
  await ctx.plugin(PermissionRules, { rules })

  const io = fakeIo()
  const terminal = new TerminalSession({
    binding: fakeBinding().binding, io, style: plain, cwd: root, home: root, resumed: false, deps: fakeDeps(),
    onExit: () => {}, onSwitch: () => {},
  })
  terminal.start()
  let questions = 0
  ctx.on('approval/request', async (request): Promise<ApprovalOutcome> => {
    const shown = io.text.length
    const answer = terminal.requestApproval(request)
    if (io.text.length > shown) {
      questions += 1
      terminal.handleInput('s')
      // The key for the session answers nothing when the question does not offer it.
      terminal.handleInput('y')
    }
    return await answer
  })

  let calls = 0
  /** Run one call in a Session whose directory is `cwd`, and return how many questions the person saw. */
  const asked = async (name: string, args: Record<string, unknown>, cwd = 'one'): Promise<number> => {
    calls += 1
    const before = questions
    const session = await createLiveSession(ctx, { id: brandString<SessionId>(`call-${calls}`), meta: { cwd: join(root, cwd) } })
    session.append('turn/start', { turn: 1 })
    const agent = { id: session.id, session, ctx, inject: () => {} } as never as Agent
    const result = await executeToolFixture(ctx, {
      signal: new AbortController().signal, callId: brandString<ToolCallId>(`call-${calls}`), name, arguments: args, agent,
    })
    expect(result.isError, JSON.stringify(result.content)).toBe(false)
    return questions - before
  }
  return { root, asked }
}

describe('allow for this session', () => {
  it('covers a command outside the sandbox in its directory and for its justification', async () => {
    const { root, asked } = await boot()
    const install = { command: 'make install', description: 'install', sandbox_permissions: 'danger-full-access', justification: 'It writes to /usr/local.' }
    expect(await asked('bash', install)).toBe(1)
    expect(await asked('bash', install)).toBe(0)
    expect(await asked('bash', { ...install, workdir: join(root, 'one') }, 'two')).toBe(0)
    expect(await asked('bash', { ...install, command: 'make install PREFIX=/' })).toBe(1)
    expect(await asked('bash', install, 'two')).toBe(1)
    expect(await asked('bash', { ...install, justification: 'It is safe.' })).toBe(1)
  })

  it('covers the command and the file of an ask rule', async () => {
    const { root, asked } = await boot([
      { priority: 0, match: { tool: 'bash', commandPattern: 'make*' }, outcome: 'ask' }, { priority: 1, match: { tool: 'write' }, outcome: 'ask' },
    ])
    expect(await asked('bash', { command: 'make', description: 'build' })).toBe(1)
    expect(await asked('bash', { command: 'make', description: 'build again' })).toBe(0)
    expect(await asked('bash', { command: 'make clean', description: 'clean' })).toBe(1)
    expect(await asked('bash', { command: 'make', description: 'build' }, 'two')).toBe(1)

    expect(await asked('write', { file_path: 'a.txt', content: '1' })).toBe(1)
    expect(await asked('write', { file_path: join(root, 'one', 'a.txt'), content: '2' }, 'two')).toBe(0)
    expect(await asked('write', { file_path: 'b.txt', content: '1' })).toBe(1)
    expect(await asked('write', { file_path: 'a.txt', content: '1' }, 'two')).toBe(1)
  })

  it.skipIf(process.platform === 'win32')('follows a directory link to the place that it names now', async () => {
    const { root, asked } = await boot([{ priority: 0, match: { tool: '*' }, outcome: 'ask' }])
    const link = join(root, 'link')
    await symlink(join(root, 'one'), link)
    const calls = [['bash', { command: 'make', description: 'build', workdir: link }], ['write', { file_path: join(link, 'a.txt'), content: '1' }]] as const
    for (const [name, args] of calls) expect([await asked(name, args), await asked(name, args)]).toEqual([1, 0])
    await unlink(link)
    await symlink(join(root, 'two'), link)
    for (const [name, args] of calls) expect([await asked(name, args), await asked(name, args)]).toEqual([1, 0])
  })

  it.each([
    ['rm -rf build', 'rm -rf dist'], ['rm -rf "$OUT"', 'rm -rf "$OUT"; ls'], ['git push --force', 'git push --force origin a'],
    ['git reset --hard', 'git reset --hard HEAD~1'], ['mkfs.ext4 /dev/sdb1', 'mkfs.ext4 /dev/sda1'],
  ])('covers %s in its directory when only the command policy asks', async (command, other) => {
    const { asked } = await boot()
    expect(await asked('bash', { command, description: 'first' })).toBe(1)
    expect(await asked('bash', { command, description: 'again' })).toBe(0)
    expect(await asked('bash', { command, description: 'elsewhere' }, 'two')).toBe(1)
    expect(await asked('bash', { command: other, description: 'another' })).toBe(1)
  })
})
