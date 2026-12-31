import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../src/client/skeleton/${name}`, import.meta.url)), 'utf8')

const axis = read('ConversationAxis.module.css').replace(/\s+/g, ' ')

describe('conversation reading width', () => {
  it('caps the text at 820px and leaves the box clearance and the text inset on both sides', () => {
    const clearance = Number(/--dsh-composer-side-clearance: (\d+)px;/.exec(axis)?.[1])
    expect(clearance).toBe(12)
    expect(axis).toContain(
      `clamp(320px, calc(100cqi - ${String(2 * (clearance + 16))}px), 820px)`,
    )
  })

  it('keeps the bubble cap at the 320px minimum until the reader sets a width', () => {
    expect(axis).toContain('--dsh-chat-content-width-min: clamp(320px, var(--dsh-chat-user-width, 320px), 640px);')
  })

  it('measures the conversation in CSS, so the width is ready when a reading position is restored', () => {
    expect(axis).toContain('.root { container-type: inline-size; }')
    expect(read('ConversationMainPanel.tsx')).toContain('clsx(css.root, axis.root)')
  })

  it('starts a width drag from the width the sheet gives', () => {
    expect(read('ConversationWidthControls.tsx')).toContain('Math.max(320, Math.min(columnWidth - 56, 820))')
  })

  it('loads after the sheet whose axis it restates', () => {
    const content = read('ConversationContent.tsx')
    expect(content.indexOf('./ConversationRoot.module.css')).toBeGreaterThan(-1)
    expect(content.indexOf('./ConversationAxis.module.css')).toBeGreaterThan(content.indexOf('./ConversationRoot.module.css'))
  })
})
