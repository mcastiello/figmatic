# @mcastiello/figmatic-html-storybook-plugin

## 0.1.1

### Patch Changes

- ca054c9: Update Figmatic's event bus and the HTML exporter's color parsing dependency. Preserve published declaration paths with TypeScript 6 and expand regression coverage for SVG paints and Figmatic download progress.
- Updated dependencies [ca054c9]
  - @mcastiello/figmatic@0.4.1
  - @mcastiello/figmatic-html-plugin@0.1.1

## 0.1.0

### Minor Changes

- 25b4da6: Configure the separator and default value for Figma variants. Use semicolons and `Default` by default, initialize each generated variant type, and apply pseudo-only values through CSS selectors.
- 25b4da6: Export named themes from Figma variable modes with readable token names and support solid and gradient paint tokens. Add a Storybook theme selector and themed component-set backgrounds.
- 39dfd3a: Generate Storybook stories for exported Web Component variants with editable text controls and Figma defaults, including text in nested instances and native inputs. Share the HTML exporter's variant and text metadata with the Storybook plugin.
- 25b4da6: Generate kebab-case custom-element tags with a configurable prefix that defaults to `figmatic`. Export components and stories under kebab-case Figma page folders. Update application imports and export scripts for the new paths. Generated child imports resolve across pages.
- 25b4da6: Generate reactive variant and paint attributes, with enum references for authored variant selections and independent CSS values for paint overrides. Apply the attributes from Storybook controls and visual stories, and show only authored combinations in variant dropdowns.
- 25b4da6: Separate Figma variable modes and top-level local style folders into independently selectable CSS token themes. Keep remote and unfoldered styles available as authored CSS tokens. Recover shared style values across pages while keeping the public document page-scoped. Give colliding component names sequential version suffixes. Generate a Playground with variant and text controls for the component and its child instances, plus fixed visual stories grouped by Figma page and component.

### Patch Changes

- 39dfd3a: Export comma-separated Figma variant values as simultaneous selections and move supported interaction states into CSS pseudo-class selectors. Preserve ordinary variant selections in generated Storybook stories.
- 25b4da6: Distinguish duplicate Figma component names in the Storybook sidebar while retaining the generated component filenames, tags, and story IDs.
- 997489f: Export native HTML inputs with authored alignment, styled placeholders, and a public input getter on generated classes that own a native input. Call focus, selection, range editing, and validation methods directly on the native input. Reuse matching named layers, including child component placements, across variants. Keep authored styles, flex order, and overrides on the same elements, and hide layers absent from a variant through CSS. Generate empty text layers with reactive properties and keep Figma sample copy in Storybook, where it follows the selected variant and its instances. Omit empty variant attribute entries so each shared layer can fall back to its defaults. Keep one editor with the authored alignment and handle input and interaction states through CSS. Expose readable variant classes, use compact aliases in generated CSS, and keep forced visual-state styles in Storybook. Keep textbox values and preview copy consistent across CSS interaction states. Track the active CSS row only when it changes attributes, child instances, or editor layout. Format Storybook component titles as spaced, capitalized words. Add boolean Playground controls for invalid, required, readonly, and disabled when the root component has an authored variant for that state.
- 25b4da6: Organize HTML and Storybook exporter source into parser, utility, and type modules, with adjacent tests for the implementations.
- 25b4da6: Report the start and successful completion of each generated export item through Processor.log.
- 25b4da6: Respect Hug sizing on mounted component roots, let instance-only wrappers pass pointer events through their empty space, and show each child instance's active variant selections in Storybook controls.
- 25b4da6: Add package-level quality checks and automatic lint fixes.
- 25b4da6: Scope public document and component data to selected Figma pages and skip definitions without renderable templates in the HTML and Storybook exports.
- 25b4da6: Prepare HTML component and Storybook source in plugin-owned node parsers, and render the parsed fragments through fixed, syntax-highlighted templates.
- 39dfd3a: Document how to run each plugin's export workflow and show examples of the generated Web Component, Storybook, and SVG output.

  Move package-specific documentation into the plugin READMEs and link to the shared library and export plugin guides.

- 39dfd3a: Generate reactive text attributes and camelCase properties for Figma text layers. Use those attributes in Storybook controls and derive component tags from the consuming package's manifest at build time.
- 25b4da6: Respect Figma Fill and Hug sizing, authored bounds in Storybook Visuals, and affine orientation in flex and grid layouts. Download and embed selected raster fills, render available snapshots for unresolved instances, and preserve mixed text formatting, authored variable modes, and recorded instance fills. Generate CSS lengths in rem and simplify generated component classes and child imports.
- 997489f: Build the workspace packages with Rolldown and emit TypeScript declarations with the TypeScript compiler. Preserve the published import paths and formats.
- 25b4da6: Group Playground controls by the main component and its direct child instances. Keep nested labels editable in their first-level section and use authored variant selections for nested instances. Remove dropdowns with a single selectable option and let users edit native input values directly in the preview. Keep the mounted Playground component across control changes to avoid rebuilding large component trees.
- 39dfd3a: Generate IDE-highlightable HTML and CSS template literals and export Web Component classes with version-aware tags and string interpolation. Load the registered versioned component from generated Storybook stories.
- Updated dependencies [39dfd3a]
- Updated dependencies [39dfd3a]
- Updated dependencies [39dfd3a]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [997489f]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [39dfd3a]
- Updated dependencies [39dfd3a]
- Updated dependencies [39dfd3a]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [997489f]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [39dfd3a]
- Updated dependencies [25b4da6]
- Updated dependencies [39dfd3a]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [25b4da6]
- Updated dependencies [997489f]
- Updated dependencies [25b4da6]
- Updated dependencies [39dfd3a]
  - @mcastiello/figmatic@0.4.0
  - @mcastiello/figmatic-html-plugin@0.1.0
