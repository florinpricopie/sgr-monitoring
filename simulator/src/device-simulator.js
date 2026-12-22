import { EventTypeId } from './event-types.js';

const fullThreshold = 95;

function snapshot({ mode, freezeReason, modeVersion, lastModeCommandId }) {
  return { mode, freezeReason, version: modeVersion, commandId: lastModeCommandId };
}

export class DeviceSimulator {
  #fillIncrement;
  #store;
  #state;

  constructor(id, { initialFillPercent, fillIncrement, initialMode = 'active', bootstrap }, store) {
    this.id = id;
    this.#fillIncrement = fillIncrement;
    this.#store = store;
    const saved = store.readDeviceState(id);
    if (saved?.modeVersion != null) {
      this.#state = saved;
      return;
    }

    // Old SQLite rows know the actual mode but never stored the pickup reason.
    const mode = saved?.mode ?? bootstrap?.mode ?? initialMode;
    if (bootstrap?.modeVersion != null && bootstrap.mode !== mode) {
      throw new Error(`Conflicting legacy and versioned state for ${id}`);
    }
    this.#state = {
      fillPercent: saved?.fillPercent ?? initialFillPercent,
      incidentLocked: saved?.incidentLocked ?? false,
      mode,
      freezeReason: mode === bootstrap?.mode ? bootstrap.freezeReason : null,
      modeVersion: bootstrap?.modeVersion ?? 0,
      lastModeCommandId: bootstrap?.lastModeCommandId ?? null,
    };
    // A replacement store can receive the last command again from the persistent MQTT session.
    const commandId = this.#state.lastModeCommandId;
    const commandResult = commandId && !store.readCommandResult(id, commandId)
      ? { commandId, status: 'applied', modeState: this.modeState }
      : undefined;
    store.recordTransition(id, { state: this.#state, commandResult });
  }

  get modeState() {
    return snapshot(this.#state);
  }

  get fillPercent() {
    return this.#state.fillPercent;
  }

  get incidentLocked() {
    return this.#state.incidentLocked;
  }

  get #isFull() {
    return this.fillPercent > fullThreshold;
  }

  get #isAccepting() {
    return this.#state.mode === 'active' && !this.#isFull && !this.incidentLocked;
  }

  step() {
    if (!this.#isAccepting) return;

    const fillPercent = Math.min(100, this.fillPercent + this.#fillIncrement);
    const state = { ...this.#state, fillPercent };
    const eventTypeId = fillPercent > fullThreshold ? EventTypeId.ContainerFull : undefined;
    this.#store.recordTransition(this.id, { state, eventTypeId });
    this.#state = state;
  }

  applyCommand({ commandId, type, mode, freezeReason = null, expiresAt }) {
    const previousResult = this.#store.readCommandResult(this.id, commandId);
    if (previousResult) return previousResult;

    let reasonCode;
    let state;
    let eventTypeId;
    if (Date.now() >= expiresAt) {
      reasonCode = 'COMMAND_EXPIRED';
    } else {
      switch (type) {
        case 'setMode':
          state = {
            ...this.#state, mode, freezeReason,
            modeVersion: this.#state.modeVersion + 1, lastModeCommandId: commandId,
          };
          if (!Number.isSafeInteger(state.modeVersion)) throw new Error('Mode version exhausted');
          break;
        case 'replaceBag':
          if (this.#isFull) {
            state = { ...this.#state, fillPercent: 0 };
            eventTypeId = EventTypeId.ContainerEmptied;
          } else {
            reasonCode = 'FILL_THRESHOLD_NOT_REACHED';
          }
          break;
        case 'simulateDoorOpen':
          if (this.#isAccepting) {
            state = { ...this.#state, incidentLocked: true };
            eventTypeId = EventTypeId.SuspectedTampering;
          } else {
            reasonCode = 'DEVICE_NOT_ACCEPTING';
          }
          break;
        case 'resolveIncident':
          if (this.incidentLocked) {
            state = { ...this.#state, incidentLocked: false };
          } else {
            reasonCode = 'NO_OPEN_INCIDENT';
          }
          break;
        default:
          reasonCode = 'UNKNOWN_COMMAND';
      }
    }

    const commandResult = reasonCode ? { commandId, status: 'failed', reasonCode } : { commandId, status: 'applied' };
    if (state && type === 'setMode') commandResult.modeState = snapshot(state);
    this.#store.recordTransition(this.id, { state, eventTypeId, commandResult });
    if (state) {
      if (state.mode !== this.#state.mode) console.info(`Set ${this.id} mode to ${state.mode}.`);
      this.#state = state;
    }
    return commandResult;
  }
}
