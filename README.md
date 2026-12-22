# Figmatic

Figmatic connects Figma documents to code. It reads files through the Figma REST API and exposes typed nodes that you can navigate from Node.js. Export plugins use those nodes to generate files such as Web Components and Storybook stories. A separate package provides typed access to the live Plugin API for code running inside Figma.

## Table of contents

- [How Figmatic works](#how-figmatic-works)
- [Repository structure](#repository-structure)
- [Build and test the workspace](#build-and-test-the-workspace)
- [Versioning and releases](#versioning-and-releases)
- [Use the Figmatic library](docs/LIBRARY.md)
- [Create an export plugin](docs/PLUGINS.md)
- [Use the Figma Plugin API bindings](packages/figmatic-plugin/README.md)
- [Export Web Components with the HTML plugin](packages/plugins/html/README.md)
- [Build a package from generated Web Components](packages/plugins/html/BUILD.md)
- [Generate stories with the Storybook plugin](packages/plugins/html-storybook/README.md)
- [Run the HTML and Storybook example](examples/html-storybook/README.md)
- [Workspace changelog](docs/CHANGELOG.md)
- [Update the Figma API mappings](.agents/skills/update-figma-api/SKILL.md)

## How Figmatic works

1. The REST client fetches the selected file. The loader applies page filters and indexes the document, layers, component definitions, and shared design data.
2. Node wrappers expose the Figma properties for each layer type, along with navigation through the document. Collections provide lookups for the design resources associated with the active file.
3. An export plugin supplies parsers for the node types it handles and a processor that turns the parsed data into named artifacts. The caller decides where to write those artifacts.

## Repository structure

| Path                                                                 | Contents                                                                                            |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [`packages/figmatic`](packages/figmatic)                             | REST client, typed node wrappers, collections, and the export framework for `@mcastiello/figmatic`. |
| [`packages/figmatic-plugin`](packages/figmatic-plugin)               | The `@mcastiello/figmatic-plugin` package.                                                          |
| [`packages/plugins/html`](packages/plugins/html)                     | The `@mcastiello/figmatic-html-plugin` package.                                                     |
| [`packages/plugins/html-storybook`](packages/plugins/html-storybook) | The `@mcastiello/figmatic-html-storybook-plugin` package.                                           |
| [`examples/html-storybook`](examples/html-storybook)                 | Export script and preview project that use the packages from this checkout.                         |
| [`docs`](docs)                                                       | How-to guides and the repository changelog.                                                         |
| [`.github`](.github)                                                 | Workflows and composite actions for validation, versioning, and releases.                           |

Within `packages/figmatic/src`, `nodes` contains the typed wrappers and `types` contains the REST payload types and node-type mappings. `resources` contains the file loader and collections. Its `parse` folder contains the export framework and color handling, and `utilities` contains the REST client and supporting code.

## Build and test the workspace

Use Node.js 24 and run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm quality:check
pnpm test --runInBand
```

`pnpm build` bundles the packages with Rolldown and generates their TypeScript declarations. `pnpm clean` removes workspace package builds and test coverage.

## Versioning and releases

Run `pnpm changeset` when your pull request changes a publishable package. Select the affected packages and the version bump for each. Include the generated changeset from [`.changeset`](.changeset) with the pull request. The PR workflow checks that the changesets cover every changed publishable package and runs validation for the changed packages.

After merge to `master`, the version workflow consumes pending changesets and commits the updated manifests, dependency ranges, package changelogs, and pnpm lockfile. It dispatches the release workflow with the version commit and its parent. The release workflow compares package versions at those commits, then builds and publishes the packages with updated versions that are ready for release.

The version workflow uses `GITHUB_TOKEN` to push the version commit to `master` and dispatch the release workflow. Any branch rules on `master` must allow that commit. The release workflow uses the repository's `NPM_TOKEN` secret to publish to npm.
