import { groupFigmaticVisuals } from "@mcastiello/figmatic-html-storybook-plugin";

export default {
  framework: "@storybook/html-vite",
  features: { highlight: false },
  stories: ["../src/generated/**/*.stories.js"],
  experimental_indexers: groupFigmaticVisuals,
};
