import type { CommandState } from '../model/commandReconciliation';

function storageKey(deviceId: string) {
  return `sgr.pending-command.${deviceId}`;
}

export function restoreCommand(deviceId: string): CommandState {
  try {
    const commandId = window.sessionStorage.getItem(storageKey(deviceId));
    if (commandId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(commandId)) {
      return { status: 'pending', commandId: commandId.toLowerCase() };
    }
  } catch {
    // The active screen can track commands even when storage is disabled.
  }

  return { status: 'idle' };
}

export function storeCommand(deviceId: string, commandId: string | null) {
  try {
    if (commandId) {
      window.sessionStorage.setItem(storageKey(deviceId), commandId);
    } else {
      window.sessionStorage.removeItem(storageKey(deviceId));
    }
  } catch {
    // Persistence is only needed across navigation and reloads.
  }
}
