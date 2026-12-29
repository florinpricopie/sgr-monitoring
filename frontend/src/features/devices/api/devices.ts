import { z } from 'zod';
import { readGraphQL } from '../../../shared/api/graphql';
import { getJson } from '../../../shared/api/getJson';
import { detailSchema, deviceSchema, historySchema, ownerPreference, statusSchema } from '../model/deviceSchema';
import {
  DeviceCatalog, type DeviceCatalogQuery, type DeviceCatalogQueryVariables,
  DeviceDetail, DeviceHistory, DeviceStatus,
  type DeviceDetailQuery, type DeviceDetailQueryVariables, type DeviceHistoryQuery, type DeviceStatusQuery,
} from './devices.generated';

const catalog = z.object({
  devicesConnection: z.object({
    nodes: deviceSchema.array(),
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().min(1).nullable() }),
  }),
});

export async function listDevices(signal: AbortSignal) {
  const devices: DeviceCatalogQuery['devicesConnection']['nodes'] = [];
  const cursors = new Set<string>();
  const variables: DeviceCatalogQueryVariables = {};
  while (true) {
    signal.throwIfAborted();
    const data = await readGraphQL(DeviceCatalog, variables, signal);
    const { nodes, pageInfo } = catalog.parse(data).devicesConnection;
    devices.push(...nodes);
    if (!pageInfo.hasNextPage) return devices;
    const cursor = pageInfo.endCursor;
    if (!cursor || !nodes.length || cursors.has(cursor)) throw new Error('Invalid catalog page');
    cursors.add(cursor);
    variables.after = cursor;
  }
}

type Detail = NonNullable<DeviceDetailQuery['device']>;
type Status = NonNullable<DeviceStatusQuery['device']>;
type History = NonNullable<DeviceHistoryQuery['device']>;

export async function getDevice(id: string, signal: AbortSignal, previous?: Detail): Promise<Detail> {
  const variables: DeviceDetailQueryVariables = { id };
  async function load<T extends { id: string }>(
    operation: typeof DeviceDetail | typeof DeviceStatus | typeof DeviceHistory, schema: z.ZodType<T>,
  ) {
    const data = await readGraphQL(operation, variables, signal);
    const { device } = z.object({ device: schema }).parse(data);
    if (device.id !== id) throw new Error('Unexpected device');
    return device;
  }

  if (!previous || previous.id !== id) return load<Detail>(DeviceDetail, detailSchema);
  const status = await load<Status>(DeviceStatus, statusSchema);
  if (status.historyRevision === previous.historyRevision) return { ...previous, ...status };

  const history = await load<History>(DeviceHistory, historySchema);
  // Another event arrived between the two transactions. Recover one consistent snapshot.
  if (history.historyRevision !== status.historyRevision) return load<Detail>(DeviceDetail, detailSchema);
  return { ...status, ...history };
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
