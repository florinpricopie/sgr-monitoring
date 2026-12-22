import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const files = execFileSync('git', ['ls-files', '-z'], {
  cwd: new URL('../../', import.meta.url), encoding: 'utf8',
}).split('\0');

test('Docker Node stages and installed Node types match the CI runtime major', () => {
  const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
  const ci = parse(read('.github/workflows/ci.yml'));
  const versions = Object.values(ci.jobs).flatMap(job => job.steps ?? [])
    .filter(step => step.uses?.startsWith('actions/setup-node@'))
    .map(step => String(step.with['node-version']));
  assert.ok(versions.length);
  const [major] = versions;
  assert.match(major, /^\d+$/);
  for (const version of versions) assert.equal(version, major);
  for (const file of files.filter(path => path.endsWith('/Dockerfile'))) {
    for (const match of read(file).matchAll(/^FROM\s+node:([^\s]+)/gim)) {
      assert.equal(match[1].split(/[.-]/)[0], major, file);
    }
  }
  for (const project of ['backend', 'frontend']) {
    const lock = JSON.parse(read(project + '/package-lock.json'));
    assert.equal(lock.packages['node_modules/@types/node'].version.split('.')[0], major, project);
  }
});
