import { afterEach, expect, test, vi } from 'vitest';
import { restoreCommand, storeCommand } from '../../../src/features/admin/state/pendingCommandStorage';
import { createCommand } from '../../support/commands';

const { commandId } = createCommand();
afterEach(() => { vi.unstubAllGlobals(); });

test('normalizes IDs, isolates devices and clears only the settled command', () => {
  const items = new Map<string, string>();
  vi.stubGlobal('window', { sessionStorage: {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  } });
  storeCommand('one', commandId.toUpperCase());
  expect(restoreCommand('one')).toEqual({ status: 'pending', commandId });
  expect(restoreCommand('two')).toEqual({ status: 'idle' });
  storeCommand('two', commandId);
  storeCommand('one', null);
  expect(restoreCommand('one')).toEqual({ status: 'idle' });
  expect(restoreCommand('two')).toEqual({ status: 'pending', commandId });
});

test('ignores malformed IDs', () => {
  vi.stubGlobal('window', { sessionStorage: { getItem: () => 'broken' } });
  expect(restoreCommand('one')).toEqual({ status: 'idle' });
});

test('blocked storage never prevents tracking in memory', () => {
  vi.stubGlobal('window', { get sessionStorage() { throw new Error('blocked'); } });
  expect(restoreCommand('one')).toEqual({ status: 'idle' });
  expect(() => storeCommand('one', commandId)).not.toThrow();
  expect(() => storeCommand('one', null)).not.toThrow();
});
