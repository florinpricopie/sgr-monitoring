import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function run(t, tool, response, status = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'sgr-policy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const trivy = tool === 'trivy';
  writeFileSync(join(dir, tool), `#!/bin/sh
${trivy ? 'while [ "$1" != --output ]; do shift; done; exec > "$2"' : ''}
echo "$REPORT"
exit "$STATUS"
`, { mode: 0o755 });
  const result = spawnSync('bash', ['.github/scripts/' + (trivy ? 'scan-images' : 'audit') + '.sh', dir], {
    cwd: new URL('../../', import.meta.url),
    env: { ...process.env, PATH: dir + ':' + process.env.PATH, COMPOSE_PROJECT_NAME: 'fixture',
      REPORT: JSON.stringify(response), STATUS: String(status) },
  });
  return result.status;
}

test('npm blocks moderate or higher and rejects missing reports or scanner failure', t => {
  for (const severity of ['low', 'moderate', 'high', 'critical']) {
    const counts = { low: 0, moderate: 0, high: 0, critical: 0, info: 0, total: 1, [severity]: 1 };
    assert.equal(run(t, 'npm', { metadata: { vulnerabilities: counts } }), severity === 'low' ? 0 : 1);
  }
  assert.equal(run(t, 'npm', {}), 1);
  assert.equal(run(t, 'npm', {}, 2), 1);
});

test('image gate requires a scan and blocks fixable high and critical findings', t => {
  for (const [Severity, FixedVersion, expected] of [['MEDIUM','2',0], ['HIGH','2',1], ['CRITICAL','2',1], ['CRITICAL','',0]]) {
    const report = { ArtifactType: 'container_image', Results: [
      { Class: 'os-pkgs', Vulnerabilities: [{ Severity, FixedVersion }] },
    ] };
    assert.equal(run(t, 'trivy', report), expected);
  }
  assert.equal(run(t, 'trivy', {}), 1);
  assert.equal(run(t, 'trivy', {}, 2), 1);
});
