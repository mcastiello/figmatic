import ts from "typescript";
import type { ComponentAliases, FigmaticBuildIdentifiers } from "../types/rolldown";
import { variantClassAliases, variantClassLists, type VariantOption } from "../utils/variant-selection";
import { collectCssProperties, expandTokenDependencies } from "./css";
import { collectAttributes } from "./source";

/**
 * Reads the authored enum values and CSS hooks from one generated component module.
 * @param {string} source Generated component TypeScript.
 * @returns {{enumValues: Set<string>, variantClasses: Record<string, string>}} Identifier information owned by this component.
 */
export function readComponentIdentifiers(source: string): {
  enumValues: Set<string>;
  variantClasses: Record<string, string>;
} {
  const { statements } = ts.createSourceFile("component.ts", source, ts.ScriptTarget.Latest);
  const members = new Map<string, string>();
  let options: ts.Expression | undefined;

  for (const statement of statements) {
    if (ts.isEnumDeclaration(statement)) {
      for (const member of statement.members) {
        if (ts.isIdentifier(member.name) && member.initializer && ts.isStringLiteral(member.initializer)) {
          members.set(statement.name.text + "." + member.name.text, member.initializer.text);
        }
      }
    } else if (ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations.find(
        ({ name }) => ts.isIdentifier(name) && name.text === "variantOptions",
      );
      if (declaration) options = declaration.initializer;
    }
  }

  return {
    enumValues: new Set(members.values()),
    variantClasses: readVariantClasses(options, members),
  };
}

/**
 * Matches variant class names to the compact selectors generated in the same row order.
 * @param {ts.Expression | undefined} options Generated variant options array expression.
 * @param {ReadonlyMap<string, string>} members Authored values indexed by enum member reference.
 * @returns {Record<string, string>} Readable CSS class names and their compact selectors.
 */
function readVariantClasses(
  options: ts.Expression | undefined,
  members: ReadonlyMap<string, string>,
): Record<string, string> {
  const array = options && ts.isAsExpression(options) ? options.expression : options;
  if (!array || !ts.isArrayLiteralExpression(array)) return {};
  const rows = array.elements.map((row) => readVariantOption(row, members));
  const readable = variantClassLists(rows);
  const compact = variantClassAliases(rows);
  return Object.fromEntries(
    readable.flatMap((row, index) => row?.map((name, column) => [name, compact[index]![column]]) ?? []),
  );
}

/**
 * Resolves the enum member references in a generated variant row.
 * @param {ts.Expression} source Variant row or an empty row marker.
 * @param {ReadonlyMap<string, string>} members Authored values indexed by enum member reference.
 * @returns {VariantOption | undefined} Resolved authored selections for the row.
 */
function readVariantOption(source: ts.Expression, members: ReadonlyMap<string, string>): VariantOption | undefined {
  if (!ts.isObjectLiteralExpression(source)) return;
  return Object.fromEntries(
    source.properties.flatMap((field) => {
      if (
        !ts.isPropertyAssignment(field) ||
        !ts.isComputedPropertyName(field.name) ||
        !ts.isArrayLiteralExpression(field.initializer)
      )
        return [];
      const type = enumValue(field.name.expression, members);
      if (type === undefined) return [];
      const values = field.initializer.elements
        .map((value) => enumValue(value, members))
        .filter((value) => value !== undefined);
      return [[type, values]];
    }),
  );
}

/**
 * Resolves an enum member used by a generated variant.
 * @param {ts.Expression} expression Computed member reference.
 * @param {ReadonlyMap<string, string>} members Authored values indexed by enum member reference.
 * @returns {string | undefined} Authored enum value.
 */
function enumValue(expression: ts.Expression, members: ReadonlyMap<string, string>): string | undefined {
  if (!ts.isPropertyAccessExpression(expression) || !ts.isIdentifier(expression.expression)) return;
  return members.get(expression.expression.text + "." + expression.name.text);
}

/**
 * Reverses the globally allocated attribute and CSS aliases when inspecting built component source.
 * @param {ComponentAliases} aliases Identifiers allocated across the build.
 * @returns {ComponentAliases} Emitted names indexed by their compact form, plus the forward enum aliases.
 */
export function reverseComponentAliases(aliases: ComponentAliases): ComponentAliases {
  return {
    attributes: new Map(Array.from(aliases.attributes, ([name, alias]) => [alias, name])),
    customProperties: new Map(Array.from(aliases.customProperties, ([name, alias]) => [alias, name])),
    enumValues: aliases.enumValues,
  };
}

/**
 * Collects the names a consumer can use to customize this component directly.
 * @param {string} source Optimized component source.
 * @param {ReturnType<typeof readComponentIdentifiers>} authored Authored enum values and variant selectors.
 * @param {ComponentAliases} aliases Reversed attribute and CSS aliases and forward enum aliases.
 * @param {ReadonlyMap<string, ReadonlySet<string>>} dependencies Dependencies from all modes in the built token stylesheet.
 * @returns {FigmaticBuildIdentifiers} Optional identifier data for this component.
 */
export function componentIdentifiers(
  source: string,
  authored: ReturnType<typeof readComponentIdentifiers>,
  aliases: ComponentAliases,
  dependencies: ReadonlyMap<string, ReadonlySet<string>>,
): FigmaticBuildIdentifiers {
  const properties = collectCssProperties(source);
  return {
    attributes: originalNames(collectAttributes([source]), aliases.attributes),
    customProperties: originalNames(expandTokenDependencies(properties, dependencies), aliases.customProperties),
    enumValues: Object.fromEntries(
      Array.from(authored.enumValues, (name) => [name, aliases.enumValues.get(name) ?? name]),
    ),
    variantClasses: authored.variantClasses,
  };
}

/**
 * Declares the readonly keys and literal values of a component's JSON identifier map.
 * @param {FigmaticBuildIdentifiers} identifiers Fields written to the JSON asset.
 * @returns {string} TypeScript declaration for the JSON module's default export.
 */
export function declareComponentIdentifiers(identifiers: FigmaticBuildIdentifiers): string {
  const fields = Object.entries(identifiers).map(
    ([name, values]) => `  readonly ${name}: Readonly<${JSON.stringify(values)}>;`,
  );
  return ["declare const identifiers: {", ...fields, "};", "export default identifiers;", ""].join("\n");
}

/**
 * Filters aliases to names referenced by this component.
 * @param {Iterable<string>} names Compact names in use.
 * @param {ReadonlyMap<string, string>} aliases Original names indexed by compact name.
 * @returns {Record<string, string>} Original names and their compact replacements.
 */
function originalNames(names: Iterable<string>, aliases: ReadonlyMap<string, string>): Record<string, string> {
  return Object.fromEntries(
    Array.from(names).flatMap((name) => {
      const original = aliases.get(name);
      return original === undefined ? [] : [[original, name]];
    }),
  );
}
