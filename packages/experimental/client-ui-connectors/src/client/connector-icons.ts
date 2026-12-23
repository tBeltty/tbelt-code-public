/** Brand icons for the official connectors, matching each bundle's declared icon asset. */
import linear from './assets/linear.svg'
import notion from './assets/notion.svg'
import type { ConnectorId } from './connectors.ts'

/** Each official connector's brand icon URL. */
export const CONNECTOR_ICONS: Readonly<Record<ConnectorId, string>> = {
  'notion': notion,
  'linear': linear,
}
