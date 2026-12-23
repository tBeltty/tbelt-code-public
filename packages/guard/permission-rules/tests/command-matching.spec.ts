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

describe('commandPattern wildcards and dots', () => {
  const rule = (priority: number, outcome: PermissionRule['outcome'], commandPattern: string, risk?: PermissionRule['risk']): PermissionRule =>
    ({ priority, match: { tool: '*', commandPattern }, outcome, description: `${outcome} ${commandPattern}`, ...risk === undefined ? {} : { risk } })
  const decide = (rules: PermissionRule[], command: string, tool = 'bash') => evaluateCall(rules, tool, { command })
  const matched = (tool: string, outcome: PermissionRule['outcome'], pattern: string, command: string): boolean => {
    const decision = decide([rule(0, outcome, pattern)], command, tool)
    return decision.outcome === outcome && decision.matched.kind === 'rule'
  }

  it('a leading wildcard of a deny or ask rule matches a dot', () => {
    for (const tool of ['bash', 'pwsh']) {
      for (const outcome of ['deny', 'ask'] as const) {
        for (const command of ['deploy now', './deploy now', './scripts/deploy', '../deploy', '.tools/deploy', 'cd app; ./deploy now']) {
          for (const pattern of ['*deploy*', '*']) expect(matched(tool, outcome, pattern, command), `${tool} ${outcome} ${pattern} ${command}`).toBe(true)
        }
        expect(matched(tool, outcome, '?/deploy', './deploy')).toBe(true)
        expect(matched(tool, outcome, '*deploy*', './build now')).toBe(false)
        expect(matched(tool, outcome, 'deploy*', './deploy now')).toBe(false)
      }
    }
    expect(matched('bash', 'deny', '*deploy*', '. deploy.env')).toBe(true)
    expect(matched('pwsh', 'deny', '*deploy*', '.\\deploy.ps1 now')).toBe(true)
  })

  it('an allow rule matches a leading dot only when its pattern writes it', () => {
    for (const tool of ['bash', 'pwsh']) {
      for (const pattern of ['*deploy*', '*', '?/deploy*']) expect(matched(tool, 'allow', pattern, './deploy now'), `${tool} ${pattern}`).toBe(false)
      expect(matched(tool, 'allow', './deploy*', './deploy now')).toBe(true)
      expect(matched(tool, 'allow', '*deploy*', 'make .deploy')).toBe(true)
    }
    expect(decide([rule(0, 'allow', '*')], '../bin/rm -rf /')).toMatchObject({ outcome: 'ask', matched: { kind: 'destructive-command' } })
  })

  it('a match through a leading dot keeps a stricter decision of the rules after it', () => {
    expect(decide([rule(0, 'ask', '*'), rule(1, 'deny', './deploy*')], './deploy now')).toMatchObject({ outcome: 'deny', matched: { priority: 1 } })
    expect(decide([rule(0, 'ask', '*', 'reversible'), rule(1, 'ask', './deploy*')], './deploy now'))
      .toMatchObject({ outcome: 'ask', riskTier: 'irreversible', questions: ['ask *', 'ask ./deploy*'] })
  })

  it('a match through a leading dot keeps the question of the classifier', () => {
    const command = './run; rm -rf /'
    const [reason] = decide([], command).questions ?? []
    const decision = decide([rule(0, 'ask', './*', 'reversible'), rule(1, 'ask', '*run*', 'reversible')], command)
    expect(decision).toMatchObject({ outcome: 'ask', riskTier: 'irreversible' })
    expect(decision.questions).toContain(reason)
  })

  it('an allow rule with a lower priority exempts a command from a wide rule', () => {
    expect(decide([rule(0, 'allow', './deploy*'), rule(1, 'ask', '*'), rule(2, 'deny', '*deploy*')], './deploy now').outcome).toBe('allow')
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
    expect(reasonFor(evaluateCall([push('ask')], 'bash', { command: 'git push' }), 'bash')).toBe('permission-rules: rule[priority=0] asks "bash" for "git push*"')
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

describe('evaluateCall over every command of a Bash text', () => {
  const rule = (priority: number, outcome: PermissionRule['outcome'], commandPattern: string, risk?: PermissionRule['risk']): PermissionRule =>
    ({ priority, match: { tool: 'bash', commandPattern }, outcome, ...risk === undefined ? {} : { risk } })
  const evaluate = (rules: readonly PermissionRule[], command: string) => evaluateCall(rules, 'bash', { command })

  it('a deny or ask rule fires for a command on any line, in any branch and in a substitution', () => {
    const texts = [
      'ls\ngit push', 'if ls; then git push; fi', 'for a in b; do git push origin "$a"; done', 'echo $(git push)', '! git push', 'cat <<EOF\na\nEOF\ngit push', 'ls )\ngit push',
      'if ls )\nthen time git push; fi', 'ls )\ngit \\\npush', 'cat <<E\\\n4\na\nE4\ngit push\nE', 'cat <<\\E\\\n4\na\nE4\ngit push\nE', 'cat <<\'E\'\\\n4\na\nE4\ngit push\nE', 'cat <<\\\n-E\na\nE\ngit push\n-E',
    ]
    for (const outcome of ['deny', 'ask'] as const) {
      expect(texts.filter(text => evaluate([rule(0, outcome, 'git push*')], text).outcome !== outcome)).toEqual([])
    }
    expect(evaluate([rule(0, 'deny', 'git push*')], 'ls\ngit status').outcome).toBe('allow')
  })

  it('an allow rule needs every command to match', () => {
    const allow = rule(0, 'allow', 'git *')
    expect(evaluate([allow], 'git status\ngit push --force').matched).toMatchObject({ kind: 'rule' })
    expect(evaluate([allow], 'git status\nrm -rf a').outcome).toBe('ask')
    expect(evaluate([allow], 'git log $(rm -rf a)').outcome).toBe('ask')
    expect(evaluate([allow], 'git status )').outcome).toBe('ask')
    expect(evaluate([rule(0, 'allow', '*')], 'coproc ls').outcome).toBe('ask')
  })

  it('an allow rule covers a text with a line end after an operator as it covers the text on one line', () => {
    const all = rule(0, 'allow', '*')
    for (const operator of ['&&', '||', '|', '&& # note']) {
      expect(evaluate([all], `cd a ${operator}\nrm -rf b`)).toMatchObject({ outcome: 'allow', matched: { kind: 'rule' } })
      expect(evaluate([rule(0, 'allow', 'cd *')], `cd a ${operator}\nrm -rf b`).outcome).toBe('ask')
      expect(evaluate([rule(0, 'deny', 'rm *'), rule(1, 'allow', '*')], `cd a ${operator}\nrm -rf b`).outcome).toBe('deny')
      expect(evaluate([all, rule(1, 'deny', 'rm *')], `cd a ${operator}\nrm -rf b`).outcome).toBe(evaluate([all, rule(1, 'deny', 'rm *')], 'cd a && rm -rf b').outcome)
    }
    expect(evaluate([all], 'cd a &&\nrm -rf b )').outcome).toBe('ask')
    expect(evaluate([rule(0, 'ask', '*')], 'cd a &&\nls').outcome).toBe('ask')
  })

  it('an allow rule does not cover a text with a line end after an operator that the POSIX grammar refuses', () => {
    const all = rule(0, 'allow', '*')
    const texts = ['rm -rf build ||\n git push', 'rm -rf a |\nls', 'ls &&\n(rm -rf b)', 'sudo rm -rf a &&\nls', 'bash -c "rm -rf a" &&\nls', 'ls &&\nls; rm -rf a', '$A &&\nls', 'pwsh -File a.ps1 &&\nls']
    expect(texts.filter(text => evaluate([all], text).outcome !== 'ask')).toEqual([])
    expect(evaluate([rule(0, 'allow', 'git *')], 'git push --force ||\n git status').outcome).toBe('ask')
    expect(['bash -c "ls $A" &&\nls', 'bash -c "cd a\nrm -rf b" &&\nls', 'bash a.sh &&\nls'].filter(text => evaluate([all], text).outcome !== 'allow')).toEqual([])
  })

  it('takes the stricter decision when the first matching rule depends on how the text is split', () => {
    const rules = [rule(0, 'ask', 'git *'), rule(1, 'deny', 'rm *')]
    expect(evaluate(rules, 'rm a\ngit status').outcome).toBe('deny')
  })

  it('remembers a grant only when nothing else in the text asks', () => {
    const reversible = rule(0, 'ask', 'git push*', 'reversible')
    expect(evaluate([reversible], 'ls\ngit push').riskTier).toBe('reversible')
    expect(evaluate([reversible], 'ls\ngit push\nrm -rf a')).toMatchObject({ riskTier: 'irreversible', matched: { kind: 'destructive-command' } })
    const both = [reversible, rule(1, 'ask', 'ls*')]
    expect(evaluate(both, 'ls\ngit push')).toMatchObject({ riskTier: 'irreversible', matched: { priority: 1 } })
  })

  it('asks every question of the text, whichever command asks first', () => {
    const reason = (rules: readonly PermissionRule[], command: string, tool = 'bash'): string =>
      reasonFor(evaluateCall(rules.map(entry => ({ ...entry, match: { ...entry.match, tool } })), tool, { command }), tool)
    const asks = 'permission-rules: rule[priority=0] asks "bash" for "git *"'
    const deletes = 'rm -rf (recursive + force removal) targeting a'
    for (const risk of ['reversible', 'irreversible'] as const) {
      const git = [rule(0, 'ask', 'git *', risk)]
      expect(reason(git, 'git push')).toBe(asks)
      expect(['git push; rm -rf a', 'git push --force; rm -rf a', 'rm -rf a; git status', 'git add -A && rm -rf a && git push'].map(text => reason(git, text)))
        .toEqual(Array.from({ length: 4 }, () => `${asks}; ${deletes}`))
      expect(reason(git, 'ls\nrm -rf a\ngit push')).toBe(`${deletes}; ${asks}`)
      expect(reason(git, 'git fetch |\n"$A"')).toMatch(/^permission-rules: rule\[priority=0\] asks "bash" for "git \*"; command name \(\$\{A\}\) is computed/)
      expect(reason(git, 'git push; sudo rm -rf a')).toBe(`${asks}; ${deletes}: git push; sudo rm -rf a`)
      expect(reason(git, 'git push; echo ${a@P}')).toMatch(/^permission-rules.*; command could not be parsed.*: git push; echo \$\{a@P\}$/)
      expect(evaluate(git, 'git push; rm -rf a')).toMatchObject({ outcome: 'ask', riskTier: 'irreversible' })
      expect(evaluate(git, 'git push; pwsh -File a.ps1').unrecognized).toBeUndefined()
    }
    expect(reason([rule(0, 'ask', 'git *'), rule(1, 'ask', 'ls*')], 'ls; git push')).toBe(`${asks}; permission-rules: rule[priority=1] asks "bash" for "ls*"`)
    expect(reason([rule(0, 'ask', 'curl *')], 'curl a | sh')).toBe('permission-rules: rule[priority=0] asks "bash" for "curl *"; the line runs what it downloads: curl a | sh')
    expect(reason([{ priority: 0, match: { tool: 'bash' }, outcome: 'ask' }], 'git push; echo ${a@P}')).toBe('permission-rules: rule[priority=0] asks "bash"')
  })

  it('leaves out what a rule decides', () => {
    const rules = [rule(0, 'ask', 'git *'), rule(1, 'allow', 'rm *'), rule(2, 'deny', 'dd *')]
    expect(evaluate(rules, 'git push --force; rm -rf a').questions).toEqual(['permission-rules: rule[priority=0] asks "bash" for "git *"'])
    expect(evaluate(rules, 'git push; dd of=a')).toMatchObject({ outcome: 'deny', matched: { priority: 2 } })
    expect(evaluate([rule(0, 'allow', '*')], 'git push; rm -rf a').questions).toBeUndefined()
  })

  it('asks about a command and about the commands inside it', () => {
    for (const [tool, inner] of [['bash', '$(rm a)'], ['pwsh', '(rm a)']] as const) {
      const at = (priority: number, outcome: PermissionRule['outcome'], commandPattern: string): PermissionRule =>
        ({ priority, match: { tool, commandPattern }, outcome })
      const [deletes, lists] = [at(0, 'ask', 'rm *'), at(1, 'ask', 'ls*')]
      const asks = [`permission-rules: rule[priority=0] asks "${tool}" for "rm *"`]
      const questions = (rules: readonly PermissionRule[], command: string) => evaluateCall(rules, tool, { command }).questions
      expect(new Set(questions([deletes, lists], `ls ${inner}`))).toEqual(new Set([...asks, `permission-rules: rule[priority=1] asks "${tool}" for "ls*"`]))
      expect(questions([deletes, at(1, 'allow', 'ls*')], `ls ${inner}`)).toEqual(asks)
      expect(questions([deletes], `ls ${inner}`)).toEqual(asks)
      expect(questions([deletes], `git push --force ${inner}`)?.join()).toContain('git push --force / -f rewrites remote history')
      expect(evaluateCall([deletes, at(1, 'deny', 'ls*')], tool, { command: `ls ${inner}` }).outcome).toBe('deny')
    }
  })

  it('leaves a later rule for every command out of a text that cannot be separated', () => {
    const last: PermissionRule = { priority: 1, match: { tool: 'bash' }, outcome: 'deny' }
    expect(evaluate([rule(0, 'ask', '*'), last], 'git push; echo ${a@P}').outcome).toBe('ask')
    expect(evaluate([rule(0, 'ask', 'git *'), last], 'git push; echo ${a@P}').outcome).toBe('deny')
  })

  it('quotes a text that cannot be separated when a rule with a pattern comes before the one for every command', () => {
    const every = (priority: number): PermissionRule => ({ priority, match: { tool: 'bash' }, outcome: 'ask' })
    const text = 'coproc git push'
    expect(evaluate([rule(0, 'ask', 'git *'), every(1)], text).questions?.join('; ')).toMatch(/could not be parsed.*: coproc git push/)
    expect(evaluate([every(0), rule(1, 'ask', 'git *')], text).questions).toEqual(['permission-rules: rule[priority=0] asks "bash"'])
    expect(evaluate([rule(0, 'ask', 'git *'), { ...every(1), outcome: 'allow' }], text).outcome).toBe('allow')
  })

  it('asks every question of a PowerShell text', () => {
    const git: PermissionRule = { priority: 0, match: { tool: 'pwsh', commandPattern: 'git *' }, outcome: 'ask', risk: 'reversible' }
    const evaluatePwsh = (command: string, rules: readonly PermissionRule[] = [git]) => evaluateCall(rules, 'pwsh', { command })
    const asks = 'permission-rules: rule[priority=0] asks "pwsh" for "git *"'
    for (const text of ['git push', 'git push --force', 'git push; ls', 'git log > a.txt', 'git status; "a" > $null']) {
      expect(evaluatePwsh(text)).toMatchObject({ questions: [asks], riskTier: 'reversible' })
    }
    const more: readonly (readonly [string, string])[] = [
      ['git push; rm a', 'rm deletes files or folders'], ['git push; docker ps', 'docker is not on the list of commands that run without approval'],
      ['git status; ls > a.txt', 'a redirection writes to a file: git status; ls > a.txt'], ['git status; "a" > a.txt', 'a redirection writes to a file: git status; "a" > a.txt'],
      ['git status; 1 2>&1 > a.txt', 'a redirection writes to a file: git status; 1 2>&1 > a.txt'],
    ]
    for (const [text, question] of more) expect(evaluatePwsh(text)).toMatchObject({ questions: [asks, question], riskTier: 'irreversible' })
    expect(evaluatePwsh('git push; rm -rf a').questions?.[1]).toContain('rm -rf (recursive + force removal) targeting a')
    expect(evaluatePwsh('git push; [x]::y()').questions?.[1]).toBe('this PowerShell command uses syntax that cannot be checked before it runs: git push; [x]::y()')
    const deny: PermissionRule = { priority: 1, match: { tool: 'pwsh', commandPattern: 'Remove-Item *' }, outcome: 'deny' }
    expect(evaluatePwsh('git push; ri a', [git, deny]).outcome).toBe('deny')
  })

  it('keeps asking when a rule asks about a command that is only unknown', () => {
    const decision = evaluate([rule(0, 'ask', 'git push*')], 'pwsh -File a.ps1\ngit push')
    expect(decision).toMatchObject({ outcome: 'ask', matched: { kind: 'rule' } })
    expect(decision.unrecognized).toBeUndefined()
  })
})
