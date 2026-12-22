import { posix } from "node:path";
import ts from "typescript";

const componentRuntime = "@mcastiello/figmatic-html-plugin/component";

/**
 * Emits declarations from the same optimized TypeScript consumed by the JavaScript build.
 * @param {ReadonlyMap<string, string>} sources Optimized component sources by absolute path.
 * @param {ReadonlyMap<string, string>} outputNames Component entry filenames by absolute source path.
 * @param {string} runtime Resolved runtime module used by the build.
 * @returns {Map<string, string>} Declaration assets by output filename.
 */
export function emitComponentDeclarations(
  sources: ReadonlyMap<string, string>,
  outputNames: ReadonlyMap<string, string>,
  runtime: string,
): Map<string, string> {
  const options: ts.CompilerOptions = {
    declaration: true,
    emitDeclarationOnly: true,
    noEmitOnError: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ESNext,
    lib: ["lib.dom.d.ts", "lib.dom.iterable.d.ts", "lib.esnext.d.ts"],
    types: [],
    resolveJsonModule: true,
    strict: true,
    paths: /\.[cm]?ts$/.test(runtime) ? { [componentRuntime]: [runtime] } : undefined,
  };
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile.bind(host);
  host.readFile = (file) => sources.get(file.replaceAll("\\", "/")) ?? readFile(file);

  const declarations = new Map<string, string>();
  const program = ts.createProgram([...outputNames.keys()], options, host);
  const result = program.emit(undefined, (_name, text, _bom, _onError, sourceFiles) => {
    const sourcePath = sourceFiles?.[0]?.fileName.replaceAll("\\", "/");
    const fileName = sourcePath && outputNames.get(sourcePath);
    if (!sourcePath || !fileName) return;
    declarations.set(declarationName(fileName), updateImports(text, sourcePath, fileName, outputNames));
  });
  if (result.emitSkipped) {
    throw new Error(
      "Could not emit Figmatic component declarations.\n" +
        ts.formatDiagnosticsWithColorAndContext(result.diagnostics, host),
    );
  }
  return declarations;
}

/**
 * Matches TypeScript's declaration extension to the emitted JavaScript entry.
 * @param {string} fileName JavaScript output filename.
 * @returns {string} Colocated declaration asset name.
 */
function declarationName(fileName: string): string {
  const extension = posix.extname(fileName);
  const declarationExtension = extension === ".mjs" ? ".d.mts" : extension === ".cjs" ? ".d.cts" : ".d.ts";
  return fileName.slice(0, fileName.length - extension.length) + declarationExtension;
}

/**
 * Points declaration imports at the built entry filenames, including custom names or extensions.
 * @param {string} text Declaration written by TypeScript.
 * @param {string} sourcePath Original absolute path of the component.
 * @param {string} fileName JavaScript output filename of this component.
 * @param {ReadonlyMap<string, string>} outputNames Output filenames for all component entries.
 * @returns {string} Declaration with bundled import paths.
 */
function updateImports(
  text: string,
  sourcePath: string,
  fileName: string,
  outputNames: ReadonlyMap<string, string>,
): string {
  const source = ts.createSourceFile(declarationName(fileName), text, ts.ScriptTarget.Latest, true);
  const edits: Array<{ start: number; end: number; value: string }> = [];

  /**
   * Visits import/export specifiers that refer to other generated components.
   * @param {ts.Node} node Declaration AST node.
   * @returns {void}
   */
  function visit(node: ts.Node): void {
    if (ts.isStringLiteral(node) && isModuleSpecifier(node) && /^\.\.?\//.test(node.text)) {
      const componentPath = posix.join(posix.dirname(sourcePath), node.text).replace(/\.[cm]?js$/, ".ts");
      const target = outputNames.get(componentPath);
      if (target) {
        const path = posix.relative(posix.dirname(fileName), target);
        const specifier = /^\.\.?\//.test(path) ? path : "./" + path;
        if (specifier !== node.text)
          edits.push({ start: node.getStart(source), end: node.getEnd(), value: JSON.stringify(specifier) });
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return edits.reduceRight((result, { start, end, value }) => result.slice(0, start) + value + result.slice(end), text);
}

/**
 * Identifies both top-level module references and inline import types.
 * @param {ts.StringLiteral} node Candidate import path.
 * @returns {boolean} Whether the literal references another module.
 */
function isModuleSpecifier(node: ts.StringLiteral): boolean {
  const parent = node.parent;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return parent.moduleSpecifier === node;
  return ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent);
}
