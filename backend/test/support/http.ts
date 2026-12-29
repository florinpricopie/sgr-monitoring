import type { TestContext } from 'node:test';
import { Module, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

export async function startApi(t: TestContext, controller: Type | Type[], ...handlers: object[]) {
  @Module({
    controllers: Array.isArray(controller) ? controller : [controller],
    providers: handlers.map(handler => ({ provide: handler.constructor, useValue: handler })),
  })
  class TestModule {}

  const app = await NestFactory.create(TestModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();

  return (path: string, method = 'GET', body?: unknown) => fetch(base + path, {
    method,
    signal: AbortSignal.timeout(3000),
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
}
