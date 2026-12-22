import type { CommandExpiry } from '../command.repository';

export class ExpirePendingCommandsHandler {
  constructor(private readonly commands: CommandExpiry) {}

  async execute(): Promise<void> {
    const devices = await this.commands.overdueDevices(50);
    const failures: unknown[] = [];
    for (const deviceId of devices) {
      try {
        await this.commands.tryExpire(deviceId);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Some commands could not be expired');
  }
}
