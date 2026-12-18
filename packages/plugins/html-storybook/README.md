# Figmatic Storybook export plugin

`HtmlStorybookPlugin` generates a Storybook file alongside each Web Component exported by `HtmlPlugin`. Each Figma variant gets a story with controls for its text layers, native input values, and placeholders where present.

## Export to disk

From the Figmatic checkout, the [runnable example](../../../examples/html-storybook/README.md) exports both plugins and serves their output in a local Storybook.

Install `@mcastiello/figmatic`, `@mcastiello/figmatic-html-plugin`, and `@mcastiello/figmatic-html-storybook-plugin` in your app. Set `FIGMA_FILE` to the file key and `FIGMA_TOKEN` to your access token. The optional `FIGMA_PAGES` variable takes a comma-separated list of page names to limit the export.

Save this as `export-figma.mjs` and run `node export-figma.mjs` from your app directory.

```js
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Figmatic } from "@mcastiello/figmatic";
import { HtmlPlugin } from "@mcastiello/figmatic-html-plugin";
import { HtmlStorybookPlugin } from "@mcastiello/figmatic-html-storybook-plugin";

const { FIGMA_FILE, FIGMA_TOKEN, FIGMA_PAGES } = process.env;
if (!FIGMA_FILE || !FIGMA_TOKEN) {
  throw new Error("Set FIGMA_FILE and FIGMA_TOKEN.");
}

const pages = FIGMA_PAGES?.split(",")
  .map((page) => page.trim())
  .filter(Boolean);
await Figmatic.load(FIGMA_FILE, FIGMA_TOKEN, pages?.length ? pages : undefined, { geometry: "paths" });

Figmatic.registerExportPlugin(HtmlPlugin, "html");
Figmatic.registerExportPlugin(HtmlStorybookPlugin, "storybook");

const files = {
  ...(await Figmatic.generateExport("html")),
  ...(await Figmatic.generateExport("storybook")),
};
const output = join("src", "generated");
await mkdir(output, { recursive: true });

for (const [filename, source] of Object.entries(files)) {
  await writeFile(join(output, filename), source, "utf8");
}
```

The script writes both exports to `src/generated` and overwrites matching files on subsequent runs. Keep the story and its matching component in the same directory. With this layout, the generated component reads your app's `package.json` two levels above it and uses its version at build time. The story uses the sibling class's `TAG`, while its Storybook ID comes from the module name. The `tokens.css` file supplies Figma variables.

```text
src/generated/
  search-field.ts
  search-field.stories.js
  tokens.css
```

A story selects the variant's ordinary values together. Interact with the component in the canvas to preview CSS states such as `:hover` and `:active`.

## Load the stories

Use the HTML Vite framework and add the generated story glob to the `stories` array in `.storybook/main.js`. [Storybook configuration](https://storybook.js.org/docs/10/configure)

```js
export default {
  framework: "@storybook/html-vite",
  stories: ["../src/generated/**/*.stories.js"],
};
```

Import the generated stylesheet in `.storybook/preview.js`. [Storybook CSS imports](https://storybook.js.org/docs/configure/styling-and-css/)

```js
import "../src/generated/tokens.css";
```

## Generated story example

This formatted excerpt from `search-field.stories.js` shows the empty-state story and its default values in Storybook's Controls panel. The renderer applies root controls through reactive `data-*` attributes before mounting. For nested controls, the omitted `findInstance` helper follows `data-figma-instance-id` markers so the renderer can set the attribute on the owning child component after mounting.

```js
import { SearchFieldElement as $Component } from "./search-field.js";

export default { id: "figmatic-search-field", title: "Search Field", component: $Component.TAG };

// findChildInstance and findInstance are defined here in the generated file.

function createRender(selections, modes, fields) {
  return (args) => {
    const component = document.createElement($Component.TAG);
    component.setAttribute("data-figma-variants", JSON.stringify(selections));
    if (modes) component.setAttribute("data-figma-modes", modes);

    const nested = [];
    for (const { arg, attribute, instances } of fields) {
      const value = args[arg];
      if (typeof value !== "string") continue;
      if (instances?.length) {
        nested.push({ attribute, instances, value });
      } else {
        component.setAttribute(attribute, value);
      }
    }

    if (nested.length) {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        for (const { attribute, instances, value } of nested) {
          findInstance(component, instances)?.setAttribute(attribute, value);
        }
      });
      observer.observe(component, { childList: true });
    }

    return component;
  };
}

export const StateEmpty = {
  name: "State=Empty",
  args: {
    placeholder: "Search products",
    searchIconLabel: "Search",
  },
  argTypes: {
    placeholder: {
      name: "Placeholder",
      control: "text",
    },
    searchIconLabel: {
      name: "Search Icon / Label",
      control: "text",
    },
  },
  render: createRender(
    {
      State: ["Empty"],
    },
    "theme-light",
    [
      {
        arg: "placeholder",
        attribute: "data-placeholder",
      },
      {
        arg: "searchIconLabel",
        attribute: "data-label",
        instances: ["i0"],
      },
    ],
  ),
};
```
