const body = (process.env.PR_BODY ?? '')
  .replace(/\r\n/g, '\n')
  .replace(/<!--[\s\S]*?-->/g, '');

const PLACEHOLDER = /^(n\/?a|none|-+|tbc|tbd|todo|\.\.\.)$/i;
const errors = [];

function section(name) {
  const heading = new RegExp(`^##\\s+${name}\\s*$`, 'mi').exec(body);
  if (!heading) return null;
  const rest = body.slice(heading.index + heading[0].length);
  const next = rest.search(/^##\s/m);
  return next === -1 ? rest : rest.slice(0, next);
}

const changes = section('Changes and evidence');
if (changes === null) {
  errors.push('The "## Changes and evidence" section is missing.');
} else {
  const rows = changes
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim()),
    )
    .filter((cells) => !cells.every((cell) => /^:?-{3,}:?$/.test(cell)))
    .filter((cells) => cells[0].toLowerCase() !== 'change')
    .filter((cells) => cells.some((cell) => cell !== ''));

  if (rows.length === 0) {
    errors.push(
      '"## Changes and evidence" has no rows. Add one row per change.',
    );
  }
  rows.forEach(([change = '', evidence = ''], i) => {
    if (change === '' || PLACEHOLDER.test(change)) {
      errors.push(
        `"## Changes and evidence", row ${i + 1}: the Change cell is empty.`,
      );
    }
    if (evidence === '' || PLACEHOLDER.test(evidence)) {
      errors.push(
        `"## Changes and evidence", row ${i + 1} (${change || 'no change'}): the Evidence cell is empty or a placeholder.`,
      );
    }
  });
}

const howToTest = section('How to test');
const steps = (howToTest ?? '')
  .split('\n')
  .map((line) => line.trim().replace(/^(\d+\.|[-*])\s*/, ''))
  .filter((line) => line !== '');
if (howToTest === null) {
  errors.push('The "## How to test" section is missing.');
} else if (steps.length === 0) {
  errors.push('"## How to test" has no steps.');
}

for (const name of ['Quality gate', 'Checklist']) {
  const text = section(name);
  if (text === null) {
    errors.push(`The "## ${name}" section is missing.`);
    continue;
  }
  for (const match of text.matchAll(/^\s*[-*]\s+\[ \]\s+(.+)$/gm)) {
    errors.push(`"## ${name}": this box is not ticked: ${match[1]}`);
  }
}

if (errors.length > 0) {
  console.log(
    'The PR description does not meet .github/pull_request_template.md:\n',
  );
  for (const error of errors) console.log(`- ${error}`);
  console.log(
    '\nEdit the PR description to fix these. The check runs again when you save.',
  );
  process.exit(1);
}
console.log(
  'The PR description has evidence for every change, test steps, and every box ticked.',
);
