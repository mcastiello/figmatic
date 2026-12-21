# Figmatic Figma Plugin API bindings

`@mcastiello/figmatic-plugin` provides typed access to the live Figma Plugin API from your plugin's main script. Use the returned `figma` object to read the current document and export selected layers from inside Figma.

## Use the live Plugin API

Install the bindings in your Figma plugin project.

```sh
pnpm add @mcastiello/figmatic-plugin
```

Call `getFigmaPluginGlobals()` from the plugin main script to get the live `figma` object and Figma's sandbox `fetch`. The return value also includes the `__html__` and `__uiFiles__` globals when available.

The package exports standalone declarations for Figma nodes, shared properties, and API values. Use types such as `FrameNode` with the returned `figma` object. If a project uses Figma's ambient declarations, use its ambient `figma` object with those declarations so TypeScript can narrow values using that object's `mixed` symbol.

## Export a selected layer as SVG

Add this example to the main script bundled by your Figma plugin. Select a layer in Figma and run the plugin.

```ts
import { getFigmaPluginGlobals } from "@mcastiello/figmatic-plugin";

async function exportSelection(): Promise<void> {
  const { figma } = getFigmaPluginGlobals();
  const [layer] = figma.currentPage.selection;
  if (!layer || !("exportAsync" in layer)) {
    figma.closePlugin("Select a layer to export.");
    return;
  }

  try {
    const svg = await layer.exportAsync({ format: "SVG_STRING" });
    console.log(svg);
    figma.closePlugin("SVG exported to the plugin console.");
  } catch (error) {
    console.error(error);
    figma.closePlugin("SVG export failed. See the plugin console.");
  }
}

void exportSelection();
```

The example prints the result as SVG text. Copy the text from the plugin console into a file such as `selection.svg`. [Figma node export API](https://developers.figma.com/docs/plugins/api/properties/nodes-exportasync/)

## Example output

A blue circle on a 32 × 32 layer produces SVG like this. The dimensions, geometry, and paints come from the selected layer.

```svg
<svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="16" cy="16" r="16" fill="#2563EB"/>
</svg>
```

## Maintain the bindings

The package manifest pins the upstream `@figma/plugin-typings` version. The workspace verifies the generated declarations with TypeScript 5.7. From the repository root, use `$update-figma-api` in Codex to refresh the pin, regenerate the scoped globals, and check the package. [Package manifest](package.json) ? [API update skill](../../.agents/skills/update-figma-api/SKILL.md)

For file access in Node.js, follow the [Figmatic library guide](../../docs/LIBRARY.md).
