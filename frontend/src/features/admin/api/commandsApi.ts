import type { CommandRequest } from '../model/commandRequest';
import { commandReceipt } from '../../devices';
import { getJson, HttpError } from '../../../shared/api/getJson';

function commandsPath(deviceId: string) {
  return `/api/devices/${encodeURIComponent(deviceId)}/commands`;
}

export async function submitCommand(deviceId: string, request: CommandRequest, signal: AbortSignal) {
  // Both acceptance and conflict identify the command we should track.
  const response = await getJson(commandsPath(deviceId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  }, [409]);

  const receipt = commandReceipt.safeParse(response);
  if (receipt.success) return receipt.data.commandId;
  if (response && typeof response === 'object' && 'code' in response && response.code === 'COMMAND_PENDING') {
    throw new HttpError(409, commandsPath(deviceId), response.code);
  }
  throw receipt.error;
}
