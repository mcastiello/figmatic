# Changelog

## Runnable HTML and Storybook export example

- Added a local example that exports component modules, stories, and CSS tokens from environment variables or an existing debug JSON file. The example uses the packages from the checkout and includes commands to preview and build the generated stories.

## Combined variants and CSS states

- Split comma-separated Figma variant values into individual enum values that can match together. More specific combinations take precedence over single-value matches.
- Converted supported pseudo-class names into scoped CSS selectors. The static template keeps its mounted nodes, while child instance lookups and default text values follow the visible state.
- Kept pseudo states out of Storybook selections and preserved the ordinary values used to preview each story.

## Reactive component text

- Generated text attributes and camelCase properties from Figma layer names. The runtime updates text across variants and restores their Figma defaults when an override is removed.
- Updated Storybook controls to set those same attributes on the owning components, including nested instances.
- Switched versioned tags to the consuming package's `package.json` version at build time. The HTML export accepts a manifest import path for custom output directories.

## Versioned Web Component templates

- Generated HTML and CSS as IDE-annotated template literals. Exported component classes expose `NAME`, `VERSION`, and `TAG`, and string interpolation uses the versioned tag.
- Used the Figma file version for component registration, scoped styles, and nested custom elements. Storybook reads the tag from the exported component class.
- Updated the generated module examples to show class interpolation and how to consume the browser runtime import.

## Plugin export documentation

- Documented how to export the selected Figma layer as SVG using the live Plugin API bindings. Linked the SVG, Web Component, and Storybook examples from the workspace README.
- Clarified Figma mode selection and variant fallback in the HTML README, and explained page filtering and file overwrites in the Storybook README.

## Storybook export

- Moved the HTML exporter to `packages/plugins/html` and added `@mcastiello/figmatic-html-storybook-plugin` at `packages/plugins/html-storybook`.
- Generated one Storybook file alongside each HTML component module, with a named story for every exported variant. Text controls preserve the Figma defaults and target the variant's text layers, native input fields, and nested child instances.
- Shared the HTML exporter's template and variant metadata with the Storybook processor. Added stable markers for editable text and instance slots and preserved inherited variable modes in stories.
- Updated pnpm, Jest, lint, and the composite Actions to discover both nested plugins. Added tests for story generation, variant defaults, and scoped text editing.
- Added READMEs to both plugins and documented how to write generated files to disk, wire them into Storybook, and read the generated module and story formats.
- Verified 879 generated component and story file pairs. Storybook indexed 2,608 stories, including Default stories for definitions without loaded variants. Chromium confirmed that story controls update regular text, nested text, and native input values.

## HTML Web Component export

- Renamed the HTML exporter package to `@mcastiello/figmatic-html-plugin` and exposed its light-DOM base class through the `/component` entry point for ESM, CommonJS, and TypeScript.
- Moved the exporter to `plugins/html` and updated workspace discovery, validation, release paths, and package declarations for the new location.
- Generated one custom-element module per component definition, with enums for variant types, variant values, and first-level child instance names. Nested instances load their referenced modules, and variant selection and child lookups preserve their generated types.
- Exported a single `HTMLTemplateElement` and compact stylesheet per component. Instances clone the template on connection, share one stylesheet per document, and switch variants through CSS classes. The generator merges matching layers and reuses equivalent rules.
- Mapped Figma bounds, transforms, auto layout, typography, solid paints, gradients, clipping, strokes, effects, and SVG path data into component templates. Added optional vector geometry to `Figmatic.load` for exports that use path data.
- Generated native text fields for descriptions containing the word `input`. Placeholder layers supply the native placeholder, entered text supplies typography, and edited values survive variant changes.
- Exported loaded Figma variables and their modes through `HtmlProcessor.generateTokens()` as `tokens.css`. Styles use CSS variable references for bound values, with CSS units applied at the point of use.
- Added synthetic tests for generated TypeScript, rendered variants and children, SVG geometry, native inputs, and CSS tokens. Documented export and browser usage in the README.
- Captured 2,208 Storybook stories in Chromium with the original Figma variable modes and compared 2,200 against Figma graphics. Sixteen pairs matched pixel for pixel and 2,184 differed. Figma supplied no usable PNG for eight stories. The static-template refactor preserved 2,200 Storybook screenshots exactly and changed 35 pixels across the remaining eight.

## Color parsing and library tests

- Exposed `ColorValue` for colors in loaded file data, node definitions, paints, effects, shared styles, and token values. Preserved normalized channels and the original JSON representation, including an omitted alpha channel.
- Corrected HSL lightness and CSS formatting. Composed color variables retain `ColorValue` when applying opacity and resolving aliases.
- Added direct unit tests for every node class and expanded coverage of graphic parsers, plugin export, processor and component lookup, REST requests, logging, and node collection utilities.
- Documented the library structure and added a page navigation example to the README.
- Verified all 92 tests, workspace type checks, lint, and the core and HTML exporter builds. Ran the README example and REST audit against synthetic Figma responses.

## REST document mapping

- Audited 31,109 nodes of 13 types across five selected pages through `Figmatic.load`. The file, local variables, and published variables endpoints each returned HTTP 200. The wrappers preserved the observed fields, node IDs, and parent-child relationships, including instance children exposed through `overrides`.
- Pinned Figma's official REST declarations at `0.47.0` and added typed wrappers for connectors, embeds, link previews, shapes with text, slices, sticky notes, tables, table cells, text paths, transform groups, and widgets. Unknown node types retain their original discriminator and descendants.
- Mapped file metadata, canvas prototype settings, nullable render bounds, layout and stroke properties, fill overrides, variable bindings, gradient interpolation, ellipse aspect ratios, and inherited text-style IDs. Corrected array and component-property types to match the response.
- Kept published variable metadata separate from local token values, added composed-color resolution, and made file styles available independently of variable downloads.
- Added synthetic regression tests and an audit helper for the update skill. The skill requests fresh file, token, and page inputs for each run and reports only structural findings.
- The final audit checked 1,794,743 field values and found zero missing wrappers, undeclared fields, incompatible field types, or hierarchy mismatches. All 39 unit tests, the core build, workspace type checks, and lint passed.

## Selective package validation and releases

- Moved the PR validation, versioning, and release logic into local GitHub composite actions. PRs must add or edit a changeset with a version bump for each changed publishable package. Builds, type checks, lint, and tests run for the changed packages.
- Replaced the release PR with a version commit on `master`. Once the version commit is pushed, a separate workflow compares it with its parent and builds and releases the packages whose versions changed.
- Made the HTML/CSS exporter resolve Figmatic's workspace source at build time and preserve Figmatic as a peer dependency at runtime. The exporter can build and type-check without building the core library.
- Added a changeset covering the workspace migration and updated the release instructions.
- Verified the changeset gate, package-scoped tests, and exact version selection with local Git fixtures. Tested version commit retries and release dispatch with mocked GitHub calls. All 18 workspace tests passed.

## Changesets automation

- Added Changesets for independent package versions and package changelogs. The release PR applies pending changesets, updates workspace dependencies, and refreshes the pnpm lockfile.
- Updated PR validation to build and type-check the changed packages, their dependents, and their build dependencies. Shared workspace configuration changes trigger a full build.
- Changed the `master` release workflow to use the Changesets publish plan. It builds the packages ready for npm and their build dependencies, then packs and publishes the planned versions.
- Documented how to add a changeset and updated the Plugin API maintenance skill to record releasable updates in Changesets.
- Configured both workflows to use Node.js 24 and aligned the workspace engine range with Changesets. Verified the full build, type checking, lint, and all 18 tests. A local release rehearsal consumed a core changeset, bumped its exporter dependent, passed a frozen install, and packed the selected packages with the updated peer dependency range.

## Workspace migration

- Moved the document library to `packages/figmatic`, the existing HTML/CSS exporter to `packages/figmatic-styles`, and the live Figma Plugin API wrapper to `packages/figmatic-plugin`.
- Connected the HTML/CSS package to the document library through a peer dependency and the existing shared style and font collections.
- Added pnpm workspace manifests, package build and type-check scripts, shared test and lint configuration, and a lockfile imported from Yarn. Moved the Plugin API generator and its license notice into the wrapper package and updated the README and update skill for its new import and paths.
- Kept the document library at `0.4.0` and initialized both new packages at `0.1.0`. Declared the core subscription return type explicitly so the published types resolve for NodeNext consumers.
- Updated pull request checks and master releases to use pnpm. Releases publish unpublished workspace package versions in dependency order, replacing the root package version check.
- Verified the frozen install, all three builds, type checking, lint, generated Plugin API declarations, and all 18 tests. Packed and installed the packages locally to verify ESM and CommonJS imports, published types, and shared style state.

## 0.4.0

- Added `@mcastiello/figmatic/plugin` for the live Figma Plugin API and pinned the official `@figma/plugin-typings` dependency to `1.143.0`, matching [Figma Plugin API Update 143](https://developers.figma.com/docs/plugins/updates/).
- Re-exported Figma’s standalone Plugin API types and exposed the live `figma` object, optional UI content globals, and sandbox `fetch` through `getFigmaPluginGlobals()`.
- Configured the package build and exports to ship the plugin entry point for ESM, CommonJS, and TypeScript. Bumped the package minor version for the new entry point and the repository’s pull request version check.
- Added `yarn sync:plugin-globals` to generate scoped declarations from the official typings and `--check` to verify they are current. Included Figma's license notice for the generated declarations and excluded the repository maintenance files from the npm package.
- Added the repository-local `$update-figma-api` skill and documented the new entry point and update workflow in the README.
- Added tests for host identity, sandbox fetch forwarding, and optional plugin UI content.
- Restored the existing validation checks by removing a redundant style ID assignment, removing unused exporter imports, and updating the REST integration test’s component count to reflect variant grouping.
- Verified the generator, TypeScript, ESLint, 18 Jest tests, the production build, and the npm package contents. Checked ESM and CommonJS imports and type-checked examples for 3D scenes, color spaces, custom animation styles, and variable fonts.
