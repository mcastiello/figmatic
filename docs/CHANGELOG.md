# Changelog

## Native text fields

- Generate single-line HTML inputs with authored alignment, value typography, placeholder style, and Figma token references. Support native editing, validation, and form submission.
- Declare the public `input` getter only on generated components that own a native `<input>`. The base class handles the active input, draft, focus, and selection across variant changes. Text layers named Input retain their `data-input` binding and use the `textInput` property.
- Removed the input base class's forwarding methods for focus, blur, selection, range editing, and validation, along with its selection offset properties. Use the generated `input` getter for native operations and the component's `value` property to synchronize programmatic edits with form state.
- Updated generated component and Storybook tests for native values, localized placeholders, centered text, and layout changes.
- Regenerated the 430-component example. The Text Input preview matched the previous screenshot byte for byte, and the Select Stepper input kept centered alignment.

## Test console output

- Filtered jsdom stylesheet parse diagnostics for generated scoped or layered CSS in the Jest environment. Forwarded other jsdom diagnostics and application console output to Jest.
- Disabled Rolldown timing advisories for the temporary component bundles used in tests.

## Upstream Saxes dependency

- Removed the pnpm patch for Saxes 6.0.0. Enabled `skipLibCheck` in the HTML and HTML Storybook builds because the upstream declarations contain missing generic constraints. Strict checking of plugin source remains enabled.

## Optimized component packages

- Added the HTML plugin's `/rolldown` export to build independent component entries under their Figma page paths and report each entry's JavaScript size.
- Emitted a TypeScript declaration alongside each built component, using its compact enum values and the actual paths to its built child components. Exposed types through the example package's component subpaths.
- Moved template and stylesheet compaction into the package build. Shortened generated CSS properties, data attribute names, and enum values with consistent aliases across components, token themes, and the shared runtime.
- Generated HTML and CSS are plain, indented template literals. Rolldown compacts packaged components and Storybook previews before the browser loads them. Verified byte-identical package output for all 430 cached components after updating their sources.
- Kept generated JavaScript classes, enum members, text properties, and variant and child lookup methods available. Removed the build-wide name table from the browser runtime. Optional per-component `*.id.json` files carry the compiled attributes, CSS token names, enum values, and variant classes for direct access.
- Removed indentation inside multiline HTML tags and between tags in the built templates. Kept authored whitespace in text and quoted attributes.
- Built 430 independent identifier files. The shared browser runtime fell from 44,481 bytes to 23,179 bytes.
- Emitted a declaration for each component identifier map with readonly fields and exact original names and compact values. Exposed the declarations through the example package exports for inclusion alongside the built assets.
- Added a production package build to the Storybook example and documented component imports, token styles, and identifier lookup in the HTML plugin's build guide.
- Built all 430 exported components in the example and verified the packaged Price Box with its compact identifiers. The shared token stylesheet shrank from 1,455,995 bytes to 422,293 bytes.

## Rolldown package builds

- Switched all four publishable packages to a shared Rolldown build. Kept their ESM and CommonJS entry points and emitted declarations through the TypeScript compiler.
- Kept package dependencies and peers external so plugins continue to share the same Figmatic runtime. Set the workspace build minimum to Node.js 22.12 on the Node.js 22 line.
- Updated pull request validation to check the packages that use the shared Rolldown config when that config changes.
- Verified clean filtered builds, package contents, ESM and CommonJS imports, TypeScript consumers, and the linked production Storybook build.

## Active row tracking for runtime changes

- Emitted the CSS active-row marker only for pseudo states that change shared attributes, active child instances, or editor layout. CSS handles styling-only states directly.
- Skipped runtime state listeners on styling-only editors and kept fixed Storybook snapshots available for all authored states.
- Regenerated 430 components. The number of components with a marker dropped from 75 to 51, and the number of marker declarations fell from 1,410 to 391. The rest of the generated CSS matched the previous export.

## Consistent Storybook titles

- Formatted kebab-case, camelCase, and PascalCase component names as spaced titles throughout the Storybook sidebar. Preserved Figma page names, component grouping, and story IDs.
- Refreshed 177 titles across the 430 generated stories in the example.

## Text stays consistent across CSS states

- Kept textbox values, placeholders, and accessible names tied to the selected variant when CSS shows an alternate editor layout. Preserved typed values and focus across those state changes.
- Used resting variant samples in Storybook Playground and Visuals. Pseudo-state styles and layout still apply, and a text layer unique to a CSS state starts empty.
- Regenerated 430 components. Four snapshots that previously changed text now match their resting variants, and the generated component stylesheets remained identical.

## Compact variant selectors

- Mapped authored variant values to compact classes in generated CSS while preserving readable class names on the component hosts.
- Applied both class lists from the same variant options and kept Storybook Visuals isolated from the live variant selectors.
- Regenerated 430 components and verified that the CSS matched after substituting the aliases. Generated TypeScript shrank 19.9% overall, and Price Box went from 158,817 to 70,145 bytes.

## Readable variant classes and Storybook visual states

- Applied readable type and value classes to the resolved variant on the Web Component host. Preserved the existing variant matching, preference order, fallback, and runtime overrides.
- Used CSS to select interactive variants and expose the active row for reactive attributes. Moved forced visual-state selectors and stylesheet generation to Storybook stories.
- Regenerated 430 components and verified live Price Box hover and its fixed Visuals state in Storybook. The readable selectors increased raw TypeScript output by 5.7% across the export and increased gzipped size by less than 0.1%.

## Smaller variant attribute maps

- Omitted empty layer entries and variant rows from generated attribute maps. Switching to a variant without an override clears the previous value so the mounted element uses its default.
- Regenerated 430 components and verified that all 1,266 populated layer entries were preserved. The Price Box attribute map shrank from 6,191 to 620 bytes and retained five populated variant rows.

## Runtime text and localization

- Generated component modules keep text styles and reactive bindings. Applications supply the label, value, and placeholder text, and removing a reflected value clears its layer.
- Storybook supplies the Figma copy for authored variants, CSS interaction states, and child instances, including input starting values and placeholders. Moving character-level formatting into the stories preserves the style of the original samples.
- Kept localizable text layers live when SVG export would flatten them, and made text inside fallback instance snapshots available through the parent component's text attributes.
- Regenerated 430 components. Their TypeScript output shrank by 6.2% overall. The gzipped Price Box module went from 8,723 to 7,094 bytes, and its six text layers now start empty across all 68 variants.

## Shared DOM across component variants

- Reused matching named layers at the same location in the Figma hierarchy across variants. Kept optional layers in the shared template and used CSS to hide them where absent.
- Preserved authored flex ordering, styles, variable modes, and source paint bindings when variants share a layer. Updated changing text and rich formatting within the same mounted layer and preserved text overrides.
- Regenerated Price Box and verified that all 68 variants reuse the same 13 DOM elements. The previous export mounted 95 elements.

## Storybook component state toggles

- Added Invalid, Required, Readonly, and Disabled toggles to the Playground Component section. Each toggle reflects an attribute on the root and appears only when a root variant authors the corresponding CSS state.
- Connected the Invalid toggle to the generated CSS through `aria-invalid` while preserving normal form validation.

## Shared text editor and CSS states

- Kept matching input layers and their layout wrappers on one mounted editor across variants. Preserved typed values, focus, selection, and authored rich-text defaults.
- Kept the original Figma text alignment when it differs from a saved text style.
- Regenerated Text Input and verified in Storybook that it has one editor with centered horizontal and vertical alignment.
- Recognized Invalid, Valid, Required, Readonly, Disabled, Hover, Active, Link, Visited, Focus, Blur, Checked, and Empty as CSS states. Editable fields apply those styles through browser focus and their current input state.

## Editable text and shared variant instances

- Exported textboxes as editable text layers with authored typography, styled placeholders, accessible names, and a single-line input API.
- Reused matching named component placements across variants. Kept placement CSS scoped to the authored variant and updated child selections, paints, and modes when their parent variant changes.
- Added regressions for textbox editing, Storybook placeholders, and live child identity across variant changes.
- Regenerated the Storybook example and verified that Select Stepper Base uses one Text Input placement. Hover changes its background while preserving the edited text and focus.

## Storybook Playground render performance

- Reused the mounted component and background canvas on control changes. Updates now patch attributes in place and use indexed instance slots.
- Kept native input focus, selection, and entered values through unrelated changes. Restored template attributes when controls reset or leave an authored branch.
- Profiled Multi Asset Order Ticket, which mounts about 293,000 elements. A dropdown update now reuses the mounted tree. Disabled Storybook Highlight in the example to avoid scanning every element's computed styles on each update.
- Measured the ticket's Type change from Modify to Default in Chrome. The preview DOM updated in 213?234 ms with the fixes, down from 5.3 seconds.

## Storybook Playground control filtering

- Removed dropdowns with a single selectable option and text controls for native input values. Inputs keep their authored value and can be edited in the preview. Placeholder and ordinary text controls stay available.
- Regenerated Multi Asset Order Ticket with 338 controls across 38 sections. The change removed 34 dropdowns and 61 input-value controls from the previous 433.

## Storybook Playground control groups

- Put the main component's variant and text controls first, followed by one section per direct child instance.
- Kept variant dropdowns for the main component and its direct children. Nested labels appear under their first-level instance with the instance path in their names.
- Verified that nested labels still update their own components and nested instances follow their authored variant selections.
- Verified the live Multi Asset Order Ticket in Storybook. The Playground has 433 controls across 38 sections, down from 1,845 controls across 649 sections, with all 339 text controls retained.

## Stable PriceBox text on hover

- Rendered solid per-side strokes that Figma excludes from layout as CSS shadows. Sell PriceBox text keeps the same position when its right stroke changes between the default and hover states.

## Hover styles inside exported components

- Kept interactive child instances live when exporting a container with Figma graphic export settings, so nested components can apply their authored hover and other CSS states.
- Kept separately marked artwork eligible for inline SVG and scoped shared graphic downloads to the selected layers.

## HTML export theme colors

- Restored variable and saved-style bindings for Figma's named SVG colors, including the price text and quote panel controls.
- Applied resolved variable opacity once in solid CSS paints and in matching SVG fill and stroke attributes. Preserved independent opacity and the authored color fallback.

## Storybook example Temporal support

- Added FullCalendar's Temporal polyfill to the Node.js exporter and updated export log timestamps to use the current Temporal API and the local time zone.

## HTML and Storybook plugin structure

- Kept HTML node parsers under `src/nodes` and moved the template, SVG, instance-style, and component module parsers to `src/parsers`.
- Collected reusable functions in `src/utils` and shared types in `src/types`, with barrels for both folders. Applied the same layout to the Storybook plugin.
- Added adjacent unit tests for parser, utility, and generator implementations in both plugins.

## Parser-driven HTML and Storybook exports

- Registered specialized HTML parsers for component sets, components, instances, text, and vectors. Layer parsers prepare markup and styles, and the instance parser resolves child tags, variant attributes, and scoped style overrides.
- Stored parser metadata, enums, imports, defaults, and generated class members under enum keys in `ParsedComponent.code`. The HTML and Storybook generators assemble fixed module templates from the parsed fragments.
- Gave Storybook its own parser instances and story metadata. It shares the HTML layout model so Playground and Visuals use the same mounted slots, variant choices, and text bindings as the exported components.
- Added typed multiline JSDoc across the export pipeline and language annotations for TypeScript, JavaScript, HTML, and CSS templates.

## Export progress logging

- Used `Processor.log` to report when tokens, shared styles, HTML components, and Storybook story files start and finish generating.

## Instance style overrides

- Exported Figma instance overrides as CSS scoped to the placed instance and its source layer path, including nested instances of the same component.
- Mapped layout, positioning, paints, effects, typography, and variable bindings through the existing node style parsers. Kept explicit variable modes local to the overridden layer.
- Preserved shared component templates and reactive paint attributes while applying instance styles independently of stylesheet insertion order.

## Inline SVG component exports

- Used Figma's graphic export to render components and nested layers with Export settings as inline SVG. A component set's Export settings apply to each variant.
- Preserved SVG masks, gradients, embedded images, and source-bound solid color tokens. Added reactive attributes for individual SVG fills and strokes and scoped SVG IDs to each mounted instance.
- Removed raster image data from `tokens.css`. Components with ordinary image fills embed the raster in their own CSS.
- Added an opt-in to Figmatic's SVG download API to include Figma layer IDs for mapping exported SVG paints to their authored source.
- Added SVG sanitization with Saxes and a declaration-only patch for the parser's TypeScript types.

## Instance layout, pointer events, and Storybook defaults

- Passed Hug sizing through to the mounted component root so text labels can stay on the authored edge of their row.
- Set instance-only layout wrappers to pass pointer events through their empty space while their child instances still accept hover and clicks.
- Initialized Storybook Playground instance variant controls from the active Figma selection or the child component's default. Controls follow the parent selection until edited.
- Updated the example's stale Storybook output detection for the Playground renderer's new signature.

## Typed variant attribute maps

- Generated `variantAttributes` maps with variant type enum members as values.
- Added a TypeScript project for the Storybook example so generated components resolve the linked HTML plugin declarations through their package exports.

## Readable paint attributes

- Used kebab-case Figma layer names for exported paint override attributes, with numeric suffixes for duplicate names within a component. Paint overrides remain reactive and continue to target their specific layers.

## Reactive variant and paint attributes

- Replaced JSON variant attributes in generated templates with individual reactive variant attributes. Generated selections use enum references, omit default values, and use commas for multiple selections.
- Exported paint overrides as individual reactive CSS attributes. Removing an override restores the component's authored paint.
- Updated Storybook to use the same variant attributes for Visuals and Playground controls. Variant dropdowns list the authored combinations for each property.

## Package quality scripts

- Added `quality:check` and `quality:fix` to each library and the HTML Storybook example. The example checks the exporter, cleanup script, and Storybook configuration.

## Figma layout and visual comparison

- Mapped Fill to a responsive size of `100%` and Hug to `fit-content`. Auto-layout uses flexbox alignment, authored padding and gaps, and shares the available main-axis space among Fill children. Wrapped items stretch within their own track. Negative gaps retain the measured overlapping positions.
- Sized each mounted component root from its instance on fixed and Fill axes. Kept Hug intrinsic, made SVG artwork resize with its layout box, and converted absolute SCALE constraints into proportional positions and sizes.
- Rendered Storybook Visuals within each variant's measured Figma bounds. Playground and application components preserve their intrinsic Hug and responsive Fill behavior.
- Preserved rotation and flips for flex and grid children. Embedded Figma raster fills and rendered available snapshots of instances whose source definitions could not be exported.
- Resolved authored variable modes across local and subscribed collections with the same Figma key, so authored mode choices apply to variables in both.
- Generated CSS lengths in `rem`, using 16 Figma pixels per `rem`. Generated classes use names such as `DemoButton`, and child imports use the original class name with a numeric alias only for conflicts.
- Applied recorded instance fill overrides to their source layers while sharing the component template. Preserved per-character text styling in rendered templates, including restoring authored formatting when a text override is removed.
- Compared 2,077 Storybook Visuals against Figma PNGs. Seven collapsed variants had no bitmap. The average pixel-channel difference fell from 14.90 to 8.54 out of 255, while 15 images matched exactly. Updated Visuals used the authored root dimensions within one CSS pixel.

## Local saved-style themes

- Limited style theme names to the top-level folders of local Figma styles with exportable values. Nested folders identify token paths. Remote and unfoldered styles retain authored CSS tokens.
- Documented how variable collections and saved-style folders drive the independent Storybook theme pickers.

## Separate theme pickers and Storybook Playground

- Limited selectable variable themes to the kebab-case modes of the configured collection. The exporter uses `Component tokens` automatically when present and retains other authored modes.
- Generated separate saved-style tokens by Figma folder for supported paints, effects, and typography. Shared style values can come from other pages in the file while node access stays scoped to selected pages. The example exports separate theme metadata and has independent **Token theme** and **Style theme** pickers.
- Replaced encoded node-ID suffixes on duplicate component names with `-v1`, `-v2`, and subsequent numbers. The old suffix on `ProductOverviewContentRow` encoded node `20034:11081`, which has a different variant inventory from the unsuffixed definition.
- Added one **Playground** per component with variant dropdowns and text controls, including separate sections for child instances. Grouped static **Visuals** by Figma page and component, with one story per authored main-component variant and Controls disabled.

## Kebab-case tags and page folders

- Converted camel-case and Pascal-case component names to kebab-case tags, including version suffixes. Added a shared `tagPrefix` option, with `figmatic` as the default. The example accepts `FIGMA_TAG_PREFIX` or `figma-tag-prefix` in debug JSON.
- Grouped generated component modules and stories by kebab-case Figma page name. Kept shared tokens at the output root and added a suffix when normalized page names collide.
- Updated relative imports for child components on other pages and for the consuming package manifest. Stories load sibling components, and the example discovers stories in page folders.

## Figma token themes and Storybook backgrounds

- Generated named themes from configured Figma variable modes and grouped collections with matching mode labels. Named themes preserve aliases, readable token names, and shared solid and gradient paint styles.
- Exported theme metadata from the example and added a Storybook toolbar selector. The selected theme overrides authored modes for matching collections.
- Used component-set background paints on Storybook canvases, including backgrounds bound to variable and shared paint tokens.

## Configurable variant separators and defaults

- Defaulted compound Figma values to a semicolon separator. Both export plugins accept a literal separator and a preferred default variant name, which the example loads from environment variables or debug JSON.
- Initialized every selectable type with its configured default value or first enum value. Empty selections restore that value in generated components.
- Mapped pseudo-only states to CSS over their ordinary default selections. Omitted interaction-only dimensions, including dimensions whose only ordinary value is the configured resting value, from generated variant enums.

## Page-scoped exports

- Applied the selected pages to the public Figma document, component metadata, node lookups, and graphic downloads. Reloads and cached branch switches rebuild the active indexes for the current selection.
- Skipped component definitions without renderable templates in the HTML and Storybook plugins. Visible layouts and authored variant selections are preserved.

## Duplicate component names

- Verified that duplicate Figma names and names that normalize to the same filename produce distinct component files, tags, and story IDs. Nested instances resolve the original component by node ID.
- Added distinct Storybook sidebar titles for components whose export names collide.

## Generated source formatting and cleanup

- Formatted HTML and CSS template literals with two-space indentation and kept Figma text whitespace intact.
- Exported enum-keyed TypeScript records for variant value enums and child constructors. The record types preserve precise variant values and instance lookups, including circular references. Components emit each record and its enum only when it has entries.
- Added portable cleanup commands for the example's Storybook build and generated Figmatic files.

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
