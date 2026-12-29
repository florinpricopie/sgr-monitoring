import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startCommandsApi } from './commands-api.fixture';

const commandId = 'c70a442b-1c9a-4905-b969-4415dea55e41';

test('POST accepts a Freeze command with the RetuRO reason', async (t) => {
  const command = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' } as const;
  const create = t.mock.fn(async () => ({
    kind: 'created' as const,
    command: { ...command, commandId, deviceId: 'sgr-02', expiresAt: new Date() },
  }));
  const api = await startCommandsApi(t, { create });

  const response = await api.post(command);

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { commandId });
  assert.deepEqual(create.mock.calls.map(({ arguments: args }) => args), [['sgr-02', command, 10]]);
});

test('POST rejects inconsistent command fields before calling the creator', async (t) => {
  const create = t.mock.fn(async () => { throw Error('Unexpected create'); });
  const api = await startCommandsApi(t, { create });
  const invalidCommands = [
    { type: 'setMode', mode: 'active', freezeReason: 'waitingForReturo' },
    { type: 'setMode', mode: 'freeze' },
    { type: 'replaceBag', mode: 'active' },
    { type: 'unrecognized' },
  ];

  for (const command of invalidCommands) {
    const response = await api.post(command);
    assert.equal(response.status, 400, JSON.stringify(command));
    const error = await response.json();
    assert.equal(error.code, 'INVALID_COMMAND');
    assert.equal(error.message, 'Invalid device command');
  }
  assert.equal(create.mock.callCount(), 0);
});

test('POST returns the current command ID on conflict', async (t) => {
  const api = await startCommandsApi(t, { create: async () => ({ kind: 'conflict', commandId }) });

  const response = await api.post({ type: 'replaceBag' });

  assert.equal(response.status, 409);
  const conflict = await response.json();
  assert.equal(conflict.code, 'COMMAND_PENDING');
  assert.equal(conflict.commandId, commandId);
});

test('POST returns 404 when the device is absent', async (t) => {
  const api = await startCommandsApi(t, { create: async () => ({ kind: 'device-not-found' }) });

  const response = await api.post({ type: 'simulateDoorOpen' });

  assert.equal(response.status, 404);
  const error = await response.json();
  assert.equal(error.code, 'DEVICE_NOT_FOUND');
  assert.equal(error.message, 'Device not found');
});
