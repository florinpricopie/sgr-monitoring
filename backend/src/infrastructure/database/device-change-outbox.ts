import { BeforeApplicationShutdown, Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DeviceChangePublisher, type DeviceChange } from '../../shared/application/device-change-publisher';
import { DatabaseService } from './database.service';

export type MarkChanged = (view: 'summary' | 'detail') => void;

@Injectable()
export class DeviceChangeOutbox implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(DeviceChangeOutbox.name);
  private timer?: NodeJS.Timeout;
  private active?: Promise<boolean>;
  private stopping = false;

  constructor(
    private readonly database: DatabaseService,
    @Inject(DeviceChangePublisher) private readonly publisher: DeviceChangePublisher | null,
  ) {}

  transaction<T>(deviceId: string, run: (client: PoolClient, markChanged: MarkChanged) => Promise<T>): Promise<T> {
    return this.database.transaction(async client => {
      let changed = false;
      let includeSummary = false;
      const result = await run(client, view => {
        changed = true;
        includeSummary ||= view === 'summary';
      });
      // Serialize writers on this device before capturing the snapshot in the next statement.
      if (includeSummary) {
        await client.query('UPDATE devices SET summary_version = summary_version + 1 WHERE id = $1', [deviceId]);
      }
      if (changed && this.publisher) {
        await client.query(`
          INSERT INTO device_change_outbox (device_id, summary)
          VALUES ($1, CASE WHEN $2 THEN
            (SELECT to_jsonb(snapshot) FROM device_summaries AS snapshot WHERE id = $1)
          END)
        `, [deviceId, includeSummary]);
      }
      return result;
    });
  }

  async deliverOne(): Promise<boolean> {
    if (!this.publisher) return false;
    // Claim briefly without holding a connection during SQS I/O. A crash releases
    // the message automatically after the lease, with the same event ID.
    const { rows: [change] } = await this.database.query<{ id: string; deviceId: string; summary: DeviceChange['summary'] | null }>(`
      UPDATE device_change_outbox SET available_at = now() + interval '10 seconds'
      WHERE id = (
        SELECT id FROM device_change_outbox WHERE available_at <= now()
        ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id, device_id AS "deviceId", summary
    `);
    if (!change) return false;
    const { id, deviceId, summary } = change;
    await this.publisher.publish({ type: 'device.changed', id, deviceId, ...(summary && { summary }) });
    await this.database.query('DELETE FROM device_change_outbox WHERE id = $1', [change.id]);
    return true;
  }

  onApplicationBootstrap(): void {
    if (this.publisher) void this.tick();
  }

  private async tick(): Promise<void> {
    let delay = 500;
    try {
      this.active = this.deliverOne();
      if (await this.active) delay = 0;
    } catch (error) {
      this.logger.warn(`Device change delivery failed, will retry: ${String(error)}`);
      delay = 2_000;
    }
    if (!this.stopping) this.timer = setTimeout(() => void this.tick(), delay);
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.timer);
    await this.active?.catch(() => undefined);
  }
}
