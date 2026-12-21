# Use the Figmatic library

`@mcastiello/figmatic` loads a Figma REST document into an indexed tree of typed nodes. Use it from Node.js to inspect a file or branch, read its variables and styles, and download rendered graphics. For code export, see the [plugin authoring guide](PLUGINS.md).

## Load a file

Install the package in your project.

```sh
pnpm add @mcastiello/figmatic
```

Set `FIGMA_FILE` to the file key and `FIGMA_TOKEN` to a Figma personal access token with access to the file and the `file_content:read` scope. The key is the part of a URL such as `https://www.figma.com/design/FILE_KEY/file-name` immediately after `/design/`. Set `FIGMA_PAGE` if you want to inspect a specific page. [Figma file endpoints](https://developers.figma.com/docs/rest-api/file-endpoints/#get-file)

Save this example as `inspect-figma.mts`. The following examples use the file and token from this setup.

```ts
import { Figmatic } from "@mcastiello/figmatic";

const { FIGMA_FILE: fileKey, FIGMA_TOKEN: token, FIGMA_PAGE: pageName } = process.env;
if (!fileKey || !token) {
  throw new Error("Set FIGMA_FILE and FIGMA_TOKEN.");
}

const pageFilters = pageName ? [pageName] : undefined;
await Figmatic.load(fileKey, token, pageFilters);
const file = Figmatic.fileData;
if (!file) {
  throw new Error("The Figma file could not be loaded.");
}

console.log(file.name, file.document.id);
```

With Node.js 24 and the environment values in a local `.env.local` file, run the script as follows.

```sh
node --env-file=.env.local inspect-figma.mts
```

`Figmatic.load` accepts an array of page filters. Strings match complete page names without regard to case. Regular expressions allow patterns such as `/^Exportable /i`. Omitting the filters or passing `[]` loads every page into the active index.

The filters apply after Figmatic downloads the file. The active `Figmatic.fileData.document` tree, node lookups, and graphic downloads all respect the page selection. Selected instances retain their component IDs, and referenced external component metadata is available in `Figmatic.fileData.components`. Shared variable collections and saved-style samples can still come from across the file. Pass `{ geometry: "paths" }` as the fourth argument when your code needs vector path data in the node definitions. It increases the download size.

## Navigate pages and nodes

Look up the typed document root, select a canvas, then follow `children` or search by `NodeType`. A node's `definition` exposes the properties specific to that node type, and `parent` links back to its containing node.

```ts
import { NodeType, NodesCollection, isTypedNode, type FigmaNode } from "@mcastiello/figmatic";

const [document] = NodesCollection.getByType(NodeType.Document);
const pages = document?.children.filter((node) => isTypedNode(node, NodeType.Canvas)) ?? [];
const page = pages[0];
if (!page) {
  throw new Error("No page matches the selection.");
}

function visit(node: FigmaNode, depth = 0): void {
  console.log(`${"  ".repeat(depth)}${node.type} ${node.name ?? node.id}`);
  const children = isTypedNode(node, NodeType.Instance) ? (node.overrides ?? []) : node.children;
  for (const child of children) visit(child, depth + 1);
}

visit(page);
for (const text of page.getNodesByType(NodeType.Text)) {
  console.log(text.content, text.parent?.name);
}
```

`NodesCollection.get(id)` looks up a node by its Figma ID. `NodesCollection.getByName(name)` returns every active node matching an exact, case-sensitive name or a regular expression. Use `isTypedNode(node, NodeType.Text)` to narrow a generic lookup result before accessing text-specific members.

For instances, `overrides` exposes the placed child layers from the REST response. `component` resolves the source component when its node is in the index. Use `definition.componentId` to inspect the reference when the source node is unavailable.

## Switch between a branch and the main file

Load a branch directly by passing its branch key in place of the main file key. You can get branch keys from Figma's Get file endpoint by passing `branch_data=true`. [Figma branch metadata](https://developers.figma.com/docs/rest-api/file-endpoints/#get-file)

```ts
const branchKey = process.env.FIGMA_BRANCH_KEY;
if (!branchKey) {
  throw new Error("Set FIGMA_BRANCH_KEY to the branch key.");
}

await Figmatic.load(branchKey, token, pageFilters);
if (!Figmatic.fileData) throw new Error("The branch could not be loaded.");
console.log(
  Figmatic.selectedBranch,
  NodesCollection.getByType(NodeType.Canvas).map((page) => page.name),
);

await Figmatic.load(fileKey, token, pageFilters);
if (!Figmatic.fileData) throw new Error("The main file could not be loaded.");
```

Each load replaces the active node and token indexes. Run lookups again after switching to read the current snapshot.

The current `selectBranch(name)` implementation requires branch metadata in the main file response and reuses the supplied name as the request key. Figmatic's REST client leaves out `branch_data`, so loading by branch key is the reliable route with the current API. When the metadata and identifier allow `selectBranch` to work, calling it without an argument restores the main file and reapplies the existing page filters.

## Read tokens and saved styles

`TokensCollection` holds the variables and collections returned by Figma's local Variables endpoint. Check your Figma plan, account and file permissions, and the token's `file_variables:read` scope if the collection is empty. `Figmatic.publishedVariables` exposes the separate published-variable response when available. [Figma Variables endpoints](https://developers.figma.com/docs/rest-api/variables-endpoints/)

Iterate the collections and variables, then resolve aliases with `resolveTokenVariable`. The result maps mode IDs to primitive values or `ColorValue` objects. An alias across modes can have a combined key such as `sourceMode+targetMode`. `getModeName` resolves each individual mode ID.

```ts
import { ColorValue, TokenStyleTypes, TokensCollection } from "@mcastiello/figmatic";

for (const collection of TokensCollection.getCollections()) {
  for (const variable of TokensCollection.getByCollection(collection.id)) {
    const values = TokensCollection.resolveTokenVariable(variable.id);
    for (const [mode, value] of Object.entries(values)) {
      const name = mode
        .split("+")
        .map((id) => TokensCollection.getModeName(id) ?? id)
        .join(" / ");
      console.log(collection.name, variable.name, name, value instanceof ColorValue ? value.toString() : value);
    }
  }
}

const [rectangle] = page.getNodesByType(NodeType.Rectangle);
for (const variable of rectangle?.getTokens(TokenStyleTypes.Fills) ?? []) {
  console.log(variable.name, TokensCollection.resolveTokenVariable(variable.id));
}

for (const style of TokensCollection.getStyles()) {
  console.log(style.name, style.data);
}
```

Use `TokensCollection.get(id)` for a variable ID and `getByKey(key)` for a variable key. Use `getStyle(id)` to look up a saved style whose value is available from the active nodes. `getStyleSamples(id)` returns representative fill, effect, or text samples collected across the downloaded file. Use the style IDs on `Figmatic.fileData.styles` when you need to inspect samples independently of which nodes are active.

## Convert colors

Figmatic parses Figma RGB and RGBA data into `ColorValue` objects in node definitions, paints, effects, and token values. Narrow a paint by its `type` before using properties specific to solid fills.

```ts
import { PaintType } from "@mcastiello/figmatic";

const fill = rectangle?.definition.fills?.find((paint) => paint.type === PaintType.Solid);
if (fill?.type === PaintType.Solid) {
  console.log(fill.color.toString(), fill.color.hsla);
}

const accent = new ColorValue({ r: 0.2, g: 0.4, b: 0.6 });
const translucent = accent.withAlpha(0.5);
console.log(accent.hex, translucent.rgba, JSON.stringify(translucent));
```

`r`, `g`, `b`, and `a` expose normalized channels. `red`, `green`, and `blue` expose integer channels from 0 to 255. Use `rgb`, `rgba`, `hex`, `hsl`, or `hsla` for a specific CSS format. `hex`, `rgb`, and `hsl` omit alpha. `toString()` chooses hex for an opaque color and RGBA for a translucent color. Pass `true` to `toString` to use HSL or HSLA instead. JSON serialization preserves the original RGB or RGBA field shape.

## Download graphics

Pass loaded nodes to `Figmatic.downloadGraphics`. Results are keyed by Figma node ID. SVG returns strings. PNG, JPG, and PDF return `ArrayBuffer` values. Choose the render scale in the third argument. For SVGs, `svgIncludeNodeId` asks Figma to write `data-node-id` attributes.

```ts
import { writeFile } from "node:fs/promises";
import { ExportFormat } from "@mcastiello/figmatic";

const graphic = page.children.find((node) => node.isGraphicNode) ?? page.children[0];
if (graphic) {
  const svg = await Figmatic.downloadGraphics([graphic], ExportFormat.SVG, 1, { svgIncludeNodeId: true });
  const png = await Figmatic.downloadGraphics([graphic], ExportFormat.PNG, 2);
  const markup = svg[graphic.id];
  const bytes = png[graphic.id];
  if (markup) await writeFile("layer.svg", markup, "utf8");
  if (bytes) await writeFile("layer.png", new Uint8Array(bytes));
}
```

A node may have no entry in the result if Figma could not render it. `Figmatic.downloadImageFills()` is available when you need the original image used by a visible image fill. It returns data URLs keyed by image reference.

## Listen to messages

`Figmatic.subscribe(event, handler, options?)` returns an unsubscribe function. Subscribe before starting the operation you want to observe. `FigmaticEvents.Message` carries a message, severity, numeric timestamp, and optional data. Events such as `ParseNodesCompleted`, `GraphicDownloadCompleted`, and `BranchDownloadFailed` let you observe a specific stage.

Replace the `Figmatic.load` call in the setup example with this block to print messages during a load. Use `{ sync: true }` when your handler should run immediately before a short-lived script unsubscribes.

```ts
import { FigmaticEvents, FigmaticSeverity } from "@mcastiello/figmatic";

const stopMessages = Figmatic.subscribe(
  FigmaticEvents.Message,
  ({ message, severity, timestamp }) => {
    if (severity !== FigmaticSeverity.Debug) {
      console.log(`${new Date(timestamp).toISOString()} [${severity}] ${message}`);
    }
  },
  { sync: true },
);
const stopFailures = Figmatic.subscribe(FigmaticEvents.BranchDownloadFailed, (error) => console.error(error.message), {
  sync: true,
});

try {
  await Figmatic.load(fileKey, token, pageFilters);
} finally {
  stopMessages();
  stopFailures();
}
```
