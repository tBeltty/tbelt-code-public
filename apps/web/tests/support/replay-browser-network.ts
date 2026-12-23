/**
 * Vitest setup that keeps the browser of a keyless Web replay on this machine.
 *
 * Every Chromium launch resolves loopback hosts only. A request that fails for that reason is added to the attempt log
 * of `scripts/replay-network-setup.ts`, which fails the test file. Requests a test answers with `page.route` never
 * resolve a host, so they stay allowed.
 * @module
 */

import { chromium, type BrowserContext } from 'playwright'
import { isLocalHost, recordBlockedAttempt, REPLAY_NETWORK_LOG_ENV } from '../../../../scripts/replay-network-guard.ts'

const RULES_FLAG = '--host-resolver-rules='
const LOOPBACK_ONLY = 'MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]'

const log = process.env[REPLAY_NETWORK_LOG_ENV]
if (log !== undefined) {
  const watch = (context: BrowserContext): BrowserContext => {
    context.on('requestfailed', (request) => {
      const { protocol, host, hostname } = new URL(request.url())
      const unresolved = request.failure()?.errorText.includes('ERR_NAME_NOT_RESOLVED') === true
      if (unresolved && /^(?:http|ws)s?:$/.test(protocol) && !isLocalHost(hostname)) recordBlockedAttempt(log, host)
    })
    return context
  }
  const launch = chromium.launch.bind(chromium)
  chromium.launch = async (options) => {
    const args = options?.args ?? []
    // The first matching rule decides, so the names a test maps itself come first.
    const own = args.filter(arg => arg.startsWith(RULES_FLAG)).map(arg => arg.slice(RULES_FLAG.length))
    const rules = `${RULES_FLAG}${[...own, LOOPBACK_ONLY].join(', ')}`
    const browser = await launch({ ...options, args: [...args.filter(arg => !arg.startsWith(RULES_FLAG)), rules] })
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async contextOptions => watch(await newContext(contextOptions))
    return browser
  }
}
