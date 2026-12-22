import type { TokensCollection } from "@mcastiello/figmatic";

export type CssRules = Record<string, string>;

export type FigmaToken = NonNullable<ReturnType<typeof TokensCollection.get>>;

export type StyleTheme = { id: string; label: string; classes: string[] };

export type StyleTokenReferences = ReadonlyMap<string, ReadonlyMap<string, string>>;

export type TokenTheme = {
  id: string;
  label: string;
  classes: readonly string[];
};

export type TokenThemeDefinition = TokenTheme & {
  modes: ReadonlyMap<string, string>;
};
