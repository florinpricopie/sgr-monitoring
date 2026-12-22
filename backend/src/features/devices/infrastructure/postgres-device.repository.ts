import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import type { DeviceRepository, DeviceSummary } from '../application/device.repository';

@Injectable()
export class PostgresDeviceRepository implements DeviceRepository {
  constructor(private readonly database: DatabaseService) {}

  async list(): Promise<DeviceSummary[]> {
    const { rows } = await this.database.query<DeviceSummary>('SELECT * FROM device_summaries ORDER BY id');
    return rows;
  }
}
