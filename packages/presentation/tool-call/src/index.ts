/**
 * Tool call blocks and the pure row model every client derives its tool lines from.
 * @module @deepseek-ai/dsh-presentation-tool-call
 */
export type {
  PreparingToolCall, RunningToolCall, StartedToolCall, ToolArgs, ToolCallBlock, ToolResultNode,
} from './blocks.ts'
export { parsedToolCall, singleResultText } from './raw-tool-call.ts'
export { recordedAbsolutePath } from './recorded-path.ts'
export type { ParsedToolCall } from './raw-tool-call.ts'
export {
  FILE_TARGET_MOVE, FILE_TARGET_SEPARATOR, VARIANT_TITLE_KEYS, classifyTool, formatResultImage, formatToolBody, resultText,
  toolRowModel, toolTitleKey,
} from './tool-row.ts'
export type {
  AutoReviewDenial, ToolRowFileTarget, ToolRowModel, ToolRowState, ToolRowVariant, ToolTitleKey,
} from './tool-row.ts'
