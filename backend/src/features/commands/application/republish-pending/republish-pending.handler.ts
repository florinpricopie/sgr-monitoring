import type { CommandPublisher } from '../command-publisher';
import type { CommandRepository } from '../command.repository';

export class RepublishPendingHandler {
  constructor(private readonly repository: CommandRepository, private readonly publisher: CommandPublisher) {}

  async execute(): Promise<void> {
    for (const command of await this.repository.listPending()) this.publisher.publish(command);
  }
}
