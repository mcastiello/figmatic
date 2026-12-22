import type { getFigmaPluginGlobals as getGlobals } from "./dist/plugin.js" with { "resolution-mode": "import" };

export type * from "./dist/plugin.js" with { "resolution-mode": "import" };

export declare const getFigmaPluginGlobals: typeof getGlobals;
