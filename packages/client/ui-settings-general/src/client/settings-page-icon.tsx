/** Navigation glyphs of the pages this package maps. */
import type { ReactNode } from 'react'
import {
  IconDarkOutlineMedium, IconGlobeOutlineMedium, IconKeyboardOutlineMedium, IconNewChatOutlineMedium,
  IconSearchOutlineMedium, IconShieldOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Bell drawn on the product icons' 16px grid with their 1.3px stroke. */
function BellIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2a4 4 0 0 0-4 4v2.6L2.8 11h10.4L12 8.6V6a4 4 0 0 0-4-4ZM6.7 13.2a1.4 1.4 0 0 0 2.6 0" />
    </svg>
  )
}

/**
 * Pick the glyph of a mapped page.
 * @param id - the navigation page id.
 * @returns the glyph, or undefined for a page that keeps the shell's default.
 */
export function settingsPageIcon(id: string): ReactNode {
  if (id === 'general.appearance') return <IconDarkOutlineMedium size={16} />
  if (id === 'general.conversation') return <IconNewChatOutlineMedium size={16} />
  if (id === 'general.shortcuts') return <IconKeyboardOutlineMedium size={16} />
  if (id === 'general.notifications') return <BellIcon />
  if (id === 'web-search') return <IconSearchOutlineMedium size={16} />
  if (id === 'permissions') return <IconShieldOutlineMedium size={16} />
  if (id === 'browser') return <IconGlobeOutlineMedium size={16} />
  return undefined
}
