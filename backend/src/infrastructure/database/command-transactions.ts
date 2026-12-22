import { ExpireCommandHandler } from '../../shared/application/expire/expire-command.handler';
import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DeviceChangeOutbox, type MarkChanged } from './device-change-outbox';

type Attempt<Result> = { result: Result } | { waitFor: Promise<unknown> };
type CommandTransaction<Result> = (client: PoolClient, markChanged: MarkChanged) => Promise<Result>;

@Injectable()
export class CommandTransactions {
  private readonly expiry = new ExpireCommandHandler();
  private readonly inFlightResults = new Map<string, Set<Promise<void>>>();

  constructor(private readonly outbox: DeviceChangeOutbox) {}

  async expireAndRun<Result>(deviceId: string, missing: Result, run: CommandTransaction<Result>): Promise<Result> {
    while (true) {
      const attempt = await this.outbox.transaction<Attempt<Result>>(deviceId, async (client, markChanged) => {
        if (!await this.lockDevice(client, deviceId)) return { result: missing };

        const inFlight = await this.expirePending(client, deviceId, markChanged);
        // Release the device lock before waiting for a previously received result.
        if (inFlight) return { waitFor: Promise.allSettled(inFlight) };
        return { result: await run(client, markChanged) };
      });

      if ('result' in attempt) return attempt.result;
      await attempt.waitFor;
    }
  }

  // The worker can defer busy devices until its next pass instead of blocking the batch.
  async tryExpire(deviceId: string): Promise<void> {
    await this.outbox.transaction(deviceId, async (client, markChanged) => {
      const locked = await client.query('SELECT id FROM devices WHERE id = $1 FOR UPDATE SKIP LOCKED', [deviceId]);
      if (locked.rowCount) await this.expirePending(client, deviceId, markChanged);
    });
  }

  private async expirePending(client: PoolClient, deviceId: string, markChanged: MarkChanged) {
    // Compare both timestamps on the database clock, preserving sub-millisecond precision.
    const { rows: [pending] } = await client.query<{ id: string; remainingMs: number }>(`
      SELECT id, (extract(epoch FROM expires_at - clock_timestamp()) * 1000)::float8 AS "remainingMs"
      FROM device_commands WHERE device_id = $1 AND status_id = 1
    `, [deviceId]);

    if (pending) {
      const inFlight = this.inFlightResults.get(this.resultKey(deviceId, pending.id));
      const decision = await this.expiry.execute({
        remainingMs: pending.remainingMs, resultInFlight: Boolean(inFlight),
      }, async () => {
        const { rowCount } = await client.query(`
          UPDATE device_commands SET status_id = 4
          WHERE id = $1 AND status_id = 1 AND expires_at <= clock_timestamp()
        `, [pending.id]);
        if (rowCount) markChanged('detail');
      });

      if (decision === 'wait') return inFlight;
    }
  }

  finalize(deviceId: string, commandId: string, run: CommandTransaction<void>): Promise<void> {
    const key = this.resultKey(deviceId, commandId);
    const inFlight = this.inFlightResults.get(key) ?? new Set<Promise<void>>();
    const transaction = this.outbox.transaction(deviceId, async (client, markChanged) => {
      if (await this.lockDevice(client, deviceId)) await run(client, markChanged);
    });

    inFlight.add(transaction);
    this.inFlightResults.set(key, inFlight);
    const remove = () => {
      inFlight.delete(transaction);
      if (inFlight.size === 0) this.inFlightResults.delete(key);
    };
    void transaction.then(remove, remove);
    return transaction;
  }

  private async lockDevice(client: PoolClient, deviceId: string): Promise<boolean> {
    const { rowCount } = await client.query('SELECT id FROM devices WHERE id = $1 FOR UPDATE', [deviceId]);
    return Boolean(rowCount);
  }

  private resultKey(deviceId: string, commandId: string): string {
    return `${deviceId}/${commandId.toLowerCase()}`;
  }
}
