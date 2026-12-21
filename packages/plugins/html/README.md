# Figmatic HTML plugin

`@mcastiello/figmatic-html-plugin` exports Figma components and component sets as TypeScript Web Components. The export includes a stylesheet for Figma variables and a browser module for each component with a renderable template on the selected pages.

## Export to disk

Install the document library and the exporter in a Node.js 22 or later project.

```sh
pnpm add @mcastiello/figmatic @mcastiello/figmatic-html-plugin
```

Set `FIGMA_FILE` to the Figma file key, `FIGMA_TOKEN` to a token with access to that file, and `FIGMA_PAGE` to the page name. For local use, add those values to `.env.local`.

```dotenv
FIGMA_FILE=your-file-key
FIGMA_TOKEN=your-figma-access-token
FIGMA_PAGE=Components
```

Save this script as `export-figma.mjs`.

```js
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Figmatic } from "@mcastiello/figmatic";
import { createHtmlPlugin } from "@mcastiello/figmatic-html-plugin";

const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN || !FIGMA_PAGE) {
  throw new Error("Set FIGMA_FILE, FIGMA_TOKEN, and FIGMA_PAGE.");
}

await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, [FIGMA_PAGE], { geometry: "paths" });
Figmatic.registerExportPlugin(createHtmlPlugin({ tagPrefix: process.env.FIGMA_TAG_PREFIX }), "html");

const files = await Figmatic.generateExport("html");
const output = join("src", "generated");
for (const [name, content] of Object.entries(files)) {
  const path = join(output, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, "utf8");
}
```

Run the export from the project directory.

```sh
node --env-file=.env.local export-figma.mjs
```

Add page names to the array passed to `Figmatic.load` when the export spans pages. The `geometry: "paths"` option requests vector paths and increases the Figma download size. `generateExport` returns a record from each generated filename to its text content.

The `tagPrefix` option defaults to `figmatic`. The exporter converts the prefix and component name to kebab case.

When you build the generated modules, they import the consuming package's `package.json`. Under `src/generated/<page>/`, the import is `../../../package.json`. Enable `resolveJsonModule` and use an ES module setting such as `module: "ESNext"` when type-checking the generated TypeScript. For other output roots, set `packageJsonImport` relative to the generated modules. For example, this registration works for output under `generated/<page>/`.

```js
import { createHtmlPlugin } from "@mcastiello/figmatic-html-plugin";

Figmatic.registerExportPlugin(createHtmlPlugin({ packageJsonImport: "../../package.json" }), "html");
```

## Generated files

A Figma page named `Exportable components` with a `Demo Alert` component set and its `Demo Icon` child produces these files. Page folder names use kebab case, with a suffix when multiple pages normalize to the same folder name. Component imports use relative paths across page folders. When component stems collide, the first keeps the base name and later definitions receive `-v1`, `-v2`, and so on. The exporter reserves names already authored in Figma.

```text
src/generated/
├── exportable-components/
│   ├── demo-alert.ts
│   └── demo-icon.ts
└── tokens.css
```

### Variable and saved-style themes

The generated `tokens.css` contains variable tokens and saved-style tokens. Variable themes use kebab-case mode names from the Figma `Component tokens` collection when it exists. Set `tokenThemeCollection` on `createHtmlPlugin` to choose another collection by name or ID. If neither applies, the available multi-mode collections supply the theme names. Collections with matching mode labels switch together, and `:root` supplies the collection defaults.

```css
:root {
  --figma-colors-alert-background: rgba(230, 244, 255, 1);
}

:root.theme-dark,
:root .theme-dark {
  --figma-colors-alert-background: rgba(17, 24, 39, 1);
}
```

Use `getTokenThemes(tokenThemeCollection)` after loading Figma data to list the variable theme IDs and classes. Apply a theme's classes to a root or wrapper element. Set `data-figma-theme` to that theme's ID on the same element to override authored modes.

Saved styles use `--figma-style-*` tokens in the same `tokens.css` file. A top-level folder supplies a kebab-case theme when it contains a supported saved style defined in the exported Figma file. Matching paths beneath those folders share an overridable token. For example, local styles named `Light/Surface/Panel` and `Dark/Surface/Panel` supply two values for the same panel token. Imported library styles and styles outside a folder contribute their authored CSS tokens.

The exporter gets paint, text, and effect values from layers that use the saved style anywhere in the file. Page filters still govern component exports and node lookups. A saved style value bound to a variable follows the active variable mode for that value.

Use `getStyleThemes()` for the style theme IDs and classes. Apply the classes and set `data-figma-style-theme` on the same element. Use `getTokenThemes()` and `data-figma-theme` to select variable modes independently.

### Generated component module

The `demo-alert.ts` example shows the shared template, scoped CSS, and component class. The generator indents HTML and CSS with two spaces, and language comments identify each template literal for IDEs. Formatting whitespace between tags is removed when the template is created. Text layers keep their Figma whitespace.

```ts
import { FigmaticComponent, getComponentTag } from "@mcastiello/figmatic-html-plugin/component";
import $manifest from "../../../package.json" with { type: "json" };
import { DemoIcon } from "./demo-icon.js";

export enum DemoAlertVariantType {
  Tone = "Tone",
}

export enum DemoAlertToneValue {
  Info = "Info",
  Warning = "Warning",
}

export enum DemoAlertChildName {
  LeadingIcon = "Leading icon",
}

export const DemoAlertVariants = {
  [DemoAlertVariantType.Tone]: DemoAlertToneValue,
} as const satisfies Record<DemoAlertVariantType, Readonly<Record<string, string>>>;
export type DemoAlertVariants = {
  [Type in DemoAlertVariantType as `${Type}`]: (typeof DemoAlertVariants)[Type][keyof (typeof DemoAlertVariants)[Type]];
};

export const DemoAlertChildInstances = {
  [DemoAlertChildName.LeadingIcon]: () => [DemoIcon] as const,
} as const satisfies Record<DemoAlertChildName, () => readonly CustomElementConstructor[]>;
export type DemoAlertChildInstances = {
  [Name in DemoAlertChildName as `${Name}`]: InstanceType<ReturnType<(typeof DemoAlertChildInstances)[Name]>[number]>;
};

const $name = "figmatic-demo-alert";
const $version = ($manifest as { version?: string }).version?.trim() || "1";
const $tag = getComponentTag($name, $version);

export const DemoAlertTemplate: HTMLTemplateElement = document.createElement("template");
DemoAlertTemplate.innerHTML = /* language=HTML */ `
<div class="f0 f1">
  <${DemoIcon} data-figma-instance="Leading icon" data-figma-instance-id="i0"></${DemoIcon}>
  <span class="f2">
    <span class="f4 f3" data-figma-text="t0">All changes saved</span>
    <span class="f4 f5" data-figma-text="t1">Review your changes</span>
  </span>
</div>
`
  .trim()
  .replace(/>\n *(?=<)/g, ">");

export const DemoAlertStyles = /* language=CSS */ `
@scope (${$tag}) to (:scope [data-figma-instance] > *) {
  :scope.fv0 .f0 {
    background-color: var(--figma-colors-alert-background, #e6f4ff);
  }
  :scope.fv1 .f1 {
    background-color: #fff4d1;
  }
  .f2 {
    white-space: pre-wrap;
  }
  :scope.fv1 .f3,
  :scope.fv0 .f5 {
    display: none !important;
  }
  .f4 {
    display: contents;
  }
}
`.trim();

const variantOptions = [
  { [DemoAlertVariantType.Tone]: [DemoAlertToneValue.Info] },
  { [DemoAlertVariantType.Tone]: [DemoAlertToneValue.Warning] },
] as const;

export class DemoAlert extends FigmaticComponent<DemoAlertVariants, DemoAlertChildInstances> {
  static readonly NAME = $name;
  static readonly VERSION = $version;
  static readonly TAG = $tag;
  static readonly tagName = this.TAG;
  static override readonly textBindings = [
    {
      attribute: "data-content-value",
      targets: [
        { id: "t0", target: "text", value: "All changes saved" },
        { id: "t1", target: "text", value: "Review your changes" },
      ],
      defaults: { 0: "All changes saved", 1: "Review your changes" },
    },
  ] as const;

  static toString(): string {
    return this.TAG;
  }

  constructor() {
    super({ [DemoAlertVariantType.Tone]: [DemoAlertToneValue.Info] });
  }

  get contentValue(): string | undefined {
    return this.getTextValue("data-content-value");
  }

  set contentValue(value: string | null | undefined) {
    this.setTextValue("data-content-value", value);
  }

  protected override get template(): HTMLTemplateElement {
    return DemoAlertTemplate;
  }

  protected override get styles(): string {
    return DemoAlertStyles;
  }

  protected override selectVariant(): number {
    return this.matchVariant(variantOptions);
  }
}

if (!customElements.get(DemoAlert.TAG)) {
  customElements.define(DemoAlert.TAG, DemoAlert);
}
```

`NAME` holds the base tag, and `VERSION` is read from the consuming package manifest at build time. An empty or missing version uses `1`. For package version `2.4.6`, the registered `TAG` is `figmatic-demo-alert-v2-4-6`. The class interpolates as its `TAG`, and `tagName` aliases it.

The scoped background rule uses the token from `tokens.css`. Components with circular references compute the referenced tags from the manifest version so their modules can load safely.

Each component exports a PascalCase class such as `DemoAlert`. Generated imports use the child's class name, with a numeric alias when two bindings would share a name in the same module. You can also alias classes when importing two generated modules that export the same name.

`DemoAlertVariants` maps each variant type enum member to its value enum. `DemoAlertChildInstances` maps each child-name enum member to a function that returns its possible constructors. The constructors are resolved when the function is called, so circular child references can load safely. `getChildInstance()` returns the mounted instance with the type derived from that record. Each record and its enum are generated only when the component has the corresponding variants or children.

### Responsive layout

The generated CSS uses `rem` for lengths, with 16 Figma pixels corresponding to `1rem`. Fill uses `100%` or grows within its flex track. Hug uses `fit-content`. Auto-layout frames use flex alignment, padding, and gaps. Frames with overlapping items preserve Figma's measured placement.

## Use the generated components

Load `tokens.css` through your app's CSS entry point, load the fonts used by the Figma design, and import the component from a browser project that builds TypeScript. This example assumes the generated directory is next to your app entry point.

```ts
import "./generated/tokens.css";
import {
  DemoAlertChildName,
  DemoAlert,
  DemoAlertToneValue,
  DemoAlertVariantType,
} from "./generated/exportable-components/demo-alert.js";

const container = document.createElement("div");
container.innerHTML = /* language=HTML */ `
  <${DemoAlert} data-content-value="Changes saved" data-figma-variant-tone="${DemoAlertToneValue.Warning}"></${DemoAlert}>
`;
document.body.append(container);

const alert = container.querySelector<DemoAlert>(DemoAlert.TAG);
if (!alert) throw new Error("Missing alert element");
alert.setAttribute("data-figma-modes", "theme-dark");
alert.contentValue = "Changes published";
console.log(alert.getAttribute("data-content-value"));

alert.setVariant(DemoAlertVariantType.Tone, [DemoAlertToneValue.Warning, DemoAlertToneValue.Info]);
console.log(alert.getVariant(DemoAlertVariantType.Tone));

const icon = alert.getChildInstance(DemoAlertChildName.LeadingIcon);
console.log(icon?.localName);
```

The `data-figma-modes` attribute selects the Figma mode identified by its collection and mode IDs. This example uses a collection ID of `theme` and a mode ID of `dark`. Named theme classes provide a human-readable way to select modes for a surrounding page or story.

A Figma text layer named `Content Value` generates a `data-content-value` attribute and a `contentValue` property. Changes through either update the owned text across variants. Without an override, the property returns the active variant's Figma value. Remove the attribute or assign `null` to restore that default. An empty string clears the text.

`setVariant` takes values in priority order, and `getVariant` returns that list. A variant that requires more selected values takes precedence over one that requires fewer. When two matches require the same number of values, the component prefers the one with the lowest sum of positions within the lists. Export order breaks remaining ties. Pass an empty array to restore a variant type's initial value. If no authored combination matches, the component falls back to the first selectable variant.

`getChildInstance` returns the typed first-level child for the visible variant, or `undefined` when that variant has no matching child. An instance inside an ordinary frame or group can still be a first-level child. For an instance rendered inside another custom element, call `getChildInstance` on that element.

### Inline SVG graphics

Add an **Export** setting to a Figma component or one of its layers to generate an inline SVG from Figma's graphic export. Any configured export format opts in. Settings on a component set apply to each variant. The SVG represents that layer's exported artwork, including any text or nested layers it contains. The surrounding component still renders its other layers. If an SVG would flatten interactive content, the exporter keeps it live and can export separately marked artwork inside it. The exporter uses the normal layer template wherever Figma's SVG is unavailable.

Fills and strokes on the SVG have reactive attributes based on their Figma layer names. For a painted layer called **Outline**, the generator emits `data-figma-svg-outline-fill` or `data-figma-svg-outline-stroke` for the properties it has. Duplicate paint names receive numeric suffixes. Set a CSS color or token reference, and remove the attribute to restore the authored paint.

```ts
const markup = `<${Icon} data-figma-svg-outline-stroke="var(--figma-icons-accent, #1677ff)"></${Icon}>`;

// Restore the authored stroke on an existing instance.
icon.removeAttribute("data-figma-svg-outline-stroke");
```

Source-bound solid paints reference the corresponding CSS tokens. Existing bitmaps in a Figma SVG remain embedded in that SVG. Other raster fills are embedded in their component's CSS, so `tokens.css` contains design tokens without raster image data.

### Variant and paint attributes

Each variant type has a reactive `data-figma-variant-*` attribute, such as `data-figma-variant-tone`. Generated templates use enum members for the values and include an attribute when its selection differs from the component's initial value. Edit the attribute at any time, or remove it to restore that variant type's initial value.

```ts
alert.setAttribute("data-figma-variant-tone", [DemoAlertToneValue.Warning, DemoAlertToneValue.Info].join(","));
alert.removeAttribute("data-figma-variant-tone");
```

The attribute value is a comma-separated list in preference order. The `formatVariantAttributeValue` helper from `@mcastiello/figmatic-html-plugin/component` escapes literal commas and backslashes within an individual enum value. Apply the helper to each value before joining. The `variantSeparator` option controls how Figma labels are parsed. Markup attributes use commas.

An authored instance paint override uses a kebab-case layer name and the CSS property. For example, a layer named **Panel Header** uses `data-figma-paint-panel-header-background` for its background. When paint layers in the same component share a kebab-case name, the exporter adds a numeric suffix to distinguish them, as in `data-figma-paint-panel-header-2-background`.

Edit the generated attribute with a CSS value such as `var(--figma-colors-alert-background)` or `rgba(0, 0, 0, 0.05)`. Removing the attribute restores the child component's authored style. Commas in paint attributes are part of the CSS value.

### Instance style overrides

The exporter uses the Figma instance's authored CSS differences for the layers it overrides. This covers supported sizing and placement, auto layout, typography, paints, effects, and variable bindings. The CSS targets the particular instance path, so other copies of the shared component retain their own styles.

For a layer with a different variable mode, its scoped CSS applies that mode's tokens. Selecting a matching Storybook token theme still overrides authored modes. Reactive paint attributes can still override the generated paint on supported layers.

An override requires a matching source layer in the generated template. Artwork flattened into a graphic export can expose supported SVG paints, while structural replacements and changes to the baked geometry are outside the CSS mapping.

### Combined values and CSS interaction states

By default, separate simultaneous Figma variant values with `;`. A label such as `Appearance=Compact; Detailed, Size=Large` exports separate `Compact` and `Detailed` enum members for `Appearance`. Commas separate property assignments. Pass both values to `setVariant` to select the combination.

Use `createHtmlPlugin` to configure the delimiter and the preferred initial value.

```js
import { createHtmlPlugin } from "@mcastiello/figmatic-html-plugin";

Figmatic.registerExportPlugin(createHtmlPlugin({ variantSeparator: "|", defaultVariant: "Resting" }), "html");
```

The `defaultVariant` option defaults to `Default`. Every generated variant type starts with the preferred value if it exists in that type's enum, or the first value in the enum otherwise. An omitted or blank option uses its built-in default. Set `variantSeparator` to `","` to use comma-separated values within a property. The initial selection is available through `getVariant` before the component is mounted.

An interaction variant named `Appearance=Compact; Detailed; Hover` uses that same selection and adds a `:hover` qualifier to its CSS. Supported pseudo-class names are case-insensitive, so `Hover` and `hover` have the same effect. A state like `Hover; Active` requires both pseudo-classes to match. Use `Focus Within` for the state where the host or a descendant has focus. Bare design names such as `Default` and `Empty` remain ordinary values. Use an explicit colon when you mean a supported ambiguous selector, such as `:empty`. [CSS interaction states](https://www.w3.org/TR/selectors-4/#useraction-pseudos)

The browser applies pseudo-state CSS while the component keeps its selected values and mounted template. When a property has CSS-only values and its only ordinary value is the configured default, the property serves as a resting state and is omitted from the variant enums. A property with no ordinary values is also omitted. CSS-only values use the ordinary defaults for properties without a selection.

Each instance mounts the shared template in light DOM. The runtime installs the component stylesheet once per document, and variant changes update a CSS class while preserving the mounted elements. The base class is available at `@mcastiello/figmatic-html-plugin/component`.

A Hug instance sizes its mounted component root to its contents. The parent layout still determines the instance's position, so a Hug text label can align with its row's start while retaining the text layer's own alignment.

Layout wrappers containing only instances pass pointer events through the space between the instances. Their child instances still receive hover and clicks.

To export a native text field, include the word `input` in the Figma component description. Use a text layer named `Placeholder` for the prompt and an entered-text layer for the field typography. Distinct layouts can have separate `input[data-figma-input]` elements. The active variant determines which field is visible, and the fields share edits.

Generate stories and edit their text through Storybook Controls with the [HTML Storybook plugin](../html-storybook).

## Export architecture

The `src/nodes` folder contains `NodeParser` and its subclasses. Other parsers live in `src/parsers`. Shared functions and types are available through the `src/utils` and `src/types` barrels. Parser, utility, and generator implementations have adjacent unit tests.

The HTML plugin registers node parsers for Figma layers. The base parser maps layout and shared styling, and specialized parsers handle component variants, instances, text, and vectors. Instance parsers resolve the child tag, reactive attributes, and style overrides using the component names allocated for the document.

The component parser collects markup, CSS, and TypeScript fragments in `ParsedComponent`. The `HtmlCode` enum identifies the module fragments that fill the shared Web Component template. The generated HTML and CSS are template literals with language annotations for IDE highlighting.
