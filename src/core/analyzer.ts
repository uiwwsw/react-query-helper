import ts from "typescript";
import { readFileSync } from "node:fs";

export type ExportFilter = "exported-only" | "all";
export type FunctionMatchMode = "all" | "async-only" | "sync-only";
export interface AnalyzerConfig {
  exportFilter?: ExportFilter;
  functionMatchMode?: FunctionMatchMode;
  includeNames?: string[];
  excludeNames?: string[];
}
export interface FunctionInfo {
  name: string;
  importName?: string;
  parameters: string[];
  optionalParameters?: boolean[];
  restParameterIndex?: number;
  isAsync: boolean;
  isExported: boolean;
  endpoint?: { method: string; path: string };
  invalidates?: string[];
}

function unwrap(
  node: ts.Expression | undefined,
): ts.ArrowFunction | ts.FunctionExpression | undefined {
  if (!node) return;
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return node;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return unwrap(node.expression);
  }
}
function has(node: ts.Node, kind: ts.SyntaxKind) {
  return (
    ts.canHaveModifiers(node) &&
    ts.getModifiers(node)?.some((m) => m.kind === kind)
  );
}

const httpMethods = /^(get|post|put|patch|delete|head|options)$/i;
const property = (node: ts.Expression | undefined, name: string) =>
  node && ts.isObjectLiteralExpression(node)
    ? node.properties.find(
        (p): p is ts.PropertyAssignment =>
          ts.isPropertyAssignment(p) &&
          (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
          p.name.text === name,
      )?.initializer
    : undefined;

/** URL expression to a route pattern; dynamic parts become `:name`. */
function pattern(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  const dynamic = (part: ts.Expression) =>
    ts.isIdentifier(part)
      ? `:${part.text}`
      : ts.isPropertyAccessExpression(part)
        ? `:${part.name.text}`
        : ":param";
  if (ts.isTemplateExpression(node))
    return node.templateSpans.reduce(
      (text, span) => text + dynamic(span.expression) + span.literal.text,
      node.head.text,
    );
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = pattern(node.left);
    const right = pattern(node.right);
    // At least one side must be text, or this is arithmetic.
    if (left === undefined && right === undefined) return;
    return (left ?? dynamic(node.left)) + (right ?? dynamic(node.right));
  }
}

/** The first call in the body whose URL is written as a path. Syntax only. */
function extractEndpoint(
  fn: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
): FunctionInfo["endpoint"] {
  let found: FunctionInfo["endpoint"];
  const visit = (node: ts.Node) => {
    if (found) return;
    if (ts.isCallExpression(node)) {
      const first = node.arguments[0];
      const url = first && (property(first, "url") ?? first);
      const path =
        url && !ts.isObjectLiteralExpression(url)
          ? pattern(url)
              // `${BASE}/users` and "https://host/users" both mean /users.
              ?.replace(/^:[^/]+(?=\/)/, "")
              .replace(/^https?:\/\/[^/]+/, "")
              .replace(/[?#].*$/s, "")
              .replace(/(?<=.)\/$/, "")
          : undefined;
      if (path?.startsWith("/")) {
        const callee = node.expression;
        const option = node.arguments
          .map((argument) => property(argument, "method"))
          .find((value) => value && ts.isStringLiteralLike(value));
        found = {
          method: (ts.isPropertyAccessExpression(callee) &&
          httpMethods.test(callee.name.text)
            ? callee.name.text
            : option && ts.isStringLiteralLike(option)
              ? option.text
              : "GET"
          ).toUpperCase(),
          path,
        };
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  if (fn.body) visit(fn.body);
  return found;
}

function extractInvalidates(
  node:
    | ts.FunctionDeclaration
    | ts.VariableStatement
    | ts.FunctionExpression
    | ts.ArrowFunction,
): string[] | undefined {
  const tags = ts.getJSDocTags(node);
  const invalidatesTags = tags.filter((t) => t.tagName.text === "invalidates");
  if (invalidatesTags.length === 0) return;
  const names = new Set<string>();
  const result: string[] = [];
  for (const tag of invalidatesTags) {
    const comment = tag.comment;
    if (!comment) continue;
    const text = ts.getTextOfJSDocComment(comment);
    if (!text) continue;
    const parts = text.trim().split(/[\s,]+/);
    for (const part of parts) {
      if (part && !names.has(part)) {
        names.add(part);
        result.push(part);
      }
    }
  }
  return result.length > 0 ? result : undefined;
}

export function analyzeSource(
  fileName: string,
  text: string,
  config: AnalyzerConfig = {},
): FunctionInfo[] {
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const diagnostics = (
    source as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }
  ).parseDiagnostics;
  if (diagnostics.length)
    throw new Error(
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCanonicalFileName: (f) => f,
        getCurrentDirectory: () =>
          typeof process === "undefined" ? "" : process.cwd(),
        getNewLine: () => "\n",
      }),
    );
  return analyzeSourceCore(source, config);
}

function analyzeSourceCore(
  source: ts.SourceFile,
  config: AnalyzerConfig = {},
): FunctionInfo[] {
  const functions = new Map<string, FunctionInfo>();
  const exports = new Map<string, string>();
  const identifiers = new Set<string>();
  const collectIdentifiers = (node: ts.Node) => {
    if (ts.isIdentifier(node)) identifiers.add(node.text);
    ts.forEachChild(node, collectIdentifiers);
  };
  collectIdentifiers(source);
  const anonymousName = () => {
    let name = "defaultExport";
    while (identifiers.has(name)) name += "_";
    identifiers.add(name);
    return name;
  };
  function collect(
    name: string,
    fn: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
    jsDocNode:
      | ts.FunctionDeclaration
      | ts.VariableStatement
      | ts.FunctionExpression
      | ts.ArrowFunction,
  ) {
    if (!fn.body) return;
    const info: FunctionInfo = {
      name,
      parameters: fn.parameters.map((p) => p.name.getText(source)),
      optionalParameters: fn.parameters.map(
        (p) => !!(p.questionToken || p.initializer),
      ),
      restParameterIndex: fn.parameters.findIndex((p) => !!p.dotDotDotToken),
      isAsync: !!has(fn, ts.SyntaxKind.AsyncKeyword),
      isExported: false,
    };
    const endpoint = extractEndpoint(fn);
    if (endpoint) info.endpoint = endpoint;
    const invalidates = extractInvalidates(jsDocNode);
    if (invalidates) info.invalidates = invalidates;
    functions.set(name, info);
  }
  for (const node of source.statements) {
    if (has(node, ts.SyntaxKind.DeclareKeyword)) continue;
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        const fn = unwrap(decl.initializer);
        if (!ts.isIdentifier(decl.name) || !fn) continue;
        collect(decl.name.text, fn, node);
        if (has(node, ts.SyntaxKind.ExportKeyword))
          exports.set(decl.name.text, decl.name.text);
      }
    } else if (ts.isFunctionDeclaration(node) && node.body) {
      const name = node.name?.text ?? anonymousName();
      collect(name, node, node);
      if (has(node, ts.SyntaxKind.ExportKeyword))
        exports.set(
          has(node, ts.SyntaxKind.DefaultKeyword) ? "default" : name,
          name,
        );
    } else if (
      ts.isExportDeclaration(node) &&
      !node.moduleSpecifier &&
      !node.isTypeOnly &&
      node.exportClause &&
      ts.isNamedExports(node.exportClause)
    ) {
      for (const item of node.exportClause.elements) {
        if (!item.isTypeOnly)
          exports.set(item.name.text, (item.propertyName ?? item.name).text);
      }
    } else if (ts.isExportAssignment(node)) {
      if (node.isExportEquals)
        throw new Error(
          "CommonJS export assignment is not supported for API files.",
        );
      if (ts.isIdentifier(node.expression))
        exports.set("default", node.expression.text);
      else {
        const fn = unwrap(node.expression);
        if (fn) {
          const name = anonymousName();
          collect(name, fn, fn);
          exports.set("default", name);
        }
      }
    }
  }
  const result: FunctionInfo[] = [];
  const emitted = new Map<string, string>();
  for (const [exportName, localName] of exports) {
    const info = functions.get(localName);
    if (info) {
      const name = exportName === "default" ? localName : exportName;
      if (emitted.has(name)) {
        if (emitted.get(name) !== localName)
          throw new Error("Conflicting exports; rename the default export.");
        continue;
      }
      emitted.set(name, localName);
      result.push({ ...info, name, importName: exportName, isExported: true });
    }
  }
  if (config.exportFilter === "all") {
    for (const [name, info] of functions)
      if (![...exports.values()].includes(name)) result.push(info);
  }
  return result.filter(
    (info) =>
      (config.functionMatchMode !== "async-only" || info.isAsync) &&
      (config.functionMatchMode !== "sync-only" || !info.isAsync) &&
      (!config.includeNames?.length ||
        config.includeNames.includes(info.name)) &&
      !config.excludeNames?.includes(info.name),
  );
}

export function analyzeFile(
  filePath: string,
  config: AnalyzerConfig = {},
): FunctionInfo[] {
  return analyzeSource(filePath, readFileSync(filePath, "utf8"), config);
}
