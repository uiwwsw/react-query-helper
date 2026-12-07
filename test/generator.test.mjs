import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { generateOptionsCode } from "../dist/core/generator.js";

const repo = resolve(".");
const cli = join(repo, "dist/cli.js");

function buildInfo(overrides = {}) {
  return {
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    restParameterIndex: -1,
    isAsync: true,
    isExported: true,
    ...overrides,
  };
}

async function fixture(files = {}) {
  const root = await mkdtemp(join(tmpdir(), "test-rqh-"));
  for (const [path, text] of Object.entries(files)) {
    const fullPath = join(root, path);
    await import("node:fs/promises").then((fs) =>
      fs.mkdir(join(fullPath, ".."), { recursive: true }),
    );
    await writeFile(fullPath, text);
  }
  return root;
}

const run = (root, ...args) =>
  spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });

const configBase =
  'export default { sourceDir: "./api", outputDir: "./generated" };';

test("generateOptionsCode: output with no option equals mutationVariables 'object'", () => {
  const info = buildInfo({
    name: "createUser",
    parameters: ["body", "headers"],
    optionalParameters: [false, false],
  });
  const params = {
    functionInfos: [info],
    importPath: "./api",
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: {},
  };
  const paramsObject = { ...params, template: { mutationVariables: "object" } };
  const codeDefault = generateOptionsCode(
    params.functionInfos,
    params.importPath,
    {
      keySegments: params.keySegments,
      fileName: params.fileName,
      templateImportPath: params.templateImportPath,
      template: params.template,
    },
  );
  const codeObject = generateOptionsCode(
    paramsObject.functionInfos,
    paramsObject.importPath,
    {
      keySegments: paramsObject.keySegments,
      fileName: paramsObject.fileName,
      templateImportPath: paramsObject.templateImportPath,
      template: paramsObject.template,
    },
  );
  assert.equal(
    codeDefault,
    codeObject,
    "default mode should equal 'object' mode",
  );
});

test("generateOptionsCode: 'tuple' emits variablesMode tuple and no MutationVariables type", () => {
  const info = buildInfo({
    name: "createUser",
    parameters: ["body", "headers"],
    optionalParameters: [false, false],
  });
  const code = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "tuple" },
  });
  assert.match(code, /variablesMode: "tuple"/);
  assert.doesNotMatch(code, /export type createUserMutationVariables/);
  assert.doesNotMatch(code, /mapVariablesToArgs/);
});

test("generateOptionsCode: 'first-arg' with optional second param emits first-arg and no type args", () => {
  const info = buildInfo({
    name: "updateUser",
    parameters: ["body", "config"],
    optionalParameters: [false, true],
  });
  const code = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "first-arg" },
  });
  assert.match(code, /variablesMode: "first-arg"/);
  assert.doesNotMatch(code, /export type updateUserMutationVariables/);
  assert.doesNotMatch(code, /mapVariablesToArgs/);
  assert.doesNotMatch(code, /<Parameters<typeof updateUser>/);
});

test("generateOptionsCode: 'first-arg' with two required params falls back and includes comment", () => {
  const info = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
  });
  const code = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "first-arg" },
  });
  assert.match(
    code,
    /\/\/ mutationVariables "first-arg" needs optional parameters after the first; using the default form\./,
  );
  assert.match(code, /export type updateUserMutationVariables/);
  assert.match(code, /mapVariablesToArgs/);
});

test("generateOptionsCode: 'first-arg' with rest parameter emits first-arg", () => {
  const info = buildInfo({
    name: "updateTags",
    parameters: ["id", "tags"],
    optionalParameters: [false, false],
    restParameterIndex: 1,
  });
  const code = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "first-arg" },
  });
  assert.match(code, /variablesMode: "first-arg"/);
  assert.doesNotMatch(
    code,
    /\/\/ mutationVariables "first-arg" needs optional parameters after the first/,
  );
  assert.doesNotMatch(code, /export type updateTagsMutationVariables/);
  assert.doesNotMatch(code, /mapVariablesToArgs/);
});

test("generateOptionsCode: one-parameter function unchanged in all three modes", () => {
  const info = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const codeDefault = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: {},
  });
  const codeObject = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "object" },
  });
  const codeTuple = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "tuple" },
  });
  const codeFirstArg = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "users",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { mutationVariables: "first-arg" },
  });
  assert.equal(codeDefault, codeObject);
  assert.equal(codeDefault, codeTuple);
  assert.equal(codeDefault, codeFirstArg);
  assert.doesNotMatch(codeDefault, /variablesMode/);
  assert.doesNotMatch(codeDefault, /MutationVariables/);
});

test("config validation: invalid mutationVariables fails", async (t) => {
  const root = await fixture({
    "rqh.config.ts":
      'export default { sourceDir: "./api", outputDir: "./generated", template: { mutationVariables: "nope" } };',
    "api/users.ts": "export const getUser = (id: string) => ({id});",
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(root, "generate");
  assert.notEqual(result.status, 0, "invalid mutationVariables should fail");
});

test("config validation: valid mutationVariables and contractCheck passes", async (t) => {
  const root = await fixture({
    "rqh.config.ts":
      'export default { sourceDir: "./api", outputDir: "./generated", template: { mutationVariables: "first-arg", contractCheck: "off" } };',
    "api/users.ts": "export const getUser = (id: string) => ({id});",
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(root, "generate");
  assert.equal(result.status, 0, "valid config should pass");
});
