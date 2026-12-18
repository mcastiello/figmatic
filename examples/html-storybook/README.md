# Export a Figma file and preview it in Storybook

This example uses the three Figmatic packages from your checkout. The script generates Web Component modules, Storybook stories, and `tokens.css` in `src/generated`.

## Set up

From the repository root, install dependencies and build the Figmatic packages used in this example. Use Node.js 24 and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm --filter @mcastiello/figmatic-html-storybook-plugin... run build
cd examples/html-storybook
pnpm install --ignore-workspace --frozen-lockfile
```

Copy `.env.example` to `.env.local` in this directory. Set `FIGMA_FILE` to the file key and `FIGMA_TOKEN` to a personal access token with access to the file. Set `FIGMA_PAGES` to a comma-separated list of Figma page names, or leave it blank to read all pages.

## Export and preview

Run both commands from `examples/html-storybook`.

```sh
pnpm export
pnpm storybook
```

You can also pass the path to an existing debug JSON file with `figma-file`, `figma-token`, and optional `figma-pages` string fields.

```sh
pnpm export "C:/path/to/debug.json"
```

Environment values take precedence over the JSON fields. Keep your debug JSON outside the repository. The example ignores its local environment file and generated output.

Open the Storybook URL printed by the command. Choose a story, edit its text in Controls, and interact with the canvas to exercise CSS states. For a variant such as `Appearance=Compact, Detailed, Hover`, open the corresponding story and move the pointer over the rendered component to see its hover styles.

Re-run `pnpm export` after changing the Figma file or page filter. The script replaces generated modules and stories and removes stale generated files from `src/generated`. Rebuild the Figmatic packages when changing the exporter itself.

To check that the generated stories and components bundle for production, run `pnpm storybook:build`. The static output is in `dist/storybook`. [Storybook CLI](https://storybook.js.org/docs/10/api/cli-options)
