import { describe, expect, it } from 'vitest';
import { artifactName, findPassedE2E } from '../../scripts/find-passed-e2e';

const TREE = 'a'.repeat(40);
const URL = 'https://github.com/o/r/actions/runs/7';

const artifact = {
  expired: false,
  workflow_run: { id: 7, repository_id: 1, head_repository_id: 1 },
};
const run = {
  id: 7,
  path: '.github/workflows/e2e.yml',
  event: 'pull_request',
  status: 'completed',
  conclusion: 'success' as string | null,
  html_url: URL,
};

function api(artifacts: unknown[], runs: Record<number, unknown> = { 7: run }) {
  return async (path: string) => {
    if (path === 'git/commits/head') return { tree: { sha: TREE } };
    if (path.startsWith('actions/artifacts?')) {
      expect(path).toContain(`name=${artifactName(TREE)}`);
      return { artifacts };
    }
    return runs[Number(path.split('/').at(-1))];
  };
}

describe('findPassedE2E', () => {
  it('finds a passed pull request run on the same tree', async () => {
    expect(await findPassedE2E(api([artifact]), 'head')).toBe(URL);
  });

  it('finds nothing when no run recorded the tree', async () => {
    expect(await findPassedE2E(api([]), 'head')).toBeNull();
  });

  it.each([
    ['expired', { ...artifact, expired: true }],
    ['without a run', { ...artifact, workflow_run: null }],
    [
      'from a fork',
      {
        ...artifact,
        workflow_run: { ...artifact.workflow_run, head_repository_id: 2 },
      },
    ],
  ])('ignores an artifact %s', async (_, bad) => {
    expect(await findPassedE2E(api([bad]), 'head')).toBeNull();
  });

  it.each([
    ['another workflow', { path: '.github/workflows/other.yml' }],
    ['another event', { event: 'workflow_dispatch' }],
    ['a failed run', { conclusion: 'failure' }],
    ['a rerun in progress', { status: 'in_progress', conclusion: null }],
  ])('ignores %s', async (_, change) => {
    const get = api([artifact], { 7: { ...run, ...change } });
    expect(await findPassedE2E(get, 'head')).toBeNull();
  });

  it('checks the next artifact when the first run failed', async () => {
    const second = {
      ...artifact,
      workflow_run: { ...artifact.workflow_run, id: 8 },
    };
    const get = api([artifact, second], {
      7: { ...run, conclusion: 'failure' },
      8: run,
    });
    expect(await findPassedE2E(get, 'head')).toBe(URL);
  });
});
