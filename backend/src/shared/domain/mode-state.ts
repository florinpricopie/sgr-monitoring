import { isCommandId } from './command-status';
import type { FreezeReason, Mode } from './device-mode';

export interface ModeState {
  mode: Mode;
  freezeReason: FreezeReason | null;
  version: number;
  commandId: string | null;
}

export function parseModeState(value: unknown): ModeState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { mode, freezeReason, version, commandId } = value as Record<string, unknown>;
  if (mode !== 'active' && mode !== 'maintenance') return null;
  if (freezeReason !== null && !(mode === 'maintenance' && freezeReason === 'waitingForReturo')) return null;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null;
  if (version === 0 && commandId === null) return { mode, freezeReason, version, commandId };
  if (version === 0 || !isCommandId(commandId)) return null;
  return { mode, freezeReason, version, commandId: commandId.toLowerCase() };
}
