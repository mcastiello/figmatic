import { TokensCollection, VariableType } from "@mcastiello/figmatic";
import type { FigmaToken } from "../types";

const derivedSuffixes = new Map<FigmaToken["resolvedType"], string>([
  [VariableType.String, "-font-style"],
  [VariableType.Boolean, "-display"],
]);

/**
 * Encodes a Figma ID for use in a CSS name or marker.
 * @param {string} value Figma ID or name.
 * @returns {string} Token identifier with nonalphanumeric characters encoded.
 */
export function tokenIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z\d]/gu, (character) => `_${character.codePointAt(0)!.toString(16)}_`);
}

/**
 * Converts a token or collection label into a CSS name segment.
 * @param {string} value Figma label.
 * @returns {string | undefined} Lowercase segment, or undefined when the label has no recognized characters.
 */
function slug(value: string): string | undefined {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[a-z\d]+/g)
    ?.join("-");
}

/**
 * Builds the preferred custom property name for a Figma token.
 * @param {FigmaToken} token FigmaToken with its Figma collection ID.
 * @returns {string} Name based on the collection and token labels when available.
 */
function preferredName(token: FigmaToken): string {
  const name = slug(token.name) ?? "token";
  const collection = TokensCollection.getCollection(token.variableCollectionId);
  const scope = collection?.name && slug(collection.name);
  return scope ? `--figma-${scope}-${name}` : `--figma-${name}-${tokenIdentifier(token.id)}`;
}

/**
 * Resolves collisions between token names and their derived CSS properties.
 * @returns {Map<string, string>} Unique custom property names indexed by token ID.
 */
function collectNames(): Map<string, string> {
  const names = new Map<string, string>();
  const owners = new Map<string, string>();
  const collisions = new Set<string>();

  for (const token of TokensCollection.values()) {
    const { id, resolvedType } = token;
    const name = preferredName(token);
    const suffix = derivedSuffixes.get(resolvedType);
    names.set(id, name);

    for (const property of suffix ? [name, name + suffix] : [name]) {
      const owner = owners.get(property);
      if (owner === undefined) {
        owners.set(property, id);
      } else {
        collisions.add(owner);
        collisions.add(id);
      }
    }
  }

  // The double hyphen separates qualified names from the single hyphens in slugs.
  for (const id of collisions) names.set(id, `${names.get(id)}--${tokenIdentifier(id)}`);
  return names;
}

let revision = -1;
let names = new Map<string, string>();

/**
 * Returns the custom property name for a token in the current collection revision.
 * @param {FigmaToken} token Figma variable represented in CSS.
 * @returns {string} Allocated custom property name.
 */
export function tokenName(token: FigmaToken): string {
  if (revision !== TokensCollection.revision) {
    names = collectNames();
    revision = TokensCollection.revision;
  }
  return names.get(token.id) ?? preferredName(token);
}

/**
 * Finds a Figma variable by its ID or published key.
 * @param {string | undefined} id Variable ID or key.
 * @returns {FigmaToken | undefined} Matching variable when it is loaded.
 */
export function getToken(id: string | undefined): FigmaToken | undefined {
  return id ? (TokensCollection.get(id) ?? TokensCollection.getByKey(id)) : undefined;
}

/**
 * Builds a CSS variable reference with an optional fallback.
 * @param {string} name CSS custom property name.
 * @param {string | undefined} fallback Fallback CSS value.
 * @returns {string} CSS variable reference.
 */
export function reference(name: string, fallback?: string): string {
  return `var(${name}${fallback === undefined ? "" : `, ${fallback}`})`;
}

/**
 * References the custom property for a Figma variable.
 * @param {string | undefined} id Variable ID or key.
 * @param {string | undefined} fallback Fallback CSS value.
 * @returns {string | undefined} CSS reference when the variable is loaded.
 */
export function tokenReference(id: string | undefined, fallback?: string): string | undefined {
  const token = getToken(id);
  return token && reference(tokenName(token), fallback);
}

/**
 * References the CSS font-style property derived from a string variable.
 * @param {string | undefined} id Figma string variable ID or key.
 * @param {string | undefined} fallback Fallback font-style value.
 * @returns {string | undefined} Derived custom property reference for a loaded string variable.
 */
export function fontStyleTokenReference(id: string | undefined, fallback?: string): string | undefined {
  const token = getToken(id);
  return token?.resolvedType === VariableType.String
    ? reference(`${tokenName(token)}-font-style`, fallback)
    : undefined;
}

/**
 * References the CSS display property derived from a Boolean variable.
 * @param {string | undefined} id Figma Boolean variable ID or key.
 * @param {string | undefined} fallback Fallback display value.
 * @returns {string | undefined} Derived custom property reference for a loaded Boolean variable.
 */
export function visibilityTokenReference(id: string | undefined, fallback?: string): string | undefined {
  const token = getToken(id);
  return token?.resolvedType === VariableType.Boolean ? reference(`${tokenName(token)}-display`, fallback) : undefined;
}
