import { createRequire } from "node:module";
import { TestEnvironment } from "jest-environment-jsdom";

const { VirtualConsole } = createRequire(import.meta.resolve("jest-environment-jsdom"))("jsdom");
const figmaticStylesheet = /^\s*(?:@scope\s*\(|@layer\s+figmatic-components\s*,\s*figmatic-instance-overrides\s*;)/;

/**
 * Checks for a stylesheet that uses features unsupported by Jest's jsdom CSS parser.
 * @param {Error & {type?: string, detail?: unknown}} error The diagnostic from jsdom.
 * @returns {boolean} Whether jsdom rejected a scoped or layered Figmatic stylesheet.
 */
function isUnsupportedStylesheet(error) {
  return (
    error.type === "css parsing" &&
    error.message === "Could not parse CSS stylesheet" &&
    typeof error.detail === "string" &&
    figmaticStylesheet.test(error.detail)
  );
}

export default class FigmaticTestEnvironment extends TestEnvironment {
  /**
   * Configures jsdom's diagnostics for tests that mount generated components.
   * @param {ConstructorParameters<typeof TestEnvironment>[0]} config The Jest environment configuration.
   * @param {ConstructorParameters<typeof TestEnvironment>[1]} context The test suite context.
   */
  constructor(config, context) {
    const virtualConsole = new VirtualConsole();
    virtualConsole.sendTo(context.console, { omitJSDOMErrors: true });
    virtualConsole.on("jsdomError", (error) => {
      if (!isUnsupportedStylesheet(error)) context.console.error(error);
    });

    const { projectConfig } = config;
    super(
      {
        ...config,
        projectConfig: {
          ...projectConfig,
          testEnvironmentOptions: { ...projectConfig.testEnvironmentOptions, virtualConsole },
        },
      },
      context,
    );
  }
}
