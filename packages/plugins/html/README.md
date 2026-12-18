# Figmatic HTML plugin

`@mcastiello/figmatic-html-plugin` exports Figma components and component sets as TypeScript Web Components. The export includes a stylesheet for Figma variables and a browser module for each component.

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
import { join } from "node:path";
import { Figmatic } from "@mcastiello/figmatic";
import { HtmlPlugin } from "@mcastiello/figmatic-html-plugin";

const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGE } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN || !FIGMA_PAGE) {
  throw new Error("Set FIGMA_FILE, FIGMA_TOKEN, and FIGMA_PAGE.");
}

await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, [FIGMA_PAGE], { geometry: "paths" });
Figmatic.registerExportPlugin(HtmlPlugin, "html");

const files = await Figmatic.generateExport("html");
const output = join("src", "generated");
await mkdir(output, { recursive: true });

for (const [name, content] of Object.entries(files)) {
  await writeFile(join(output, name), content, "utf8");
}
```

Run the export from the project directory.

```sh
node --env-file=.env.local export-figma.mjs
```

Add page names to the array passed to `Figmatic.load` when the export spans pages. The `geometry: "paths"` option requests vector paths and increases the Figma download size. `generateExport` returns a record from each generated filename to its text content.

When you build the generated modules, they import the consuming package's `package.json` from `../../package.json`. This path matches the `src/generated` output directory above. Enable `resolveJsonModule` and use an ES module setting such as `module: "ESNext"` when type-checking the generated TypeScript. For a different output directory, provide the path relative to the generated modules. For example, output written to `generated/` uses this registration.

```js
import { createHtmlPlugin } from "@mcastiello/figmatic-html-plugin";

Figmatic.registerExportPlugin(createHtmlPlugin({ packageJsonImport: "../package.json" }), "html");
```

## Generated files

A synthetic Figma file with a `Demo Alert` component set and its `Demo Icon` child produced these files.

```text
src/generated/
├── demo-alert.ts
├── demo-icon.ts
└── tokens.css
```

The generated `tokens.css` contains CSS custom properties with default and alternate mode values.

```css
:root {
  --figma-alert-background-alert_2d_bg: #e6f4ff;
}

[data-figma-modes~="theme-dark"] {
  --figma-alert-background-alert_2d_bg: #111827;
}

[data-figma-modes~="theme-light"] {
  --figma-alert-background-alert_2d_bg: #e6f4ff;
}
```

This formatted example of `demo-alert.ts` shows the shared template, scoped CSS, and component class. The HTML and CSS comments mark the language of each template literal for IDEs. The template inserts the child class directly to get its registered tag.

```ts
import { FigmaticComponent, getComponentTag } from "@mcastiello/figmatic-html-plugin/component";
import $manifest from "../../package.json" with { type: "json" };
import { DemoIconElement as ChildElement1 } from "./demo-icon.js";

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

export type DemoAlertVariants = { Tone: DemoAlertToneValue };
export type DemoAlertChildInstances = { "Leading icon": ChildElement1 };

const $name = "figmatic-demo-alert";
const $version = ($manifest as { version?: string }).version?.trim() || "1";
const $tag = getComponentTag($name, $version);

export const DemoAlertTemplate: HTMLTemplateElement = document.createElement("template");
DemoAlertTemplate.innerHTML = /* language=HTML */ `
  <div class="f0 f1">
    <${ChildElement1} data-figma-instance="Leading icon" data-figma-instance-id="i0"></${ChildElement1}>
    <span class="f2">
      <span class="f4 f3" data-figma-text="t0">All changes saved</span>
      <span class="f4 f5" data-figma-text="t1">Review your changes</span>
    </span>
  </div>
`;

export const DemoAlertStyles = /* language=CSS */ `
@scope (${$tag}) to (:scope [data-figma-instance]>*) {
  :scope.fv0 .f0 { background-color: var(--figma-alert-background-alert_2d_bg, #e6f4ff); }
  :scope.fv1 .f1 { background-color: #fff4d1; }
  .f2 { white-space: pre-wrap; }
  :scope.fv1 .f3, :scope.fv0 .f5 { display: none !important; }
  .f4 { display: contents; }
}
`;

const variantOptions = [
  { [DemoAlertVariantType.Tone]: DemoAlertToneValue.Info },
  { [DemoAlertVariantType.Tone]: DemoAlertToneValue.Warning },
] as const;

export class DemoAlertElement extends FigmaticComponent<DemoAlertVariants, DemoAlertChildInstances> {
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

if (!customElements.get(DemoAlertElement.TAG)) {
  customElements.define(DemoAlertElement.TAG, DemoAlertElement);
}
```

`NAME` holds the base tag, and `VERSION` is read from the consuming package manifest at build time. An empty or missing version uses `1`. For package version `2.4.6`, the registered `TAG` is `figmatic-demo-alert-v2-4-6`. The class interpolates as its `TAG`, and `tagName` aliases it.

The scoped background rule uses the token from `tokens.css`. Components with circular references compute the referenced tags from the manifest version so their modules can load safely.

## Use the generated components

Load `tokens.css` through your app's CSS entry point and import the component from a browser project that builds TypeScript. This example assumes the generated directory is next to your app entry point.

```ts
import "./generated/tokens.css";
import {
  DemoAlertChildName,
  DemoAlertElement,
  DemoAlertToneValue,
  DemoAlertVariantType,
} from "./generated/demo-alert.js";

const container = document.createElement("div");
container.innerHTML = /* language=HTML */ `<${DemoAlertElement} data-content-value="Changes saved"></${DemoAlertElement}>`;
document.body.append(container);

const alert = container.querySelector<DemoAlertElement>(DemoAlertElement.TAG);
if (!alert) throw new Error("Missing alert element");
alert.setAttribute("data-figma-modes", "theme-dark");
alert.contentValue = "Changes published";
console.log(alert.getAttribute("data-content-value"));

alert.setVariant(DemoAlertVariantType.Tone, [DemoAlertToneValue.Warning, DemoAlertToneValue.Info]);
console.log(alert.getVariant(DemoAlertVariantType.Tone));

const icon = alert.getChildInstance(DemoAlertChildName.LeadingIcon);
console.log(icon?.localName);
```

The `data-figma-modes` attribute selects a mode from `tokens.css`. Here `theme-dark` supplies the background token for the `Info` variant.

A Figma text layer named `Content Value` generates a `data-content-value` attribute and a `contentValue` property. Changes through either update the owned text across variants. Without an override, the property returns the active variant's Figma value. Remove the attribute or assign `null` to restore that default. An empty string clears the text.

`setVariant` takes acceptable values in priority order, and `getVariant` returns that list. Pass an empty array to accept any value for a variant type. The first selectable variant is the fallback when the requested combination has no match. `getChildInstance` returns the typed first-level child for the visible variant, or `undefined` when that variant has no matching child.

### Combined values and CSS interaction states

Separate simultaneous Figma variant values with commas. A variant named `Appearance=Compact, Detailed` exports separate `Compact` and `Detailed` enum members and matches when both are passed to `setVariant`. A matching combination takes precedence over single-value alternatives.

An interaction variant named `Appearance=Compact, Detailed, Hover` uses that same selection and adds a `:hover` qualifier to its CSS. Supported pseudo-class names are case-insensitive, so `Hover` and `hover` have the same effect. A state like `Hover, Active` requires both pseudo-classes to match. Use `Focus Within` for the state where the host or a descendant has focus. Bare design names such as `Default` and `Empty` remain ordinary values. Use an explicit colon when you mean a supported ambiguous selector, such as `:empty`. [CSS interaction states](https://www.w3.org/TR/selectors-4/#useraction-pseudos)

Pseudo states are absent from the generated variant enums. The browser applies their CSS while the component keeps its selected values and mounted template.

Each instance mounts the shared template in light DOM. The runtime installs the component stylesheet once per document, and variant changes update a CSS class while preserving the mounted elements. The base class is available at `@mcastiello/figmatic-html-plugin/component`.

To export a native text field, include the word `input` in the Figma component description. Use a text layer named `Placeholder` for the prompt and an entered-text layer for the field typography.

Generate stories and edit their text through Storybook Controls with the [HTML Storybook plugin](../html-storybook).
