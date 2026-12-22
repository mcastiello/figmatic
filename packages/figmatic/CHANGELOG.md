# @mcastiello/figmatic

## 0.4.1

### Patch Changes

- ca054c9: Update Figmatic's event bus and the HTML exporter's color parsing dependency. Preserve published declaration paths with TypeScript 6 and expand regression coverage for SVG paints and Figmatic download progress.

## 0.4.0

### Minor Changes

- 39dfd3a: Expose Figma colors through ColorValue across loaded data, node definitions, styles, and variables. Preserve JSON color channels and correct CSS HSL formatting. Expand test coverage for node classes, parsers, and utilities.
- 39dfd3a: Complete the REST document mapping for current Figma node types and properties. Preserve unfamiliar node subtrees, expose published variable metadata separately, and type the fields returned by the file export.
- 39dfd3a: Move the HTML plugin workspace to `packages/plugins/html`. Generate light-DOM Web Components with static templates, compact shared CSS, typed variants, child instance references, and native text fields for components described as inputs. Map Figma layout, paint, text, and vector paths to browser markup. Export Figma variables and their modes in `tokens.css` and reference them in generated styles. Add opt-in REST vector geometry to Figmatic's file loader.
- 25b4da6: Render Figma components and layers with Export settings as inline SVG, expose their paints as reactive color attributes, and keep raster image data out of CSS tokens. Include Figma layer IDs in SVG downloads when requested.
- 25b4da6: Respect Figma Fill and Hug sizing, authored bounds in Storybook Visuals, and affine orientation in flex and grid layouts. Download and embed selected raster fills, render available snapshots for unresolved instances, and preserve mixed text formatting, authored variable modes, and recorded instance fills. Generate CSS lengths in rem and simplify generated component classes and child imports.
- 25b4da6: Separate Figma variable modes and top-level local style folders into independently selectable CSS token themes. Keep remote and unfoldered styles available as authored CSS tokens. Recover shared style values across pages while keeping the public document page-scoped. Give colliding component names sequential version suffixes. Generate a Playground with variant and text controls for the component and its child instances, plus fixed visual stories grouped by Figma page and component.

### Patch Changes

- 25b4da6: Export named themes from Figma variable modes with readable token names and support solid and gradient paint tokens. Add a Storybook theme selector and themed component-set backgrounds.
- 39dfd3a: Package the Figmatic document library, HTML/CSS exporter, and live Figma Plugin API wrapper as independent workspace packages. The HTML/CSS exporter can build independently and continues to use Figmatic as a peer dependency at runtime.
- 25b4da6: Add package-level quality checks and automatic lint fixes.
- 25b4da6: Scope public document and component data to selected Figma pages and skip definitions without renderable templates in the HTML and Storybook exports.
- 25b4da6: Prepare HTML component and Storybook source in plugin-owned node parsers, and render the parsed fragments through fixed, syntax-highlighted templates.
- 997489f: Build the workspace packages with Rolldown and emit TypeScript declarations with the TypeScript compiler. Preserve the published import paths and formats.
