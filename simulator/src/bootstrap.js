import { readFileSync } from 'node:fs';

const query = readFileSync(new URL('./bootstrap.graphql', import.meta.url), 'utf8').trim();

export function bootstrapUrl({ BACKEND_GRAPHQL_URL: url, BACKEND_DEVICES_URL: legacy }) {
  if (url === undefined) {
    if (legacy !== undefined) throw new Error('Replace BACKEND_DEVICES_URL with BACKEND_GRAPHQL_URL');
    return undefined;
  }
  if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
    throw new Error('BACKEND_GRAPHQL_URL must be an absolute HTTP or HTTPS URL');
  }
  return url;
}

export async function bootstrapDevices(profiles, store, url) {
  if (!url) return;
  for (const profile of profiles) {
    const { id } = profile;
    if (store.readDeviceState(id)?.modeVersion != null) continue;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { id } }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Could not load mode for ${id}: HTTP ${response.status}`);
    const result = await response.json();
    const device = result?.data?.device;
    if (result?.errors != null || device?.id !== id) throw new Error(`Invalid device response for ${id}`);
    const { mode, freezeReason, modeVersion, lastModeCommandId } = device;
    if (!['active', 'maintenance'].includes(mode) ||
        !(freezeReason === null || (mode === 'maintenance' && freezeReason === 'waitingForReturo')) ||
        !(modeVersion === null || (Number.isSafeInteger(modeVersion) && modeVersion >= 0)) ||
        (modeVersion > 0 ? typeof lastModeCommandId !== 'string' : lastModeCommandId !== null)) {
      throw new Error(`Invalid device state for ${id}`);
    }
    profile.bootstrap = { mode, freezeReason, modeVersion, lastModeCommandId };
  }
}
