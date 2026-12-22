# @mcastiello/figmatic-plugin

## 0.0.3

### Patch Changes

- ca054c9: Update Figmatic's event bus and the HTML exporter's color parsing dependency. Preserve published declaration paths with TypeScript 6 and expand regression coverage for SVG paints and Figmatic download progress.

## 0.0.2

### Patch Changes

- 39dfd3a: Package the Figmatic document library, HTML/CSS exporter, and live Figma Plugin API wrapper as independent workspace packages. The HTML/CSS exporter can build independently and continues to use Figmatic as a peer dependency at runtime.
- 25b4da6: Add package-level quality checks and automatic lint fixes.
- 39dfd3a: Document how to run each plugin's export workflow and show examples of the generated Web Component, Storybook, and SVG output.

  Move package-specific documentation into the plugin READMEs and link to the shared library and export plugin guides.

- 997489f: Build the workspace packages with Rolldown and emit TypeScript declarations with the TypeScript compiler. Preserve the published import paths and formats.
