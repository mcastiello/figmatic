import { figmaticComponents } from "@mcastiello/figmatic-html-plugin/rolldown";
import { defineConfig } from "rolldown";

export default defineConfig({
  plugins: [
    figmaticComponents({
      componentsDir: "src/generated",
      packageName: "figmatic-html-storybook-example",
    }),
  ],
  output: {
    dir: "dist/components",
    format: "es",
    entryFileNames: "[name].js",
    minify: true,
  },
});
