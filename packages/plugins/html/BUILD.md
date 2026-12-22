# Build a package from generated Web Components

Use the [HTML exporter](README.md#export-to-disk) to write the component sources and `tokens.css` to `src/generated`. Run the library build from the project that owns those source files. Its package version is used in the generated custom element tags.

## Configure Rolldown

Install Rolldown in the export project.

```sh
pnpm add -D rolldown@1.5.1
```

Save this as `rolldown.config.mjs`.

```js
import { figmaticComponents } from "@mcastiello/figmatic-html-plugin/rolldown";
import { defineConfig } from "rolldown";

export default defineConfig({
  plugins: [
    figmaticComponents({
      componentsDir: "src/generated",
      packageName: "@acme/figma-components",
    }),
  ],
  output: {
    dir: "dist/components",
    format: "es",
    entryFileNames: "[name].js",
    minify: true,
  },
});
```

The plugin finds the generated component modules and keeps their page paths as entry names. The build report lists the size in bytes of each JavaScript entry file. Shared chunks are separate files in the output directory. Set the optional `packageName` to your package manifest's name to include the full import paths in that report. Configure Rolldown to bundle `@mcastiello/figmatic-html-plugin/component` so the entries can share the optimized browser runtime.

## Expose the built modules

Add these fields to the package's `package.json`.

```json
{
  "name": "@acme/figma-components",
  "version": "1.0.0",
  "type": "module",
  "files": ["dist/components"],
  "exports": {
    "./tokens.css": "./dist/components/tokens.css",
    "./*.id.json": {
      "types": "./dist/components/*.id.d.ts",
      "default": "./dist/components/*.id.json"
    },
    "./*": {
      "types": "./dist/components/*.d.ts",
      "default": "./dist/components/*.js"
    }
  },
  "scripts": {
    "build": "rolldown --config rolldown.config.mjs --configLoader native"
  }
}
```

Run `pnpm build` after exporting. Each page and component subpath resolves to an ES module and its matching TypeScript declaration. The declarations describe the built enums, reactive text properties, and typed child instances. Keep `@mcastiello/figmatic-html-plugin` in the component package's dependencies so TypeScript can resolve the shared runtime types. Use module resolution that reads package subpath exports, such as `bundler` or `NodeNext`, in the consuming TypeScript project.

Declarations sit next to their JavaScript entries. Use `.d.ts` for `.js`, `.d.mts` for `.mjs`, and `.d.cts` for `.cjs` when configuring the export paths. The `files` allowlist puts the entire built directory in the npm archive with the package metadata and README. This includes the declarations, shared chunks, identifier maps, and styles the built entries use. The [runnable example](../../../examples/html-storybook/README.md#build-the-component-package) keeps this build alongside its Storybook preview.

## Use the built components

For `src/generated/exportable-components/demo-alert.ts`, import the component and the shared token stylesheet in your app.

```js
import {
  DemoAlert,
  DemoAlertToneValue,
  DemoAlertVariantType,
} from "@acme/figma-components/exportable-components/demo-alert";
import "@acme/figma-components/tokens.css";

const alert = new DemoAlert();
alert.contentValue = "Changes saved";
alert.setVariant(DemoAlertVariantType.Tone, [DemoAlertToneValue.Warning]);
document.body.append(alert);
```

Named exports, methods, property names, and enum keys stay readable. Use the exported enums for variant selections and child-instance lookups, and use the text property setters to populate the component. `getVariant` returns the built enum values.

### Per-component identifier maps

Each component has a separate `.id.json` asset with a matching `.id.d.ts` declaration. Import the map when you need to address compact names directly or translate labels from Figma. Every field maps an original name to its built name. The declaration provides exact readonly keys and literal values, so TypeScript can autocomplete the authored names and flag keys that are absent from this component's map.

- `attributes` maps complete data attribute names, including the `data-` prefix.
- `customProperties` maps complete CSS property names, including the `--` prefix.
- `enumValues` maps original variant type, variant value, and child-instance labels to built enum values.
- `variantClasses` maps authored variant class names to their compact host classes. The keys and values are class names without a leading dot.

The map covers the component's references, including explicit child overrides and any shared token dependencies those references use across themes. Use a child component's own map for identifiers specific to that child. Scope compact variant selectors to the component tag because different components can use the same short class name.

```js
import identifiers from "@acme/figma-components/exportable-components/demo-alert.id.json" with { type: "json" };

alert.style.setProperty(identifiers.customProperties["--figma-colors-alert-background"], "#252535");
alert.setAttribute(identifiers.attributes["data-content-value"], "Updated");

const typeFromFigma = "Tone";
const valueFromFigma = "Warning";
alert.setVariant(identifiers.enumValues[typeFromFigma], [identifiers.enumValues[valueFromFigma]]);
const warningSelector = `${DemoAlert.TAG}.${identifiers.variantClasses["variant-tone-warning"]}`;
console.log(alert.matches(warningSelector));
```

Native attributes, ARIA attributes, and the theme hooks `data-figma-theme`, `data-figma-style-theme`, and `data-figma-modes` keep their names. The built token stylesheet uses the same property names as the built components.

## Preview generated sources

The example Storybook project uses `figmaticTemplates` from `@mcastiello/figmatic-html-plugin/rolldown` in its Vite configuration. It compacts the generated literals before Storybook renders them and keeps the original attributes, enum values, and token names that stories use.

For a Storybook project that imports the generated TypeScript sources, add the plugin in `.storybook/main.js`.

```js
import { figmaticTemplates } from "@mcastiello/figmatic-html-plugin/rolldown";

export default {
  // Existing Storybook configuration
  viteFinal(config) {
    return {
      ...config,
      plugins: [{ ...figmaticTemplates(), enforce: "pre" }, ...(config.plugins ?? [])],
    };
  },
};
```
