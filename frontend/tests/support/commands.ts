import type { DeviceDetail } from '../../src/features/devices';

type Command = NonNullable<DeviceDetail['latestCommand']>;

export function createCommand(overrides: Partial<Command> = {}): Command {
  return {
    commandId: 'c70a442b-1c9a-4905-b969-4415dea55e41', type: 'setMode', status: 'pending',
    mode: 'maintenance', freezeReason: null, expiresAt: '2026-01-15T10:00:10Z',
    failureReason: null, ...overrides,
  };
}
