// @vitest-environment jsdom
/** Opening a search result leads the view and the keyboard to its option. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { revealOption } from '../src/client/reveal-option.ts'

const scrolled = vi.fn<(this: Element) => void>()
let page: HTMLElement

beforeEach(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrolled })
  page = document.createElement('div')
  document.body.append(page)
})

afterEach(() => {
  page.remove()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  vi.useRealTimers()
  scrolled.mockReset()
})

const target = (reveal: string, expander?: string) => ({ reveal, expander })

it('focuses the control beside the option title, not the heading of the same name', () => {
  page.innerHTML = '<h2>Appearance</h2><button id="other"></button><div><div>Appearance</div><button id="dark"></button></div>'
  const done = vi.fn()
  revealOption(page, target('Appearance'), done)()
  expect(document.activeElement?.id).toBe('dark')
  expect(scrolled.mock.instances[0]).toBe(page.querySelector('div > div > div'))
  expect(done).toHaveBeenCalledOnce()
})

it('focuses a control that carries the title itself, and only shows an option without controls', () => {
  page.innerHTML = '<button id="add"><span>Add key</span></button>'
  revealOption(page, target('Add key'), vi.fn())
  expect(document.activeElement?.id).toBe('add')
  page.innerHTML = '<h3>Read only</h3>'
  revealOption(page, target('Read only'), vi.fn())
  expect(scrolled).toHaveBeenCalledTimes(2)
  expect(document.activeElement).toBe(document.body)
})

it('waits for an option that loads later', async () => {
  const done = vi.fn()
  revealOption(page, target('Provider'), done)
  page.append(document.createElement('hr'))
  await Promise.resolve()
  expect(done).not.toHaveBeenCalled()
  page.innerHTML = '<label>Provider</label><input id="provider">'
  await vi.waitFor(() => { expect(done).toHaveBeenCalledOnce() })
  expect(document.activeElement?.id).toBe('provider')
})

it('opens the folded region that holds the option', () => {
  page.innerHTML = '<button aria-label="More" aria-expanded="false"></button>'
  const more = page.querySelector('button')!
  more.addEventListener('click', () => {
    more.setAttribute('aria-expanded', 'true')
    page.insertAdjacentHTML('beforeend', '<div><p>Code font</p><input id="code"></div>')
  })
  const done = vi.fn()
  revealOption(page, target('Code font', 'More'), done)
  expect(done).toHaveBeenCalledOnce()
  expect(document.activeElement?.id).toBe('code')
})

it('stops waiting when the page never shows the option, or when it is told to', () => {
  vi.useFakeTimers()
  const done = vi.fn()
  revealOption(page, target('Missing'), done)
  vi.advanceTimersByTime(3_000)
  expect(done).toHaveBeenCalledOnce()
  const stopped = vi.fn()
  revealOption(page, target('Missing'), stopped)()
  vi.advanceTimersByTime(3_000)
  expect(stopped).not.toHaveBeenCalled()
})
