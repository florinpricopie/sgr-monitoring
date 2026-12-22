import { expect, test } from 'vitest';
import { newestDevice, replaceDevice } from '../../../src/features/devices/model/reconciliation';
import { createDevice } from '../../support/devices';

test.each(['http', 'socket'] as const)('orders %s snapshots by version', source => {
  const current = createDevice({ version: 4 });
  const incoming = createDevice({ version: 5 });
  expect(newestDevice(undefined, incoming, source)).toBe(incoming);
  expect(newestDevice(current, incoming, source)).toBe(incoming);
  expect(newestDevice(incoming, current, source)).toBe(incoming);
});

test('HTTP refreshes an equal version and socket replays preserve identity', () => {
  const current = createDevice();
  const incoming = createDevice({ mode: 'maintenance' });
  expect(newestDevice(current, incoming, 'http')).toBe(incoming);
  expect(newestDevice(current, incoming, 'socket')).toBe(current);
});

test('only known devices are replaced and the previous catalog remains intact', () => {
  const first = createDevice();
  const other = createDevice({ id: 'sgr-02' });
  const catalog = [first, other];
  const update = createDevice({ version: 2 });
  const result = replaceDevice(catalog, update);
  expect(result[0]).toBe(update);
  expect(result[1]).toBe(other);
  expect(catalog[0]).toBe(first);
  expect(replaceDevice(catalog, createDevice({ id: 'unknown' }))).toBe(catalog);
});
