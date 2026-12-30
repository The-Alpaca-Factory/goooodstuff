#!/usr/bin/env node
// Gets the latest private records and prints their folder. See docs/agents/insights-log.md.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, STATE_DIR } from './mistake-lib.mjs';

const DIR = join(STATE_DIR, 'repo');
const URL = process.env.INSIGHTS_URL ?? `https://github.com/${REPO}.git`;
// Git uses the signed-in gh account, so nobody sets up a second login.
const LOGIN = [
  'credential.https://github.com.helper=',
  'credential.https://github.com.helper=!gh auth git-credential',
];

const git = (args, timeout = 60_000) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    timeout,
  }).trim();
const reason = (error) =>
  String(error.stderr || error.message)
    .trim()
    .split('\n')
    .at(-1);

if (existsSync(join(DIR, '.git'))) {
  try {
    git(['-C', DIR, 'pull', '--quiet', '--rebase']);
  } catch (error) {
    console.error(`Not updated, so the records can be old: ${reason(error)}`);
  }
} else {
  try {
    mkdirSync(STATE_DIR, { recursive: true });
    const config = LOGIN.flatMap((value) => ['--config', value]);
    git(['clone', '--quiet', ...config, URL, DIR]);
  } catch (error) {
    console.error(`No private records on this computer: ${reason(error)}`);
    process.exit(1);
  }
}

const count = (folder) =>
  existsSync(join(DIR, folder))
    ? readdirSync(join(DIR, folder)).filter((name) => name.endsWith('.md'))
        .length
    : 0;
console.log(DIR);
console.log(
  ['interviews', 'findings', 'mistakes', 'retros']
    .map((folder) => `${folder}: ${count(folder)}`)
    .join(', '),
);
