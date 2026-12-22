# Writing a Figmatic export plugin

A Figmatic export plugin transforms a loaded Figma document into files. Node parsers extract the data needed by one output format. A processor turns the parsed tree, component metadata, and tokens into file contents. [Load and explore a Figma document](LIBRARY.md).

## Export lifecycle

1. Load a file or select a branch. Figmatic indexes the selected pages, component definitions, and available tokens.
2. Register an `ExportPlugin` with `Figmatic.registerExportPlugin(plugin, name)`. Its `parsers` object maps `NodeType` values to parser instances. Its `processor` is responsible for file generation.
3. Call `Figmatic.generateExport(name)`. Figmatic calls the matching parser for each indexed node and stores each result by node ID. `ParsedNode.children` follows the node's child IDs in order and includes the children with a parser result.
4. Figmatic calls `generateTokens()` once, then `generateStyles()` once. For each indexed component or component set that passes `shouldExportComponent()`, it calls `generateComponent()` with the definition and the shared style results.
5. Write the returned `Record<string, string>` to disk or pass it to another tool. File names are keys, so give each output a unique name. Use the node ID in a file name when Figma component names can repeat.

The registration and export methods use the name `default` when you omit the name. Use distinct names to register multiple exporters. The document and parsed-node index are shared within the process. Run export calls sequentially and reload the document between plugins that parse different node types to start with a clean parsed index.

## Collections available during export

| Collection              | What it provides to a plugin                                                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NodesCollection`       | Typed nodes from the selected pages. Use `get(id)` to look up a node referenced in metadata and `getByType(type)` to gather layers of a particular type.                                                                                                       |
| `TokensCollection`      | Variables, variable collections and modes, and saved styles. Use it in `generateTokens()` to serialize variables and in node parsers to resolve a bound value.                                                                                                 |
| `NodeStylesCollection`  | Saved-style metadata by style ID, including name and style category. Join it with `NodeStyles` when processing a node's style references.                                                                                                                      |
| `NodeStyles`            | The indexed paint, text style, or effect for a style ID. `TokensCollection.getStyle(id)` returns metadata and sampled data together when both are available. `TokensCollection.getStyleSamples(id)` provides representative values for styles across the file. |
| `FontsCollection`       | A map your plugin or runner can populate with Figma font names and their output aliases. Figmatic leaves it empty unless a caller sets entries.                                                                                                                |
| `ComponentsCollection`  | The internal component and plugin registry. The processor receives its `FigmaComponent` entries through `generateComponent()`. `definition` supplies IDs and names. `variantNodes` resolves the loaded variants or the single node for a standalone component. |
| `ParsedNodesCollection` | The internal map of parser results. Read it through the processor's protected `getParsedNode(id)` method.                                                                                                                                                      |

The node-name and variable-collection indexes are also internal. Use `NodesCollection.getByName()` and `TokensCollection.getCollections()` to query them.

## Build a component inventory exporter

This exporter writes a token inventory and a JSON file for each component or component set. It includes text within components, frames, and groups. Copy the following TypeScript blocks into `export-inventory.mts` in order. Install `@mcastiello/figmatic` in the project that runs the script and use Node.js 24.

### 1. Parse the layers

Extend `Parser` with the supported node types. A parser returns `ParsedComponent` with `styles`, `markup`, and optional `code`. Use `code` for named string arrays that only your plugin needs. The inventory stores the node ID there and uses `markup` for the node type and text.

```ts
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  Figmatic,
  FigmaticSeverity,
  FontsCollection,
  isTypedNode,
  NodeStyles,
  NodeStylesCollection,
  NodeType,
  Parser,
  Processor,
  TokensCollection,
  type ExportedElement,
  type ExportPlugin,
  type FigmaComponent,
  type NodesMap,
  type ParsedComponent,
  type ParsedNode,
} from "@mcastiello/figmatic";

const fields = { nodeId: "nodeId" } as const;
type InventoryNodeType = NodeType.Component | NodeType.Frame | NodeType.Group | NodeType.Text;

class InventoryParser extends Parser<InventoryNodeType> {
  async parse(node: NodesMap[InventoryNodeType]): Promise<ParsedComponent> {
    const content = isTypedNode(node, NodeType.Text) ? node.content : undefined;
    return {
      styles: { name: node.name ?? node.id, rules: {} },
      markup: { tag: node.type, content },
      code: { [fields.nodeId]: [node.id] },
    };
  }
}
```

Register a parser for each type you want represented in the tree. For example, to include layers under a section or instance, add support for that container and choose how to traverse it. Figmatic instances expose authored descendants through `node.overrides`, separate from the direct child IDs used by `ParsedNode.children`.

### 2. Generate files

Extend `Processor`. The output from `generateStyles()` goes to each component generator as input. Figmatic adds the files returned by `generateTokens()` and `generateComponent()` to the final result. This example includes a shared style summary inside each component file.

```ts
type InventoryLayer = {
  id?: string;
  name: string;
  type: string;
  text?: string;
  children: InventoryLayer[];
};

function describeLayer(node: ParsedNode): InventoryLayer {
  const { code, markup } = node.definition;
  return {
    id: code?.[fields.nodeId]?.[0],
    name: node.name,
    type: markup.tag,
    text: markup.content,
    children: node.children.map(describeLayer),
  };
}

class InventoryProcessor extends Processor {
  async generateTokens(): Promise<ExportedElement> {
    const tokens = Array.from(TokensCollection, ([id, variable]) => ({
      id,
      name: variable.name,
      values: TokensCollection.resolveTokenVariable(id),
    }));
    return { name: "tokens.json", content: JSON.stringify(tokens, null, 2) };
  }

  async generateStyles(): Promise<ExportedElement[]> {
    const summary = {
      savedStyleCount: NodeStylesCollection.size,
      indexedStyleCount: NodeStyles.size,
      fontAliases: Object.fromEntries(FontsCollection),
    };
    return [{ name: "style-summary.json", content: JSON.stringify(summary) }];
  }

  shouldExportComponent(component: FigmaComponent): boolean {
    return component.variantNodes.length > 0;
  }

  async generateComponent(component: FigmaComponent, sharedStyles: ExportedElement[]): Promise<ExportedElement> {
    const { nodeId, name } = component.definition;
    this.log("Generating component inventory", FigmaticSeverity.Info, { nodeId, name });
    const variants = component.variantNodes.flatMap(({ id }) => {
      const parsed = this.getParsedNode(id);
      return parsed ? [describeLayer(parsed)] : [];
    });
    const styleSummary = sharedStyles[0] ? JSON.parse(sharedStyles[0].content) : undefined;
    return {
      name: `components/${encodeURIComponent(nodeId)}.json`,
      content: JSON.stringify({ name, variants, styleSummary }, null, 2),
    };
  }
}
```

A component set has one file with multiple variant trees. The processor uses `variantNodes` so standalone components work through the same export path. An unloaded component or a reference to a component on an excluded page can have metadata without any resolvable variant nodes.

### 3. Register and run the export

Create the plugin from the parser and processor. This example uses `FIGMA_FILE`, `FIGMA_TOKEN`, and an optional `FIGMA_PAGE`. [File keys, tokens, and page selection](LIBRARY.md).

```ts
const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN) {
  throw new Error("Set FIGMA_FILE and FIGMA_TOKEN.");
}

const parser = new InventoryParser();
const inventoryPlugin: ExportPlugin = {
  parsers: {
    [NodeType.Component]: parser,
    [NodeType.Frame]: parser,
    [NodeType.Group]: parser,
    [NodeType.Text]: parser,
  },
  processor: new InventoryProcessor(),
};

await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE ? [FIGMA_PAGE] : undefined);
Figmatic.registerExportPlugin(inventoryPlugin, "inventory");

const files = await Figmatic.generateExport("inventory");
for (const [fileName, content] of Object.entries(files)) {
  const path = join("inventory", fileName);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, "utf8");
}
```

With the environment variables in `.env.local`, run the script from your project directory.

```sh
node --env-file=.env.local export-inventory.mts
```

For a component named `Save Button` with Figma ID `12:34`, the script writes `inventory/components/12%3A34.json` and `inventory/tokens.json`. The component file contains the component name, its parsed variant trees, and the style summary.

## Handle graphics and report progress

Use the optional `graphicParser` when your format needs an asset in place of a layer tree. Extend `GraphicParser` and use its protected `getSvgData(node.id)` or `getImageData(node.id, format)` helpers. A registered graphic parser takes precedence for nodes that Figmatic identifies as graphics, including nodes with export settings. A node handled by the graphic parser has no parsed children. Graphic nodes whose parent is also graphic are skipped by the graphic parser. Handle an unavailable download in your parser.

Both `Parser` and `Processor` have a protected `log(message, severity?, data?)` method. Export processing can return partial results when token generation, style generation, or an individual component fails. Subscribe to Figmatic messages from the runner to see those errors and your plugin's progress. [Listen to Figmatic messages](LIBRARY.md#listen-to-messages).

For complete exporter implementations, see the [HTML plugin](../packages/plugins/html/README.md) and [HTML Storybook plugin](../packages/plugins/html-storybook/README.md).
