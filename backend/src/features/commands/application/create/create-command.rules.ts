import type { CommandRequest } from '../../domain/command';

export class CreateCommandRules {
  // Keep the database CHECK on expires_at in sync with this deadline.
  static readonly lifetimeSeconds = 10;

  static parse(value: unknown): CommandRequest | null {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

    const { type, mode, freezeReason } = value as Record<string, unknown>;
    if (type === 'setMode' && (mode === 'active' || mode === 'maintenance')) {
      if (freezeReason === undefined) return { type, mode };
      if (mode === 'maintenance' && freezeReason === 'waitingForReturo') return { type, mode, freezeReason };
    }

    if (mode === undefined && freezeReason === undefined &&
        (type === 'replaceBag' || type === 'simulateDoorOpen' || type === 'resolveIncident')) {
      return { type };
    }

    return null;
  }
}
