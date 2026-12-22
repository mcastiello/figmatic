import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import typescript from "@typescript-eslint/eslint-plugin";
import { defineConfig } from "eslint/config";
import globals from "globals";

export default defineConfig([
  {
    files: ["**/*.{js,mjs,cjs,ts}"],
    extends: [js.configs.recommended, typescript.configs["flat/recommended"]],
    plugins: { "@stylistic": stylistic },
    rules: {
      "@stylistic/arrow-parens": ["error", "always"],
      "@stylistic/block-spacing": "error",
      "@stylistic/comma-dangle": ["error", "always-multiline"],
      "@stylistic/comma-spacing": "error",
      "@stylistic/eol-last": "error",
      "@stylistic/indent": ["error", 2, { SwitchCase: 1, offsetTernaryExpressions: true }],
      "@stylistic/key-spacing": "error",
      "@stylistic/keyword-spacing": "error",
      "@stylistic/member-delimiter-style": "error",
      "@stylistic/no-multi-spaces": "error",
      "@stylistic/no-trailing-spaces": "error",
      "@stylistic/object-curly-spacing": ["error", "always"],
      "@stylistic/quotes": ["error", "double", { avoidEscape: true, allowTemplateLiterals: "always" }],
      "@stylistic/semi": ["error", "always"],
      "@stylistic/space-before-blocks": "error",
      "@stylistic/space-infix-ops": "error",
    },
  },
  {
    files: [
      "examples/html-storybook/*.mjs",
      "examples/html-storybook/.storybook/main.js",
      "packages/figmatic-plugin/scripts/*.mjs",
    ],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    files: ["examples/html-storybook/.storybook/preview.js", "examples/html-storybook/src/generated/**/*.{js,ts}"],
    languageOptions: { globals: globals.browser },
  },
]);
