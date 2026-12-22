import { parseModeState } from '../../../shared/domain/mode-state';
import { isCommandId, isReasonCode } from '../../../shared/domain/command-status';
import type { CommandResult } from '../application/command.repository';

const topicPattern = /^sgr\/devices\/([^/\u0000]+)\/command-results$/u;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export function parseCommandResult(topic: string, payload: Buffer): CommandResult | null {
  const match = topicPattern.exec(topic);
  if (!match || payload.byteLength > 4096) return null;

  let result: unknown;
  try {
    result = JSON.parse(utf8Decoder.decode(payload));
  } catch {
    return null;
  }

  if (typeof result !== 'object' || result === null || Array.isArray(result)) return null;

  const { commandId, status, reason, reasonCode, modeState } = result as Record<string, unknown>;
  if (!isCommandId(commandId)) return null;

  const deviceId = match[1];
  if (modeState !== undefined) {
    const state = parseModeState(modeState);
    if (!state || status !== 'applied' || state.commandId !== commandId.toLowerCase() ||
      reasonCode !== undefined || reason !== undefined) return null;
    return { deviceId, commandId, status, reason: null, modeState: state };
  }
  if (reasonCode !== undefined) {
    if (status !== 'failed' || !isReasonCode(reasonCode)) return null;
    return { deviceId, commandId, status, reason: reasonCode };
  }
  if (status === 'applied') return { deviceId, commandId, status, reason: null };
  if (
    status === 'failed' && typeof reason === 'string' &&
    reason.trim().length > 0 && reason.length <= 512 &&
    !/[\u0000\uD800-\uDFFF]/u.test(reason)
  ) {
    return { deviceId, commandId, status, reason };
  }

  return null;
}
