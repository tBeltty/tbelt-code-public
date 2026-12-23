/**
 * Real Loader composition proving risk-tiered `ask` gating: an
 * `irreversible`-tier decision (the default; also the always-on
 * destructive-command classifier) asks on every call, even a second
 * identical call that the user allowed once in the same session — the mandatory negative
 * control, since "the second identical call skips the prompt" is exactly
 * the anti-pattern this task exists to prevent. A `reversible`-tier decision
 * asks once, then auto-approves a later identical call in the same session
 * without re-prompting — the positive case proving the feature isn't pure
 * friction. Boot/call helpers mirror `tests/permission-engine.spec.ts`.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'
import { createLiveSession, MemorySessionDataService, provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'
import SessionStore from '@deepseek-ai/dsh-session-store'
import * as sessionProjectionPlugin from '@deepseek-ai/dsh-session-projection'
import { SessionId, type SessionEvent } from '@deepseek-ai/dsh-session'
import * as systemPromptPlugin from '@deepseek-ai/dsh-system-prompt'
import * as nativeToolRegistryPlugin from '@deepseek-ai/dsh-tool-registry-native'
import * as toolsPlugin from '@deepseek-ai/dsh-tools'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { askWithLater } from '@deepseek-ai/dsh-tools/pipeline'
import { defineContentToolFixture, executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as approvalPlugin from '@deepseek-ai/dsh-user-approval'
import * as permissionRulesPlugin from '@deepseek-ai/dsh-permission-rules'
import type { PermissionRule } from '@deepseek-ai/dsh-permission-rules'

let context: Context | undefined
let root: string | undefined
/** How often the fixture tool of each booted composition ran. */
const runCounts = new WeakMap<Context, { value: number }>()

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

/** Boot a real Loader composition: session, tools, approval, and the permission engine over a given rule table. */
async function boot(rules: PermissionRule[], approval = true): Promise<Context> {
  root = await mkdtemp(join(tmpdir(), 'dsh-risk-tiering-'))
  const configPath = join(root, 'cordis.yml')
  await writeFile(configPath, [
    "- name: '@deepseek-ai/dsh-session-store'",
    "- name: '@deepseek-ai/dsh-session-projection'",
    "- name: '@deepseek-ai/dsh-system-prompt'",
    "- name: '@deepseek-ai/dsh-tools'",
    "- name: '@deepseek-ai/dsh-tool-registry-native'",
    ...approval ? ["- name: '@deepseek-ai/dsh-user-approval'"] : [],
    "- name: '@deepseek-ai/dsh-permission-rules'",
    '  config:',
    `    rules: ${JSON.stringify(rules)}`,
    '',
  ].join('\n'))
  const ctx = context = new Context()
  ctx.baseUrl = pathToFileURL(root).href + '/'
  provideWorkingDirectoryFixture(ctx)
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@deepseek-ai/dsh-session-store', SessionStore],
    ['@deepseek-ai/dsh-session-projection', sessionProjectionPlugin],
    ['@deepseek-ai/dsh-system-prompt', systemPromptPlugin],
    ['@deepseek-ai/dsh-tools', toolsPlugin],
    ['@deepseek-ai/dsh-tool-registry-native', nativeToolRegistryPlugin],
    ['@deepseek-ai/dsh-user-approval', approvalPlugin],
    ['@deepseek-ai/dsh-permission-rules', permissionRulesPlugin],
  ])
  const internal: Pick<NonNullable<typeof ctx.loader.internal>, 'version' | 'import'> = {
    version: 'v2',
    async import(specifier: string) {
      if (!modules.has(specifier)) throw new Error('Unexpected Loader import: ' + specifier)
      return modules.get(specifier)
    },
  }
  ctx.loader.internal = internal as NonNullable<typeof ctx.loader.internal>
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()

  const runCount = { value: 0 }
  ctx.tools.register(defineContentToolFixture({
    name: 'bash',
    description: 'run a command',
    parameters: { command: { type: 'string' } },
    async execute({ command }: { command: string }) {
      runCount.value += 1
      return [{ type: 'text', text: `ran: ${command}` }]
    },
  }))
  runCounts.set(ctx, runCount)
  return ctx
}

/** A fake Agent whose real Session (owned by the booted composition) starts inside an open turn. */
async function agentWithOpenTurn(ctx: Context, id: string, cwd = '/project'): Promise<Agent> {
  const session = await createLiveSession(ctx, { id: SessionId(id), meta: { cwd } })
  session.append('turn/start', { turn: 1 })
  return { id: session.id, session, ctx, inject: (_message: UserMessage) => {} } as Agent
}

let callCounter = 0
function call(ctx: Context, args: unknown, agent?: Agent) {
  return executeToolFixture(ctx, {
    signal: new AbortController().signal,
    callId: ToolCallId(`call-${++callCounter}`),
    name: 'bash',
    arguments: args,
    ...agent ? { agent } : {},
  })
}

function runCount(ctx: Context): number {
  return runCounts.get(ctx)!.value
}

function permissionDecisions(agent: Agent): SessionEvent[] {
  return agent.session.snapshotEvents().filter(e => e.type === 'permission/decision')
}

const IRREVERSIBLE_ASK_RULE: PermissionRule = {
  priority: 0,
  match: { tool: 'bash', commandPattern: 'git push --force*' },
  outcome: 'ask',
  risk: 'irreversible',
  description: 'force push requires approval every time',
}

const REVERSIBLE_ASK_RULE: PermissionRule = {
  priority: 0,
  match: { tool: 'bash', commandPattern: 'npm test*' },
  outcome: 'ask',
  risk: 'reversible',
  description: 'running the test suite is safe to remember for this session',
}

/** Counts each `ctx.on('approval/request', ...)` dispatch — one composed answerer that always grants. */
function countingAnswerer(ctx: Context): { calls: number } {
  const counter = { calls: 0 }
  ctx.on('approval/request', () => {
    counter.calls += 1
    return Promise.resolve<ApprovalOutcome>('allowed-once')
  })
  return counter
}

describe('risk-tiered ask gating — real composition', () => {
  it('NEGATIVE CONTROL: an irreversible-tier ask asks again on a second identical call in the same session', async () => {
    const ctx = await boot([IRREVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'irreversible-session')

    const first = await call(ctx, { command: 'git push --force origin main' }, agent)
    const second = await call(ctx, { command: 'git push --force origin main' }, agent)

    expect(first.isError).toBe(false)
    expect(second.isError).toBe(false)
    expect(runCount(ctx)).toBe(2)
    // The actual negative control: the second identical call must NOT skip
    // the prompt. If it did, the answerer would only have been invoked once.
    expect(answerer.calls).toBe(2)
    expect(permissionDecisions(agent)).toHaveLength(2)
  })

  it('NEGATIVE CONTROL (default risk): an ask rule with no risk field asks again on a second identical call', async () => {
    const { risk: _risk, ...ruleWithoutRisk } = IRREVERSIBLE_ASK_RULE
    const defaultRiskRule: PermissionRule = ruleWithoutRisk
    const ctx = await boot([defaultRiskRule])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'default-risk-session')

    await call(ctx, { command: 'git push --force origin main' }, agent)
    await call(ctx, { command: 'git push --force origin main' }, agent)

    expect(answerer.calls).toBe(2)
  })

  it('NEGATIVE CONTROL: the always-on destructive-command classifier asks again on a second identical call, with no rule involved', async () => {
    const ctx = await boot([])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'destructive-session')

    const first = await call(ctx, { command: 'rm -rf /' }, agent)
    const second = await call(ctx, { command: 'rm -rf /' }, agent)

    expect(first.isError).toBe(false)
    expect(second.isError).toBe(false)
    expect(answerer.calls).toBe(2)
  })

  it('POSITIVE CASE: a reversible-tier ask is not re-prompted on a second identical call in the same session', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'reversible-session')

    const first = await call(ctx, { command: 'npm test --watch=false' }, agent)
    const second = await call(ctx, { command: 'npm test --watch=false' }, agent)

    expect(first.isError).toBe(false)
    expect(second.isError).toBe(false)
    expect(runCount(ctx)).toBe(2)
    expect(answerer.calls).toBe(1)
    const decisions = permissionDecisions(agent)
    expect(decisions).toHaveLength(2)
    expect(decisions[0]?.data).toMatchObject({ outcome: 'ask' })
    expect(decisions[1]?.data).toMatchObject({ outcome: 'allow' })
  })

  it('a reversible-tier grant covers only its own call, and each granted call of a session is remembered', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'reversible-two-calls-session')
    for (const command of ['npm test a', 'npm test b', 'npm test a', 'npm test b']) await call(ctx, { command }, agent)
    expect(runCount(ctx)).toBe(4)
    expect(answerer.calls).toBe(2)
  })

  it('a reversible-tier grant does not answer the question of a rule that replaced the first one', async () => {
    const ctx = await boot([])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'reversible-edited-rule-session')
    for (const description of ['first question', 'first question', 'second question']) {
      const remove = ctx.permissionRules.contribute([{ ...REVERSIBLE_ASK_RULE, description }])
      await call(ctx, { command: 'npm test a' }, agent)
      remove()
    }
    expect(answerer.calls).toBe(2)
  })

  it('a session permission answers only the questions that it showed', async () => {
    for (const risk of ['reversible', 'irreversible'] as const) {
      const ctx = await boot([{ priority: 0, match: { tool: 'bash', commandPattern: 'git *' }, outcome: 'ask', risk }])
      const asked: string[] = []
      const granted = new Set<string | undefined>()
      ctx.on('approval/request', (request) => {
        if (request.sessionGrant === undefined || !granted.has(request.sessionGrant)) asked.push(request.reason ?? '')
        granted.add(request.sessionGrant)
        return Promise.resolve<ApprovalOutcome>('allowed-once')
      })
      const agent = await agentWithOpenTurn(ctx, `remembered-${risk}-session`)
      const commands = ['rm -rf a', 'git push; rm -rf a', 'git fetch; rm -rf a', 'rm -rf a; ls']
      for (const command of commands) expect((await call(ctx, { command }, agent)).isError).toBe(false)
      const deletes = 'rm -rf (recursive + force removal) targeting a'
      const both = `permission-rules: rule[priority=0] asks "bash" for "git *"; ${deletes}`
      // Each line is another command, so the approval of the first one answers none of the questions after it.
      expect(asked).toEqual([deletes, both, both, deletes])
      await ctx.fiber.dispose()
      if (root !== undefined) await rm(root, { recursive: true, force: true })
    }
  })

  it('a session permission of a rule covers the same command in the same directory', async () => {
    for (const risk of ['reversible', 'irreversible'] as const) {
      const ctx = await boot([{ ...IRREVERSIBLE_ASK_RULE, match: { tool: 'bash', commandPattern: '*' }, risk }])
      const grants: (string | undefined)[] = []
      ctx.on('approval/request', (request) => {
        grants.push(request.sessionGrant)
        return Promise.resolve<ApprovalOutcome>('rejected')
      })
      const agent = await agentWithOpenTurn(ctx, `grant-${risk}`)
      const elsewhere = await agentWithOpenTurn(ctx, `grant-elsewhere-${risk}`, '/other')
      await call(ctx, { command: 'make' }, agent)
      await call(ctx, { command: 'make' }, agent)
      await call(ctx, { command: 'make clean' }, agent)
      await call(ctx, { command: 'make' }, elsewhere)
      expect(grants).toHaveLength(4)
      expect(grants[0]).toEqual(expect.any(String))
      expect(grants[1]).toBe(grants[0])
      expect(new Set(grants).size).toBe(3)
      await ctx.fiber.dispose()
      if (root !== undefined) await rm(root, { recursive: true, force: true })
    }
  })

  it('a session permission of the classifier covers the same command in the same directory', async () => {
    const ctx = await boot([])
    const grants: (string | undefined)[] = []
    const reasons = new Set<string | undefined>()
    ctx.on('approval/request', (request) => {
      grants.push(request.sessionGrant)
      reasons.add(request.reason)
      return Promise.resolve<ApprovalOutcome>('rejected')
    })
    const agent = await agentWithOpenTurn(ctx, 'classifier-grant')
    const elsewhere = await agentWithOpenTurn(ctx, 'classifier-grant-elsewhere', '/other')
    const pairs = [
      ['rm -rf build', 'rm -rf build; ls'], ['git push --force', 'git push --force origin a'], ['git reset --hard', 'git reset --hard HEAD~1'],
      ['chmod -R 777 /', 'chmod -R 700 /'], ['mkfs.ext4 /dev/sdb1', 'mkfs.ext4 /dev/sda1'],
    ] as const
    for (const [command, other] of pairs) {
      grants.length = 0
      reasons.clear()
      await call(ctx, { command }, agent)
      await call(ctx, { command }, agent)
      await call(ctx, { command: other }, agent)
      await call(ctx, { command }, elsewhere)
      expect(grants[0]).toEqual(expect.any(String))
      expect(grants[1]).toBe(grants[0])
      expect({ command, reasons: reasons.size, permissions: new Set(grants).size }).toEqual({ command, reasons: 1, permissions: 3 })
    }
  })

  it('a reversible-tier grant does not cover the same command in another directory', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'reversible-directory-session')
    const run = () => call(ctx, { command: 'npm test a' }, agent)
    await run()
    vi.spyOn(ctx.workingDirectory, 'ensure').mockResolvedValueOnce('/other')
    await run()
    await run()
    expect(answerer.calls).toBe(2)
  })

  it('a reversible-tier grant is not remembered when the directory is unknown', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'reversible-unknown-directory-session')
    vi.spyOn(ctx.workingDirectory, 'canonical').mockResolvedValue(undefined)
    for (const _run of [1, 2]) expect((await call(ctx, { command: 'npm test a' }, agent)).isError).toBe(false)
    expect(answerer.calls).toBe(2)
  })

  it('a denial of a later listener wins without a question, and the match is still recorded', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    ctx.on('tools/pre-execute', () => Promise.resolve<PreToolDecision>({ kind: 'deny', reason: 'blocked later' }))
    const agent = await agentWithOpenTurn(ctx, 'later-denial-session')
    for (const command of ['npm test a', 'rm -rf a']) {
      expect(await call(ctx, { command }, agent)).toMatchObject({ isError: true, error: { message: 'blocked later' } })
    }
    expect(answerer.calls).toBe(0)
    expect(runCount(ctx)).toBe(0)
    expect(permissionDecisions(agent).map(event => event.data)).toMatchObject([{ outcome: 'ask' }, { outcome: 'ask' }])
  })

  it('a question of a later listener joins the question of the rule, and its approval is not remembered', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const asked: (string | undefined)[] = []
    ctx.on('approval/request', (request) => {
      asked.push(request.reason)
      return Promise.resolve<ApprovalOutcome>('allowed-once')
    })
    let later: PreToolDecision = { kind: 'ask', reason: 'later question' }
    ctx.on('tools/pre-execute', () => Promise.resolve(later))
    const agent = await agentWithOpenTurn(ctx, 'later-question-session')
    const rule = REVERSIBLE_ASK_RULE.description
    const deletes = 'rm -rf (recursive + force removal) targeting a'

    for (const command of ['rm -rf a', 'npm test a', 'npm test a']) await call(ctx, { command }, agent)
    expect(asked).toEqual([`${deletes}; later question`, `${rule}; later question`, `${rule}; later question`])

    later = { kind: 'allow' }
    await call(ctx, { command: 'npm test a' }, agent)
    expect(asked.slice(3)).toEqual([rule])

    // The remembered grant answers the rule, and the later question stays.
    later = { kind: 'ask', reason: 'later question' }
    await call(ctx, { command: 'npm test a' }, agent)
    expect(asked.slice(4)).toEqual(['later question'])
    expect(runCount(ctx)).toBe(5)
  })

  it('an approval of the rule is remembered only when the listener in front lets the call through', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const rule = REVERSIBLE_ASK_RULE.description
    const front = 'front question'
    const asked: (string | undefined)[] = []
    let refused: string | undefined = front
    ctx.on('approval/request', (request) => {
      asked.push(request.reason)
      return Promise.resolve<ApprovalOutcome>(request.reason === refused ? 'rejected' : 'allowed-once')
    })
    let frontAsks = true
    ctx.on('tools/pre-execute', async (_exec, next) => {
      const later = await next()
      return frontAsks ? askWithLater({ kind: 'ask', reason: front }, later) : later
    }, { prepend: true })
    const agent = await agentWithOpenTurn(ctx, 'front-question-session')
    const run = async (): Promise<(string | undefined)[]> => {
      asked.length = 0
      await call(ctx, { command: 'npm test a' }, agent)
      return [...asked]
    }

    expect(await run()).toEqual([rule, front])
    expect(runCount(ctx)).toBe(0)

    // With the listener in front silent, the rule asks again.
    frontAsks = false
    refused = rule
    expect(await run()).toEqual([rule])
    expect(runCount(ctx)).toBe(0)

    // Both questions accepted: the call runs, and its grant answers the rule from then on.
    frontAsks = true
    refused = undefined
    expect(await run()).toEqual([rule, front])
    expect(await run()).toEqual([front])
    frontAsks = false
    expect(await run()).toEqual([])
    expect(runCount(ctx)).toBe(3)
  })

  it.each(['listener in front', 'guard', 'cancellation'])('an accepted call stopped by a %s asks again', async (stop) => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agent = await agentWithOpenTurn(ctx, 'stopped-call-session')
    const controller = new AbortController()
    let stopping = true
    ctx.on('tools/pre-execute', async (_exec, next) => {
      const later = await next()
      if (stopping && stop === 'cancellation') controller.abort()
      return stopping && stop === 'listener in front' ? { kind: 'deny', reason: 'stopped' } : later
    }, { prepend: true })
    ctx.tools.guard(() => stopping && stop === 'guard' ? 'stopped' : undefined)
    const first = await executeToolFixture(ctx, {
      signal: controller.signal, callId: ToolCallId(`stopped-${stop}`), name: 'bash', arguments: { command: 'npm test a' }, agent,
    })
    expect(first.isError).toBe(true)
    expect([answerer.calls, runCount(ctx)]).toEqual([1, 0])

    stopping = false
    for (const calls of [2, 2]) {
      expect((await call(ctx, { command: 'npm test a' }, agent)).isError).toBe(false)
      expect(answerer.calls).toBe(calls)
    }
  })

  it('a reversible-tier grant does not leak across sessions', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const answerer = countingAnswerer(ctx)
    const agentA = await agentWithOpenTurn(ctx, 'reversible-session-a')
    const agentB = await agentWithOpenTurn(ctx, 'reversible-session-b')

    await call(ctx, { command: 'npm test --watch=false' }, agentA)
    await call(ctx, { command: 'npm test --watch=false' }, agentB)

    expect(answerer.calls).toBe(2)
  })

  it('a reversible-tier ask still denies when the answerer rejects, and does not cache a denial', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    let rejectFirst = true
    ctx.on('approval/request', () => Promise.resolve<ApprovalOutcome>(rejectFirst ? 'rejected' : 'allowed-once'))
    const agent = await agentWithOpenTurn(ctx, 'reversible-reject-session')

    const first = await call(ctx, { command: 'npm test --watch=false' }, agent)
    rejectFirst = false
    const second = await call(ctx, { command: 'npm test --watch=false' }, agent)

    expect(first.isError).toBe(true)
    expect(second.isError).toBe(false)
    expect(runCount(ctx)).toBe(1)
  })

  it('a reversible-tier ask denies when it is cancelled, when nobody answers, and without an approval service or an agent', async () => {
    const ctx = await boot([REVERSIBLE_ASK_RULE])
    const agent = await agentWithOpenTurn(ctx, 'reversible-unanswered-session')
    const refusal = async (on: Context, caller?: Agent): Promise<string> => {
      const result = await call(on, { command: 'npm test --watch=false' }, caller)
      return result.isError ? result.error.message : 'ran'
    }
    expect(await refusal(ctx, agent)).toContain('no approval channel is available')
    ctx.on('approval/request', () => Promise.resolve<ApprovalOutcome>('cancelled'))
    expect(await refusal(ctx, agent)).toContain('was cancelled')
    expect(await refusal(ctx)).toContain('safe to remember')
    expect(runCount(ctx)).toBe(0)
    await ctx.fiber.dispose()
    if (root !== undefined) await rm(root, { recursive: true, force: true })
    const silent = await boot([REVERSIBLE_ASK_RULE], false)
    expect(await refusal(silent, await agentWithOpenTurn(silent, 'reversible-no-service-session'))).toContain('safe to remember')
  })
})
