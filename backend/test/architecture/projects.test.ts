import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import ts from 'typescript';

function check(project: string, sources: Map<string, string>) {
  const edges = new Map();
  for (const [file, source] of sources) {
    const dependencies: string[] = [];
    edges.set(file, dependencies);
    for (const { fileName: spec } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!spec.startsWith('.')) {
        if (spec.startsWith('/') || /^(backend|frontend|simulator|lambdas)(\/|$)/.test(spec))
          throw Error(`External project: ${file} -> ${spec}`);
        if (project === 'simulator' && !spec.startsWith('node:') && spec !== 'mqtt')
          throw Error(`Simulator dependency: ${spec}`);
        if (project === 'lambdas/realtime' && file.startsWith('src/') &&
            !['@aws-sdk/client-dynamodb', '@aws-sdk/client-apigatewaymanagementapi'].includes(spec))
          throw Error(`Lambda dependency: ${spec}`);
        continue;
      }
      const path = posix.join(posix.dirname(file), spec);
      if (path.startsWith('../') || !path.startsWith('src/') && file.startsWith('src/'))
        throw Error(`Outside source root: ${file} -> ${spec}`);
      if (/\.(css|svg|png|json)$/.test(path)) continue;
      const base = path.replace(/\.js$/, '');
      const target = [path, ...['.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'].map(ext => base + ext)]
        .find(candidate => sources.has(candidate));
      if (!target) throw Error(`Unresolved import: ${file} -> ${spec}`);
      dependencies.push(target);
    }
  }
  const done = new Set();
  const stack = new Set();
  function visit(file: string) {
    if (stack.has(file)) throw Error(`Cycle: ${[...stack, file].join(' -> ')}`);
    if (done.has(file)) return;
    stack.add(file);
    edges.get(file).forEach(visit);
    stack.delete(file);
    done.add(file);
  }
  edges.forEach((_, file) => visit(file));
}

for (const project of ['backend', 'frontend', 'simulator', 'lambdas/realtime']) {
  test(`${project} has isolated, acyclic sources`, () => {
    const root = join(__dirname, '../../../..', project);
    const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
      .filter(f => /\.(tsx?|m?js)$/.test(f)).map(f => 'src/' + f.replaceAll('\\', '/'));
    if (project === 'lambdas/realtime') files.push(...readdirSync(root).filter(f => f.endsWith('.mjs')));
    assert.ok(files.length);
    check(project, new Map(files.map(f => [f, readFileSync(join(root, f), 'utf8')])));
  });
  test(`${project} rejects cycles and imports across projects`, () => {
    assert.throws(() => check(project, new Map([
      ['src/a.ts', "export * from './b'"], ['src/b.ts', "import('./a')"],
    ])), /Cycle/);
    assert.throws(() => check(project, new Map([['src/a.ts', "import '../../backend/src/main'"]])), /Outside/);
  });
}
test('device and socket code cannot import PostgreSQL or provisioning helpers', () => {
  for (const project of ['simulator', 'lambdas/realtime']) {
    assert.throws(() => check(project, new Map([['src/a.ts', "import 'pg'"]])), /dependency/);
    assert.throws(() => check(project, new Map([['src/a.ts', "import '../provision.mjs'"]])), /Outside/);
  }
});
