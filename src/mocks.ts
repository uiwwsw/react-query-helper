import ts from "typescript";
import { matchRoutePath } from "./utils/extras.js";

export type Route = {
  key: string[];
  name: string;
  source: string;
  method: string;
  path: string;
};
export type BrokenMock = {
  path: string;
  line: number;
  call: string;
  mockPath: string;
  /** Empty when the mock names no single method and so answers any. */
  method: string;
};

/** A next-test-mode mock file for one API file. The caller formats it. */
export function mockSkeleton(source: string, routes: Route[]): string {
  const name = source
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part, i) => (i ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join("");
  return `// Created by @uiwwsw/react-query-helper from ${source}.ts. This file is yours: it is not overwritten.
import { defineMock } from "@uiwwsw/next-test-mode/core";

export const ${/^\d/.test(name) ? "_" : ""}${name}Mocks = [
${routes
  .map(
    (route) =>
      `  // ${route.name}\n  defineMock(${JSON.stringify(route.path)}, () => ({}), { caseKey: ${JSON.stringify(route.name)}, method: ${JSON.stringify(route.method)} }),`,
  )
  .join("\n")}
];
`;
}

/** defineMock/definePatch calls whose path and method no route has. */
export function findBrokenMocks(
  files: { path: string; text: string }[],
  routes: Route[],
): BrokenMock[] {
  const broken: BrokenMock[] = [];
  if (!routes.length) return broken;
  for (const file of files) {
    const source = ts.createSourceFile(
      file.path,
      file.text,
      ts.ScriptTarget.Latest,
      true,
    );
    const lines = file.text.split("\n");
    const visit = (node: ts.Node) => {
      ts.forEachChild(node, visit);
      if (!ts.isCallExpression(node)) return;
      const callee = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name
        : node.expression;
      const [first, , options] = node.arguments;
      if (
        !ts.isIdentifier(callee) ||
        !/^define(Mock|Patch)$/.test(callee.text) ||
        !first ||
        !ts.isStringLiteralLike(first) ||
        first.text.includes("*")
      )
        return;
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line;
      if (
        lines[line]?.includes("rqh-ignore") ||
        lines[line - 1]?.includes("rqh-ignore")
      )
        return;
      const declared =
        options && ts.isObjectLiteralExpression(options)
          ? options.properties.find(
              (p): p is ts.PropertyAssignment =>
                ts.isPropertyAssignment(p) && p.name.getText() === "method",
            )?.initializer
          : undefined;
      // Without a method, or with a list, the mock answers any method.
      const method =
        declared && ts.isStringLiteralLike(declared)
          ? declared.text.toUpperCase()
          : "";
      if (
        !routes.some(
          (route) =>
            (!method || route.method === method) &&
            (matchRoutePath(route.path, first.text) ||
              matchRoutePath(first.text, route.path)),
        )
      )
        broken.push({
          path: file.path,
          line: line + 1,
          call: `${callee.text}(${JSON.stringify(first.text)})`,
          mockPath: first.text,
          method,
        });
    };
    visit(source);
  }
  return broken.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
}
