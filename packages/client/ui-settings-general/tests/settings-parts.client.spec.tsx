// @vitest-environment jsdom
/** The General section draws the page Settings shows, and each group only the rows of the current card. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { en } from '../src/client/locales.ts'
import { PartItemsContext, SettingsPageContext, useGeneralPage, usePartItems } from '../src/client/settings-parts.tsx'
import type { SettingsItems } from '../src/client/settings-pages.ts'

afterEach(cleanup)

const items: SettingsItems = new Map([
  ['general', { label: 'Preferences', items: [{ id: 'appearance', label: undefined }] }],
])

function Page() {
  const { title, parts } = useGeneralPage([{ id: 'general', label: 'Preferences' }], items, key => en[key])
  return <><h2>{title}</h2>{parts.map(part => <p key={part.id}>{part.label}: {part.items?.join() ?? 'whole group'}</p>)}</>
}

function Rows() {
  return usePartItems(only => <span>{only?.only ?? 'every row'}</span>)
}

it('draws every group whole where no page is selected', () => {
  render(<Page />)
  expect(screen.getByRole('heading').textContent).toBe('General')
  expect(screen.getByText('Preferences: whole group')).toBeTruthy()
})

it('draws the cards of the selected page', () => {
  render(<SettingsPageContext value="general.appearance"><Page /></SettingsPageContext>)
  expect(screen.getByRole('heading').textContent).toBe('Appearance')
  expect(screen.getByText('Theme: appearance')).toBeTruthy()
})

it('renders the rows of a card one by one, and the whole list outside a card', () => {
  const view = render(<PartItemsContext value={['b', 'a']}><Rows /></PartItemsContext>)
  expect(view.container.textContent).toBe('ba')
  view.rerender(<Rows />)
  expect(view.container.textContent).toBe('every row')
})
