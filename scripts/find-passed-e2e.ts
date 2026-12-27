import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const E2E_WORKFLOW = '.github/workflows/e2e.yml';

type GetJson = (path: string) => Promise<unknown>;

interface Artifact {
  expired: boolean;
  workflow_run: {
    id: number;
    repository_id: number;
    head_repository_id: number;
  } | null;
}

interface Run {
  id: number;
  path: string;
  event: string;
  status: string;
  conclusion: string | null;
  html_url: string;
}

// The E2E workflow uploads an artifact with this name after a pull request passes.
export const artifactName = (tree: string) => `e2e-passed-${tree}`;

// Returns the URL of a pull request run that passed E2E on the same Git tree as `sha`, or null.
export async function findPassedE2E(
  getJson: GetJson,
  sha: string,
): Promise<string | null> {
  const commit = (await getJson(`git/commits/${sha}`)) as {
    tree: { sha: string };
  };
  const { artifacts } = (await getJson(
    `actions/artifacts?per_page=100&name=${artifactName(commit.tree.sha)}`,
  )) as { artifacts: Artifact[] };

  for (const { expired, workflow_run: source } of artifacts) {
    // A fork controls what its own runs upload, so only this repo's runs count.
    if (
      expired ||
      !source ||
      source.head_repository_id !== source.repository_id
    ) {
      continue;
    }
    const run = (await getJson(`actions/runs/${source.id}`)) as Run;
    if (
      run.path === E2E_WORKFLOW &&
      run.event === 'pull_request' &&
      run.status === 'completed' &&
      run.conclusion === 'success'
    ) {
      return run.html_url;
    }
  }
  return null;
}

function githubApi(repo: string, token: string): GetJson {
  return async (path) => {
    const response = await fetch(
      `https://api.github.com/repos/${repo}/${path}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!response.ok) throw new Error(`GET ${path}: ${response.status}`);
    return response.json();
  };
}

async function main() {
  const { GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN, GITHUB_OUTPUT } =
    process.env;
  try {
    if (!GITHUB_REPOSITORY || !GITHUB_SHA || !GH_TOKEN) {
      throw new Error('GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN are needed.');
    }
    const url = await findPassedE2E(
      githubApi(GITHUB_REPOSITORY, GH_TOKEN),
      GITHUB_SHA,
    );
    if (!url) {
      console.log('No pull request passed E2E on this tree. E2E runs.');
      return;
    }
    console.log(`E2E already passed on this tree: ${url}`);
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, 'passed=true\n');
  } catch (error) {
    // A failed lookup must cost a run, never a check.
    console.log(`::warning::The lookup failed, so E2E runs. ${String(error)}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
