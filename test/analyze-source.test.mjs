import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSource } from "../dist/core/analyzer.js";

test("analyzeSource returns exported functions with parameters and async info", () => {
  const source = `export const getUser = async (id: string) => ({ id });\nexport function createUser(name: string, age?: number) { return { name, age }; }\nconst hidden = () => 1;`;
  const result = analyzeSource("api.ts", source);
  assert.equal(result.length, 2);
  const getUser = result.find((f) => f.name === "getUser");
  const createUser = result.find((f) => f.name === "createUser");
  assert.ok(getUser);
  assert.ok(createUser);
  assert.deepEqual(getUser.parameters, ["id"]);
  assert.equal(getUser.isAsync, true);
  assert.deepEqual(createUser.optionalParameters, [false, true]);
});

test("analyzeSource throws on invalid syntax", () => {
  assert.throws(() => {
    analyzeSource("bad.ts", "export const = ;");
  });
});