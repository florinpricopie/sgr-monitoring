import { Injectable } from '@nestjs/common';
import { DeviceChangeOutbox } from '../../../infrastructure/database/device-change-outbox';
import type { NotificationLanguage } from '../../../shared/domain/device-notification';
import type { OwnerLanguageWriter } from '../application/device.repository';

@Injectable()
export class PostgresOwnerLanguageWriter implements OwnerLanguageWriter {
  constructor(private readonly outbox: DeviceChangeOutbox) {}

  setOwnerLanguage(deviceId: string, language: NotificationLanguage): Promise<boolean> {
    return this.outbox.transaction(deviceId, async (client, markChanged) => {
      const { rows: [result] } = await client.query<{ found: boolean; changed: boolean }>(`
        WITH updated AS (
          UPDATE devices SET owner_language = $2 WHERE id = $1 AND owner_language <> $2 RETURNING id
        )
        SELECT EXISTS (SELECT 1 FROM devices WHERE id = $1) AS found,
               EXISTS (SELECT 1 FROM updated) AS changed
      `, [deviceId, language]);
      if (result.changed) markChanged('detail');
      return result.found;
    });
  }
}
