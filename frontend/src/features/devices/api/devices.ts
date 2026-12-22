import { getJson } from '../../../shared/api/getJson';
import { detailSchema, deviceSchema, ownerPreference } from '../model/deviceSchema';

const catalog = deviceSchema.array();

export async function listDevices(signal: AbortSignal) {
  return catalog.parse(await getJson('/api/devices', { signal, cache: 'no-store' }));
}

export async function getDevice(deviceId: string, signal: AbortSignal) {
  const path = `/api/devices/${encodeURIComponent(deviceId)}`;
  const detail = detailSchema.parse(await getJson(path, { signal, cache: 'no-store' }));
  if (detail.id !== deviceId) throw new Error('Unexpected device');
  return detail;
}

export async function saveOwnerLanguage(deviceId: string, language: 'ro' | 'en', signal: AbortSignal) {
  const response = await getJson(`/api/devices/${encodeURIComponent(deviceId)}/owner-language`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language }),
    signal,
  });
  return ownerPreference.parse(response).ownerLanguage;
}
