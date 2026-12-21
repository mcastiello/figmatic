import {
  ColorValue,
  TokensCollection,
  VariableType,
  isVariableAlias,
  type VariableAlias,
  type VariableCollection,
  type VariableValue,
  type WithColorValues,
} from "@mcastiello/figmatic";
import type { FigmaToken, TokenTheme, TokenThemeDefinition } from "../types";
import {
  fontStyleTokenReference,
  getToken,
  tokenIdentifier,
  tokenName,
  tokenReference,
  visibilityTokenReference,
} from "./token-names";
import { collectTokenThemes } from "./token-themes";
import { generateStyleTokens } from "./style-tokens";

export { fontStyleTokenReference, tokenReference, visibilityTokenReference } from "./token-names";

type TokenValue = WithColorValues<VariableValue> | undefined;

/**
 * Compares CSS names in code-point order for stable output.
 * @param {string} left First name.
 * @param {string} right Second name.
 * @returns {number} Relative order of the names.
 */
const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/**
 * Creates the marker for a variable collection and one of its modes.
 * @param {string} collection Variable collection ID.
 * @param {string} mode Mode ID.
 * @returns {string} Encoded mode marker.
 */
function modeIdentifier(collection: string, mode: string): string {
  return `${tokenIdentifier(collection)}-${tokenIdentifier(mode)}`;
}

/**
 * Serializes explicit Figma modes for a layer?s mode attribute.
 * @param {Readonly<Record<string, string>> | undefined} modes Mode IDs by collection ID.
 * @returns {string | undefined} Sorted markers, or undefined when no mode is set.
 */
export function tokenModes(modes: Readonly<Record<string, string>> | undefined): string | undefined {
  const selected = Object.entries(modes ?? {})
    .map(([collection, mode]) => modeIdentifier(collection, mode))
    .sort();
  return selected.length ? selected.join(" ") : undefined;
}

/**
 * Matches a layer with a particular explicit mode.
 * @param {string} tokenIdentifier Encoded mode marker.
 * @returns {string} CSS attribute selector.
 */
function modeSelector(tokenIdentifier: string): string {
  return /* language=CSS */ `[data-figma-modes~="${tokenIdentifier}"]`;
}

/**
 * Groups published and subscribed versions of the same collection.
 * @param {readonly VariableCollection[]} collections Variable collections to group.
 * @returns {Map<string, VariableCollection[]>} Collections indexed by their shared Figma key.
 */
function collectionFamilies(collections: readonly VariableCollection[]): Map<string, VariableCollection[]> {
  const families = new Map<string, VariableCollection[]>();
  for (const collection of collections) {
    if (!collection.key) continue;
    const family = families.get(collection.key) ?? [];
    family.push(collection);
    families.set(collection.key, family);
  }
  return families;
}

/**
 * Finds selectors that apply equivalent modes from copied collections.
 * @param {readonly VariableCollection[]} collections Defined Figma variable collections.
 * @returns {Map<string, string[]>} Extra selectors indexed by encoded mode marker.
 */
function replicaModeSelectors(collections: readonly VariableCollection[]): Map<string, string[]> {
  const selectors = new Map<string, string[]>();
  for (const family of collectionFamilies(collections).values()) {
    if (family.length < 2) continue;
    for (const collection of family) {
      const explicit = collection.modes.map(({ modeId }) => modeSelector(modeIdentifier(collection.id, modeId)));
      if (!explicit.length) continue;
      const guard = `:not(:where(${explicit.join(", ")}))`;
      for (const { modeId } of collection.modes) {
        const replicas = family
          .filter(({ id, modes }) => id !== collection.id && modes.some((mode) => mode.modeId === modeId))
          .map(({ id }) => modeSelector(modeIdentifier(id, modeId)) + guard);
        if (replicas.length) selectors.set(modeIdentifier(collection.id, modeId), replicas);
      }
    }
  }
  return selectors;
}

/**
 * Escapes a string value for a CSS custom property.
 * @param {string} value Authored token value.
 * @returns {string} Quoted CSS string.
 */
function cssString(value: string): string {
  const escaped = Array.from(value, (character) => {
    const code = character.codePointAt(0)!;
    if (character === '"' || character === "\\") return `\\${character}`;
    return code < 32 || code === 127 ? `\\${code.toString(16)} ` : character;
  }).join("");
  return `"${escaped}"`;
}

/**
 * Serializes a Figma variable value for CSS.
 * @param {TokenValue} value Resolved token value, including aliases.
 * @returns {string} CSS custom property value.
 */
function formatValue(value: TokenValue): string {
  if (value === undefined || value === null) return "initial";
  if (value instanceof ColorValue) return value.rgba;
  if (isVariableAlias(value)) return tokenReference(value.id) ?? "initial";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "initial";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "string") return cssString(value);

  const color = value.color instanceof ColorValue ? value.color.rgba : tokenReference(value.color.id);
  const opacity = typeof value.opacity === "number" ? formatValue(value.opacity) : tokenReference(value.opacity.id);
  return color && opacity ? `rgb(from ${color} r g b / calc(${opacity} * 1%))` : "initial";
}

/**
 * Derives a CSS font style from a string token.
 * @param {TokenValue} value Font style name or token alias.
 * @returns {string} CSS font-style value.
 */
function formatFontStyle(value: TokenValue): string {
  if (isVariableAlias(value)) return fontStyleTokenReference(value.id) ?? "initial";
  if (typeof value !== "string") return "initial";
  if (/italic/i.test(value)) return "italic";
  return /oblique/i.test(value) ? "oblique" : "normal";
}

/**
 * Derives a CSS display value from a Boolean token.
 * @param {TokenValue} value Boolean token value or alias.
 * @returns {string} CSS display value.
 */
function formatVisibility(value: TokenValue): string {
  if (isVariableAlias(value)) return visibilityTokenReference(value.id) ?? "initial";
  return value === false ? "none" : "initial";
}

/**
 * Adds a CSS token and any derived style properties.
 * @param {string[]} rules Ordered CSS declarations to extend.
 * @param {string} name CSS custom property name.
 * @param {FigmaToken["resolvedType"]} type Figma variable type.
 * @param {TokenValue} value Figma variable value.
 * @returns {void}
 */
function appendTokenRules(rules: string[], name: string, type: FigmaToken["resolvedType"], value: TokenValue): void {
  rules.push(`${name}: ${formatValue(value)};`);
  if (type === VariableType.String) rules.push(`${name}-font-style: ${formatFontStyle(value)};`);
  if (type === VariableType.Boolean) rules.push(`${name}-display: ${formatVisibility(value)};`);
}

/**
 * Formats a group of custom properties under a CSS selector.
 * @param {string} selector CSS selector for the declarations.
 * @param {readonly string[]} rules Custom property declarations in order.
 * @returns {string} Formatted CSS block.
 */
function declarations(selector: string, rules: readonly string[]): string {
  return /* language=CSS */ `${selector} {\n${rules.map((rule) => `  ${rule}`).join("\n")}\n}`;
}

type StyledToken = { token: FigmaToken; name: string; defaultValue: TokenValue };

/**
 * Finds collections represented by variables in the active file.
 * @returns {VariableCollection[]} Collections in first occurrence order.
 */
function tokenCollections(): VariableCollection[] {
  const collections = new Map<string, VariableCollection>();
  for (const { variableCollectionId } of TokensCollection.values()) {
    if (collections.has(variableCollectionId)) continue;
    const collection = TokensCollection.getCollection(variableCollectionId);
    if (collection) collections.set(variableCollectionId, collection);
  }
  return Array.from(collections.values());
}

/**
 * Lists the Figma token themes available to consumers.
 * @param {string | undefined} tokenThemeCollection Optional collection ID or name.
 * @returns {TokenTheme[]} Theme IDs, labels, and CSS classes.
 */
export function getTokenThemes(tokenThemeCollection?: string): TokenTheme[] {
  return collectTokenThemes(tokenCollections(), tokenThemeCollection).map(({ id, label, classes }) => ({
    id,
    label,
    classes,
  }));
}

/**
 * Matches a theme class on the document root or a descendant.
 * @param {TokenTheme} theme FigmaToken theme with its CSS class.
 * @returns {string} CSS selectors for the active theme.
 */
function selectorForTheme({ classes: [name] }: TokenTheme): string {
  return /* language=CSS */ `:root.${name}, :root .${name}`;
}

/**
 * Keeps explicit modes from superseding a selected token theme.
 * @param {readonly TokenThemeDefinition[]} themes FigmaToken theme definitions for the file.
 * @returns {Map<string, string>} CSS guards indexed by variable collection ID.
 */
function themeGuards(themes: readonly TokenThemeDefinition[]): Map<string, string> {
  const overrides = new Map<string, string[]>();
  for (const { id, modes } of themes) {
    for (const collection of modes.keys()) {
      const selectors = overrides.get(collection) ?? [];
      const selector = /* language=CSS */ `[data-figma-theme="${id}"]`;
      selectors.push(selector, `${selector} *`);
      overrides.set(collection, selectors);
    }
  }
  return new Map(
    Array.from(overrides, ([collection, selectors]) => [collection, `:not(:where(${selectors.join(", ")}))`]),
  );
}

/**
 * Reads aliases used directly or inside a color value.
 * @param {TokenValue} value Variable value that may reference other variables.
 * @returns {VariableAlias[]} Referenced Figma aliases.
 */
function variableAliases(value: TokenValue): VariableAlias[] {
  if (isVariableAlias(value)) return [value];
  return value && typeof value === "object" && !(value instanceof ColorValue)
    ? [value.color, value.opacity].filter(isVariableAlias)
    : [];
}

/**
 * Builds theme declarations and rebinds aliases affected by the selected modes.
 * @param {readonly StyledToken[]} tokens Named variables available to the export.
 * @param {ReadonlyMap<string, string>} modes Selected mode ID for each collection.
 * @returns {string[]} Declarations for the affected variables.
 */
function themeRules(tokens: readonly StyledToken[], modes: ReadonlyMap<string, string>): string[] {
  const active = new Set<string>();
  const dependents = new Map<string, string[]>();
  const values = tokens.map(({ token, name, defaultValue }) => {
    const mode = modes.get(token.variableCollectionId);
    const scoped = mode === undefined ? undefined : token.valuesByMode[mode];
    if (scoped !== undefined) active.add(token.id);
    const value = scoped ?? defaultValue;
    for (const alias of variableAliases(value)) {
      const target = getToken(alias.id);
      if (!target) continue;
      const linked = dependents.get(target.id) ?? [];
      linked.push(token.id);
      dependents.set(target.id, linked);
    }
    return { token, name, value };
  });

  // var() aliases resolve where they are declared, so rebind inherited aliases in the changed scope.
  for (const id of active) {
    for (const dependent of dependents.get(id) ?? []) active.add(dependent);
  }

  const rules: string[] = [];
  for (const { token, name, value } of values) {
    if (active.has(token.id)) appendTokenRules(rules, name, token.resolvedType, value);
  }
  return rules;
}

/**
 * Assigns CSS names and default values to the active variables.
 * @returns {StyledToken[]} Variables sorted by CSS custom property name.
 */
function styledTokens(): StyledToken[] {
  return Array.from(TokensCollection.values(), (token) => {
    const collection = TokensCollection.getCollection(token.variableCollectionId);
    const defaultMode = collection?.defaultModeId ?? Object.keys(token.valuesByMode).sort(compare)[0];
    return { token, name: tokenName(token), defaultValue: token.valuesByMode[defaultMode] };
  }).sort((left, right) => compare(left.name, right.name));
}

/**
 * Combines known collection definitions with the collections used by the file.
 * @param {readonly VariableCollection[]} collections Collections used by the export.
 * @returns {Map<string, VariableCollection>} Collection definitions indexed by ID.
 */
function defineCollections(collections: readonly VariableCollection[]): Map<string, VariableCollection> {
  const defined = new Map(TokensCollection.getCollections().map((collection) => [collection.id, collection]));
  for (const collection of collections) defined.set(collection.id, collection);
  return defined;
}

const inherit = Symbol("inherit");
type ModeValue = TokenValue | typeof inherit;
type ModeDeclarations = { declarations: string[]; guard: string };

type ModeIndex = {
  revision: number;
  collections: VariableCollection[];
  defined: Map<string, VariableCollection>;
  families: Map<string, VariableCollection[]>;
  tokensByCollection: Map<string, StyledToken[]>;
  dependents: Map<string, Set<StyledToken>>;
  aliasIds: Map<string, string | undefined>;
  fixedValues: Map<StyledToken, TokenValue>;
  guards: Map<string, ReadonlyMap<string, string>>;
};

let modeIndex: ModeIndex | undefined;

/**
 * Builds the collection, alias, and value indexes needed by instance mode overrides.
 * @returns {ModeIndex} Indexes for the current TokensCollection revision.
 */
function indexModes(): ModeIndex {
  const collections = tokenCollections();
  const defined = defineCollections(collections);
  const families = collectionFamilies([...defined.values()]);
  const tokensByCollection = new Map<string, StyledToken[]>();
  const dependents = new Map<string, Set<StyledToken>>();
  const aliasIds = new Map<string, string | undefined>();
  const fixedValues = new Map<StyledToken, TokenValue>();
  for (const styled of styledTokens()) {
    const { token, defaultValue } = styled;
    const tokens = tokensByCollection.get(token.variableCollectionId) ?? [];
    tokens.push(styled);
    tokensByCollection.set(token.variableCollectionId, tokens);

    const values = Object.values(token.valuesByMode);
    const serialized = JSON.stringify(defaultValue);
    if (variableAliases(defaultValue).length && values.every((value) => JSON.stringify(value) === serialized)) {
      fixedValues.set(styled, defaultValue);
    }
    for (const value of values) {
      for (const alias of variableAliases(value)) {
        if (!aliasIds.has(alias.id)) aliasIds.set(alias.id, getToken(alias.id)?.id);
        const id = aliasIds.get(alias.id);
        if (!id) continue;
        const linked = dependents.get(id) ?? new Set<StyledToken>();
        linked.add(styled);
        dependents.set(id, linked);
      }
    }
  }
  return {
    revision: TokensCollection.revision,
    collections,
    defined,
    families,
    tokensByCollection,
    dependents,
    aliasIds,
    fixedValues,
    guards: new Map<string, ReadonlyMap<string, string>>(),
  };
}

/**
 * Resolves explicit modes and compatible modes from copied collections.
 * @param {Readonly<Record<string, string>> | undefined} modes Mode IDs declared by the layer.
 * @param {ModeIndex} index Collection and replica indexes for the export.
 * @returns {Map<string, string>} Effective mode IDs by collection ID.
 */
function effectiveModes(modes: Readonly<Record<string, string>> | undefined, index: ModeIndex): Map<string, string> {
  const entries = Object.entries(modes ?? {});
  const explicit = new Map(entries);
  const effective = new Map(explicit);
  // Overlapping replica rules follow the same mode order as the global CSS.
  entries.sort(([, left], [, right]) => compare(tokenIdentifier(left), tokenIdentifier(right)));
  for (const [id, mode] of entries) {
    const collection = index.defined.get(id);
    if (!collection?.modes.some(({ modeId }) => modeId === mode)) continue;
    for (const replica of index.families.get(collection.key) ?? []) {
      if (!explicit.has(replica.id) && replica.modes.some(({ modeId }) => modeId === mode)) {
        effective.set(replica.id, mode);
      }
    }
  }
  return effective;
}

/**
 * Reads a variable?s value for the requested mode.
 * @param {StyledToken} styled Named Figma variable.
 * @param {string | undefined} mode Selected mode ID.
 * @returns {TokenValue} Mode value when one is defined.
 */
function valueForMode({ token }: StyledToken, mode?: string): TokenValue {
  return mode === undefined ? undefined : token.valuesByMode[mode];
}

/**
 * Checks whether a token contains raster image data.
 * @param {TokenValue} value Candidate Figma value.
 * @returns {boolean} Whether the value contains an image data URL.
 */
function isImageData(value: TokenValue): boolean {
  return typeof value === "string" && /data:image\//i.test(value);
}

/**
 * Builds CSS that applies a placed instance?s explicit modes to its reused layers.
 * @param {Readonly<Record<string, string>> | undefined} sourceModes Explicit source layer modes.
 * @param {Readonly<Record<string, string>> | undefined} overrideModes Explicit modes on the placed layer.
 * @param {string | undefined} tokenThemeCollection Collection ID or name used for theme guards.
 * @returns {ModeDeclarations[]} Changed declarations grouped by their matching CSS guard.
 */
export function instanceModeRules(
  sourceModes: Readonly<Record<string, string>> | undefined,
  overrideModes: Readonly<Record<string, string>> | undefined,
  tokenThemeCollection?: string,
): ModeDeclarations[] {
  if (tokenModes(sourceModes) === tokenModes(overrideModes)) return [];

  if (modeIndex?.revision !== TokensCollection.revision) modeIndex = indexModes();
  const index = modeIndex;
  const source = effectiveModes(sourceModes, index);
  const override = effectiveModes(overrideModes, index);
  const altered = new Map<StyledToken, ModeValue>();
  for (const collection of new Set([...source.keys(), ...override.keys()])) {
    const previous = source.get(collection);
    const selected = override.get(collection);
    if (previous === selected) continue;
    for (const styled of index.tokensByCollection.get(collection) ?? []) {
      const before = valueForMode(styled, previous);
      const after = valueForMode(styled, selected);
      if (after !== undefined && !isImageData(after)) altered.set(styled, after);
      else if (before !== undefined) altered.set(styled, inherit);
    }
  }
  if (!altered.size) return [];

  // Rebind aliases only when the explicit mode or a mode-independent value is known.
  // An unspecified collection may have another active mode inherited from an ancestor.
  for (const { token } of altered.keys()) {
    for (const dependent of index.dependents.get(token.id) ?? []) {
      if (altered.has(dependent)) continue;
      const selected = valueForMode(dependent, override.get(dependent.token.variableCollectionId));
      const value = selected === undefined ? index.fixedValues.get(dependent) : selected;
      if (variableAliases(value).some(({ id }) => index.aliasIds.get(id) === token.id)) altered.set(dependent, value);
    }
  }

  const themeKey = tokenThemeCollection?.trim() ?? "";
  let guards = index.guards.get(themeKey);
  if (!guards) {
    guards = themeGuards(collectTokenThemes(index.collections, themeKey));
    index.guards.set(themeKey, guards);
  }
  const groups = new Map<string, string[]>();
  for (const [{ token, name }, value] of [...altered].sort(([left], [right]) => compare(left.name, right.name))) {
    const guard = guards.get(token.variableCollectionId) ?? "";
    const rules = groups.get(guard) ?? [];
    if (value === inherit) {
      rules.push(`${name}: inherit;`);
      if (token.resolvedType === VariableType.String) rules.push(`${name}-font-style: inherit;`);
      if (token.resolvedType === VariableType.Boolean) rules.push(`${name}-display: inherit;`);
    } else {
      appendTokenRules(rules, name, token.resolvedType, value);
    }
    groups.set(guard, rules);
  }
  return Array.from(groups, ([guard, declarations]) => ({ declarations, guard }));
}

/**
 * Generates the stylesheet for variable tokens, themes, explicit modes, and saved styles.
 * @param {Map<string, ReadonlyMap<string, string>> | undefined} styleTokens Output index for references to saved style tokens.
 * @param {string | undefined} tokenThemeCollection Optional collection ID or name.
 * @returns {string} CSS custom property stylesheet.
 */
export function generateTokens(
  styleTokens?: Map<string, ReadonlyMap<string, string>>,
  tokenThemeCollection?: string,
): string {
  const tokens = styledTokens();
  const collections = tokenCollections();
  const themes = collectTokenThemes(collections, tokenThemeCollection);
  // A published collection can appear in the file with a second, subscribed ID and the same key.
  const replicas = replicaModeSelectors([...defineCollections(collections).values()]);
  const occupied = new Set(
    tokens.flatMap(({ token, name }) => {
      if (token.resolvedType === VariableType.String) return [name, `${name}-font-style`];
      if (token.resolvedType === VariableType.Boolean) return [name, `${name}-display`];
      return [name];
    }),
  );
  const styles = generateStyleTokens(occupied, styleTokens);
  if (!tokens.length) return styles;

  const guards = themeGuards(themes);

  const defaults: string[] = [];
  const modes = new Map<string, { collection: string; rules: string[] }>();
  for (const { token, name, defaultValue } of tokens) {
    appendTokenRules(defaults, name, token.resolvedType, defaultValue);
    for (const [mode, value] of Object.entries(token.valuesByMode)) {
      const key = modeIdentifier(token.variableCollectionId, mode);
      const block = modes.get(key) ?? { collection: token.variableCollectionId, rules: [] };
      appendTokenRules(block.rules, name, token.resolvedType, value);
      modes.set(key, block);
    }
  }

  const named = themes.flatMap((theme) => {
    const rules = themeRules(tokens, theme.modes);
    return rules.length ? [declarations(selectorForTheme(theme), rules)] : [];
  });
  const explicit = Array.from(modes.entries())
    .sort(([left], [right]) => compare(left, right))
    .map(([mode, { collection, rules }]) => {
      const guard = guards.get(collection) ?? "";
      const selectors = [modeSelector(mode), ...(replicas.get(mode) ?? [])];
      return declarations(selectors.map((selector) => selector + guard).join(", "), rules);
    });
  const blocks = [declarations(":root", defaults), ...named, ...explicit];
  if (styles) blocks.push(styles.trimEnd());
  return blocks.join("\n\n") + "\n";
}
