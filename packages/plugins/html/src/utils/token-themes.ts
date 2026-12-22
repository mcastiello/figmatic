import type { VariableCollection } from "@mcastiello/figmatic";
import type { TokenThemeDefinition } from "../types";
import { kebabCase } from "./export-names";

/**
 * Compares names or IDs for deterministic theme ordering.
 * @param {string} left First name or ID.
 * @param {string} right Second name or ID.
 * @returns {number} Relative lexical order.
 */
const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/**
 * Normalizes a Figma mode name for matching across collections.
 * @param {string} name Authored Figma mode name.
 * @returns {string} Case-insensitive key with normalized spacing.
 */
function modeKey(name: string): string {
  return name.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
}

/**
 * Builds named token themes and matches their modes to variable collections.
 * @param {readonly VariableCollection[]} collections Variable collections available for the export.
 * @param {string | undefined} tokenThemeCollection Optional ID or name of the collection that defines theme names.
 * @returns {TokenThemeDefinition[]} Theme metadata and the selected mode IDs for each collection.
 * @throws {Error} The requested collection cannot be found.
 */
export function collectTokenThemes(
  collections: readonly VariableCollection[],
  tokenThemeCollection?: string,
): TokenThemeDefinition[] {
  const ordered = [...collections].sort((left, right) => compare(left.id, right.id));
  const requested = tokenThemeCollection?.trim();
  const exact = requested && ordered.find(({ id }) => id === requested);
  const preferred = exact
    ? [exact]
    : ordered.filter(({ name }) => modeKey(name) === modeKey(requested || "Component tokens"));
  if (requested && !preferred.length) {
    throw new Error(`The Figma variable collection "${requested}" was not found.`);
  }

  const sources = preferred.length ? preferred : ordered.filter(({ modes }) => (modes?.length ?? 0) > 1);
  const themes = new Map<string, { base: string; modes: Map<string, string> }>();
  for (const collection of sources) {
    for (const { name } of collection.modes ?? []) {
      const key = modeKey(name);
      if (key && !themes.has(key)) {
        themes.set(key, { base: kebabCase(name) || "mode", modes: new Map() });
      }
    }
  }

  for (const collection of ordered) {
    const modes = collection.modes ?? [];
    if (modes.length < 2 && !preferred.includes(collection)) continue;
    const orderedModes = [...modes].sort(
      (left, right) =>
        Number(right.modeId === collection.defaultModeId) - Number(left.modeId === collection.defaultModeId) ||
        compare(left.modeId, right.modeId) ||
        compare(left.name, right.name),
    );
    for (const { name, modeId } of orderedModes) {
      const theme = themes.get(modeKey(name));
      if (theme && !theme.modes.has(collection.id)) theme.modes.set(collection.id, modeId);
    }
  }

  const named = [...themes];
  if (!preferred.length) named.sort(([left], [right]) => compare(left, right));
  const baseIds = new Set([...themes.values()].map(({ base }) => base));
  const used = new Set<string>();
  return named.map(([, { base, modes }]) => {
    let id = base;
    for (let suffix = 2; used.has(id) || (id !== base && baseIds.has(id)); suffix++) id = `${base}-${suffix}`;
    used.add(id);
    return { id, label: id, classes: [`theme-${id}`], modes };
  });
}
