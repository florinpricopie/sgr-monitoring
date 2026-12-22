import type { ModeState } from '../../domain/mode-state';

export function reconcileMode(current: ModeState | null, incoming: ModeState) {
  if (!current) return 'advance';
  if (incoming.version < current.version) return 'stale';
  if (incoming.version > current.version) {
    return incoming.commandId === current.commandId ? 'conflict' : 'advance';
  }
  return incoming.mode === current.mode && incoming.freezeReason === current.freezeReason &&
    incoming.commandId === current.commandId ? 'duplicate' : 'conflict';
}
