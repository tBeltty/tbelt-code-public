/**
 * Pure matching of `commandPattern` against compound shell lines and of
 * `match.agent` against the caller's preset id.
 */

import { describe, expect, it } from 'vitest'
import { commandSegments, commandTextOf, evaluateCall, matchRule, reasonFor } from '../src/engine.ts'
import type { PermissionRule } from '@deepseek-ai/dsh-permission-rules'

const push = (outcome: PermissionRule['outcome']): PermissionRule => ({ priority: 0, match: { tool: 'bash', commandPattern: 'git push*' }, outcome })

describe('commandSegments', () => {
  it('splits chains, pipes, and lists into one text per command', () => {
    expect(commandSegments('git status && git push origin main | cat; ls -la')).toEqual(['git status', 'git push origin main', 'cat', 'ls -la'])
  })

  it('returns undefined for invalid shell syntax and for an empty line', () => {
    expect(commandSegments('echo "unterminated')).toBeUndefined()
    expect(commandSegments('')).toBeUndefined()
  })
})

describe('commandPattern over compound command lines', () => {
  it('a deny or ask rule fires when any one command of the line matches', () => {
    for (const outcome of ['deny', 'ask'] as const) {
      expect(matchRule([push(outcome)], 'bash', 'git status && git push origin main')).toBeDefined()
      expect(matchRule([push(outcome)], 'bash', 'git status && git log')).toBeUndefined()
    }
  })

  it('a deny rule still fires on a line that does not parse when the whole text matches', () => {
    expect(matchRule([push('deny')], 'bash', 'git push "origin')).toBeDefined()
    expect(matchRule([push('deny')], 'bash', 'ls "origin')).toBeUndefined()
  })

  it('an allow rule fires only when every command of the line matches', () => {
    const allow: PermissionRule = { priority: 0, match: { tool: 'bash', commandPattern: 'git status*' }, outcome: 'allow' }
    expect(matchRule([allow], 'bash', 'git status')).toBeDefined()
    expect(matchRule([allow], 'bash', 'git status --short')).toBeDefined()
    expect(matchRule([allow], 'bash', 'git status && rm -rf build')).toBeUndefined()
    expect(matchRule([allow], 'bash', 'git status "unterminated')).toBeUndefined()
  })

  it('an unmatched allow no longer overrides the destructive-command classifier on a chained line', () => {
    const allow: PermissionRule = { priority: 0, match: { tool: 'bash', commandPattern: 'ls*' }, outcome: 'allow' }
    expect(evaluateCall([allow], 'bash', { command: 'ls && rm -rf /' }).outcome).toBe('ask')
  })
})

describe('commandPattern over PowerShell lines', () => {
  const rule = (outcome: PermissionRule['outcome'], commandPattern: string): PermissionRule =>
    ({ priority: 0, match: { tool: 'pwsh', commandPattern }, outcome })

  it('a deny or ask rule matches aliases, any letter case, nested commands and lines that cannot be read', () => {
    for (const command of ['Remove-Item x', 'ls; ri x', 'ls | % { REMOVE-ITEM x }', 'if (1) { remove-item x }', '[x]::y(); Remove-Item x', '[x]::y(1); REMOVE-ITEM x']) {
      expect(matchRule([rule('deny', 'Remove-Item *')], 'pwsh', command)).toBeDefined()
    }
    expect(matchRule([rule('ask', 'Remove-Item *')], 'pwsh', 'ls x')).toBeUndefined()
  })

  it('an allow rule needs a readable line in which every command matches with its case kept', () => {
    const allow = rule('allow', 'git branch -d*')
    expect(matchRule([allow], 'pwsh', 'git branch -d x')).toBeDefined()
    expect(matchRule([allow], 'pwsh', 'git branch -D x')).toBeUndefined()
    expect(matchRule([allow], 'pwsh', 'git branch -d x; ls')).toBeUndefined()
    expect(matchRule([allow], 'pwsh', 'git branch -d x; [x]::y()')).toBeUndefined()
  })

  it('reads the line as POSIX text too, which is enough for a deny or ask rule and required by an allow rule', () => {
    expect(matchRule([rule('deny', 'cp a,b*')], 'pwsh', 'ls; cp a,b c')).toBeDefined()
    expect(matchRule([rule('allow', 'docker *')], 'pwsh', 'docker run (docker ps)')).toBeUndefined()
  })

  it('keeps a deny that the POSIX reading finds, before an ask that only the PowerShell reading finds', () => {
    const rules = [rule('ask', 'GIT push*'), { ...rule('deny', 'git push*'), priority: 1 }]
    expect(matchRule(rules, 'pwsh', 'git push')?.outcome).toBe('deny')
    expect(matchRule(rules, 'pwsh', 'Git push')?.outcome).toBe('ask')
  })

  it('classifies an unmatched call in the language of its tool', () => {
    expect(evaluateCall([], 'pwsh', { command: 'ls; ri x' }).outcome).toBe('ask')
    expect(evaluateCall([], 'pwsh', { command: 'ls x | select -First 5' }).outcome).toBe('allow')
  })
})

describe('calls without a command and the reason of a decision', () => {
  it('matches a rule by its tool alone, and allows another tool that no rule names', () => {
    const mcp: PermissionRule = { priority: 0, match: { tool: 'mcp_*' }, outcome: 'ask' }
    expect(evaluateCall([mcp], 'mcp_mail', {}).outcome).toBe('ask')
    expect(evaluateCall([mcp], 'read', { path: 'a' })).toEqual({ outcome: 'allow', matched: { kind: 'none' } })
  })

  it('reads a command only from a shell tool call that carries one', () => {
    expect(commandTextOf('bash', { command: 'ls' })).toBe('ls')
    expect([commandTextOf('read', { command: 'ls' }), commandTextOf('bash', null), commandTextOf('bash', 'ls'), commandTextOf('bash', { command: 1 })])
      .toEqual([undefined, undefined, undefined, undefined])
    expect(matchRule([{ ...push('deny'), match: { tool: '*', commandPattern: 'git push*' } }], 'read', undefined)).toBeUndefined()
  })

  it('names the rule when it has no description, and says when nothing matched', () => {
    expect(reasonFor(evaluateCall([push('ask')], 'bash', { command: 'git push' }), 'bash')).toBe('permission-rules: rule[priority=0] asks "bash"')
    expect(reasonFor(evaluateCall([], 'bash', { command: 'ls' }), 'bash')).toBe('permission-rules: "bash" allowed')
  })
})

describe('match.agent', () => {
  const reviewer: PermissionRule = { priority: 0, match: { tool: 'bash', agent: 'review*', commandPattern: 'git push*' }, outcome: 'deny' }

  it('matches only a caller whose preset id matches the pattern', () => {
    expect(matchRule([reviewer], 'bash', 'git push', 'reviewer')).toBeDefined()
    expect(matchRule([reviewer], 'bash', 'git push', 'coder')).toBeUndefined()
  })

  it('never matches a caller with no preset', () => {
    expect(matchRule([reviewer], 'bash', 'git push')).toBeUndefined()
  })

  it('a rule without match.agent applies to every caller', () => {
    expect(matchRule([push('ask')], 'bash', 'git push', 'coder')).toBeDefined()
  })
})
