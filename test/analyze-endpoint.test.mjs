import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSource } from "../dist/core/analyzer.js";

test("extracts endpoint from template literal with dynamic part", () => {
  const source = `export const getUser = (id: string) => http.get(\`/users/\${id}\`);`;
  const result = analyzeSource("api.ts", source);
  const getUser = result.find((f) => f.name === "getUser");
  assert.ok(getUser);
  assert.deepEqual(getUser.endpoint, { method: "GET", path: "/users/:id" });
});

test("extracts endpoint from fetch with method in options", () => {
  const source = `export const createUser = (body: Body) => fetch("/api/users", { method: "post", body: JSON.stringify(body) });`;
  const result = analyzeSource("api.ts", source);
  const createUser = result.find((f) => f.name === "createUser");
  assert.ok(createUser);
  assert.deepEqual(createUser.endpoint, { method: "POST", path: "/api/users" });
});

test("extracts endpoint from template expression with BASE URL", () => {
  const source = `export async function listUsers(page: number) { const res = await fetch(\`\${BASE}/users?page=\${page}\`); return res.json(); }`;
  const result = analyzeSource("api.ts", source);
  const listUsers = result.find((f) => f.name === "listUsers");
  assert.ok(listUsers);
  assert.deepEqual(listUsers.endpoint, { method: "GET", path: "/users" });
});

test("extracts endpoint from string concatenation", () => {
  const source = `export const moveUser = (id: string, teamId: string) => api.post("/users/" + id + "/move", { teamId });`;
  const result = analyzeSource("api.ts", source);
  const moveUser = result.find((f) => f.name === "moveUser");
  assert.ok(moveUser);
  assert.deepEqual(moveUser.endpoint, {
    method: "POST",
    path: "/users/:id/move",
  });
});

test("extracts endpoint from object literal with url and method", () => {
  const source = `export const removeUser = (params: { id: string }) => client({ url: \`/users/\${params.id}\`, method: "DELETE" });`;
  const result = analyzeSource("api.ts", source);
  const removeUser = result.find((f) => f.name === "removeUser");
  assert.ok(removeUser);
  assert.deepEqual(removeUser.endpoint, {
    method: "DELETE",
    path: "/users/:id",
  });
});

test("extracts endpoint from absolute URL", () => {
  const source = `export const getAbs = () => fetch("https://api.example.com/v1/items/");`;
  const result = analyzeSource("api.ts", source);
  const getAbs = result.find((f) => f.name === "getAbs");
  assert.ok(getAbs);
  assert.deepEqual(getAbs.endpoint, { method: "GET", path: "/v1/items" });
});

test("no endpoint for non-HTTP calls", () => {
  const source = `export const sum = (a: number, b: number) => Math.max(a, b);`;
  const result = analyzeSource("api.ts", source);
  const sum = result.find((f) => f.name === "sum");
  assert.ok(sum);
  assert.equal(sum.endpoint, undefined);
});

test("extracts @invalidates tag from function declaration", () => {
  const source = `/** @invalidates getUser, listUsers */\nexport function updateUser() {}`;
  const result = analyzeSource("api.ts", source);
  const updateUser = result.find((f) => f.name === "updateUser");
  assert.ok(updateUser);
  assert.deepEqual(updateUser.invalidates, ["getUser", "listUsers"]);
});

test("extracts @invalidates tag with star from variable statement", () => {
  const source = `/** @invalidates * */\nexport const invalidateAll = () => fetch("/api/invalidate");`;
  const result = analyzeSource("api.ts", source);
  const invalidateAll = result.find((f) => f.name === "invalidateAll");
  assert.ok(invalidateAll);
  assert.deepEqual(invalidateAll.invalidates, ["*"]);
});

test("no invalidates property when no tag", () => {
  const source = `export const plainFunc = () => 1;`;
  const result = analyzeSource("api.ts", source);
  const plainFunc = result.find((f) => f.name === "plainFunc");
  assert.ok(plainFunc);
  assert.equal(plainFunc.invalidates, undefined);
});

test("combines endpoint and invalidates", () => {
  const source = `/** @invalidates getUser, listUsers */\nexport const getUser = (id: string) => http.get(\`/users/\${id}\`);`;
  const result = analyzeSource("api.ts", source);
  const getUser = result.find((f) => f.name === "getUser");
  assert.ok(getUser);
  assert.deepEqual(getUser.endpoint, { method: "GET", path: "/users/:id" });
  assert.deepEqual(getUser.invalidates, ["getUser", "listUsers"]);
});
test("ignores calls whose text is not a path", () => {
  const source = `export const label = (a: number, b: number) => { t("hello"); log("users/" + a); return a + b; };`;
  const [label] = analyzeSource("api.ts", source);
  assert.equal("endpoint" in label, false);
});
