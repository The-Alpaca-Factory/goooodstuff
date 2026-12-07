# ESLint Runs on TypeScript 6 Next to the TypeScript 7 Build

Superseded by [ADR 0007](0007-oxlint-and-oxfmt.md).

The build uses TypeScript 7 (`tsc -b`). TypeScript 7 has no JavaScript compiler API in its npm package, and `typescript-eslint` 8 needs that API to parse TypeScript (peer range `>=4.8.4 <6.1.0`). So the ESLint config lives in a small Bun workspace, `tools/eslint-config/`, that depends on TypeScript 6. The root depends on it with `workspace:*`, and the root `eslint.config.js` only re-exports it. `bunfig.toml` sets `linker = "isolated"`. With the isolated linker, each package resolves its own dependencies and peers, so `typescript-eslint` and `ts-api-utils` get TypeScript 6, and the build still uses TypeScript 7. The default hoisted linker puts `ts-api-utils` next to TypeScript 7, and ESLint then crashes. Bun does not support nested `overrides`, so an override cannot fix this.

The config uses the non-type-checked `typescript-eslint` recommended rules, so ESLint does not type check. `tsc -b` in `bun run build` still does the type check.

## Considered Options

- **Downgrade the whole project to TypeScript 6**: One TypeScript version, but the build loses TypeScript 7.
- **Wait for the `typescript-eslint` TypeScript 7 backend**: It needs TypeScript 7.1 or later and is experimental.
- **Use a linter that does not need the TypeScript API (for example Oxlint)**: Issue #9 asks for ESLint with `typescript-eslint`.

## Consequences

- `bun install` installs the workspace with the isolated linker. Keep `linker = "isolated"` in `bunfig.toml` while the workspace exists. Add or update ESLint plugins and configs in `tools/eslint-config/package.json`, not in the root.
- When `typescript-eslint` supports TypeScript 7, move the config back to the root and remove the workspace and the `linker` setting in `bunfig.toml`.
