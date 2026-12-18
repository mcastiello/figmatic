# Figmatic

Figmatic is a pnpm workspace for navigating Figma documents and exporting them through plugins.

| Package                                                                         | Purpose                                                                                       |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`@mcastiello/figmatic`](packages/figmatic)                                     | Wraps Figma REST documents so you can navigate nodes, read data, and register export plugins. |
| [`@mcastiello/figmatic-html-plugin`](packages/plugins/html)                     | Exports Figma components as Web Components through `HtmlPlugin`.                              |
| [`@mcastiello/figmatic-html-storybook-plugin`](packages/plugins/html-storybook) | Exports Storybook stories for the generated Web Components through `HtmlStorybookPlugin`.     |
| [`@mcastiello/figmatic-plugin`](packages/figmatic-plugin)                       | Provides typed access to the live Figma Plugin API inside Figma.                              |

With Node.js 24, run `pnpm install --frozen-lockfile` and `pnpm build` from the repository root to build all packages.

## The Figmatic library

| Folder under `packages/figmatic/src`                               | Responsibility                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| [`nodes`](packages/figmatic/src/nodes)                             | Typed document, page, and layer wrappers. `definition` exposes the properties of each node type. |
| [`types`](packages/figmatic/src/types)                             | Figma REST types, `NodeType`, and the mappings from node types to their wrapper classes.         |
| [`resources`](packages/figmatic/src/resources)                     | The `Figmatic` file loader, node and token collections, and export plugin registration.          |
| [`resources/parse`](packages/figmatic/src/resources/parse)         | Export parsers, processors, and the `ColorValue` parser.                                         |
| [`resources/utilities`](packages/figmatic/src/resources/utilities) | The REST client, collection parser, and logger.                                                  |

### Load and navigate a page

Install `@mcastiello/figmatic` in a Node.js project. Set `FIGMA_FILE` to the file key, `FIGMA_TOKEN` to a token with access to the file, and `FIGMA_PAGE` to the page name. Pass an array of page names or regular expressions to `Figmatic.load` to select which pages to index.

```ts
import { Figmatic, NodeType, NodesCollection, PaintType, isTypedNode, type FigmaNode } from "@mcastiello/figmatic";

const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN || !FIGMA_PAGE) {
  throw new Error("Set FIGMA_FILE, FIGMA_TOKEN, and FIGMA_PAGE.");
}

await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, [FIGMA_PAGE]);

const page = NodesCollection.getByType(NodeType.Canvas)[0];
if (!page) throw new Error("The requested page wasn't loaded.");

function visit(node: FigmaNode, depth = 0) {
  console.log(`${"  ".repeat(depth)}${node.type} ${node.name ?? node.id}`);
  const children = isTypedNode(node, NodeType.Instance) ? (node.overrides ?? []) : node.children;
  for (const child of children) visit(child, depth + 1);
}

visit(page);

for (const text of page.getNodesByType(NodeType.Text)) {
  console.log(text.content, text.parent?.name);
}

const [rectangle] = page.getNodesByType(NodeType.Rectangle);
const fill = rectangle?.definition.fills?.find((paint) => paint.type === PaintType.Solid);
if (fill?.type === PaintType.Solid) console.log(fill.color.toString());
```

Use `NodesCollection.get(id)` for an ID lookup and `NodesCollection.getByName(name)` for an exact name or regular expression search. `Figmatic.fileData` provides file-level metadata and the downloaded document. Call `Figmatic.clear()` before indexing another file or page selection in the same process.

Figma colors are exposed as `ColorValue` in node definitions, paints, effects, and token values. Use `.hex`, `.rgba`, or `.hsl` for CSS, and `.r`, `.g`, `.b`, and `.a` for normalized channels. JSON serialization preserves the original RGB or RGBA shape.

## HTML exporter

The HTML exporter lives in `packages/plugins/html` under the package name `@mcastiello/figmatic-html-plugin`. Its main entry point exports `HtmlPlugin`, and `@mcastiello/figmatic-html-plugin/component` exports the browser base class `FigmaticComponent`.

### Export from Node.js

Install `@mcastiello/figmatic` and `@mcastiello/figmatic-html-plugin`. Set the same environment variables as in the navigation example, then run this script as an ES module in Node.js. Add page names to the array passed to `Figmatic.load` if component definitions span multiple pages.

```js
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Figmatic } from "@mcastiello/figmatic";
import { HtmlPlugin } from "@mcastiello/figmatic-html-plugin";

const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN || !FIGMA_PAGE) {
  throw new Error("Set FIGMA_FILE, FIGMA_TOKEN, and FIGMA_PAGE.");
}

await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, [FIGMA_PAGE], { geometry: "paths" });
Figmatic.registerExportPlugin(HtmlPlugin, "html");

const output = "src/generated";
await mkdir(output, { recursive: true });
for (const [name, content] of Object.entries(await Figmatic.generateExport("html"))) {
  await writeFile(join(output, name), content, "utf8");
}
```

The `geometry: "paths"` option includes vector path data in the Figma response and increases the download size.

### Use the generated components in a browser

Load the generated `tokens.css` through your app's CSS entry point, then import the generated TypeScript modules. The stylesheet declares the exported Figma variables, their aliases, and mode values. Styles bound to those variables use CSS custom-property references. Each component module registers its custom element, loads its child component modules, and exports a shared `HTMLTemplateElement` and stylesheet. The generated template literals carry HTML and CSS language comments for IDEs.

The generated module reads the consuming package's `package.json` when it builds. Package version `2.4.6` produces a tag such as `figmatic-demo-button-v2-4-6`. The class exposes it as `TAG` and uses it for HTML interpolation. For outputs outside `src/generated`, set the manifest import path using `createHtmlPlugin({ packageJsonImport })`.

In this example, the Figma component set `Demo Button` has the states `Idle` and `Expanded`, a text layer named `Content Value`, and an instance named `Icon & Label` from the `Demo Icon` component set. The shared template and stylesheet are available as `DemoButtonTemplate` and `DemoButtonStyles`.

```ts
import {
  DemoButtonChildName,
  DemoButtonElement,
  DemoButtonStateValue,
  DemoButtonVariantType,
} from "./generated/demo-button.js";
import { DemoIconToneValue, DemoIconVariantType } from "./generated/demo-icon.js";

const container = document.createElement("div");
container.innerHTML = /* language=HTML */ `<${DemoButtonElement} data-content-value="Save"></${DemoButtonElement}>`;
document.body.append(container);

const button = container.querySelector<DemoButtonElement>(DemoButtonElement.TAG);
if (!button) throw new Error("Missing button element");
button.contentValue = "Save changes";
button.setVariant(DemoButtonVariantType.State, [DemoButtonStateValue.Expanded, DemoButtonStateValue.Idle]);
console.log(button.getVariant(DemoButtonVariantType.State));

const icon = button.getChildInstance(DemoButtonChildName.IconLabel);
icon?.setVariant(DemoIconVariantType.Tone, [DemoIconToneValue.Quiet]);
```

The component reflects `contentValue` to `data-content-value` and reacts to changes made through either API. Remove the attribute to display the active variant's Figma text again. Storybook uses the same attributes for its text controls.

`setVariant` takes an ordered list of acceptable values. A Figma variant with a value like `Compact, Detailed` matches when both values are present and takes precedence over a single-value match. Among equally specific matches, the order in the lists and then export order break ties. An empty array accepts any value for that type. `getVariant` returns the current list for that type.

Supported CSS pseudo-class names such as `Hover`, `Active`, and `Focus Visible` become CSS states. For example, `Appearance=Compact, Detailed, Hover` applies its hover styles when both appearance values are selected and the host matches `:hover`.

`getChildInstance` uses the generated name enum for first-level instances and returns the generated child component type. It returns `undefined` when the selected variant has no active instance with that name. First-level instances can sit inside ordinary frames and groups. To reach an instance rendered inside another custom element, call `getChildInstance` on that element.

Each instance clones the shared template on first connection. The runtime installs the component stylesheet in the document head once per document. Variant changes update a CSS class and leave the mounted nodes in place. Shared styles and layers are reused across variants. Generated markup lives in the page's light DOM, so you can inspect it and target it with regular CSS. Load the fonts used by the Figma design in the hosting page so the browser can use them.

When a Figma component description contains the word `input`, the generated component renders a native text field. Name the placeholder text layer `Placeholder`. Its content supplies the placeholder, and an entered-text layer supplies the field's typography. Distinct layouts can have separate `input[data-figma-input]` elements. The active variant controls which field is visible, and the fields share edits.

## Storybook exporter

Try the [runnable HTML and Storybook example](examples/html-storybook/README.md) to export a file from this checkout and preview its components in a browser.

Install `@mcastiello/figmatic`, `@mcastiello/figmatic-html-plugin`, and `@mcastiello/figmatic-html-storybook-plugin`. Set `FIGMA_FILE`, `FIGMA_TOKEN`, and `FIGMA_PAGE` as in the navigation example. Save this script as `export-figma.mjs` and run `node export-figma.mjs` from your app directory.

```js
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Figmatic } from "@mcastiello/figmatic";
import { HtmlPlugin } from "@mcastiello/figmatic-html-plugin";
import { HtmlStorybookPlugin } from "@mcastiello/figmatic-html-storybook-plugin";

const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN || !FIGMA_PAGE) {
  throw new Error("Set FIGMA_FILE, FIGMA_TOKEN, and FIGMA_PAGE.");
}

await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, [FIGMA_PAGE], { geometry: "paths" });
Figmatic.registerExportPlugin(HtmlPlugin, "html");
Figmatic.registerExportPlugin(HtmlStorybookPlugin, "storybook");

const files = {
  ...(await Figmatic.generateExport("html")),
  ...(await Figmatic.generateExport("storybook")),
};
const output = "src/generated";
await mkdir(output, { recursive: true });
for (const [name, content] of Object.entries(files)) {
  await writeFile(join(output, name), content, "utf8");
}
```

The script creates `src/generated` and writes each returned filename and its contents there. Running the script again overwrites those files. For a Figma component named Search Field, the output includes the following files.

```text
src/generated/
  search-field.ts
  search-field.stories.js
  tokens.css
```

In an HTML and Vite Storybook project, include `../src/generated/**/*.stories.js` in the `stories` array in `.storybook/main.js` and import `../src/generated/tokens.css` from `.storybook/preview.js`. Storybook lists each Figma variant as a story. Use its Controls panel to edit text layers, native placeholders and values, and text inside child instances. Each control starts with the text from that variant's Figma export. [Storybook story format](https://storybook.js.org/docs/10/api/csf)

See the package READMEs for examples of the generated [Web Component module](packages/plugins/html/README.md) and [Storybook story file](packages/plugins/html-storybook/README.md).

## Versioning and releases

Run `pnpm changeset` when your pull request changes a package. Choose the affected packages and the semver bump for each, describe the change, and include the generated file in the PR. Validation requires a new or edited changeset that covers every changed publishable package. It builds and tests the packages changed in the PR.

After merge to `master`, the version workflow consumes pending changesets and commits the updated manifests, dependency ranges, package changelogs, and pnpm lockfile. It dispatches the release workflow with the version commit and its parent. The release workflow compares the two commits, then builds and publishes the packages whose versions changed and are ready for npm.

The version workflow uses `GITHUB_TOKEN` to push to `master` and dispatch the release workflow. Any branch rules on `master` must allow the automated version commit. The release workflow uses the repository's `NPM_TOKEN` secret for npm.

## Figma Plugin API

Import from `@mcastiello/figmatic-plugin` in your plugin's main code. The module exposes the live `figma` object, Figma's sandbox `fetch`, and the UI content globals when the plugin manifest provides them. It also exports Figma's standalone TypeScript declarations, including node types, shared properties, and API data types. The declarations are verified with TypeScript 5.7.

```ts
import { getFigmaPluginGlobals, type FrameNode } from "@mcastiello/figmatic-plugin";

const { figma } = getFigmaPluginGlobals();
const frame: FrameNode = figma.createFrame();
frame.name = "Generated frame";
```

Use the imported types with the `figma` object returned by this module. If your project already uses Figma’s ambient declarations, use the ambient `figma` and its types together so TypeScript can narrow values using that object’s `mixed` symbol.

For a complete selected-layer export example and its SVG output, see the [Figma Plugin API package README](packages/figmatic-plugin/README.md).

The current dependency pin is recorded in the [plugin package manifest](packages/figmatic-plugin/package.json). Use `$update-figma-api` in Codex from this repository to refresh the pin, regenerate the scoped globals, and verify the package. See the [change log](CHANGELOG.md) for what changed.
