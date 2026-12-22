import assert from 'node:assert/strict';
import { test } from 'vitest';
import { checkBoundaries } from '../../../scripts/boundaries.mjs';

function check(file, source) {
  checkBoundaries(new Map([
    ['features/devices/index.ts', "export * from './model/data'"],
    ['features/devices/model/data.ts', 'export type Device = string'],
    ['features/admin/index.ts', ''],
    [file, source],
  ]));
}

test('map can import the device contract through its public entry point', () => {
  check('features/map/index.ts', "import type { Device } from '../devices'");
});

test('shared cannot re-export a feature', () => {
  assert.throws(() => check('shared/api.ts', "export * from '../features/devices'"), /independent/);
});

test('devices cannot import admin', () => {
  assert.throws(() => check('features/devices/api/client.ts', "import '../../admin'"), /Invalid feature/);
});

test('deep imports are rejected for type references and lazy loading', () => {
  for (const code of ["import type { Device } from '../features/devices/model/data'",
    "const load = () => import('../features/devices/model/data')"]) {
    assert.throws(() => check('app/App.tsx', code), /public feature/);
  }
});

test('cycles within the same layer fail', () => {
  assert.throws(() => checkBoundaries(new Map([
    ['features/map/model/a.ts', "import './b'"],
    ['features/map/model/b.ts', "import './a'"],
  ])), /Cycle/);
});

function checkEdge(from, to) {
  checkBoundaries(new Map([
    [`features/admin/${from}/source.ts`, `import '../${to}'`],
    [`features/admin/${to}.ts`, ''],
  ]));
}

test.each([
  ['pages', 'state/hook'], ['pages', 'components/Row'], ['components', 'model/schema'],
  ['state', 'api/client'], ['api', 'model/data'], ['model', 'types'],
])('%s can use %s', (from, to) => checkEdge(from, to));

test.each([
  ['model', 'api/client'], ['api', 'state/hook'], ['state', 'pages/Detail'],
  ['components', 'pages/Detail'], ['components', 'state/hook'], ['pages', 'api/client'],
  ['model', 'index'],
])('%s cannot import %s', (from, to) => {
  assert.throws(() => checkEdge(from, to), /Invalid internal dependency/);
});

test('unknown directories cannot bypass the rules', () => {
  assert.throws(() => checkEdge('misc', 'state/hook'), /Unknown feature layout/);
});
