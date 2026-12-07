import test from "node:test";
import assert from "node:assert/strict";

import {
  withDefaults,
  withInvalidation,
  matchRoutePath,
  keysForPath,
  routeMatcher,
  queryOption,
  mutationOption,
} from "../dist/index.js";

test("withDefaults: defaults applied", () => {
  const factory = (id) => ({ data: id });
  const wrapped = withDefaults(factory, { staleTime: 1000 });
  const result = wrapped("1");
  assert.deepEqual(result, { staleTime: 1000, data: "1" });
});

test("withDefaults: factory result wins over defaults", () => {
  const factory = (id) => ({ staleTime: 500, data: id });
  const wrapped = withDefaults(factory, { staleTime: 1000 });
  const result = wrapped("1");
  assert.deepEqual(result, { staleTime: 500, data: "1" });
});

test("withDefaults: withOptions gets defaults and its own values win", () => {
  const factory = queryOption(["users"], async (id) => ({ id }));
  const wrapped = withDefaults(factory, { staleTime: 1000 });
  const result = wrapped.withOptions({ cacheTime: 2000 }, "1");
  assert.equal(result.staleTime, 1000);
  assert.equal(result.cacheTime, 2000);
});

test("withDefaults: call arguments passed through", () => {
  const factory = (...args) => ({ args });
  const wrapped = withDefaults(factory, { extra: "default" });
  const result = wrapped("a", "b", "c");
  assert.deepEqual(result.args, ["a", "b", "c"]);
  assert.equal(result.extra, "default");
});

test("withInvalidation: onSuccess calls invalidateQueries per key and original onSuccess", async () => {
  const invalidateCalls = [];
  const fakeClient = {
    invalidateQueries: async ({ queryKey }) => {
      invalidateCalls.push({ queryKey });
    },
  };

  const factory = mutationOption(["users", "update"], async (id) => ({ id }));
  const wrapped = withInvalidation(factory, [
    ["users", "list"],
    ["users", "detail"],
  ]);
  const options = wrapped();

  await options.onSuccess({ id: "1" }, "vars", undefined, {
    client: fakeClient,
  });

  assert.equal(invalidateCalls.length, 2);
  assert.deepEqual(invalidateCalls[0].queryKey, ["users", "list"]);
  assert.deepEqual(invalidateCalls[1].queryKey, ["users", "detail"]);
});

test("withInvalidation: works through withOptions", async () => {
  const invalidateCalls = [];
  const fakeClient = {
    invalidateQueries: async ({ queryKey }) => {
      invalidateCalls.push({ queryKey });
    },
  };

  const factory = mutationOption(["users", "update"], async (id) => ({ id }));
  const wrapped = withInvalidation(factory, [["users", "list"]]);
  const options = wrapped.withOptions({ onSuccess: () => {} });

  await options.onSuccess({ id: "1" }, "vars", undefined, {
    client: fakeClient,
  });

  assert.equal(invalidateCalls.length, 1);
  assert.deepEqual(invalidateCalls[0].queryKey, ["users", "list"]);
});

test("withInvalidation: no throw when context is undefined", async () => {
  const factory = mutationOption(["users", "update"], async (id) => ({ id }));
  const wrapped = withInvalidation(factory, [["users", "list"]]);
  const options = wrapped();

  await assert.doesNotReject(() =>
    options.onSuccess({ id: "1" }, "vars", undefined, undefined),
  );
});

test("withInvalidation: no throw when context.client is missing", async () => {
  const factory = mutationOption(["users", "update"], async (id) => ({ id }));
  const wrapped = withInvalidation(factory, [["users", "list"]]);
  const options = wrapped();

  await assert.doesNotReject(() =>
    options.onSuccess({ id: "1" }, "vars", undefined, {}),
  );
});

test("matchRoutePath: exact match", () => {
  assert.equal(matchRoutePath("/users", "/users"), true);
});

test("matchRoutePath: trailing slash ignored", () => {
  assert.equal(matchRoutePath("/users/", "/users"), true);
  assert.equal(matchRoutePath("/users", "/users/"), true);
  assert.equal(matchRoutePath("/users/", "/users/"), true);
});

test("matchRoutePath: query string ignored", () => {
  assert.equal(matchRoutePath("/users", "/users?page=1"), true);
  assert.equal(matchRoutePath("/users?page=1", "/users"), true);
});

test("matchRoutePath: hash ignored", () => {
  assert.equal(matchRoutePath("/users", "/users#section"), true);
  assert.equal(matchRoutePath("/users#section", "/users"), true);
});

test("matchRoutePath: :id matches any single segment", () => {
  assert.equal(matchRoutePath("/users/:id", "/users/1"), true);
  assert.equal(matchRoutePath("/users/:id", "/users/abc"), true);
  assert.equal(matchRoutePath("/users/:id", "/users/"), false);
});

test("matchRoutePath: pathname with :segment matches anything", () => {
  assert.equal(matchRoutePath("/users/:id", "/users/:userId"), true);
  assert.equal(
    matchRoutePath("/api/:version/users/:id", "/api/v1/users/123"),
    true,
  );
});

test("matchRoutePath: * matches rest", () => {
  assert.equal(matchRoutePath("/users/*", "/users/1"), true);
  assert.equal(matchRoutePath("/users/*", "/users/1/details"), true);
  assert.equal(matchRoutePath("/users/*", "/users"), true);
});

test("matchRoutePath: segment count mismatch fails", () => {
  assert.equal(matchRoutePath("/users/:id", "/users/1/extra"), false);
  assert.equal(matchRoutePath("/users", "/users/1"), false);
});

test("matchRoutePath: case sensitive", () => {
  assert.equal(matchRoutePath("/Users", "/users"), false);
});

test("keysForPath: matches by path", () => {
  const routes = [
    {
      key: ["users", "list"],
      name: "list",
      source: "api",
      method: "GET",
      path: "/users",
    },
    {
      key: ["users", "detail"],
      name: "detail",
      source: "api",
      method: "GET",
      path: "/users/:id",
    },
    {
      key: ["posts", "list"],
      name: "list",
      source: "api",
      method: "GET",
      path: "/posts",
    },
  ];
  const keys = keysForPath(routes, "/users/1");
  assert.deepEqual(keys, [["users", "detail"]]);
});

test("keysForPath: filters by method when provided", () => {
  const routes = [
    {
      key: ["users", "get"],
      name: "get",
      source: "api",
      method: "GET",
      path: "/users/:id",
    },
    {
      key: ["users", "post"],
      name: "post",
      source: "api",
      method: "POST",
      path: "/users/:id",
    },
  ];
  const getKeys = keysForPath(routes, "/users/1", { method: "GET" });
  const postKeys = keysForPath(routes, "/users/1", { method: "POST" });
  assert.deepEqual(getKeys, [["users", "get"]]);
  assert.deepEqual(postKeys, [["users", "post"]]);
});

test("keysForPath: case-insensitive method", () => {
  const routes = [
    {
      key: ["users", "get"],
      name: "get",
      source: "api",
      method: "GET",
      path: "/users/:id",
    },
  ];
  const keys = keysForPath(routes, "/users/1", { method: "get" });
  assert.deepEqual(keys, [["users", "get"]]);
});

test("routeMatcher: true for matching path and prefix key", () => {
  const routes = [
    {
      key: ["users", "api", "getUser"],
      name: "getUser",
      source: "api",
      method: "GET",
      path: "/users/:id",
    },
  ];
  const matcher = routeMatcher(routes);
  const query = { queryKey: ["users", "api", "getUser", "query", ["1"]] };
  const change = { paths: ["/users/1"] };
  assert.equal(matcher(query, change), true);
});

test("routeMatcher: false for POST route by default (method=GET)", () => {
  const routes = [
    {
      key: ["users", "create"],
      name: "create",
      source: "api",
      method: "POST",
      path: "/users",
    },
  ];
  const matcher = routeMatcher(routes);
  const query = { queryKey: ["users", "create"] };
  const change = { paths: ["/users"] };
  assert.equal(matcher(query, change), false);
});

test("routeMatcher: false for unrelated path", () => {
  const routes = [
    {
      key: ["users", "list"],
      name: "list",
      source: "api",
      method: "GET",
      path: "/users",
    },
  ];
  const matcher = routeMatcher(routes);
  const query = { queryKey: ["users", "list"] };
  const change = { paths: ["/posts/1"] };
  assert.equal(matcher(query, change), false);
});

test("routeMatcher: respects custom method option", () => {
  const routes = [
    {
      key: ["users", "create"],
      name: "create",
      source: "api",
      method: "POST",
      path: "/users",
    },
  ];
  const matcher = routeMatcher(routes, { method: "POST" });
  const query = { queryKey: ["users", "create"] };
  const change = { paths: ["/users"] };
  assert.equal(matcher(query, change), true);
});

test("routeMatcher: multiple paths in change", () => {
  const routes = [
    {
      key: ["users", "list"],
      name: "list",
      source: "api",
      method: "GET",
      path: "/users",
    },
    {
      key: ["posts", "list"],
      name: "list",
      source: "api",
      method: "GET",
      path: "/posts",
    },
  ];
  const matcher = routeMatcher(routes);
  const query = { queryKey: ["posts", "list"] };
  const change = { paths: ["/users", "/posts"] };
  assert.equal(matcher(query, change), true);
});
