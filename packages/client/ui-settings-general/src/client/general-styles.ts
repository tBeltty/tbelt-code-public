/** Class names of the General pages: the section's own sheet with the page sheet over it. */
import clsx from 'clsx'
import base from './GeneralSection.module.css'
import page from './GeneralPage.module.css'

/** Merged class names, read as `css.<name>`. */
const css: Record<string, string> = {
  ...base,
  section: clsx(base.section, page.section),
  title: clsx(base.title, page.title),
  group: clsx(base.group, page.group),
  card: clsx(base.card, page.card),
  groupTitle: clsx(base.groupTitle, page.groupTitle),
  hiddenTitle: clsx(page.hiddenTitle),
}

export default css
