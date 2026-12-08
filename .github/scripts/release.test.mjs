import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const scripts = dirname(fileURLToPath(import.meta.url));
const root = resolve(scripts, '../..');

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'sdk-release-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (command, args, extraEnv = {}) => {
    const result = spawnSync(command, args, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', ...extraEnv },
    });
    assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
    return result.stdout.trim();
  };
  const write = (path, text) => writeFileSync(join(cwd, path), text);
  const git = (...args) => run('git', args);
  const commit = () => { git('add', '.'); git('commit', '-qm', 'Fixture change'); };
  const changeset = (name, type, summary = 'SDK change') => write(`.changeset/${name}.md`, `---\n"@zyfai/sdk": ${type}\n---\n\n${summary}\n`);
  git('init', '-q', '--initial-branch=main');
  git('config', 'user.name', 'Release Test');
  git('config', 'user.email', 'release-test@example.com');
  mkdirSync(join(cwd, '.changeset'));
  write('.gitignore', 'node_modules\n');
  write('package.json', JSON.stringify({
    name: '@zyfai/sdk', version: '1.0.0',
    scripts: { changeset: 'changeset', 'version-packages': 'changeset version' },
  }, null, 2));
  write('package-lock.json', JSON.stringify({
    name: '@zyfai/sdk', version: '1.0.0', lockfileVersion: 3,
    packages: { '': { name: '@zyfai/sdk', version: '1.0.0' } },
  }, null, 2));
  // Use the local changelog formatter: these tests do not need GitHub API calls.
  write('.changeset/config.json', JSON.stringify({
    baseBranch: 'main', access: 'public', changelog: '@changesets/cli/changelog',
    commit: false, fixed: [], linked: [], ignore: [], updateInternalDependencies: 'patch',
  }));
  write('README.md', 'SDK\n');
  commit();
  symlinkSync(join(root, 'node_modules'), join(cwd, 'node_modules'), 'dir');
  const base = git('rev-parse', 'HEAD');
  const gate = () => spawnSync('bash', [join(scripts, 'require-changeset.sh')], {
    cwd, encoding: 'utf8', env: { ...process.env, CHANGESET_BASE_REF: base },
  });
  return { cwd, run, write, git, commit, changeset, gate, base };
}

test('docs-only PR without a changeset fails', t => {
  const f = fixture(t);
  f.write('README.md', 'Updated SDK docs\n');
  f.commit();
  assert.notEqual(f.gate().status, 0);
});

for (const type of ['patch', 'minor', 'major']) {
  test(`new ${type} SDK changeset with release notes passes`, t => {
    const f = fixture(t);
    f.changeset('new-entry', type);
    f.commit();
    const result = f.gate();
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}

test('empty changeset fails', t => {
  const f = fixture(t);
  f.write('.changeset/empty.md', '---\n---\n');
  f.commit();
  assert.notEqual(f.gate().status, 0);
});

test('changeset without release notes fails', t => {
  const f = fixture(t);
  f.changeset('blank-entry', 'patch', '   ');
  f.commit();
  assert.notEqual(f.gate().status, 0);
});

test('unknown package changeset fails', t => {
  const f = fixture(t);
  f.write('.changeset/wrong-package.md', '---\n"@zyfai/wrong": patch\n---\n\nChange\n');
  f.commit();
  assert.notEqual(f.gate().status, 0);
});

test('editing a changeset already on the base branch fails', t => {
  const f = fixture(t);
  f.changeset('existing', 'patch');
  f.commit();
  const base = f.git('rev-parse', 'HEAD');
  f.changeset('existing', 'minor', 'Changed existing entry');
  f.commit();
  const result = f.run('git', ['diff', '--name-status', `${base}...HEAD`]);
  assert.match(result, /^M\s+\.changeset\/existing.md/);
  const gate = spawnSync('bash', [join(scripts, 'require-changeset.sh')], {
    cwd: f.cwd, encoding: 'utf8', env: { ...process.env, CHANGESET_BASE_REF: base },
  });
  assert.notEqual(gate.status, 0);
});

test('batches version once, retries preserve the version, and the next promotion does not replay consumed changesets', t => {
  const f = fixture(t);
  f.git('branch', 'release');
  f.changeset('feature', 'minor', 'New SDK feature');
  f.changeset('fix', 'patch', 'SDK bug fix');
  f.commit();
  const head = f.git('rev-parse', 'HEAD');
  f.git('switch', '-q', 'release');
  f.git('merge', '--no-ff', 'main', '-m', 'Promote SDK');
  f.git('merge-base', '--is-ancestor', head, 'HEAD');
  f.run('bash', [join(scripts, 'version-release.sh')]);
  const json = name => JSON.parse(readFileSync(join(f.cwd, name), 'utf8'));
  assert.equal(json('package.json').version, '1.1.0');
  assert.equal(json('package-lock.json').version, '1.1.0');
  assert.equal(json('package-lock.json').packages[''].version, '1.1.0');
  assert.match(readFileSync(join(f.cwd, 'CHANGELOG.md'), 'utf8'), /New SDK feature/);
  assert.match(readFileSync(join(f.cwd, 'CHANGELOG.md'), 'utf8'), /SDK bug fix/);
  assert.equal(existsSync(join(f.cwd, '.changeset/feature.md')), false);
  assert.equal(existsSync(join(f.cwd, '.changeset/fix.md')), false);
  f.commit();
  f.run('bash', [join(scripts, 'version-release.sh')]);
  assert.equal(f.git('status', '--porcelain'), '');
  assert.equal(json('package.json').version, '1.1.0');

  f.git('switch', '-q', 'main');
  assert.equal(existsSync(join(f.cwd, '.changeset/feature.md')), true);
  f.changeset('next-fix', 'patch', 'Next SDK fix');
  f.commit();
  f.git('switch', '-q', 'release');
  f.git('merge', '--no-ff', 'main', '-m', 'Next promotion');
  assert.equal(json('package.json').version, '1.1.0');
  assert.equal(existsSync(join(f.cwd, '.changeset/feature.md')), false);
  assert.equal(existsSync(join(f.cwd, '.changeset/next-fix.md')), true);
  f.run('bash', [join(scripts, 'version-release.sh')]);
  assert.equal(json('package.json').version, '1.1.1');
  assert.equal(json('package-lock.json').packages[''].version, '1.1.1');
});

test('squashed promotions fail the workflow ancestry guard', t => {
  const f = fixture(t);
  f.git('branch', 'release');
  f.changeset('feature', 'patch');
  f.commit();
  const head = f.git('rev-parse', 'HEAD');
  f.git('switch', '-q', 'release');
  f.git('merge', '--squash', 'main');
  f.write('README.md', 'Squashed promotion\n');
  f.commit();
  const result = spawnSync('git', ['merge-base', '--is-ancestor', head, 'HEAD'], { cwd: f.cwd });
  assert.notEqual(result.status, 0);
});
