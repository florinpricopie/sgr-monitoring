import { test } from 'node:test';
import { execFileSync } from 'node:child_process';

test('publication rejects invalid tags, corrupt artifacts and inaccessible images', () => {
  execFileSync('bash', ['.github/scripts/test-release.sh'], {
    cwd: new URL('../../', import.meta.url), stdio: 'inherit',
  });
});
