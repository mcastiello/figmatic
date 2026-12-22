import { figmaticTemplates } from "@mcastiello/figmatic-html-plugin/rolldown";
import { groupFigmaticVisuals } from "@mcastiello/figmatic-html-storybook-plugin";

export default {
  framework: "@storybook/html-vite",
  features: { highlight: false },
  stories: ["../src/generated/**/*.stories.js"],
  experimental_indexers: groupFigmaticVisuals,

  /**
   * Compact the generated templates before Vite compiles the component modules.
   *
   * @param {import("vite").UserConfig} config Storybook's Vite configuration.
   * @returns {import("vite").UserConfig} Configuration with the Figmatic template transform.
   */
  viteFinal(config) {
    return {
      ...config,
      plugins: [{ ...figmaticTemplates(), enforce: "pre" }, ...(config.plugins ?? [])],
    };
  },
};
