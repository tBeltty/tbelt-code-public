// @vitest-environment jsdom
/** The models guide link renders only when the locale supplies a guide address. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ModelsGuideLink } from '../src/client/ModelsGuideLink.tsx'
import { el, en, es, fr, type ModelsKey } from '../src/client/locales.ts'

afterEach(cleanup)

it('renders no link for a locale without a guide address', () => {
  const dictionaries: Record<ModelsKey, string>[] = [en, es, el, fr]
  for (const dictionary of dictionaries) {
    const { container } = render(<ModelsGuideLink t={key => dictionary[key]} />)
    expect(container.innerHTML).toBe('')
    cleanup()
  }
})

it('opens the localized guide address in a new tab', () => {
  const address = 'https://guide.example/providers'
  render(<ModelsGuideLink t={key => (key === 'modelsGuideUrl' ? address : en[key])} />)
  const guide = screen.getByRole('link', { name: en.modelsGuide })
  expect(guide.getAttribute('href')).toBe(address)
  expect(guide.getAttribute('target')).toBe('_blank')
  expect(guide.getAttribute('rel')).toBe('noopener noreferrer')
})
