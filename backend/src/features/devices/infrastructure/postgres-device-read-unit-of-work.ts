import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import type { DeviceDetailReader, DeviceReadUnitOfWork } from '../application/get-device-detail/device-read-unit-of-work';
import { PostgresDeviceDetailReader } from './postgres-device-detail.reader';

@Injectable()
export class PostgresDeviceReadUnitOfWork implements DeviceReadUnitOfWork {
  constructor(private readonly database: DatabaseService) {}

  run<T>(deviceId: string, read: (reader: DeviceDetailReader) => Promise<T>): Promise<T> {
    return this.database.transaction(async client => {
      await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      return read(new PostgresDeviceDetailReader(client, deviceId));
    });
  }
}
