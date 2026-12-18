import {
  ColorValue,
  TokensCollection,
  VariableType,
  isVariableAlias,
  type VariableValue,
  type WithColorValues,
} from "@mcastiello/figmatic";

type Token = NonNullable<ReturnType<typeof TokensCollection.get>>;
type TokenValue = WithColorValues<VariableValue> | undefined;

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

function identifier(value: string): string {
  return value.replace(/[^a-zA-Z\d]/gu, (character) => `_${character.codePointAt(0)!.toString(16)}_`);
}

function tokenName(token: Token): string {
  const name =
    token.name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[a-z\d]+/g)
      ?.join("-") ?? "token";
  return `--figma-${name}-${identifier(token.id)}`;
}

function getToken(id: string | undefined): Token | undefined {
  return id ? (TokensCollection.get(id) ?? TokensCollection.getByKey(id)) : undefined;
}

function reference(name: string, fallback?: string): string {
  return `var(${name}${fallback === undefined ? "" : `, ${fallback}`})`;
}

export function tokenReference(id: string | undefined, fallback?: string): string | undefined {
  const token = getToken(id);
  return token && reference(tokenName(token), fallback);
}

export function fontStyleTokenReference(id: string | undefined, fallback?: string): string | undefined {
  const token = getToken(id);
  return token?.resolvedType === VariableType.String
    ? reference(`${tokenName(token)}-font-style`, fallback)
    : undefined;
}

export function visibilityTokenReference(id: string | undefined, fallback?: string): string | undefined {
  const token = getToken(id);
  return token?.resolvedType === VariableType.Boolean ? reference(`${tokenName(token)}-display`, fallback) : undefined;
}

function modeIdentifier(collection: string, mode: string): string {
  return `${identifier(collection)}-${identifier(mode)}`;
}

export function tokenModes(modes: Readonly<Record<string, string>> | undefined): string | undefined {
  const selected = Object.entries(modes ?? {})
    .map(([collection, mode]) => modeIdentifier(collection, mode))
    .sort();
  return selected.length ? selected.join(" ") : undefined;
}

function cssString(value: string): string {
  const escaped = Array.from(value, (character) => {
    const code = character.codePointAt(0)!;
    if (character === '"' || character === "\\") return `\\${character}`;
    return code < 32 || code === 127 ? `\\${code.toString(16)} ` : character;
  }).join("");
  return `"${escaped}"`;
}

function formatValue(value: TokenValue): string {
  if (value === undefined || value === null) return "initial";
  if (value instanceof ColorValue) return value.toString();
  if (isVariableAlias(value)) return tokenReference(value.id) ?? "initial";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "initial";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "string") return cssString(value);

  const color = value.color instanceof ColorValue ? value.color.toString() : tokenReference(value.color.id);
  const opacity = typeof value.opacity === "number" ? formatValue(value.opacity) : tokenReference(value.opacity.id);
  return color && opacity ? `rgb(from ${color} r g b / calc(${opacity} * 1%))` : "initial";
}

function formatFontStyle(value: TokenValue): string {
  if (isVariableAlias(value)) return fontStyleTokenReference(value.id) ?? "initial";
  if (typeof value !== "string") return "initial";
  if (/italic/i.test(value)) return "italic";
  return /oblique/i.test(value) ? "oblique" : "normal";
}

function formatVisibility(value: TokenValue): string {
  if (isVariableAlias(value)) return visibilityTokenReference(value.id) ?? "initial";
  return value === false ? "none" : "initial";
}

function appendTokenRules(rules: string[], name: string, type: Token["resolvedType"], value: TokenValue): void {
  rules.push(`${name}: ${formatValue(value)};`);
  if (type === VariableType.String) rules.push(`${name}-font-style: ${formatFontStyle(value)};`);
  if (type === VariableType.Boolean) rules.push(`${name}-display: ${formatVisibility(value)};`);
}

function declarations(selector: string, rules: readonly string[]): string {
  return `${selector} {\n${rules.map((rule) => `  ${rule}`).join("\n")}\n}`;
}

export function generateTokens(): string {
  const tokens = Array.from(TokensCollection.values(), (token) => ({ token, name: tokenName(token) })).sort(
    (left, right) => compare(left.name, right.name),
  );
  if (!tokens.length) return "";

  const defaults: string[] = [];
  const modes = new Map<string, string[]>();
  for (const { token, name } of tokens) {
    const values = Object.entries(token.valuesByMode).sort(([left], [right]) => compare(left, right));
    const collection = TokensCollection.getCollection(token.variableCollectionId);
    const defaultMode = collection?.defaultModeId ?? values[0]?.[0];
    const defaultValue = values.find(([mode]) => mode === defaultMode)?.[1];
    appendTokenRules(defaults, name, token.resolvedType, defaultValue);

    for (const [mode, value] of values) {
      const key = modeIdentifier(token.variableCollectionId, mode);
      const rules = modes.get(key) ?? [];
      appendTokenRules(rules, name, token.resolvedType, value);
      modes.set(key, rules);
    }
  }

  const modeRules = Array.from(modes.entries())
    .sort(([left], [right]) => compare(left, right))
    .map(([mode, rules]) => declarations(`[data-figma-modes~="${mode}"]`, rules));
  return [declarations(":root", defaults), ...modeRules].join("\n\n") + "\n";
}
