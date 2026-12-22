export type CommandRequest =
  | { type: 'setMode'; mode: 'active' }
  | { type: 'setMode'; mode: 'maintenance'; freezeReason?: 'waitingForReturo' }
  | { type: 'replaceBag' | 'simulateDoorOpen' | 'resolveIncident' };
