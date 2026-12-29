// @vitest-environment jsdom
/** The web-search page in Settings: the provider choice, its key control, and the key verdict. */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsFieldState, SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { WebSearchCard, type WebSearchCardProps } from '../src/client/WebSearchCard.tsx'
import { WebSearchPointer, type WebSearchPointerProps } from '../src/client/WebSearchPointer.tsx'
import type { WebSearchCardState } from '../src/client/web-search-card-controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en) => en[key]

const settled: SettingsFormShell = { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false }

function field(text: string): SettingsFieldState {
  return { text, overridden: false, invalid: false }
}

const providers = [
  { id: 'exa', credentialRef: 'EXA_API_KEY', configured: false, writable: true },
  { id: 'brave', credentialRef: 'BRAVE_API_KEY', configured: true, writable: true },
]

function renderWebSearch(state: Partial<WebSearchCardState> = {}) {
  const store = createSnapshotStore<WebSearchCardState>({
    ...settled, providers, provider: field(''), free: false, apiKey: field(''), keyStatus: { kind: 'idle' }, ...state,
  })
  const actions = { edit: vi.fn(), resetField: vi.fn(), save: vi.fn(), discard: vi.fn() }
  const props = { ...actions, close: vi.fn(), t, useWebSearchCard: bindSnapshotSelector(store) } as WebSearchCardProps
  render(<WebSearchCard {...props} />)
  return actions
}

describe('WebSearchCard', () => {
  it('titles the page and says what each option needs', () => {
    renderWebSearch()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(en.title)
    const describedBy = (name: string) => document.getElementById(screen.getByLabelText(name).getAttribute('aria-describedby')!)?.textContent
    expect(describedBy(en.providerFree)).toBe(en.providerFreeHint)
    expect(describedBy(en.providerExa)).toBe(en.providerNeedsKey)
    expect(describedBy(en.providerBrave)).toBe(en.apiKeySet)
  })

  it('offers every listed provider and stages the one chosen', () => {
    const actions = renderWebSearch()
    expect(screen.queryByLabelText(new RegExp(`${en.apiKey} ·`))).toBeNull()

    fireEvent.click(screen.getByLabelText(en.providerBrave))

    expect(actions.edit).toHaveBeenCalledWith('searchProvider', 'brave')
  })

  it('shows a stored key as configured and opens the input only on Replace', () => {
    const actions = renderWebSearch({ provider: field('brave') })
    // Once in the option's own hint and once beside the key field.
    expect(screen.getAllByText(en.apiKeySet)).toHaveLength(2)
    expect(screen.queryByLabelText(`${en.apiKey} · ${en.providerBrave}`)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.apiKeyReplace }))
    const key = screen.getByLabelText(`${en.apiKey} · ${en.providerBrave}`)
    expect(key).toHaveProperty('type', 'password')
    fireEvent.change(key, { target: { value: 'brave-secret' } })

    expect(actions.edit).toHaveBeenCalledWith('apiKey', 'brave-secret')
  })

  it('shows the key input straight away when none is stored', () => {
    renderWebSearch({ provider: field('exa') })
    expect(screen.getByLabelText(`${en.apiKey} · ${en.providerExa}`)).toHaveProperty('type', 'password')
    expect(screen.queryByRole('button', { name: en.apiKeyReplace })).toBeNull()
  })

  it('says a rejected key was not saved, with the provider’s reason', () => {
    renderWebSearch({ provider: field('exa'), keyStatus: { kind: 'auth', message: 'Exa rejected the API key (HTTP 401).' } })
    const status = screen.getByRole('status')
    expect(status.textContent).toBe(`${en.keyRejected}Exa rejected the API key (HTTP 401).`)
  })

  it('tells quota apart from a rejected key', () => {
    renderWebSearch({ provider: field('exa'), keyStatus: { kind: 'quota', message: 'plan limit' } })
    expect(screen.getByRole('status').textContent).toBe(`${en.keyQuota}plan limit`)
  })

  it('locks saving while a key is being checked', () => {
    renderWebSearch({ provider: field('exa'), dirty: true, keyStatus: { kind: 'checking' } })
    expect(screen.getByRole('button', { name: en.saving })).toHaveProperty('disabled', true)
  })

  it('lists free search first and stages it when chosen', () => {
    const actions = renderWebSearch({ provider: field('brave') })
    const options = screen.getAllByRole('radio')
    expect(options.map(option => option.getAttribute('value'))).toEqual(['free', 'exa', 'brave'])
    expect(options.map(option => (option as HTMLInputElement).checked)).toEqual([false, false, true])

    fireEvent.click(screen.getByLabelText(en.providerFree))

    expect(actions.edit).toHaveBeenCalledWith('searchProvider', 'free')
  })

  it('asks for no key while free search is chosen', () => {
    renderWebSearch({ provider: field('free'), free: true })
    expect(screen.getByLabelText(en.providerFree)).toHaveProperty('checked', true)
    expect(screen.queryByText(new RegExp(`${en.apiKey} ·`))).toBeNull()
  })
})

describe('WebSearchPointer', () => {
  it('summarizes the card and leads to the page in Settings', () => {
    const openPage = vi.fn()
    const props = { t, openPage } as WebSearchPointerProps
    const view = render(<WebSearchPointer {...props} view="summary" />)
    expect(view.container.textContent).toBe(en.description)
    view.rerender(<WebSearchPointer {...props} view="page" form={undefined} />)
    expect(screen.getByText(en.moved)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.openPage }))
    expect(openPage).toHaveBeenCalledOnce()
  })
})
