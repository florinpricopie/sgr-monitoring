import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { ExpirePendingCommandsHandler } from '../application/expire-pending/expire-pending-commands.handler';

@Injectable()
export class CommandExpiryWorker implements BeforeApplicationShutdown {
  private readonly logger = new Logger(CommandExpiryWorker.name);
  private timer?: NodeJS.Timeout;
  private active?: Promise<void>;
  private stopping = false;

  constructor(private readonly handler: ExpirePendingCommandsHandler) {}

  start(): void {
    if (!this.stopping && !this.timer && !this.active) void this.tick();
  }

  private async tick(): Promise<void> {
    try {
      this.active = this.handler.execute();
      await this.active;
    } catch (error) {
      const failures = error instanceof AggregateError ? error.errors : [error];
      for (const failure of failures) this.logger.warn(`Command expiry will retry. ${String(failure)}`);
    } finally {
      this.active = undefined;
      if (!this.stopping) this.timer = setTimeout(() => void this.tick(), 500);
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.timer);
    await this.active?.catch(() => undefined);
  }
}
