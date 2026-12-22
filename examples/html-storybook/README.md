# Export a Figma file and preview it in Storybook

This runnable example exports from a Figma file using the packages in your local checkout. Use the package guides to [integrate the HTML plugin](../../packages/plugins/html/README.md) or [set up the Storybook plugin](../../packages/plugins/html-storybook/README.md) in another project.

## Set up

Use Node.js 24 and [install the workspace dependencies](../../README.md#build-and-test-the-workspace). From the repository root, build the packages needed by the example, then install the example's dependencies.

```sh
pnpm --filter @mcastiello/figmatic-html-storybook-plugin... run build
cd examples/html-storybook
pnpm install --ignore-workspace --frozen-lockfile
```

Copy [`.env.example`](.env.example) to `.env.local` in this directory and fill in the file key and token. You can also supply an external debug JSON file. The script accepts the following keys.

| Environment variable           | Debug JSON key                 | Value                                                                          |
| ------------------------------ | ------------------------------ | ------------------------------------------------------------------------------ |
| `FIGMA_FILE`                   | `figma-file`                   | Required Figma file key.                                                       |
| `FIGMA_TOKEN`                  | `figma-token`                  | Required personal access token with access to the file.                        |
| `FIGMA_PAGES`                  | `figma-pages`                  | Comma-separated page names. Leave it blank to read all pages.                  |
| `FIGMA_VARIANT_SEPARATOR`      | `figma-variant-separator`      | Delimiter between values in one variant property. Defaults to `;`.             |
| `FIGMA_DEFAULT_VARIANT`        | `figma-default-variant`        | Preferred resting variant value. Defaults to `Default`.                        |
| `FIGMA_TAG_PREFIX`             | `figma-tag-prefix`             | Prefix shared by the generated components and stories. Defaults to `figmatic`. |
| `FIGMA_TOKEN_THEME_COLLECTION` | `figma-token-theme-collection` | Variable collection name or ID used to select token themes.                    |

Use strings for JSON values. Environment values take precedence. Keep credential files local or outside the repository. See the [HTML plugin guide](../../packages/plugins/html/README.md) for how the export options affect the generated files.

## Export and preview

Run these commands from `examples/html-storybook`.

```sh
pnpm export
pnpm storybook
```

To supply a JSON file, run `pnpm export "C:/path/to/debug.json"`. The export writes paired component modules and stories under `src/generated`, grouped by kebab-case Figma page name. For example, `Account overview` can produce `src/generated/account-overview/balance.ts` and `balance.stories.js`. Shared `tokens.css`, `themes.json`, and `style-themes.json` live at the root of `src/generated`.

Open the URL printed by Storybook, then choose the Figma page and component in the sidebar. Start with **Playground** to try [the available controls](../../packages/plugins/html-storybook/README.md#playground-and-visuals). The toolbar includes **Token theme** and **Style theme** selectors. Use the [Storybook plugin guide](../../packages/plugins/html-storybook/README.md#configure-storybook) to understand how the pickers are applied.

The exporter formats log timestamps with Temporal and uses the polyfill on Node.js releases that lack it. [Temporal polyfill](https://github.com/fullcalendar/temporal-polyfill/tree/main/polyfill)

## Build the component package

After exporting, run `pnpm build` from the example directory. Rolldown writes the component ES modules, `.id.json` maps, and their matching TypeScript declarations to `dist/components` with the shared `tokens.css` stylesheet. The package exports resolve components and their typed maps by page and component name. The package's `files` list includes the built directory in npm archives. An export that includes `account-overview/balance.ts` can be imported as follows.

```js
import { Balance } from "figmatic-html-storybook-example/account-overview/balance";
import "figmatic-html-storybook-example/tokens.css";
```

For direct access to compact names or authored enum labels, import the component's map from `figmatic-html-storybook-example/account-overview/balance.id.json`. See the [component build guide](../../packages/plugins/html/BUILD.md) for the map format and package setup.

## Rebuild or clean the example

Re-run `pnpm export` after changing the file, pages, variant configuration, tag prefix, or theme collection. The command cleans `src/generated`, writes the new export, and lints the generated TypeScript. Rebuild the workspace packages before re-exporting if you change the exporters.

To update the export while preserving unrelated files in `src/generated`, run `node --env-file-if-exists=.env.local export.mjs` directly.

To bundle a static preview, run `pnpm storybook:build`. It writes to `dist/storybook`. Use `pnpm clean` to clear the preview build, `pnpm clean:components` to clear the built component package, `pnpm clean:generated` to clear generated files, or `pnpm clean:all` to clear all three.
