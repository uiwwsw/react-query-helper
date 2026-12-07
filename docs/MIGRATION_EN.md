# Upgrading from 1.x to 2.x

[Back to README](../README.md) · [한국어](MIGRATION.md) · [Reference](REFERENCE_EN.md) · [Changelog](../CHANGELOG.md)

This guide is for applications on 1.x, including those that point `templateDir` at
their own helper module. The steps can be done one at a time; the application
typechecks after each one.

[Before you start](#before-you-start) · [Old generated files](#1-take-over-the-old-generated-files) · [Custom helper modules](#2-custom-helper-modules) · [Mutation variables](#3-mutation-variables) · [Query keys](#4-query-keys-and-persisted-caches) · [Defaults](#5-defaults-that-are-no-longer-forced)

## Before you start

- Node 22 or newer, TanStack Query 5.102.8 or newer.
- Install 2.2.0 or newer. `--adopt-legacy`, `mutationVariables`, `RQH_KEY_VERSION`
  and the helper-module check described here are not in 2.0 and 2.1.

## 1. Take over the old generated files

Files written by 1.x carry no ownership header, so 2.x refuses to overwrite them:

```text
Refusing to overwrite 12 unowned file(s), for example: src/options/users/apiOptions.ts. If 1.x generated them, run generate --adopt-legacy; otherwise move them aside.
```

Run the generator once with `--adopt-legacy`:

```sh
npx react-query-helper generate --adopt-legacy
```

A file is taken over only if every statement in it is something 1.x wrote: imports,
`export const <name>Key = [...] as const`, helper calls of the form
`helper(<name>Key, <name>)`, and the `<name>MutationVariables` types from 1.3.
Such files are rewritten with the 2.x header, and those whose source file no longer
exists are removed. A file with anything else in it, for example a hand-written
function, is left alone and still reported as unowned.

After that run every file has the header, so the flag is not needed again. If the
output directory is not committed, keep the flag in the team's generate script until
everyone has run it once.

## 2. Custom helper modules

`templateDir` names the module that generated files import `queryOption`,
`mutationOption` and `infiniteOption` from. With your own module, the generated calls
have to match your function signatures. This is what 2.x generates:

| Function                                               | Generated call                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| Query, infinite query                                  | `helper(key, fn)`                                                  |
| Mutation with no or one parameter                      | `helper(key, fn)`                                                  |
| Mutation with several parameters, default (`"object"`) | `helper<Args, Result, Variables>(key, fn, { mapVariablesToArgs })` |
| Mutation with several parameters, `"first-arg"`        | `helper(key, fn, { variablesMode: "first-arg" })`                  |
| Mutation with several parameters, `"tuple"`            | `helper(key, fn, { variablesMode: "tuple" })`                      |

1.x always generated `helper(key, fn)`. A 1.x `mutationOption` therefore has two
type parameters and two parameters, and the default 2.x output fails on every
multi-parameter mutation with "Expected 2 type arguments, but got 3".

### The smallest change: keep the 1.x call style

If your helper passes the mutation variables to the API function as its first
argument, set `mutationVariables: "first-arg"` ([section 3](#3-mutation-variables))
and accept the third argument:

```ts
// before (1.x)
export const mutationOption =
  <TArgs extends unknown[], TResult>(
    key: readonly unknown[],
    fn: (...args: TArgs) => Promise<TResult>,
  ) =>
  () => ({
    mutationKey: key,
    mutationFn: (variables: TArgs[0]) =>
      fn(...([variables] as unknown as TArgs)),
  });
```

```ts
// after: one added parameter, same behavior
export const mutationOption =
  <TArgs extends unknown[], TResult>(
    key: readonly unknown[],
    fn: (...args: TArgs) => Promise<TResult>,
    _config?: { variablesMode: "first-arg" | "tuple" },
  ) =>
  () => ({
    mutationKey: key,
    mutationFn: (variables: TArgs[0]) =>
      fn(...([variables] as unknown as TArgs)),
  });
```

### The full contract

To use the default object variables, take the third type parameter and the mapper:

```ts
import type { MutationVariables } from "@uiwwsw/react-query-helper";

export const mutationOption =
  <TArgs extends unknown[], TResult, TVariables = MutationVariables<TArgs>>(
    key: readonly unknown[],
    fn: (...args: TArgs) => Promise<TResult>,
    config?:
      | { mapVariablesToArgs: (variables: TVariables) => TArgs }
      | { variablesMode: "tuple" | "first-arg" },
  ) =>
  () => ({
    mutationKey: key,
    mutationFn: (variables: TVariables) => {
      const args =
        config && "mapVariablesToArgs" in config
          ? config.mapVariablesToArgs(variables)
          : config?.variablesMode === "tuple"
            ? (variables as unknown as TArgs)
            : ([variables] as unknown as TArgs);
      return fn(...args);
    },
  });
```

If your module only customizes queries, re-export the built-in mutation helper
instead of reimplementing it:

```ts
export { mutationOption } from "@uiwwsw/react-query-helper";
```

### Checking the module before `tsc`

The package exports the contract as types. Add this line to your helper module:

```ts
import type { TemplateContract } from "@uiwwsw/react-query-helper";

({ queryOption, mutationOption, infiniteOption }) satisfies TemplateContract;
```

`satisfies` checks the full contract: parameter and option types, and that
`mutationOption` accepts the third argument. A module that only handles
`{ variablesMode }`, like the smallest change above, does not satisfy it; that module
is correct only while your output contains no mapper calls. TypeScript also cannot
express "takes three type arguments" as an assignability rule.

The CLI covers both gaps. On `generate` and at `watch` start it compiles sample calls
against your module, using only the call forms your real output contains, and prints
what does not fit before any application code is typechecked.

```text
templateDir "@/lib/query/options" does not accept the helper calls this version generates:
  Expected 2 type arguments, but got 3.
```

| `template.contractCheck` | Behavior                                            |
| ------------------------ | --------------------------------------------------- |
| `"warn"` (default)       | Print the mismatch and generate anyway              |
| `"error"`                | Print the mismatch and exit 1 without writing files |
| `"off"`                  | Skip the check                                      |

The check reads the nearest `tsconfig.json` to resolve aliases. If the module cannot
be resolved from there (for example a solution-style `tsconfig.json` that only lists
references), the check is skipped with a note. It does not run for the built-in
helpers or with `customTemplatePath`.

## 3. Mutation variables

For an API function with several parameters, `template.mutationVariables` selects
what `mutate()` receives:

```ts
// libs/users/api.ts
export const updateUser = (
  body: { id: string; name: string },
  config?: RequestConfig,
) => http.put("/users/" + body.id, body, config);
export const moveUser = (id: string, teamId: string) =>
  http.post("/users/" + id + "/move", { teamId });
```

| Setting              | `updateUser`               | `moveUser`                          |
| -------------------- | -------------------------- | ----------------------------------- |
| `"object"` (default) | `mutate({ body, config })` | `mutate({ id, teamId })`            |
| `"first-arg"`        | `mutate(body)`             | `mutate({ id, teamId })` (fallback) |
| `"tuple"`            | `mutate([body, config])`   | `mutate([id, teamId])`              |

`"first-arg"` is the 1.x call style: the variables are the first parameter and the
rest are left out. It applies only where every later parameter is optional. Where
one is required, as in `moveUser`, that function uses the default form and the
generated file says so in a comment above it.

```ts
// rqh.config.ts
export default {
  sourceDir: "./libs",
  outputDir: "./src/options",
  template: { mutationVariables: "first-arg" },
} satisfies AutoQueryConfig;
```

A staged move to object variables: start with `"first-arg"` so existing call sites
keep compiling, change call sites feature by feature using `.withOptions({
mapVariablesToArgs })` where you want the new shape early, then remove the setting.

Functions with one parameter are the same in every mode: `mutate(body)`. A single
array parameter is passed as one argument and is no longer spread.

## 4. Query keys and persisted caches

| For `users/api.ts#getUser("1")` | 1.x                         | 2.x                                              |
| ------------------------------- | --------------------------- | ------------------------------------------------ |
| Key constant `getUserKey`       | `["users", "getUser"]`      | `["users", "api", "getUser"]`                    |
| Query key                       | `["users", "getUser", "1"]` | `["users", "api", "getUser", "query", ["1"]]`    |
| Infinite query key              | same as the query key       | `["users", "api", "getUser", "infinite", ["1"]]` |

Invalidation by the generated constant keeps working, because `getUserKey` is still
a prefix of both keys. Keys written by hand need the new shape.

A cache persisted by 1.x holds the old keys. `RQH_KEY_VERSION` changes whenever the
generated key shape changes, so it can be the persister's buster:

```ts
import { RQH_KEY_VERSION } from "@uiwwsw/react-query-helper";

persistQueryClient({ queryClient, persister, buster: RQH_KEY_VERSION });
```

If you already use a buster, append it: `buster: appVersion + "-" + RQH_KEY_VERSION`.
The constant describes the key shape of the generator and the built-in helpers. If
you change `keyStyle` or your own helper module builds keys differently, change your
part of the buster yourself.

## 5. Defaults that are no longer forced

1.x helpers set `gcTime: Infinity` and `refetchOnWindowFocus: false` on queries and
`staleTime: Infinity` on infinite queries. 2.x leaves these to your `QueryClient`.
To keep the old behavior, set it once:

```ts
new QueryClient({
  defaultOptions: {
    queries: { gcTime: Infinity, refetchOnWindowFocus: false },
  },
});
```

## Checklist

1. Install 2.2.0 or newer.
2. `npx react-query-helper generate --adopt-legacy`.
3. With a custom helper module: read the CLI's contract message, fix the module, or choose `mutationVariables: "first-arg"` and add the third parameter.
4. Typecheck. Fix hand-written keys.
5. Add `RQH_KEY_VERSION` to the persister buster, or clear persisted caches.
6. Set `QueryClient` defaults if you relied on the forced cache settings.
