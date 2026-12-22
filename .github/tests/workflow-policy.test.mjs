import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { data, Lexer, Parser, Evaluator } from '@actions/expressions';

const dir = new URL('../workflows/', import.meta.url);
const workflows = Object.fromEntries(readdirSync(dir).filter(name => /\.ya?ml$/.test(name))
  .map(name => [name, parse(readFileSync(new URL(name, dir), 'utf8'))]));
const ci = workflows['ci.yml'].jobs;
const delivery = workflows['delivery.yml'].jobs;
const release = workflows['release.yml'].jobs;
const upstream = 'florinpricopie/sgr-monitoring';

function evaluate(expression, context) {
  const tokens = new Lexer(expression.replace(/^always\(\) && /, '').trim()).lex().tokens;
  const ast = new Parser(tokens, Object.keys(context), []).parse();
  const values = JSON.parse(JSON.stringify(context), data.reviver);
  return new Evaluator(ast, values).evaluate().coerceString() === 'true';
}

test('actions are pinned, checkout drops credentials and artifacts have bounded retention', () => {
  for (const workflow of Object.values(workflows)) {
    assert.deepEqual(workflow.permissions, { contents: 'read' });
    assert.ok(!Object.hasOwn(workflow.on, 'pull_request_target'));
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps ?? []) {
        if (!step.uses) continue;
        assert.match(step.uses, /@[a-f0-9]{40}$/);
        if (step.uses.startsWith('actions/checkout@')) assert.equal(step.with['persist-credentials'], false);
        if (step.uses.startsWith('actions/upload-artifact@')) {
          const intermediate = /^(unverified-demo|verified-linux)/.test(step.with.name);
          assert.equal(step.with['retention-days'], intermediate ? 1 : 7);
        }
      }
    }
  }
});

test('CI summary covers every job and rejects failure, cancellation and unexpected skips', () => {
  assert.deepEqual(workflows['ci.yml'].on.push.branches, ['main']);
  assert.deepEqual(workflows['release.yml'].on.push.tags, ['v*']);
  for (const event of ['pull_request','workflow_dispatch','workflow_call']) {
    assert.ok(Object.hasOwn(workflows['ci.yml'].on, event));
  }
  assert.ok(Object.hasOwn(workflows['release.yml'].on, 'workflow_dispatch'));
  assert.deepEqual([...ci.summary.needs].sort(), Object.keys(ci).filter(key => key !== 'summary').sort());
  assert.match(ci.summary.if, /^always\(\)/);
  assert.equal(ci.summary.name, 'CI summary');
  assert.equal(delivery.verify.needs, 'package');
  assert.ok(ci['workflow-policy'] && ci.compatibility && ci.mqtt && ci.architecture);
  assert.ok(ci.delivery.needs.includes('audit'));
});

for (const [visibility, event, origin, rehearsal] of [
  ['private','push'], ['private','pull_request'], ['private','workflow_dispatch'],
  ['public','push'], ['public','pull_request'], ['public','pull_request','fork'],
  ['public','pull_request','bot'], ['public','workflow_dispatch'],
  ['private','workflow_dispatch',null,true], ['public','workflow_dispatch',null,true],
  ['public','push',null,true],
]) {
  test([visibility, event, origin, rehearsal && 'release'].filter(Boolean).join(' '), () => {
    const enabled = visibility === 'public' || event === 'workflow_dispatch';
    const github = {
      repository: upstream, event_name: event, ref_type: rehearsal ? 'tag' : 'branch',
      ref: rehearsal ? 'refs/tags/v1.0.0' : event === 'push' ? 'refs/heads/main' : 'refs/pull/1/merge',
      event: { repository: { visibility }, pull_request: {
        head: { repo: { full_name: origin === 'fork' ? 'other' : upstream } },
        user: { type: origin === 'bot' ? 'Bot' : 'User' },
      } },
    };
    const needs = {};
    const context = { github, needs, inputs: { release_check: !!rehearsal } };
    for (const name of ci.summary.needs) {
      const expected = enabled && !(origin && ['integration','realtime'].includes(name)) &&
        !(visibility === 'private' && name === 'codeql') && !(rehearsal && name === 'delivery');
      assert.equal(evaluate(ci[name].if, context), expected, name);
      needs[name] = { result: expected ? 'success' : 'skipped' };
    }
    assert.equal(evaluate(ci.summary.if, context), enabled);
    if (!enabled) return;
    assert.equal(evaluate(delivery.package.if, { ...context, inputs: { version: rehearsal ? 'v1.0.0' : '' } }), true);
    const gate = ci.summary.steps.find(step => step.id === 'gate');
    const flags = Object.fromEntries(['PUBLIC','EXTERNAL','RELEASE'].map(key =>
      [key, String(evaluate(gate.env[key].slice(3, -2), context))]));
    function run() {
      return spawnSync('bash', ['-eo','pipefail','-c',gate.run], {
        env: { ...process.env, ...flags, RESULTS: JSON.stringify(needs), GITHUB_STEP_SUMMARY: '/dev/null' },
      }).status;
    }
    assert.equal(run(), 0);
    for (const result of ['skipped','failure','cancelled']) {
      needs.audit.result = result;
      assert.equal(run(), 1);
    }
    needs.audit.result = 'success';
    needs.delivery.result = rehearsal ? 'success' : 'skipped';
    assert.equal(run(), 1);
  });
}

test('release requires verified builds and isolates all write permissions', () => {
  assert.equal(release.checks.with.release_check, true);
  assert.deepEqual(release.build.strategy.matrix.arch, ['amd64','arm64']);
  assert.ok(release.assemble.needs.includes('build'));
  assert.ok(release['publish-images'].needs.includes('assemble'));
  assert.ok(release['verify-pulls'].needs.includes('publish-images'));
  assert.ok(release['publish-release'].needs.includes('verify-pulls'));
  for (const [name, job] of Object.entries(release)) {
    assert.equal(job.permissions?.packages === 'write', name === 'publish-images');
    assert.equal(job.permissions?.contents === 'write', name === 'publish-release');
  }
  for (const summary of ['success','failure','skipped','cancelled']) {
    assert.equal(evaluate(release.build.if, { needs: { checks: { outputs: { summary } } } }), summary === 'success');
  }
  for (const [event, visibility, repo, allowed] of [
    ['push','public',upstream,true], ['push','private',upstream,false],
    ['push','public','other/repo',false], ['workflow_dispatch','public',upstream,false],
    ['workflow_dispatch','private',upstream,false],
  ]) {
    const github = { event_name: event, repository: repo, ref_type: 'tag', ref_name: 'v1.0.0',
      event: { repository: { visibility }, deleted: false, forced: false } };
    const ctx = { github, needs: { prepare: { outputs: { version: 'v1.0.0' } } } };
    assert.equal(evaluate(release.prepare.if, ctx), allowed || event === 'workflow_dispatch');
    for (const key of ['publish-images','verify-pulls','publish-release']) {
      assert.equal(evaluate(release[key].if, ctx), allowed);
    }
    if (allowed) {
      github.event.forced = true;
      assert.equal(evaluate(release.prepare.if, ctx), false);
    }
  }
});
