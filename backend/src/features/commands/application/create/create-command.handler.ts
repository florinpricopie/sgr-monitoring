import type { CommandPublisher } from '../command-publisher';
import type { CommandRepository, CreationResult } from '../command.repository';
import type { CreateCommand } from './create-command.command';
import { CreateCommandRules } from './create-command.rules';

export class CreateCommandHandler {
  constructor(private readonly repository: CommandRepository, private readonly publisher: CommandPublisher) {}

  async execute({ deviceId, request }: CreateCommand): Promise<CreationResult | { kind: 'invalid-command' }> {
    const parsed = CreateCommandRules.parse(request);
    if (!parsed) return { kind: 'invalid-command' };
    if (deviceId.includes('\0')) return { kind: 'device-not-found' };

    const result = await this.repository.create(deviceId, parsed, CreateCommandRules.lifetimeSeconds);
    if (result.kind === 'created') this.publisher.publish(result.command);
    return result;
  }
}
