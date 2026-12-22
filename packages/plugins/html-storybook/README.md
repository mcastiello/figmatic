# Figmatic Storybook export plugin

`HtmlStorybookPlugin` generates one Storybook file alongside each Web Component exported by `HtmlPlugin`. Both plugins use the same selected pages and skip definitions without a renderable template. Each file has an interactive **Playground** and a set of fixed **Visuals** stories.

## Export to disk

Use the [HTML export script](../html/README.md#export-to-disk) to load a Figma file and write the generated files. Install the Storybook exporter alongside its dependencies.

```sh
pnpm add @mcastiello/figmatic-html-storybook-plugin
```

Add these imports to the script.

```js
import { getStyleThemes, getTokenThemes } from "@mcastiello/figmatic-html-plugin";
import { createHtmlStorybookPlugin } from "@mcastiello/figmatic-html-storybook-plugin";
```

After `Figmatic.load`, replace the HTML plugin registration and the `files` assignment with the following code. Keep the final file-writing loop.

```js
const options = {
  tagPrefix: process.env.FIGMA_TAG_PREFIX,
  variantSeparator: process.env.FIGMA_VARIANT_SEPARATOR,
  defaultVariant: process.env.FIGMA_DEFAULT_VARIANT,
  tokenThemeCollection: process.env.FIGMA_TOKEN_THEME_COLLECTION,
};
Figmatic.registerExportPlugin(createHtmlPlugin(options), "html");
Figmatic.registerExportPlugin(createHtmlStorybookPlugin(options), "storybook");

const files = {
  ...(await Figmatic.generateExport("html")),
  ...(await Figmatic.generateExport("storybook")),
  "themes.json": JSON.stringify(getTokenThemes(options.tokenThemeCollection), null, 2),
  "style-themes.json": JSON.stringify(getStyleThemes(), null, 2),
};
```

Keep the [HTML generation options](../html/README.md) consistent across both plugins. Each story imports the sibling component class and uses its versioned `TAG`. The Storybook story ID uses the tag without the package version suffix. When export names collide, the sidebar adds `(v1)`, `(v2)`, and subsequent numbers to distinguish the duplicates.

```text
src/generated/
  exportable-components/
    search-field.ts
    search-field.stories.js
  tokens.css
  themes.json
  style-themes.json
```

The two JSON files are metadata for optional toolbar pickers. To export and preview from a checkout, use the [runnable example](../../../examples/html-storybook/README.md).

## Configure Storybook

Add the generated story glob to `.storybook/main.js` in an HTML Vite Storybook. The `groupFigmaticVisuals` indexer gives the generated visual stories their own sidebar group inside the component. The example disables Highlight to avoid Storybook scanning the full preview on control changes in large exports. [Storybook indexers](https://storybook.js.org/docs/10/api/main-config/main-config-indexers) ? [Storybook feature configuration](https://storybook.js.org/docs/10/api/main-config/main-config-features#highlight)

```js
import { groupFigmaticVisuals } from "@mcastiello/figmatic-html-storybook-plugin";

export default {
  framework: "@storybook/html-vite",
  features: { highlight: false },
  stories: ["../src/generated/**/*.stories.js"],
  experimental_indexers: groupFigmaticVisuals,
};
```

Import the generated stylesheet in `.storybook/preview.js`. [Storybook CSS imports](https://storybook.js.org/docs/configure/styling-and-css/)

```js
import "../src/generated/tokens.css";
```

The example preview configuration also reads `themes.json` and `style-themes.json` for the **Token theme** and **Style theme** toolbar pickers. Each picker applies its selection independently. Choose **As designed** to clear that picker's override and use the authored colors. Component-set backgrounds follow the active token or style when the Figma paint is bound to it. [Example preview configuration](../../../examples/html-storybook/.storybook/preview.js) ? [HTML theme rules](../html/README.md#variable-and-saved-style-themes)

## Playground and Visuals

Playground controls update the attributes used by the generated component. A variant dropdown appears when a variant type has multiple selectable choices. Every option represents an authored selection. A component with `State=Add`, `State=Remove`, `State=Add;Highlight`, and `State=Remove;Highlight` offers `Add`, `Remove`, `Add, Highlight`, and `Remove, Highlight`. [Generated variant attributes](../html/README.md#variant-and-paint-attributes)

The main component's controls appear first. Each direct child instance has one section for its variants and the text in its subtree. Nested text controls include the relative instance path, such as `Price Box / Amount`. Nested variants follow their authored selections. Direct child variants follow the active parent variant until you select a value for that instance. Their initial values come from the authored instance selections and the component's defaults for any unset type.

The **Component** section shows Invalid, Required, Readonly, and Disabled toggles when the root component has an authored variant for the corresponding CSS state. Turning one on sets `aria-invalid="true"`, `required`, `readonly`, or `disabled` on the preview's root element. Turning it off removes the attribute. Invalid previews the accessible invalid state independently of form validation.

Storybook stores the Figma sample copy in the generated stories and applies it to the exported component and its child instances through their text attributes. The Playground and Visuals keep the resting variant's copy when CSS interaction states change the appearance. Changing an ordinary variant updates its sample copy, and text edits in Controls override it. Text that only appears in a CSS state starts empty and its control can supply a value. Authored text keeps its mixed character styles in the preview. Edited copy uses the layer's base text style. Input fields receive their authored starting values and can be edited directly in the preview. Playground reuses the mounted component when controls change, so focused editors keep their selection and value through unrelated changes.

Each Visuals story captures one authored variant of the main component with the authored child selections and text. It uses the Figma variant's dimensions and a Storybook-only stylesheet to capture CSS pseudo-states without moving the pointer. The Playground keeps responsive and intrinsic sizing. Chromatic skips Playground snapshots, and Visuals have Controls disabled.

## Generated story example

Story titles keep the authored Figma page name and format each component path segment as spaced, capitalized words. For example, `Exportable assets/Icon/alertCircleLine` appears as `Exportable assets/Icon/Alert Circle Line`. Story IDs and output paths stay stable.

For a `Search Field` on `Exportable components`, Storybook shows these paths.

```text
Exportable components/
  Search Field/
    Playground
    Visuals/
      State=Default
      State=Focused
```

This excerpt shows the generated CSF metadata and exports. The generated renderers apply component variants and text to the Web Component and its child instances.

```js
import { SearchField as $Component } from "./search-field.js";

export default {
  id: "figmatic-search-field",
  title: "Exportable components/Search Field",
  component: $Component.TAG,
};

export const Playground = {
  name: "Playground",
  args: $defaults,
  argTypes: {
    state: {
      name: "State",
      type: { name: "string" },
      control: { type: "select" },
      options: ["Default", "Focused"],
      table: { category: "Component" },
    },
    placeholder: {
      name: "Placeholder",
      type: { name: "string" },
      control: "text",
      table: { category: "Component" },
    },
    searchIconSymbolLabel: {
      name: "Symbol / Label",
      type: { name: "string" },
      control: "text",
      table: { category: "Instance / Search Icon" },
    },
  },
  parameters: { chromatic: { disableSnapshot: true } },
  render: renderPlayground,
};

export const VisualStateDefault = {
  name: "Visuals/State=Default",
  tags: ["figmatic-visual"],
  parameters: { controls: { disable: true }, actions: { disable: true } },
  render: renderVisual(0),
};

export const VisualStateFocused = {
  name: "Visuals/State=Focused",
  tags: ["figmatic-visual"],
  parameters: { controls: { disable: true }, actions: { disable: true } },
  render: renderVisual(1),
};
```

## Export architecture

The `src/parsers` folder contains the Storybook node, module, and Playground parsers. Shared utilities and types live behind the `src/utils` and `src/types` barrels. Parser, utility, and generator implementations have adjacent unit tests.

Storybook creates its own node parsers for each plugin registration. Its component parsers read the shared HTML layout model and prepare Storybook-specific controls, defaults, and visual selections. The story generator assembles these sections from enum keys in `ParsedComponent.code`.
