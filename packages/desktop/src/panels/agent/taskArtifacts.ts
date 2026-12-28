import type { ChatMessage, Conversation } from '../../state/AppState'
import type { SketchEvent } from '../../lib/contracts'
import { filesForMessage, fileStateFor, type RunFileDetails } from '../../lib/runSummary'
import { isWithinRoot, relativeToRoot, toAbsolutePath } from '../../editor/paths'

export type TaskArtifact = RunFileDetails & {
  id: string
  root: string | null
  runId: string | null
  state: NonNullable<ChatMessage['filesState']>
  conversation: Pick<Conversation, 'id' | 'title'> | null
  timestamp: number
}

export const ARTIFACT_STATES: Record<TaskArtifact['state'], string> = {
  applied: 'Changed',
  proposed: 'Proposed',
  accepted: 'Accepted',
  undone: 'Undone',
  rejected: 'Rejected',
}

export function artifactsFrom(message: ChatMessage, conversation: Conversation | null, events: readonly SketchEvent[] = []): TaskArtifact[] {
  if (message.role !== 'agent') return []
  return filesForMessage(message, events).map((file) => ({
    ...file,
    id: message.id + ':' + file.path,
    root: message.root ?? conversation?.root ?? null,
    runId: message.runId ?? null,
    state: fileStateFor(file, message.filesState),
    conversation,
    timestamp: message.timestamp,
  }))
}

/** All task files, deduplicated by original absolute path; counts describe the latest run. */
export function latestArtifactsFrom(messages: readonly ChatMessage[], conversation: Conversation | null, events: readonly SketchEvent[] = []): TaskArtifact[] {
  const latest = new Map<string, TaskArtifact>()
  for (const message of messages) {
    for (const item of artifactsFrom(message, conversation, events)) {
      const absolute = item.root === null ? 'unknown:' + item.path : toAbsolutePath(item.root, item.path)
      const key = /^[a-z]:\//i.test(absolute) ? absolute.toLowerCase() : absolute
      const previous = latest.get(key)
      if (!previous || previous.timestamp <= item.timestamp) latest.set(key, item)
    }
  }
  return [...latest.values()].sort((a, b) => b.timestamp - a.timestamp || a.path.localeCompare(b.path))
}

/** Artifacts from nested runs must resolve against their original run folder. */
export function artifactPath(workspace: string | null, item: TaskArtifact): string | null {
  return runFilePath(workspace, item.root, item.path)
}

/** Shared by live and saved file links; a nested task never opens its siblings. */
export function runFilePath(workspace: string | null, root: string | null, file: string): string | null {
  if (workspace === null || root === null || !isWithinRoot(workspace, root)) return null
  const path = toAbsolutePath(root, file)
  return relativeToRoot(root, path) !== '' && isWithinRoot(root, path) ? path : null
}
