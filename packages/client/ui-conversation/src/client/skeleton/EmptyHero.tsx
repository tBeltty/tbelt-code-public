// The composer remains in ConversationRoot so switching out of the blank-draft
// phase does not remount its textarea.

import { useId } from 'react'
import type { ReactNode, Ref } from 'react'
import clsx from 'clsx'
import {
  Button, FishLogo, IconChevronDownOutlineRegular, IconFolderCloseRegular, IconFolderOpenRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { workspaceTitleOf } from '@deepseek-ai/dsh-util-workspace-path'
import type { ConversationContentProps } from '../contract/slots.ts'
import css from './HeroShell.module.css'
import home from './HomeGreeting.module.css'

/** The owner's locale seat type, passed to hero chrome as a plain prop. */
type HeroTranslate = ConversationContentProps['t']

/**
 * Basename label for the workspace chip (the shared derivation);
 * separator-only paths echo the raw cwd.
 * @param cwd - workspace directory path (non-empty).
 * @returns chip label.
 */
export function workspaceLabel(cwd: string): string {
  const base = workspaceTitleOf(cwd)
  return base !== '' ? base : cwd
}

/**
 * The workspace chip (folder + label + chevron), always interactive: before
 * the first message the workspace stays switchable — picking another one
 * moves the New Session flow to that workspace's blank session. Without a
 * label the chip renders its placeholder state: closed folder + the
 * "Choose workspace" call to action. Marks sit before the folder, inside the
 * same button, and their text starts the button's accessible name; without
 * marks the button is the same element it is without them.
 * @param props.label - chip label (see {@link workspaceLabel}); omitted → placeholder.
 * @param props.renderSlot - authorized renderer, which renders the marks inside the button.
 * @param props.marked - true while a mark is registered, which the caller derives; the button renders the list then.
 * @param props.menuOpen - menu expansion echo.
 * @param props.onClick - menu toggle.
 * @returns the chip button element.
 */
export function WorkspaceChip({ buttonRef, label, renderSlot, marked = false, menuOpen = false, onClick, t }: {
  buttonRef?: Ref<HTMLButtonElement>
  label?: string | undefined
  renderSlot: ConversationContentProps['renderSlot']
  marked?: boolean
  menuOpen?: boolean
  onClick?: () => void
  t: HeroTranslate
}) {
  const id = useId()
  const markId = `${id}-mark`
  return (
    <button
      ref={buttonRef}
      type="button"
      className={css.workspace}
      aria-label={t('hero.chooseWorkspace')}
      // The name reads the marks and then the button's own label; a list whose marks render nothing adds nothing.
      {...marked ? { id, 'aria-labelledby': `${markId} ${id}` } : {}}
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      onClick={onClick}
    >
      {marked && <span id={markId} className={css.workspaceMarks}>{renderSlot('conversation.hero.workspace.mark', {})}</span>}
      {label === undefined
        ? <IconFolderCloseRegular className={css.folder} size={16} />
        : <IconFolderOpenRegular className={css.folder} size={16} />}
      <span className={css.workspaceLabel}>{label ?? t('hero.chooseWorkspace')}</span>
      <IconChevronDownOutlineRegular className={css.chevron} size={12} />
    </button>
  )
}

/** Hero chrome props. The workspace row rides the InputBar accessory hole, not here. */
export interface HeroShellProps {
  /** The owner's locale seat, passed down as a plain prop. */
  t: HeroTranslate
  /** Authorized renderer for the hero brand-mark and headline slots. */
  renderSlot: ConversationContentProps['renderSlot']
  /** Open the workspace picker; given only while no workspace is chosen, which shows the Open folder button. */
  onOpenWorkspace?: (() => void) | undefined
  /** Text shown instead of the default headline. */
  headline?: string | undefined
  /**
   * True for the standalone, non-embedded home, whose default headline text passes through the headline slot while
   * the preview badge stays outside it; omitted, the text renders directly.
   */
  standalone?: boolean
  /** Overlay content after the stack (modals). */
  children?: ReactNode
}

/**
 * Render the hero chrome (headline only; no composer, no workspace row).
 * @param props - see {@link HeroShellProps}.
 * @returns the centered hero element tree.
 */
export function HeroShell({ t, renderSlot, onOpenWorkspace, headline, standalone = false, children }: HeroShellProps) {
  // An embedded occurrence shares its panel with other content, so its mark keeps the title's size.
  const markSize = standalone ? 140 : 34
  let title: ReactNode
  if (headline !== undefined) {
    title = <span>{headline}</span>
  } else {
    const defaultHeadline = <span>{t('hero.headline')}</span>
    title = standalone ? renderSlot('conversation.hero.headline', {}, { children: defaultHeadline }) : defaultHeadline
  }
  return (
    <div className={clsx(css.root, home.greeting)}>
      <div className={css.stack}>
        <div className={clsx(css.headline, home.headline, onOpenWorkspace !== undefined && css.headlineRaised)}>
          {/* The mark stands above the headline (HomeComposer.module.css). The
              hitbox stays as the hover-sway trigger (pure CSS, HeroShell.module.css). */}
          <span className={css.fishHitbox}>
            {renderSlot('conversation.hero.brand.mark', { size: markSize }, {
              fallback: <FishLogo size={markSize} className={clsx(css.fish, standalone && home.mark)} />,
            })}
          </span>
          <span className={css.titleGroup}>
            {title}
          </span>
        </div>
        <div className={css.body}>
          {/* The composer remains mounted outside this component. */}
          {onOpenWorkspace !== undefined && (
            <div className={clsx(css.openFolder, home.openFolder)}>
              <Button variant="primary" icon={<IconFolderOpenRegular size={16} />} onClick={onOpenWorkspace}>
                {t('hero.openFolder')}
              </Button>
            </div>
          )}
        </div>
      </div>
      {children}
    </div>
  )
}
