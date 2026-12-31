/** Multi-file patch tool over the guarded patch executor. */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { parsePatch } from '@deepseek-ai/dsh-fs-patch'
import { ESCALATION_SCHEMA_FIELDS } from '@deepseek-ai/dsh-sandbox'
import { executePatch } from './patch/index.ts'
import { patchOutputSchema, patchToolValue, renderPatch, patchPresentationMeta } from './apply-patch-output.ts'
import { presentPatchCall, presentPatchResult } from './apply-patch-presentation.ts'
import type { FsEscalationArgs, FsSandboxController } from './sandbox.ts'
import type { CallFiles, CallFileSelection } from './exec-host.ts'

/** Model arguments after tool-schema validation. */
interface ApplyPatchArgs extends FsEscalationArgs { input: string }

/**
 * Register the patch tool and its guidance with the same lifetime, using the shared mutation controller.
 * @param ctx - plugin effect scope and filesystem services.
 * @param sandbox - per-call policy resolver and denial mapper.
 * @param selection - the plugin's selection of each call's files.
 */
export function applyApplyPatchTool(ctx: Context, sandbox: FsSandboxController, selection: CallFileSelection): void {
  ctx.tools.register(defineTool({
    name: 'apply_patch',
    guidance: {
      order: 'TOOL_APPLY_PATCH',
      text: 'Prefer apply_patch over separate edit calls for changes across files or separated regions. '
        + 'Give every hunk enough surrounding context lines to match one place in the current file. '
        + 'The whole patch is checked first (syntax, hunk matching, missing files) and a rejected patch changes nothing; '
        + 'once applying starts, operations run in order, stop at the first failure, and are not rolled back, so re-read affected files before retrying when needed.',
    },
    description: 'Create, update, delete, or move UTF-8 text files with one patch; '
      + 'prefer it over multiple edit calls when a change spans several files or separated regions.',
    parameters: {
      input: { type: 'string', required: true,
        description: 'Patch text: start with *** Begin Patch and end with *** End Patch. '
          + 'Use *** Add File: path with + lines; *** Update File: path, optionally followed by *** Move to: path, '
          + 'with @@ or @@ context and space-prefixed context, + added, or - removed lines; '
          + '*** End of File anchors the last hunk to the file end. Use *** Delete File: path to delete. '
          + 'Paths are relative to the Session working directory.',
      },
      ...sandbox.escalationModes.length > 0 ? ESCALATION_SCHEMA_FIELDS.operation : {},
    },
    output: {
      schema: patchOutputSchema,
      render: (_args, value) => [{ type: 'text', text: renderPatch(value) }],
      presentationMeta: (_args, value) => patchPresentationMeta(value),
    },
    host: 'bound',
    approvalScope: async (args: ApplyPatchArgs, exec) => patchScope(await selection.files(exec), args.input),
    async execute(args: ApplyPatchArgs, exec) {
      const files = await selection.files(exec)
      const policy = await sandbox.resolvePolicy('apply_patch', args, exec, await patchScope(files, args.input))
      return patchToolValue(await executePatch(ctx, files, sandbox, exec, { patch: args.input, policy }))
    },
    presentCall: args => presentPatchCall(args.input),
    presentResult: (_args, result) => presentPatchResult(result),
  }))
}

/**
 * What an approval "for this session" of a patch covers: the same patch on the same files.
 * @param files - the files of the call's execution host.
 * @param patch - the raw patch text.
 * @returns the scope; undefined when the patch is malformed or one of its paths cannot be resolved.
 */
async function patchScope({ fs, resolveOptions }: CallFiles, patch: string): Promise<string | undefined> {
  try {
    const paths = parsePatch(patch).flatMap(operation =>
      operation.kind === 'update' && operation.moveTo !== undefined ? [operation.path, operation.moveTo] : [operation.path])
    const targets = await Promise.all(paths.map(path => fs.resolve(path, resolveOptions)))
    return JSON.stringify([patch, ...targets.map(target => target.targetKey)])
  } catch (_unusablePatch: unknown) {
    // The executor reports the malformed patch or the unusable path when the call runs.
    return undefined
  }
}
