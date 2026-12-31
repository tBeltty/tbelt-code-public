/** Locale-owned code document renderer title across shipped languages. */
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Code document renderer name shown in the viewer switcher. */
    sidebarCodePreview: keyof typeof en
  }
}

/** English dictionary with the same keys. */
export const en = {
  title: 'Code',
} satisfies Record<string, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  title: 'Código',
} satisfies Record<keyof typeof en, string>

/** Greek dictionary, checked complete against the English key set. */
export const el = {
  title: 'Κώδικας',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  title: 'Code',
} satisfies Record<keyof typeof en, string>
