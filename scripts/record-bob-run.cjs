'use strict';
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const usage = 'Usage: npm run bob:record -- "Phase 2" [--since <local-commit-or-ref>] [--quiet]';
const checks = [['test'], ['run', 'typecheck'], ['run', 'build']];

function parseArgs(args) {
  let label, since;
  let quiet = false;
  for (let i = 0; i < args.length; i++) {
    const value = args[i];
    if (value === '--quiet' && !quiet) {
      quiet = true;
    } else if (value === '--since' && !since) {
      since = args[++i];
      if (!since || since.startsWith('-') || /[\x00-\x1f\x7f]/.test(since)) throw new Error(usage);
    } else if (!value.startsWith('-') && !label) {
      label = value.trim();
    } else {
      throw new Error(usage);
    }
  }
  if (!label || label.length > 100 || /[\x00-\x1f\x7f]/.test(label)) throw new Error(usage);
  return { label, since, quiet };
}

function git(cwd, args, { input, allowed = [0] } = {}) {
  const result = spawnSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd, input, shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
  });
  if (result.error || !allowed.includes(result.status)) {
    throw new Error('Git could not complete ' + args[0] + '. Check that Git and the local repository are available.');
  }
  return result.stdout;
}

function omit(file) {
  const parts = file.toLowerCase().split('/');
  const base = parts.at(-1);
  return parts.some(p => ['.git', 'node_modules', '.next', 'dist', 'build', 'out', 'coverage', '.cache',
    '.turbo', '.vercel', '.aws', '.ssh', '.gnupg', '.secrets', 'secrets', 'credentials'].includes(p)) ||
    file.startsWith('docs/bob-runs/') || base.startsWith('.env') ||
    /(?:^|[._-])(?:credentials?|secrets?|tokens?|service[-_]?account|private[-_]?key)(?:[._-]|$)/.test(base) ||
    /^(?:\.npmrc|\.netrc|_netrc|\.pypirc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?)$/.test(base) ||
    /\.(?:pem|key|p12|pfx|jks|kdbx|tsbuildinfo|log)$/.test(base);
}

function snapshot(cwd, since) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trimEnd();
  const revision = ref => git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', ref + '^{commit}'], { allowed: [0, 1] }).trim();
  const head = revision('HEAD');
  const base = since && revision(since);
  if (since && (!base || !head)) throw new Error('--since requires an existing local commit and a committed HEAD.');
  const diff = (...args) => {
    const fields = git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-status', '-z', ...args, '--']).split('\0');
    const entries = [];
    for (let i = 0; i + 1 < fields.length; i += 2) entries.push([fields[i], fields[i + 1]]);
    return entries;
  };
  const groups = [
    ['Staged', diff('--cached')],
    ['Unstaged', diff()],
    ['Untracked', git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--']).split('\0').filter(Boolean).map(file => ['?', file])],
  ];
  if (base) groups.push(['Committed changes since the selected revision', diff(base, head)]);
  const names = [...new Set(groups.flatMap(([, rows]) => rows.map(([, file]) => file)))].filter(f => !omit(f));
  const ignored = names.length ? git(root, ['check-ignore', '--no-index', '--stdin', '-z'],
    { input: names.join('\0') + '\0', allowed: [0, 1] }).split('\0') : [];
  const kept = new Set(names);
  for (const file of ignored) kept.delete(file);
  return { root, head, base, groups: groups.map(([name, rows]) => [name, rows.filter(([, file]) => kept.has(file))]) };
}

function npmCheck(args, cwd, { quiet }) {
  // npm supplies its JS entry point to npm-run scripts. No command shell is needed on Windows.
  const supplied = process.env.npm_execpath;
  const npmCli = supplied && path.isAbsolute(supplied) && /^npm-cli\.(?:c?js)$/i.test(path.basename(supplied)) ? supplied :
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const useCli = fs.existsSync(npmCli);
  const proc = spawnSync(useCli ? process.execPath : 'npm', useCli ? [npmCli, ...args] : args, {
    cwd, shell: false, stdio: quiet ? 'ignore' : 'inherit', windowsHide: true,
  });
  return { code: proc.status, signal: proc.signal, error: proc.error?.code };
}

function inline(value) {
  const safe = JSON.stringify(value).slice(1, -1).replaceAll('|', String.fromCharCode(92) + '|').replace(/[\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
    c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const ticks = String.fromCharCode(96);
  const runs = safe.match(new RegExp(ticks + '+', 'g')) || [];
  const fence = ticks.repeat(1 + Math.max(0, ...runs.map(r => r.length)));
  return fence + ' ' + safe + ' ' + fence;
}

function format(start, label, state, results) {
  const lines = ['# Bob run verification', '', '| Snapshot | Value |', '| --- | --- |',
    '| Run | ' + inline(label) + ' |', '| Started (UTC) | ' + start.toISOString() + ' |',
    '| HEAD | ' + (state.head ? inline(state.head) : 'No commits yet') + ' |'];
  if (state.base) lines.push('| Compared local commit | ' + inline(state.base) + ' |');
  lines.push('', 'This snapshot lists paths changed before verification. Bob conversation history and edit authorship require separate records.');
  for (const [heading, rows] of state.groups) {
    lines.push('', '## ' + heading, '');
    if (!rows.length) lines.push('None.');
    for (const [status, file] of rows) lines.push('- ' + status + ' ' + inline(file));
  }
  lines.push('', '## Local checks', '', '| Command | Result | Exit code |', '| --- | --- | --- |');
  for (const { command, code, signal, error } of results) {
    const details = code != null ? String(code) : signal || error || 'Unavailable';
    lines.push('| ' + command + ' | ' + (code === 0 ? 'Pass' : 'Fail') + ' | ' + details + ' |');
  }
  return lines.join('\n') + '\n';
}

function recordRun({ cwd = process.cwd(), label, since, quiet = false, check = npmCheck, print = console.log }) {
  const start = new Date();
  const state = snapshot(cwd, since);
  const directory = path.join(state.root, 'docs', 'bob-runs');
  fs.mkdirSync(directory, { recursive: true });
  const results = checks.map(args => {
    const command = 'npm ' + args.join(' ');
    if (!quiet) print('Running ' + command);
    const result = check([...args], state.root, { quiet });
    print(command + ': ' + (result.code === 0 ? 'PASS' : 'FAIL') + ' (' + (result.code ?? result.signal ?? result.error ?? 'unavailable') + ')');
    return { command, ...result };
  });
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45) || 'run';
  const name = start.toISOString().replace(/:/g, '') + '-' + slug + '-' + randomUUID() + '.md';
  const output = path.join(directory, name);
  fs.writeFileSync(output, format(start, label, state, results), { flag: 'wx', encoding: 'utf8' });
  print('Saved ' + path.relative(state.root, output));
  const failed = results.find(result => result.code !== 0);
  return { output, passed: !failed, exitCode: failed ? (failed.code ?? 1) : 0 };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage + '\nRuns local Git and npm verification. Use --quiet to print only check results and the output path.');
  } else {
    try {
      const result = recordRun(parseArgs(args));
      process.exitCode = result.exitCode;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}

module.exports = { parseArgs, recordRun };
