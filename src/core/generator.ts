import ts from "typescript";
import type { FunctionInfo } from "./analyzer.js";

export type GeneratedArtifact = "query" | "mutation" | "infinite";
export type KeyStyle = "path" | "file-only" | "function-only";
export type ArtifactStrategy = "all" | "smart";
export type MutationVariablesStyle = "object" | "first-arg" | "tuple";
export type ContractCheckMode = "warn" | "error" | "off";
export interface TemplateConfig {
  importNames?: Partial<Record<GeneratedArtifact, string>>;
  outputNames?: Partial<Record<GeneratedArtifact, string>>;
  enabledArtifacts?: GeneratedArtifact[];
  keyStyle?: KeyStyle;
  artifactStrategy?: ArtifactStrategy;
  artifactsByName?: Record<string, GeneratedArtifact[]>;
  mutationVariables?: MutationVariablesStyle;
  /** How the CLI reports a templateDir module that does not accept the generated helper calls. */
  contractCheck?: ContractCheckMode;
  /** Emit a file-level key constant (<camel>FileKey). */
  fileKeys?: boolean;
  /** Mutation function name -> list of names to invalidate ("*" means the file key). */
  invalidates?: Record<string, string[]>;
  /** Default options per artifact: { query: { staleTime: 60000 }, mutation: { retry: 0 } }. */
  defaultOptions?: Partial<Record<GeneratedArtifact, Record<string, unknown>>>;
}
interface GenerateOptionsParams {
  keySegments: string[];
  fileName: string;
  templateImportPath: string;
  template?: TemplateConfig;
}
const imports = {
  query: "queryOption",
  mutation: "mutationOption",
  infinite: "infiniteOption",
};
const suffixes = {
  query: "QueryOption",
  mutation: "MutationOption",
  infinite: "InfiniteQueryOption",
};
const mutationPattern =
  /^(create|post|add|update|put|patch|delete|remove|set|send|upload|signIn|signOut|login|logout|mutate)(?=[A-Z_\d]|$)/;
const queryPattern =
  /^(get|list|fetch|find|read|load|search|retrieve|detail|details)(?=[A-Z_\d]|$)/;

export function validIdentifier(name: string) {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    name,
  );
  const token = scanner.scan();
  return (
    (token === ts.SyntaxKind.Identifier ||
      (token >= ts.SyntaxKind.AbstractKeyword &&
        token <= ts.SyntaxKind.OfKeyword &&
        token !== ts.SyntaxKind.AwaitKeyword)) &&
    scanner.getTokenText() === name &&
    scanner.scan() === ts.SyntaxKind.EndOfFileToken
  );
}
/** Key shared by everything generated from one source file; empty for "function-only". */
export const fileKeyPrefix = (
  template: TemplateConfig | undefined,
  keySegments: string[],
  fileName: string,
) =>
  template?.keyStyle === "function-only"
    ? []
    : template?.keyStyle === "file-only"
      ? [fileName]
      : [...keySegments, fileName];
export function generateOptionsCode(
  functionInfos: FunctionInfo[],
  importPath: string,
  {
    keySegments,
    fileName,
    templateImportPath,
    template = {},
  }: GenerateOptionsParams,
): string {
  const enabled = template.enabledArtifacts ?? [
    "query",
    "mutation",
    "infinite",
  ];
  const strategy = template.artifactStrategy ?? "smart";
  const rows = functionInfos
    .map((info) => {
      let artifacts = template.artifactsByName?.[info.name] ?? enabled;
      if (!template.artifactsByName?.[info.name] && strategy === "smart") {
        artifacts = artifacts.filter((a) =>
          mutationPattern.test(info.name)
            ? a === "mutation"
            : queryPattern.test(info.name)
              ? a !== "mutation"
              : a !== "infinite",
        );
      }
      return {
        info,
        artifacts: [...new Set(artifacts.filter((a) => enabled.includes(a)))],
      };
    })
    .filter((row) => row.artifacts.length);
  if (!rows.length) return "";
  const occupied = new Set<string>();
  function reserve(name: string) {
    if (!validIdentifier(name) || occupied.has(name))
      throw new Error(`Invalid or duplicate generated identifier: ${name}`);
    occupied.add(name);
    return name;
  }
  for (const { info } of rows) {
    if (!info.isExported)
      throw new Error(
        `Cannot import private function ${info.name}. Export it or use a custom template.`,
      );
    reserve(info.name);
  }
  for (const { info, artifacts } of rows) {
    reserve(`${info.name}Key`);
    for (const a of artifacts)
      reserve(`${info.name}${template.outputNames?.[a] ?? suffixes[a]}`);
  }

  const invalidated = (info: FunctionInfo) =>
    template.invalidates?.[info.name] ?? info.invalidates ?? [];
  const mutations = rows.filter((row) => row.artifacts.includes("mutation"));
  const usesInvalidation = mutations.some(
    (row) => invalidated(row.info).length,
  );
  const wholeFile = mutations.some((row) =>
    invalidated(row.info).includes("*"),
  );
  const fileKey = fileKeyPrefix(template, keySegments, fileName);
  if (wholeFile && !fileKey.length)
    throw new Error(
      '"@invalidates *" needs a file key; keyStyle "function-only" has none.',
    );
  const needsFileKey =
    wholeFile || (template.fileKeys === true && fileKey.length > 0);
  const camel = fileName
    .split(/[^A-Za-z0-9_$]+/)
    .filter(Boolean)
    .map((part, i) => (i ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join("");
  const fileKeyIdent = needsFileKey
    ? reserve(`${/^\d/.test(camel) ? "_" : ""}${camel}FileKey`)
    : "";

  const helpers = new Map<GeneratedArtifact, string>();
  const helperImports: string[] = [];
  for (const a of new Set(rows.flatMap((row) => row.artifacts))) {
    const name = template.importNames?.[a] ?? imports[a];
    if (!validIdentifier(name))
      throw new Error(`Invalid helper import: ${name}`);
    let alias = `__rqh_${a}`;
    while (occupied.has(alias)) alias += "_";
    reserve(alias);
    helpers.set(a, alias);
    helperImports.push(`${name} as ${alias}`);
  }

  // The wrappers always come from this package, also with a custom templateDir.
  const extraImports: string[] = [];
  const wrapper = (name: string, base: string) => {
    let alias = base;
    while (occupied.has(alias)) alias += "_";
    extraImports.push(`${name} as ${reserve(alias)}`);
    return alias;
  };
  const defaults = (artifact: GeneratedArtifact) => {
    const options = template.defaultOptions?.[artifact];
    return options && Object.keys(options).length ? options : undefined;
  };
  const defaultsHelper = rows.some((row) => row.artifacts.some(defaults))
    ? wrapper("withDefaults", "__rqh_defaults")
    : "";
  const invalidateHelper = usesInvalidation
    ? wrapper("withInvalidation", "__rqh_invalidate")
    : "";

  let code = `import { ${rows
    .map(({ info }) =>
      info.importName && info.importName !== info.name
        ? `${info.importName === "default" ? "default" : JSON.stringify(info.importName)} as ${info.name}`
        : info.name,
    )
    .join(", ")} } from ${JSON.stringify(importPath)};\n`;
  code += `import { ${helperImports.join(", ")} } from ${JSON.stringify(templateImportPath)};\n`;
  if (extraImports.length) {
    code += `import { ${extraImports.join(", ")} } from "@uiwwsw/react-query-helper";\n`;
  }
  code += "\n";

  if (needsFileKey)
    code += `export const ${fileKeyIdent} = ${JSON.stringify(fileKey)} as const;\n\n`;
  const keyLine = (info: FunctionInfo) =>
    `export const ${info.name}Key = ${JSON.stringify([...fileKey, info.name])} as const;\n`;
  // Invalidation reads other keys when the module loads, so they are declared first.
  if (usesInvalidation)
    code += rows.map(({ info }) => keyLine(info)).join("") + "\n";

  for (const { info, artifacts } of rows) {
    if (!usesInvalidation) code += keyLine(info);
    for (const artifact of artifacts) {
      const helper = helpers.get(artifact)!;
      let expression = `${helper}(${info.name}Key, ${info.name})`;

      if (artifact === "mutation") {
        const hasRest =
          info.restParameterIndex !== undefined && info.restParameterIndex >= 0;
        const multi = info.parameters.length > 1 || hasRest;
        const style = template.mutationVariables ?? "object";
        // "first-arg" passes only the first parameter, so the rest must be omittable.
        const firstArg =
          style === "first-arg" &&
          info.restParameterIndex !== 0 &&
          info.parameters.every(
            (_, i) =>
              i === 0 ||
              info.optionalParameters?.[i] === true ||
              i === info.restParameterIndex,
          );
        if (multi && firstArg) {
          expression = `${helper}(${info.name}Key, ${info.name}, { variablesMode: "first-arg" })`;
        } else if (multi) {
          if (style === "first-arg")
            code += `// mutationVariables "first-arg" needs optional parameters after the first; using the default form.\n`;
          if (
            style !== "tuple" &&
            !hasRest &&
            info.parameters.every(validIdentifier)
          ) {
            const typeName = reserve(`${info.name}MutationVariables`);
            code += `export type ${typeName} = {\n${info.parameters
              .map(
                (p, i) =>
                  `  ${p}${info.optionalParameters?.[i] ? "?" : ""}: Parameters<typeof ${info.name}>[${i}];`,
              )
              .join("\n")}\n};\n`;
            expression = `${helper}<Parameters<typeof ${info.name}>, Awaited<ReturnType<typeof ${info.name}>>, ${typeName}>(${info.name}Key, ${info.name}, { mapVariablesToArgs: (variables) => [${info.parameters.map((p) => `variables.${p}`).join(", ")}] })`;
          } else {
            expression = `${helper}(${info.name}Key, ${info.name}, { variablesMode: "tuple" })`;
          }
        }
      }

      const options = defaults(artifact);
      if (options)
        expression = `${defaultsHelper}(${expression}, ${JSON.stringify(options)})`;
      const names = artifact === "mutation" ? invalidated(info) : [];
      if (names.length) {
        for (const name of names)
          if (name !== "*" && !rows.some((row) => row.info.name === name))
            throw new Error(
              `${info.name} invalidates "${name}", which is not a generated function in this file.`,
            );
        expression = `${invalidateHelper}(${expression}, [${names.map((name) => (name === "*" ? fileKeyIdent : `${name}Key`)).join(", ")}])`;
      }

      code += `export const ${info.name}${template.outputNames?.[artifact] ?? suffixes[artifact]} = ${expression};\n`;
    }
    code += "\n";
  }
  return code;
}
