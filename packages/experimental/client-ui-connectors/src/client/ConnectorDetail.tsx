/**
 * Detail pane for the Connectors section of the Installed Plugins workspace: renders an uninstalled official
 * connector through the shared `plugins.detail.shell` Factory, or delegates to `connectors.custom` for creating or
 * editing an MCP server.
 */
import { useRetryNotice } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, type ReactNode } from 'react'
import type {
  InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import linearPreview from './assets/previews/linear.svg'
import notionPreview from './assets/previews/notion.svg'
import { CONNECTOR_ICONS } from './connector-icons.ts'
import { CONNECTORS, type ConnectorId } from './connectors.ts'
import type { ConnectorsFace } from './connectors-store.ts'
import type { CustomServersView } from './CustomServersSection.tsx'

/** Each connector's feature preview, copied from its bundle's detail document. */
const PREVIEWS: Readonly<Record<ConnectorId, string>> = {
  'notion': notionPreview,
  'linear': linearPreview,
}

/** Entry id prefix for official connectors. */
export const OFFICIAL_ENTRY_PREFIX = 'official:'
/** Entry id prefix for an existing custom MCP server row. */
export const SERVER_ENTRY_PREFIX = 'server:'

/** Detail props: the Plugins page's section detail owner props, the custom servers slot, factory renderer, dictionary, and face. */
export type ConnectorDetailProps = PropsRuntime<'plugins.section.detail'>
  & PropsRenderSlots<'connectors.custom'>
  & PropsRenderFactories
  & PropsLocale<'connectors'>
  & InjectFace<ConnectorsFace>

function customViewOf(entryId: string): CustomServersView | undefined {
  if (entryId.startsWith(SERVER_ENTRY_PREFIX)) return { kind: 'server', id: entryId.slice(SERVER_ENTRY_PREFIX.length) }
  return undefined
}

/**
 * Render the detail pane for the selected Connectors section entry.
 * @param props - the active entry id, install/selection callbacks, custom servers slot, factory renderer, dictionary, and connectors face.
 * @returns the official connector install view or the custom MCP server editor.
 */
export function ConnectorDetail(props: ConnectorDetailProps): ReactNode {
  const { entryId, install, clearSelection, t, ensure, retry, version, renderSlot, renderFactorySlot } = props
  const state = props.useConnectors(snapshot => snapshot)
  useEffect(() => { ensure() }, [ensure])

  const feedback = useRetryNotice(state.status === 'error' ? t('loadFailed') : undefined, state.status === 'loading', retry)
  const customView = customViewOf(entryId)
  if (customView !== undefined) {
    return (
      <section data-connectors>
        {renderSlot('connectors.custom', { view: customView, clearSelection })}
      </section>
    )
  }

  const connectorId = entryId.startsWith(OFFICIAL_ENTRY_PREFIX) ? entryId.slice(OFFICIAL_ENTRY_PREFIX.length) : undefined
  const connector = CONNECTORS.find(item => item.id === connectorId)
  if (connector === undefined) return null

  const title = t(`${connector.id}.title`)
  return (
    <section data-connectors data-connector-detail={connector.id}>
      {renderFactorySlot('plugins.detail.shell', {
        iconSrc: CONNECTOR_ICONS[connector.id],
        title,
        statusTag: t('notInstalled'),
        description: t(`${connector.id}.description`),
        notice: feedback.message === undefined ? undefined : {
          message: feedback.message, actionLabel: t('retry'), onAction: feedback.onRetry,
          retryBusy: feedback.retryBusy, retryFailed: feedback.retryFailed,
        },
        primaryAction: version === undefined ? undefined : {
          label: t('install'),
          ariaLabel: t('installTitle', { name: title }),
          icon: 'install',
          onClick: () => { install({ spec: `${connector.packageName}@${version}`, title, version }) },
        },
        preview: {
          src: PREVIEWS[connector.id],
          alt: t('previewTitle', { name: title }),
        },
      })}
    </section>
  )
}
