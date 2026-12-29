import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { ReadinessHandler } from '../application/readiness.handler';

@Controller('ready')
export class ReadinessController {
  constructor(private readonly readiness: ReadinessHandler) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async ready() {
    if (!await this.readiness.execute()) throw new ServiceUnavailableException();
    return { ready: true };
  }
}
