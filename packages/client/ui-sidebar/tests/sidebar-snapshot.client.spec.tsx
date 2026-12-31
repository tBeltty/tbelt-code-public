// @vitest-environment jsdom
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
/**
 * Local DOM snapshots of the sidebar shell through the real assembly path:
 * SlotTestRuntime mounts the package apply on its own fiber, the auto frame
 * supplies the layout's owner share at the render site, and the snapshot
 * captures exactly the 'sidebar' slot's output (CSS-module class names
 * folded to their semantic locals by the runtime's serializer). The child
 * holes (sidebar.workspaces / sidebar.settings) have no registrant here, so
 * the snapshots pin the shell chrome itself.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, waitFor } from '@testing-library/react'
import { SlotTestRuntime, usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { es as commonEs } from '@deepseek-ai/dsh-client-locale/src/locales/es.ts'
import { apply, inject } from '@deepseek-ai/dsh-client-ui-sidebar/client'

// The service reads its initial locale from the browser; these specs assert
// the shipped Spanish copy, so they state the browser they assume.
usePinnedBrowserLanguages('es')

afterEach(cleanup)

/**
 * Boot the package over the slot test runtime. The default bench stays on
 * the service's system locale (Spanish in this bench), pinning
 * what an untouched client shows; `locale: 'en'` pins the en copy instead.
 * The installed face backs the entry's standard `t` seat either way.
 */
async function bench(options: { locale?: 'en' } = {}) {
  const runtime = await SlotTestRuntime.create()
  runtime.ctx.provide('shortcuts', { catalog: createSnapshotStore([]), describeBinding: () => ({ keys: [] }) } as never)
  runtime.ctx.provide('layout', { toggleSidebar: vi.fn() })
  runtime.ctx.provide('uiWorkspace', { startSession: vi.fn(), requestSearch: vi.fn() } as never)
  const locale = new LocaleRuntime(runtime.ctx)
  locale.register('common', { es: commonEs, en: commonEn, el: commonEn, fr: commonEn })
  if (options.locale === 'en') locale.setLocale('en')
  runtime.ctx.provide('locale', locale)
  runtime.slots.installLocale(locale)
  await runtime.declare({ 'sidebar': { kind: 'single', scope: 'root' } })
  await runtime.mount({ inject: [...inject], apply })
  return { runtime, locale }
}

describe('sidebar shell snapshots', () => {
  it('renders the expanded column in the default locale (es, no setLocale)', async () => {
    const { runtime } = await bench()
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
    expect(slot.view.getByRole('button', { name: 'Nueva sesión' })).toBeTruthy()
    expect(slot.container).toMatchSnapshot()
    await runtime.dispose()
  })

  it('renders the expanded column (New Session button, empty holes)', async () => {
    const { runtime } = await bench({ locale: 'en' })
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
    expect(slot.view.getByRole('button', { name: 'New session' })).toBeTruthy()
    expect(slot.container).toMatchSnapshot()
    await runtime.dispose()
  })

  it('leaves only empty slot anchors in the brand row, which its sheet then hides', async () => {
    const { runtime } = await bench({ locale: 'en' })
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
    const anchors = [...slot.container.querySelectorAll('[data-slot^="sidebar.brand."]')]
    expect(anchors.map(anchor => [anchor.getAttribute('data-slot'), anchor.childNodes.length]))
      .toEqual([['sidebar.brand.mark', 0], ['sidebar.brand.name', 0]])
    await runtime.dispose()
  })

  it('renders the New-session content through the unoccupied session-action HOC layer', async () => {
    const { runtime } = await bench({ locale: 'en' })
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
    const layer = slot.container.querySelector('[data-slot="sidebar.session.action"]')
    // With no occupant the layer renders the owner's content unchanged, so the
    // capsule keeps its box and no wrapper element joins the row.
    expect(layer?.children).toHaveLength(1)
    expect(layer?.firstElementChild?.getAttribute('aria-label')).toBe('New session')
    expect(layer?.firstElementChild?.tagName).toBe('BUTTON')
    await runtime.dispose()
  })

  it('keeps the shell in place through a collapse', async () => {
    const { runtime } = await bench({ locale: 'en' })
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
    const shell = slot.container.firstElementChild
    slot.update({ collapsed: true, width: 0, drawer: false, animating: false })
    // Wide content unmounts once the 150ms fade settles.
    await waitFor(() => { expect(slot.view.queryByText('New Session')).toBeNull() })
    // Same tree position: the owner flip re-rendered the shell in place.
    expect(slot.container.firstElementChild).toBe(shell)
    await runtime.dispose()
  })

  it('a locale switch refreshes mounted copy without re-registration', async () => {
    const { runtime, locale } = await bench()
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
    expect(slot.view.getByRole('button', { name: 'Nueva sesión' })).toBeTruthy()
    // Same fiber, same registration: setLocale alone re-renders the outlet.
    act(() => { locale.setLocale('en') })
    expect(slot.view.getByRole('button', { name: 'New session' })).toBeTruthy()
    expect(slot.view.queryByRole('button', { name: 'Nueva sesión' })).toBeNull()
    await runtime.dispose()
  })

  it('marks the shell for the Windows titlebar in expanded and collapsed states', async () => {
    document.documentElement.setAttribute('data-windows-titlebar', '')
    const { runtime } = await bench({ locale: 'en' })
    try {
      const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: false, animating: false })
      const shell = slot.container.querySelector('[class*="windowsTitlebar"]')
      expect(shell?.className).not.toMatch(/collapsed/u)
      slot.update({ collapsed: true, width: 0, drawer: false, animating: false })
      await waitFor(() => { expect(shell?.className).toMatch(/collapsed/u) })
      expect(slot.container.querySelector('[class*="windowsTitlebar"]')).toBe(shell)
    } finally {
      await runtime.dispose()
      document.documentElement.removeAttribute('data-windows-titlebar')
    }
  })

  it('repeats the frame strip above New Session in the open drawer', async () => {
    const { runtime } = await bench({ locale: 'en' })
    const slot = runtime.renderSlot('sidebar', { collapsed: false, width: 300, drawer: true, animating: false })
    expect(slot.container).toMatchSnapshot()
    await runtime.dispose()
  })
})
