import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const root = join(__dirname, '../../../src');
const allowed: Record<string, string[]> = {
  domain: ['domain'],
  application: ['domain', 'application'],
  graphql: ['domain', 'application', 'graphql', 'package:@nestjs/common', 'package:graphql', 'package:graphql-http', 'package:node:http'],
  http: ['domain', 'application', 'http', 'package:@nestjs/common'],
  mqtt: ['domain', 'application', 'mqtt', 'mqtt-client', 'package:@nestjs/common'],
  infrastructure: ['domain', 'application', 'infrastructure', 'mqtt-client', 'package:@nestjs/common', 'package:pg', 'package:mqtt', 'package:node:crypto', 'package:@aws-sdk/client-sqs'],
  module: ['domain', 'application', 'http', 'graphql', 'mqtt', 'infrastructure', 'package:@nestjs/common'],
  'mqtt-client': [],
};

function layerOf(path: string) {
  if (path.startsWith('shared/graphql/')) return 'graphql';
  if (path.startsWith('shared/http/')) return 'http';
  if (path.startsWith('shared/application/')) return 'application';
  if (path.startsWith('shared/domain/')) return 'domain';
  if (path.replace(/\.ts$/, '') === 'shared/mqtt-client') return 'mqtt-client';
  if (path.startsWith('infrastructure/')) return 'infrastructure';
  const [folder, , layer] = path.split('/');
  if (folder === 'features') return layer?.endsWith('.module.ts') ? 'module' : layer;
}

function violations(file: string, source: string) {
  if (file === 'app.module.ts' || file === 'main.ts') return [];
  const layer = layerOf(file);
  if (!layer || !Object.hasOwn(allowed, layer)) return [`Unclassified source: ${file}`];

  // Check source imports before TypeScript erases type-only dependencies.
  const errors: string[] = [];
  const adapter = /\.(controller|subscriber|resolver)\.ts$/.test(file);
  const rules = file.endsWith('.rules.ts');
  for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
    const local = fileName.startsWith('.');
    const path = local ? posix.join(posix.dirname(file), fileName) : fileName;
    const target = local ? layerOf(path) : `package:${path}`;
    const foreign = path.startsWith('features/') && !file.startsWith(`features/${path.split('/')[1]}/`);
    const bypass = (adapter || layer === 'graphql') && target === 'application' && !path.endsWith('.handler');
    if (foreign || bypass || !target || !allowed[layer].includes(target)) errors.push(`${file} imports ${fileName}`);
  }

  if (adapter || rules || file.endsWith('.handler.ts')) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    let executesHandler = false;
    function inspect(node: ts.Node) {
      if (rules && ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
        errors.push(`${file} rules may only import types`);
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        if (method === 'execute') executesHandler = true;
        if (method === 'query') errors.push(`${file} calls query directly`);
      }
      if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) &&
          /^\s*(?:SELECT\b|INSERT INTO\b|UPDATE\s+\w+\s+SET\b|DELETE FROM\b|WITH\s+\w+\s+AS\b)/i.test(node.text)) {
        errors.push(`${file} contains SQL`);
      }
      ts.forEachChild(node, inspect);
    }
    inspect(tree);
    if (adapter && !executesHandler) errors.push(`${file} must delegate to a handler`);
  }
  return errors;
}

test('features are isolated and dependencies point inward within each feature', () => {
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'));
  const errors = files.flatMap(file => violations(file.replaceAll('\\', '/'), readFileSync(join(root, file), 'utf8')));
  assert.deepEqual(errors, []);
});

test('reject outward dependencies, direct database access and cross-feature imports', () => {
  for (const [file, source] of [
    ['features/commands/domain/command.ts', "import type { CommandRepository } from '../application/command.repository'"],
    ['shared/application/device-change-publisher.ts', "import { SQSClient } from '@aws-sdk/client-sqs'"],
    ['features/commands/application/create.ts', "import { Injectable } from '@nestjs/common'"],
    ['features/commands/application/create.ts', "export * from '../infrastructure/postgres-command.repository'"],
    ['features/devices/http/controller.ts', "import { Pool } from 'pg'"],
    ['features/events/mqtt/subscriber.ts', "import '../../../infrastructure/database/database.service'"],
    ['features/events/mqtt/subscriber.ts', "import 'mqtt'"],
    ['features/events/infrastructure/postgres-event.repository.ts', "import '../http/controller'"],
    ['features/events/application/record.ts', "import type { Device } from '../../devices/application/device.repository'"],
    ['features/events/device-events.module.ts', "import '../commands/infrastructure/postgres-command.repository'"],
    ['shared/domain/device-mode.ts', "import '../../features/commands/domain/command'"],
    ['infrastructure/mqtt/service.ts', "import '../../features/events/application/record'"],
  ]) {
    assert.equal(violations(file, source).length, 1, source);
  }
});

test('adapters delegate to handlers and business decisions stay independent of persistence', () => {
  for (const [file, source] of [
    ['features/devices/graphql/devices.resolver.ts', "import { DeviceRepository } from '../application/device.repository'; handler.execute()"],
    ['features/devices/graphql/devices.resolver.ts', 'repository.list()'],
    ['features/devices/graphql/devices.resolver.ts', 'handler.execute(); client.query(sql)'],
    ['features/devices/http/devices.controller.ts', "import { DeviceRepository } from '../application/device.repository'; handler.execute()"],
    ['features/events/mqtt/device-events.subscriber.ts', 'events.record(event)'],
    ['features/events/application/record/record.rules.ts', "import { client } from '../event.repository'"],
    ['features/commands/application/create/create.handler.ts', 'client.query(statement)'],
    ['features/commands/application/create/create.handler.ts', 'const sql = `SELECT * FROM devices`'],
  ]) {
    assert.ok(violations(file, source).length > 0, file);
  }
});
