---
name: update-figma-api
description: Update Figmatic's Figma Plugin API and REST document mappings. Use when refreshing official typings or auditing a downloaded Figma document for missing node types or properties.
---

# Update Figma APIs

From the Figmatic repository root, open the official [Plugin API reference](https://developers.figma.com/docs/plugins/api/api-reference/) and [release notes](https://developers.figma.com/docs/plugins/updates/). Resolve the latest stable typings release with `npm view @figma/plugin-typings dist-tags.latest`. Use `npm.cmd` on Windows if PowerShell blocks the npm shim. The manifest API version is separate from the npm package version.

Compare the registry version with the exact dependency in `packages/figmatic-plugin/package.json`. If it differs, run `pnpm --filter @mcastiello/figmatic-plugin add --save-exact --ignore-scripts @figma/plugin-typings@<resolved-version>` to update the dependency and `pnpm-lock.yaml`. Review the release notes since the previous pin and review the resulting dependency diff.

`packages/figmatic-plugin/src/plugin.ts` re-exports Figma's standalone declarations as types, so newly published types and members flow through automatically. `getFigmaPluginGlobals()` exposes the live host and preserves the identity of `figma` and its nested objects. When the pin changes, review the installed `index.d.ts` for additions or changes to the documented host globals. Update the generator and bridge together if those globals change. Run `pnpm sync:plugin-globals` from the workspace root to regenerate the scoped declarations. Keep ambient declarations out of Figmatic's public types to avoid collisions between Figma, Node, and DOM globals.

## Audit the REST document mapping

Ask the user for the Figma file key, an access token, and the comma-separated page names for this run. Ask them to supply the token through an existing local environment variable or an external JSON file outside the repository. The JSON file must contain `figma-file`, `figma-token`, and `figma-pages` as strings. If the user already supplied a configuration source for the current run, use it. Keep credentials, file keys, page names, and raw responses out of messages, logs, tests, and version control.

From the repository root, build the core package with `pnpm --filter @mcastiello/figmatic build`, then run `node .agents/skills/update-figma-api/scripts/audit-rest-file.mjs <external-config-path>`. With no argument, the script reads `FIGMATIC_FILE`, `FIGMATIC_TOKEN`, and `FIGMATIC_PAGES` from the process environment. The audit runs `Figmatic.load` and reports sanitized node counts, mapping gaps, and endpoint statuses. Check that the file request succeeded and all requested pages matched before drawing conclusions from the report.

Use the official [REST node types](https://developers.figma.com/docs/rest-api/file-node-types/) and [property types](https://developers.figma.com/docs/rest-api/file-property-types/). Compare observed fields and shapes with `packages/figmatic/src/types`, `src/nodes`, and the node dispatch in `src/resources/utilities/parser.ts` within the core package. Update the official `@figma/rest-api-spec` pin when needed. Check nested objects, nulls, and deprecated fields in the documented response. Instance children are available through `InstanceNode.overrides`.

Add synthetic regression fixtures with the missing structures and run the live audit again after rebuilding. Record the mapping changes and verification results in `docs/CHANGELOG.md`. Add a changeset for releasable core changes.

## Validate the workspace

Run the following checks and resolve regressions caused by the update.

```sh
pnpm sync:plugin-globals --check
pnpm build
pnpm typecheck
pnpm quality:check
pnpm test --runInBand
```

Check that `@mcastiello/figmatic-plugin` resolves to the declarations and runtime bundles for both ESM and CommonJS. Type-check a small consumer of a recently added API when the pin changes. For a releasable change, add a changeset for `@mcastiello/figmatic-plugin` with a semver bump appropriate to the API changes. Record the old and new pins, mapping changes, and validation results in `docs/CHANGELOG.md`. If the pin and generated declarations are already current, report the verified version and check results.
