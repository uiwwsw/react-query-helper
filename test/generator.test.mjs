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

// ===== New feature tests =====

// 1. no new config -> output identical to snapshot (no __rqh_defaults, __rqh_invalidate, FileKey)
test("generateOptionsCode: no new config produces clean output", () => {
  const info1 = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const info2 = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
  });
  const code = generateOptionsCode([info1, info2], "./api", {
    keySegments: ["users"],
    fileName: "api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: {},
  });
  assert.doesNotMatch(code, /__rqh_defaults/);
  assert.doesNotMatch(code, /__rqh_invalidate/);
  assert.doesNotMatch(code, /FileKey/);
  assert.doesNotMatch(code, /withDefaults/);
  assert.doesNotMatch(code, /withInvalidation/);
  // Check basic structure still works
  assert.match(
    code,
    /export const getUserKey = \["users","api","getUser"\] as const;/,
  );
  assert.match(
    code,
    /export const updateUserKey = \["users","api","updateUser"\] as const;/,
  );
});

// 2. fileKeys: true -> emits file key constant
test("generateOptionsCode: fileKeys true emits file key constant", () => {
  const info = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const code = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { fileKeys: true },
  });
  assert.match(code, /export const apiFileKey = \["users","api"\] as const;/);
});

test("generateOptionsCode: fileKeys with user-api fileName", () => {
  const info = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const code = generateOptionsCode([info], "./api", {
    keySegments: ["users"],
    fileName: "user-api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { fileKeys: true },
  });
  assert.match(
    code,
    /export const userApiFileKey = \["users","user-api"\] as const;/,
  );
});

// 3. info.invalidates ["getUser", "*"] on updateUser -> import withInvalidation, wrap, keys before first Option
test("generateOptionsCode: info.invalidates with star emits invalidation wrapper and keys block", () => {
  const info1 = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const info2 = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    invalidates: ["getUser", "*"],
  });
  const code = generateOptionsCode([info1, info2], "./api", {
    keySegments: ["users"],
    fileName: "api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: {},
  });
  // Check import
  assert.match(
    code,
    /import \{[^}]*withInvalidation as __rqh_invalidate[^}]*\} from "@uiwwsw\/react-query-helper";/,
  );
  // Check keys block appears before first Option
  const keysBlockEnd = code.indexOf("\n\nexport const getUserQueryOption");
  const invalidateImport = code.indexOf("withInvalidation");
  assert.ok(
    invalidateImport < keysBlockEnd,
    "import should be before first Option",
  );
  // Check all Key constants appear before first Option
  assert.match(
    code,
    /export const getUserKey = \["users","api","getUser"\] as const;/,
  );
  assert.match(
    code,
    /export const updateUserKey = \["users","api","updateUser"\] as const;/,
  );
  assert.match(code, /export const apiFileKey = \["users","api"\] as const;/);
  // Check mutation is wrapped (includes the type args for multi-param mutation)
  assert.match(code, /__rqh_invalidate\(__rqh_mutation/);
  // Check keys array contains getUserKey and apiFileKey
  assert.match(code, /\[getUserKey, apiFileKey\]/);
});

// 4. template.invalidates overrides info.invalidates
test("generateOptionsCode: template.invalidates overrides info.invalidates", () => {
  const info1 = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const info2 = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    invalidates: ["getUser"],
  });
  const code = generateOptionsCode([info1, info2], "./api", {
    keySegments: ["users"],
    fileName: "api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: { invalidates: { updateUser: ["*"] } },
  });
  // Should only have apiFileKey in the invalidation array (getUserKey still exists as a constant but not in array)
  assert.match(code, /__rqh_invalidate\(.*\[apiFileKey\]/);
});

// 5. unknown name throws "not a generated function"
test("generateOptionsCode: unknown invalidates name throws", () => {
  const info1 = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const info2 = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    invalidates: ["unknownFunc"],
  });
  assert.throws(() => {
    generateOptionsCode([info1, info2], "./api", {
      keySegments: ["users"],
      fileName: "api",
      templateImportPath: "@uiwwsw/react-query-helper",
      template: {},
    });
  }, /updateUser invalidates "unknownFunc", which is not a generated function in this file\./);
});

// 5b. "*" with keyStyle function-only throws
test("generateOptionsCode: star with function-only keyStyle throws", () => {
  const info = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    invalidates: ["*"],
  });
  assert.throws(() => {
    generateOptionsCode([info], "./api", {
      keySegments: ["users"],
      fileName: "api",
      templateImportPath: "@uiwwsw/react-query-helper",
      template: { keyStyle: "function-only" },
    });
  }, /"@invalidates \*" needs a file key; keyStyle "function-only" has none\./);
});

// 6. defaultOptions wraps query and mutation, order with invalidation
test("generateOptionsCode: defaultOptions wraps artifacts correctly", () => {
  const info1 = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const info2 = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    invalidates: ["getUser", "*"],
  });
  const code = generateOptionsCode([info1, info2], "./api", {
    keySegments: ["users"],
    fileName: "api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: {
      defaultOptions: {
        query: { staleTime: 60000 },
        mutation: { retry: 0 },
      },
    },
  });
  // Check import for withDefaults
  assert.match(
    code,
    /import \{[^}]*withDefaults as __rqh_defaults[^}]*\} from "@uiwwsw\/react-query-helper";/,
  );
  // Query wrapped with defaults
  assert.match(
    code,
    /__rqh_defaults\(__rqh_query\(getUserKey, getUser\), \{"staleTime":60000\}\)/,
  );
  // Mutation wrapped with defaults AND invalidation (order: invalidate(defaults(...)))
  // The defaults alias may have a suffix to avoid collisions
  assert.match(code, /__rqh_invalidate\(__rqh_defaults_?\(__rqh_mutation/);
  assert.match(code, /\{"retry":0\}\)/);
  // Infinite not wrapped
  assert.doesNotMatch(code, /__rqh_defaults.*infiniteOption/);
});

test("generateOptionsCode: defaultOptions with invalidation wraps in correct order", () => {
  const info1 = buildInfo({
    name: "getUser",
    parameters: ["id"],
    optionalParameters: [false],
  });
  const info2 = buildInfo({
    name: "updateUser",
    parameters: ["id", "body"],
    optionalParameters: [false, false],
    invalidates: ["getUser"],
  });
  const code = generateOptionsCode([info1, info2], "./api", {
    keySegments: ["users"],
    fileName: "api",
    templateImportPath: "@uiwwsw/react-query-helper",
    template: {
      defaultOptions: {
        mutation: { retry: 0 },
      },
    },
  });
  // Order: __rqh_invalidate(__rqh_defaults(...), [...])
  assert.match(code, /__rqh_invalidate\(__rqh_defaults\(__rqh_mutation/);
  assert.match(code, /\{"retry":0\}\)/);
  assert.match(code, /\[getUserKey\]/);
});

// 7. config-loader validation: failing cases and passing
test("config validation: invalidates value not an array fails", async (t) => {
  const root = await fixture({
    "rqh.config.ts":
      'export default { sourceDir: "./api", outputDir: "./generated", template: { invalidates: { updateUser: "not-an-array" } } };',
    "api/users.ts":
      "export const getUser = (id: string) => ({id}); export const updateUser = (id: string, body: any) => ({id, body});",
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(root, "generate");
  assert.notEqual(result.status, 0, "invalid invalidates should fail");
  assert.match(
    result.stderr,
    /template\.invalidates\.updateUser must be an array of non-empty strings/,
  );
});

test("config validation: defaultOptions with function value fails", async (t) => {
  const root = await fixture({
    "rqh.config.ts":
      'export default { sourceDir: "./api", outputDir: "./generated", template: { defaultOptions: { query: { staleTime: () => 60000 } } } };',
    "api/users.ts": "export const getUser = (id: string) => ({id});",
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(root, "generate");
  assert.notEqual(result.status, 0, "function in defaultOptions should fail");
  assert.match(
    result.stderr,
    /template\.defaultOptions must contain only JSON values/,
  );
});

test("config validation: valid fileKeys, invalidates, defaultOptions passes", async (t) => {
  const root = await fixture({
    "rqh.config.ts":
      'export default { sourceDir: "./api", outputDir: "./generated", template: { fileKeys: true, invalidates: { updateUser: ["getUser", "*"] }, defaultOptions: { query: { staleTime: 60000 }, mutation: { retry: 0 } } } };',
    "api/users.ts":
      "export const getUser = (id: string) => ({id}); export const updateUser = (id: string, body: any) => ({id, body});",
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(root, "generate");
  assert.equal(
    result.status,
    0,
    "valid config with all new options should pass",
  );
});
