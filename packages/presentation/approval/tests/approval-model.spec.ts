import { describe, expect, it } from 'vitest'
import { ApprovalGrants, approvalModel, approvalOutcome, approvalScopeKey } from '../src/index.ts'

describe('approvalModel', () => {
  it.each([
    ['bash', 'need.shell'],
    ['pwsh', 'need.shell'],
    ['write', 'need.edit'],
    ['edit', 'need.edit'],
    ['read', 'need.read'],
    ['web_fetch', 'need.read'],
    ['grep', 'need.search'],
    ['run_code', 'need.code'],
    ['cordis_run', 'need.generic'],
    ['some_plugin_tool', 'need.generic'],
  ])('describes %s in plain language with the key %s', (toolName, needKey) => {
    expect(approvalModel({ toolName }).needKey).toBe(needKey)
  })

  it('keeps the requester reason as the because line and the identifiers in the technical block', () => {
    const model = approvalModel({ toolName: 'bash', callId: 'call-1', reason: 'It writes outside the workspace' })
    expect(model.because).toBe('It writes outside the workspace')
    expect(model.technical).toEqual({ toolName: 'bash', callId: 'call-1', reason: 'It writes outside the workspace' })
  })

  it('has no because line when the requester gave no usable reason', () => {
    expect(approvalModel({ toolName: 'bash' }).because).toBeNull()
    expect(approvalModel({ toolName: 'bash', reason: '   ' }).because).toBeNull()
    expect(approvalModel({ toolName: 'bash', reason: '   ' }).technical.reason).toBeUndefined()
  })

  it('offers allow once as the primary action, allow for the session in its menu, and reject', () => {
    expect(approvalModel({ toolName: 'bash', sessionGrant: 'make in /srv' }).choices).toEqual([
      { id: 'allowed-once', labelKey: 'allowOnce', role: 'primary' },
      { id: 'allowed-session', labelKey: 'allowSession', role: 'menu' },
      { id: 'rejected', labelKey: 'reject', role: 'reject' },
    ])
  })

  it('leaves out allow for the session when the requester names no session permission', () => {
    const model = approvalModel({ toolName: 'bash', reason: 'It writes outside the workspace' })
    expect(model.choices.map(choice => choice.id)).toEqual(['allowed-once', 'rejected'])
    expect(model.scopeKey).toBeNull()
  })
})

describe('approvalScopeKey', () => {
  it('names the same permission for the same tool and session permission, whatever the reason says', () => {
    const facts = { toolName: 'bash', sessionGrant: 'make in /srv' }
    expect(approvalModel({ ...facts, reason: 'net' }).scopeKey).toBe(approvalScopeKey({ ...facts, reason: 'disk' }))
  })

  it('separates tools and session permissions, and never uses the reason alone', () => {
    expect(new Set([
      approvalScopeKey({ toolName: 'bash', sessionGrant: 'make in /srv' }),
      approvalScopeKey({ toolName: 'bash', sessionGrant: 'make in /tmp' }),
      approvalScopeKey({ toolName: 'edit', sessionGrant: 'make in /srv' }),
    ]).size).toBe(3)
    expect(approvalScopeKey({ toolName: 'bash', reason: 'net' })).toBeNull()
  })

  it('does not let a tool name run into a session permission', () => {
    expect(approvalScopeKey({ toolName: 'a', sessionGrant: 'b\nc' })).not.toBe(approvalScopeKey({ toolName: 'a\nb', sessionGrant: 'c' }))
  })
})

describe('approvalOutcome', () => {
  it('gives the Host a one-time allow for both allow choices and a rejection otherwise', () => {
    expect(approvalOutcome('allowed-once')).toBe('allowed-once')
    expect(approvalOutcome('allowed-session')).toBe('allowed-once')
    expect(approvalOutcome('rejected')).toBe('rejected')
  })
})

describe('ApprovalGrants', () => {
  it('answers only for permissions that were granted', () => {
    const grants = new ApprovalGrants()
    expect(grants.allows('make in /srv')).toBe(false)
    grants.grant('make in /srv')
    expect(grants.allows('make in /srv')).toBe(true)
    expect(grants.allows('make in /tmp')).toBe(false)
  })

  it('forgets every grant on clear', () => {
    const grants = new ApprovalGrants()
    grants.grant('k')
    grants.clear()
    expect(grants.allows('k')).toBe(false)
  })
})
