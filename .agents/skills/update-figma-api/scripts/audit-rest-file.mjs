import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const core = new URL("../../../../packages/figmatic/", import.meta.url);
const apiOrigin = "https://api.figma.com";

class AuditInputError extends Error {}

async function readInputs() {
  if (process.argv.length > 3) {
    throw new AuditInputError("Pass one external JSON config file or use the FIGMATIC environment variables.");
  }

  let config;
  if (process.argv[2]) {
    try {
      config = JSON.parse((await readFile(process.argv[2], "utf8")).replace(/^\uFEFF/, ""));
    } catch {
      throw new AuditInputError("Could not read the external JSON config file.");
    }
  } else {
    config = {
      "figma-file": process.env.FIGMATIC_FILE,
      "figma-token": process.env.FIGMATIC_TOKEN,
      "figma-pages": process.env.FIGMATIC_PAGES,
    };
  }

  const file = config?.["figma-file"];
  const token = config?.["figma-token"];
  const pages = config?.["figma-pages"];
  if (typeof file !== "string" || !/^[A-Za-z0-9_-]+$/.test(file.trim())) {
    throw new AuditInputError("Provide a Figma file key in figma-file or FIGMATIC_FILE.");
  }
  if (typeof token !== "string" || !token.trim()) {
    throw new AuditInputError("Provide a Figma token in figma-token or FIGMATIC_TOKEN.");
  }
  if (typeof pages !== "string" || !pages.split(",").some((page) => page.trim())) {
    throw new AuditInputError("Provide comma-separated page names in figma-pages or FIGMATIC_PAGES.");
  }

  return {
    file: file.trim(),
    token: token.trim(),
    pages: pages
      .split(",")
      .map((page) => page.trim())
      .filter(Boolean),
  };
}

async function loadFile(figmatic, { file, token, pages }) {
  const fetch = globalThis.fetch;
  const filePath = `/v1/files/${file}`;
  const endpoints = new Map([
    [filePath, "file"],
    [`${filePath}/variables/local`, "localVariables"],
    [`${filePath}/variables/published`, "publishedVariables"],
  ]);
  const responses = {};
  let document;

  globalThis.fetch = async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = options?.method ?? (input instanceof Request ? input.method : "GET");
    const endpoint = endpoints.get(url.pathname);
    if (url.origin !== apiOrigin || url.username || url.password || !endpoint || method !== "GET") {
      throw new AuditInputError("Blocked an unexpected request during the Figma audit.");
    }

    let response;
    try {
      response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(60_000) });
    } catch {
      responses[endpoint] = { networkError: true };
      throw new AuditInputError("The Figma request failed before an HTTP response was received.");
    }
    const result = (responses[endpoint] = { httpStatus: response.status });
    const parse = response.json.bind(response);
    response.json = async () => {
      let payload;
      try {
        payload = await parse();
      } catch {
        result.invalidJson = true;
        throw new AuditInputError("The Figma response could not be decoded as JSON.");
      }
      if (endpoint === "file" && response.ok) document = payload?.document;
      return payload;
    };
    return response;
  };

  try {
    await figmatic.load(file, token, pages);
  } finally {
    globalThis.fetch = fetch;
  }
  return { document, responses };
}

function createTypeAudit() {
  const program = ts.createProgram([fileURLToPath(new URL("src/types/map.ts", core))], {
    strict: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Node10,
  });
  const checker = program.getTypeChecker();
  const map = program
    .getSourceFile(fileURLToPath(new URL("src/types/map.ts", core)))
    ?.statements.find((statement) => ts.isTypeAliasDeclaration(statement) && statement.name.text === "NodesMap");
  if (!map) throw new AuditInputError("Could not find the Figmatic NodesMap declaration.");

  const properties = new Map();
  const indexTypes = new Map();
  const counts = { checkedTypeValues: 0, truncatedTypeChecks: 0 };

  function getProperties(type) {
    if (!properties.has(type)) {
      properties.set(
        type,
        new Map(
          checker.getPropertiesOfType(type).map((field) => [field.name, checker.getTypeOfSymbolAtLocation(field, map)]),
        ),
      );
    }
    return properties.get(type);
  }

  function getIndexes(type) {
    if (!indexTypes.has(type)) {
      indexTypes.set(type, {
        string: checker.getIndexTypeOfType(type, ts.IndexKind.String),
        number: checker.getIndexTypeOfType(type, ts.IndexKind.Number),
      });
    }
    return indexTypes.get(type);
  }

  const fieldsByNode = new Map(
    checker.getPropertiesOfType(checker.getTypeAtLocation(map)).map((entry) => {
      const wrapper = checker.getTypeOfSymbolAtLocation(entry, map);
      const definition = wrapper.getProperty("definition");
      return [entry.name, definition ? getProperties(checker.getTypeOfSymbolAtLocation(definition, map)) : new Map()];
    }),
  );

  const unconstrained = (type) => !!(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown));

  function matches(value, type) {
    if (unconstrained(type)) return true;
    if (type.isUnion()) return type.types.some((variant) => matches(value, variant));
    if (type.isIntersection()) return type.types.every((part) => matches(value, part));
    if (type.isLiteral()) return type.value === value;
    if (value === null) return !!(type.flags & ts.TypeFlags.Null);
    if (typeof value === "object" && type.flags & ts.TypeFlags.NonPrimitive) return true;
    if (Array.isArray(value)) {
      if (checker.isArrayType(type)) return true;
      if (!checker.isTupleType(type)) return false;
      const { minLength, fixedLength, hasRestElement } = type.target;
      return value.length >= minLength && (hasRestElement || value.length <= fixedLength);
    }
    if (typeof value === "string") return !!(type.flags & ts.TypeFlags.StringLike);
    if (typeof value === "number") return !!(type.flags & ts.TypeFlags.NumberLike);
    if (typeof value === "boolean") {
      return (
        !!(type.flags & ts.TypeFlags.BooleanLike) &&
        (!(type.flags & ts.TypeFlags.BooleanLiteral) || type.intrinsicName === String(value))
      );
    }
    return !checker.isArrayType(type) && !checker.isTupleType(type) && !!(type.flags & ts.TypeFlags.Object);
  }

  function inspect(value, candidates, path, issues, publicField, depth = 0) {
    if (depth > 20 || counts.checkedTypeValues >= 6_000_000) {
      counts.truncatedTypeChecks++;
      return;
    }
    counts.checkedTypeValues++;
    let matching = candidates
      .flatMap((type) => (type.isUnion() ? type.types : [type]))
      .filter((type) => matches(value, type));
    if (!matching.length) {
      const observedShape = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
      issues.incompatibleTypes.add(`${path} (${observedShape})`);
      return;
    }
    if (value === null || typeof value !== "object" || matching.some(unconstrained)) return;

    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        const elementTypes = matching
          .map(
            (type) => (checker.isTupleType(type) && getProperties(type).get(String(index))) || getIndexes(type).number,
          )
          .filter(Boolean);
        if (elementTypes.length) inspect(value[index], elementTypes, `${path}[]`, issues, publicField, depth + 1);
      }
      return;
    }

    if (matching.length > 1 && typeof value.type === "string") {
      const variants = matching.filter((type) => {
        const discriminator = getProperties(type).get("type");
        return !discriminator || matches(value.type, discriminator);
      });
      if (variants.length) matching = variants;
    }

    for (const [field, entry] of Object.entries(value)) {
      const named = matching.map((type) => getProperties(type).get(field)).filter(Boolean);
      const dynamic = matching
        .map((type) => {
          const indexes = getIndexes(type);
          return indexes.string ?? (/^\d+$/.test(field) ? indexes.number : undefined);
        })
        .filter(Boolean);
      const key = (named.length || !dynamic.length) && publicField(field) ? field : "*";
      const fieldPath = `${path}.${key}`;
      if (named.length || dynamic.length) {
        inspect(entry, [...named, ...dynamic], fieldPath, issues, publicField, depth + 1);
      } else {
        issues.undeclaredNestedFields.add(fieldPath);
      }
    }
  }

  return { fieldsByNode, counts, inspect };
}

function inspectNodes(document, pages, nodes, typeAudit, privateValues, ColorValue) {
  const requestedPages = new Set(pages.map((page) => page.toLowerCase()));
  const selectedPages = document.children.filter(
    (page) => page.type === "CANVAS" && typeof page.name === "string" && requestedPages.has(page.name.toLowerCase()),
  );
  const matchedPageNames = new Set(selectedPages.map((page) => page.name.toLowerCase()));
  const report = {
    requestedPages: requestedPages.size,
    matchedPages: selectedPages.length,
    unmatchedPages: requestedPages.size - matchedPageNames.size,
    rawNodes: 0,
    mappedNodes: 0,
    missingWrappers: 0,
    identityMismatches: 0,
    hierarchyMismatches: 0,
    instanceChildLinksViaOverrides: 0,
    nodesWithChangedFields: 0,
    unreportedSchemaNames: 0,
  };
  const byType = new Map();
  const structuralKeys = new Set(["id", "type", "children"]);
  const privateNames = new Set(privateValues.map((value) => value.toLowerCase()));
  const schemaName = (name, pattern) =>
    typeof name === "string" && pattern.test(name) && !privateNames.has(name.toLowerCase());
  const publicField = (field) => schemaName(field, /^[A-Za-z_][A-Za-z_0-9]{0,63}$/);

  function rawColorValues(value) {
    if (value instanceof ColorValue) return value.toJSON();
    if (Array.isArray(value)) return value.map(rawColorValues);
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, rawColorValues(item)]));
    }
    return value;
  }

  function visit(raw, parent, children) {
    const name = schemaName(raw.type, /^[A-Z][A-Z0-9_]{0,63}$/) ? raw.type : "<unreported>";
    if (name === "<unreported>") report.unreportedSchemaNames++;
    const type = byType.get(name) ?? {
      nodes: 0,
      missingWrappers: 0,
      fields: new Set(),
      undeclaredFields: new Set(),
      undeclaredNestedFields: new Set(),
      incompatibleTypes: new Set(),
      changedFields: new Set(),
    };
    const fields = typeAudit.fieldsByNode.get(raw.type);
    byType.set(name, type);
    type.nodes++;
    report.rawNodes++;

    const wrapper = nodes.get(raw.id);
    if (!wrapper) {
      report.missingWrappers++;
      type.missingWrappers++;
    } else {
      report.mappedNodes++;
      if (wrapper.id !== raw.id || (wrapper.originalType ?? wrapper.type) !== raw.type) report.identityMismatches++;
      const expected = children.map((child) => child.id);
      let actual = wrapper.children.map((child) => child.id);
      if (raw.type === "INSTANCE" && !actual.length && expected.length && Array.isArray(wrapper.overrides)) {
        actual = wrapper.overrides.map((child) => child.id);
        report.instanceChildLinksViaOverrides++;
      }
      if (wrapper.parent?.id !== parent || !isDeepStrictEqual(actual, expected)) report.hierarchyMismatches++;
    }

    let changed = false;
    for (const [key, value] of Object.entries(raw)) {
      if (structuralKeys.has(key)) continue;
      if (!publicField(key)) {
        report.unreportedSchemaNames++;
        continue;
      }
      type.fields.add(key);
      const field = fields?.get(key);
      if (field) typeAudit.inspect(value, [field], key, type, publicField);
      else type.undeclaredFields.add(key);
      const mapped = wrapper?.definition[key];
      if (wrapper && !isDeepStrictEqual(mapped, value) && !isDeepStrictEqual(rawColorValues(mapped), value)) {
        type.changedFields.add(key);
        changed = true;
      }
    }
    if (changed) report.nodesWithChangedFields++;
    for (const child of children) visit(child, raw.id, Array.isArray(child.children) ? child.children : []);
  }

  if (selectedPages.length) visit(document, undefined, selectedPages);
  const nodeTypes = Object.fromEntries(
    [...byType]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([type, counts]) => [
        type,
        {
          nodes: counts.nodes,
          missingWrappers: counts.missingWrappers,
          fields: [...counts.fields].sort(),
          undeclaredFields: [...counts.undeclaredFields].sort(),
          undeclaredNestedFields: [...counts.undeclaredNestedFields].sort(),
          incompatibleTypes: [...counts.incompatibleTypes].sort(),
          changedFields: [...counts.changedFields].sort(),
        },
      ]),
  );
  return {
    ...report,
    ...typeAudit.counts,
    unexpectedWrappers: Math.max(0, nodes.size - report.mappedNodes),
    nodeTypes,
  };
}

try {
  const inputs = await readInputs();
  const { ColorValue, Figmatic, NodesCollection } = await import(new URL("dist/index.modern.mjs", core).href);
  const { document, responses } = await loadFile(Figmatic, inputs);
  if (!document || !Array.isArray(document.children)) {
    console.log(JSON.stringify({ responses, error: "The file response did not contain a document with pages." }));
    process.exitCode = 1;
  } else {
    const report = inspectNodes(
      document,
      inputs.pages,
      NodesCollection,
      createTypeAudit(),
      [inputs.file, inputs.token, ...inputs.pages],
      ColorValue,
    );
    console.log(JSON.stringify({ responses, ...report }, null, 2));
    if (
      report.unmatchedPages ||
      report.missingWrappers ||
      report.identityMismatches ||
      report.hierarchyMismatches ||
      report.nodesWithChangedFields ||
      report.unexpectedWrappers ||
      report.truncatedTypeChecks ||
      Object.values(report.nodeTypes).some(
        (type) => type.undeclaredFields.length || type.undeclaredNestedFields.length || type.incompatibleTypes.length,
      )
    ) {
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(
    error instanceof AuditInputError ? error.message : "The Figma audit failed. Check the core build and inputs.",
  );
  process.exitCode = 1;
}
