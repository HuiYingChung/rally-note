'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { parseArgs, recordRun } = require('../scripts/record-bob-run.cjs');

function sandbox(t) {
  const temp = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, 'rally-note-recorder-'));
  t.after(() => {
    if (path.dirname(root) !== temp) throw new Error('Unexpected test directory.');
    fs.rmSync(root, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Recorder Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=' + path.join(root, 'unused-hooks'), ...args,
  ], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
  const write = (name, value) => {
    const target = path.join(root, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, value);
  };
  git('init', '--quiet', '--template=');
  return { root, git, write };
}

test('records changed paths and local revision range without capturing contents or verification output', t => {
  const { root, git, write } = sandbox(t);
  write('.gitignore', 'ignored.md\n.env*\n');
  write('both.md', 'original\n');
  write('removed.md', 'removed later\n');
  write('ignored.md', 'tracked but ignored\n');
  git('add', '.');
  git('add', '-f', 'ignored.md');
  git('commit', '-qm', 'first');
  const since = git('rev-parse', 'HEAD');
  write('committed.md', 'committed after base\n');
  git('add', 'committed.md');
  git('commit', '-qm', 'second');
  const head = git('rev-parse', 'HEAD');

  write('both.md', 'staged\n');
  git('add', 'both.md');
  write('both.md', 'PRIVATE-FILE-BODY\n');
  fs.unlinkSync(path.join(root, 'removed.md'));
  write('untracked notes.md', 'PRIVATE-FILE-BODY\n');
  write('ignored.md', 'should stay omitted\n');
  write('.env.local', 'fixture dummy value');
  git('add', '-f', '.env.local');
  write('credentials.json', '{}');
  write('private.pem', 'dummy');
  write('build/generated.txt', 'dummy');
  write('docs/bob-runs/prior.md', 'prior report');
  const calls = [];
  const result = recordRun({
    cwd: root, label: 'Phase 2', since, print: () => {},
    check(args, cwd) {
      assert.equal(fs.realpathSync(cwd), fs.realpathSync(root));
      calls.push(args.join(' '));
      return { code: args.includes('typecheck') ? 7 : 0, stdout: 'PRIVATE-OUTPUT', stderr: 'PRIVATE-ERROR' };
    },
  });
  assert.deepEqual(calls, ['test', 'run typecheck', 'run build']);
  assert.equal(result.passed, false);
  const report = fs.readFileSync(result.output, 'utf8');
  for (const value of [since, head, 'untracked notes.md', 'committed.md', 'removed.md', '| npm run typecheck | Fail | 7 |']) {
    assert.ok(report.includes(value), value);
  }
  assert.equal(report.split('both.md').length - 1, 2, 'staged and unstaged copies are shown separately');
  for (const value of ['PRIVATE-', 'ignored.md', '.env.local', 'credentials.json', 'private.pem', 'generated.txt', 'prior.md']) {
    assert.ok(!report.includes(value), value);
  }
  assert.equal(git('rev-parse', 'HEAD'), head);
  const again = recordRun({ cwd: root, label: 'Phase 2', check: () => ({code: 0}), print: () => {} });
  assert.equal(again.passed, true);
  assert.notEqual(again.output, result.output);
  assert.equal(fs.readFileSync(result.output, 'utf8'), report);
});

test('supports the initial uncommitted snapshot and validates a local comparison before running checks', t => {
  const {root, write} = sandbox(t);
  write('first file.md', 'first\n');
  const pass = () => ({code: 0});
  const result = recordRun({cwd:root,label:'Initial',check:pass,print:()=>{}});
  const text = fs.readFileSync(result.output, 'utf8');
  assert.match(text, /No commits yet/);
  assert.ok(text.includes('first file.md'));
  let ran = false;
  assert.throws(() => recordRun({cwd:root,label:'Bad ref',since:'unknown; side-effect',
    check:()=>{ran=true; return pass();}, print:()=>{}}), /existing local commit/);
  assert.equal(ran, false);
});

test('parses a single label and optional local revision, rejecting unknown or extra options', () => {
  assert.deepEqual(parseArgs(['Phase 2','--since','HEAD~1']), {label:'Phase 2',since:'HEAD~1',quiet:false});
  assert.deepEqual(parseArgs(['--since','v1','Phase 2','--quiet']), {label:'Phase 2',since:'v1',quiet:true});
  for (const args of [[], ['--since'], ['label','--run','arbitrary'], ['label','--since','--help'],
    ['first','second'], ['line\nbreak'], ['label','--since','A','--since','B']]) {
    assert.throws(() => parseArgs(args), /Usage/);
  }
});

test('quiet CLI emits short statuses and one path while executing each check exactly once', t => {
  const { root, write } = sandbox(t);
  const cli = path.join(root, '.git', 'npm-cli.cjs');
  const counter = path.join(root, '.git', 'called.txt');
  write('.git/npm-cli.cjs', [
    "const fs = require('node:fs');",
    "const args = process.argv.slice(2).join(' ');",
    "fs.appendFileSync(process.env.RECORDER_TEST_COUNTER, args + '\\n');",
    "console.log('RAW-TEST-STDOUT'); console.error('RAW-TEST-STDERR');",
    "if (args === 'run typecheck') process.exitCode = 7;",
  ].join('\n'));
  const run = (args) => spawnSync(process.execPath, [require.resolve('../scripts/record-bob-run.cjs'), 'QA', ...args], {
    cwd: root, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, npm_execpath: cli, RECORDER_TEST_COUNTER: counter },
  });
  const quiet = run(['--quiet']);
  assert.equal(quiet.status, 7);
  assert.doesNotMatch(quiet.stdout + quiet.stderr, /RAW-TEST|Running npm/);
  assert.match(quiet.stdout, /npm test: PASS \(0\)/);
  assert.match(quiet.stdout, /npm run typecheck: FAIL \(7\)/);
  assert.match(quiet.stdout, /npm run build: PASS \(0\)/);
  assert.equal(quiet.stdout.trim().split(/\r?\n/).length, 4);
  const location = quiet.stdout.trim().split(/\r?\n/).at(-1).slice('Saved '.length);
  const text = fs.readFileSync(path.join(root, location), 'utf8');
  assert.doesNotMatch(text, /RAW-TEST/);
  assert.equal(fs.readFileSync(counter, 'utf8'), 'test\nrun typecheck\nrun build\n');

  const verbose = run([]);
  assert.equal(verbose.status, 7);
  assert.match(verbose.stdout, /RAW-TEST-STDOUT/);
  assert.match(verbose.stderr, /RAW-TEST-STDERR/);
  assert.equal(fs.readFileSync(counter, 'utf8'), 'test\nrun typecheck\nrun build\ntest\nrun typecheck\nrun build\n');
});
