/** Class names of the Settings shell. The window's own sheet supplies every class of the panel; the trigger row keeps the shell's. */
import base from './SettingsRoot.module.css'
import window from './SettingsWindow.module.css'

/** Merged class names, read as `css.<name>`. */
const css: Record<string, string> = { ...base, ...window }

export default css
