export const commandTopic = 'sgr/devices/+/commands';

const commandTopicPattern = /^sgr\/devices\/([^/]+)\/commands$/u;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
const deviceActions = new Set(['replaceBag', 'simulateDoorOpen', 'resolveIncident']);

export function parseCommandDeviceId(topic) {
  return commandTopicPattern.exec(topic)?.[1];
}

export function parseCommand(payload) {
  if (payload.byteLength > 4096) return null;

  let command;
  try {
    command = JSON.parse(utf8Decoder.decode(payload));
  } catch {
    return null;
  }

  if (command === null || typeof command !== 'object' || Array.isArray(command)) return null;

  const { commandId, type, mode, freezeReason, expiresAt } = command;
  if (
    typeof commandId !== 'string' || commandId.length !== 36 || !uuidPattern.test(commandId) ||
    typeof expiresAt !== 'string'
  ) {
    return null;
  }

  const fieldCount = Object.keys(command).length;
  if (type === 'setMode') {
    if (mode !== 'active' && mode !== 'maintenance') return null;
    if (freezeReason !== undefined && (freezeReason !== 'waitingForReturo' || mode !== 'maintenance')) return null;
    if (fieldCount !== (freezeReason === undefined ? 4 : 5)) return null;
  } else if (!deviceActions.has(type) || fieldCount !== 3) {
    return null;
  }

  const expiry = new Date(expiresAt);
  if (!Number.isFinite(expiry.getTime())) return null;

  const canonicalExpiry = expiry.toISOString();
  if (expiresAt !== canonicalExpiry && expiresAt !== canonicalExpiry.replace('.000Z', 'Z')) return null;

  const parsed = { commandId: commandId.toLowerCase(), type, expiresAt: expiry.getTime() };
  return type === 'setMode' ? { ...parsed, mode, freezeReason: freezeReason ?? null } : parsed;
}
