import type { FreezeReason, Mode } from './device-mode';

export interface CommandStatus {
  commandId: string;
  type: 'setMode' | 'replaceBag' | 'simulateDoorOpen' | 'resolveIncident';
  status: 'pending' | 'applied' | 'failed' | 'expired';
  mode: Mode | null;
  freezeReason: FreezeReason | null;
  expiresAt: string;
  reasonCode?: ReasonCode;
  failureReason: string | null;
}

export function isCommandId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 &&
    /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(value);
}

// New failures store the code in failure_reason. Older rows contain a device message.
const legacyReasons = {
  COMMAND_EXPIRED: 'Comanda a expirat înainte de aplicare.',
  FILL_THRESHOLD_NOT_REACHED: 'Aparatul nu a ajuns la pragul de umplere.',
  DEVICE_NOT_ACCEPTING: 'Simularea cere un aparat care acceptă ambalaje.',
  NO_OPEN_INCIDENT: 'Aparatul nu are un incident deschis.',
  UNKNOWN_COMMAND: 'Comandă necunoscută.',
} as const;

type ReasonCode = keyof typeof legacyReasons;

export function isReasonCode(value: unknown): value is ReasonCode {
  return typeof value === 'string' && Object.hasOwn(legacyReasons, value);
}

export function withFailureCode(command: CommandStatus): CommandStatus {
  const reason = command.failureReason;
  if (command.status !== 'failed' || !reason) return command;
  const reasonCode = isReasonCode(reason) ? reason
    : (Object.keys(legacyReasons) as ReasonCode[]).find(code => legacyReasons[code] === reason);
  return reasonCode ? { ...command, reasonCode, failureReason: legacyReasons[reasonCode] } : command;
}
