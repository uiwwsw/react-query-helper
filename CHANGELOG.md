# Changelog

## 2.3.0

All opt-in; default output is unchanged. See [Invalidation, Defaults, Routes and Mocks](docs/REFERENCE_EN.md#invalidation-defaults-routes-and-mocks).

- `/** @invalidates getUser, listUsers */` above an API function (or `template.invalidates`) makes the generated mutation option invalidate those keys on success. `*` is the whole file. Unknown names fail generation.
- `template.fileKeys: true` exports one `<file>FileKey` prefix per generated file.
- `template.defaultOptions: { query, infinite, mutation }` puts shared JSON options such as `staleTime` and `retry` into every generated option; `.withOptions()` overrides them.
- `routes: true` writes `rqhRoutes.ts`, pairing each generated key with the method and path its API function calls. New exports `keysForPath`, `routeMatcher` and `matchRoutePath`; `routeMatcher(rqhRoutes)` fits the `match` option of next-test-mode's `createQueryRefresh`.
- `mocks: { dir }` creates a next-test-mode mock file per API file (never overwritten) and reports `defineMock`/`definePatch` paths that no API function calls; `generate --check` fails on them.
- New exports `withDefaults` and `withInvalidation` wrap any option factory. The analyzer's `FunctionInfo` gains optional `endpoint` and `invalidates`.

## 2.2.0

Upgrading from 1.x, especially with a custom helper module (`templateDir`). See the [upgrade guide](docs/MIGRATION_EN.md).

- `generate --adopt-legacy` takes over unmarked files that 1.x generated: it rewrites them with the ownership header and removes those without a source. Files containing anything 1.x did not write are still refused. The refusal message now lists the files and names the flag.
- `template.mutationVariables`: `"object"` (default, unchanged output), `"first-arg"` (the 1.x call style, `mutate(body)`) or `"tuple"`. `mutationOption` accepts `{ variablesMode: "first-arg" }`.
- With a custom `templateDir`, the CLI compiles sample calls against the module and reports a mismatch before the application is typechecked. `template.contractCheck` is `"warn"` (default), `"error"` or `"off"`.
- Export `TemplateContract`, `QueryOptionHelper`, `MutationOptionHelper` and `InfiniteOptionHelper` types for `satisfies` checks in a helper module.
- Export `RQH_KEY_VERSION`, which changes with the generated key shape, for use as a persisted-cache buster.

## 2.1.0

- Add `analyzeSource(fileName, text, config)` to `@uiwwsw/react-query-helper/core/analyzer`, which analyzes source text without reading a file. `analyzeFile` keeps its behavior.
- The demo site has a playground: paste API functions and see the generated keys and options, produced by the same analyzer, generator and Prettier formatting as `generate`.
- The npm page shows the English README; the Korean README moved to `README.ko.md`.

## 2.0.4

- README and package description position the tool as a generator of the TanStack Query layer from existing API functions, with fit and roadmap sections. No code changes.

## 2.0.3

- README leads with how the tool differs from OpenAPI generators and key factories. No code changes.

## 2.0.2

- Shorten the README to what works, what is not done, and how it compares with OpenAPI-based generators; move the details into docs/GUIDE.md. No code changes.

## 2.0.1

The v2.0.0 tag was not published to npm. This release includes all of the 2.0.0
changes below, including the breaking changes for applications upgrading from 1.x.

- Simplify Korean/English onboarding and move detailed configuration and recipes into reference guides.
- Introduce the Q symbol, light/dark README banners, and documented brand assets.
- Add regression tests for documentation links, SVG assets, and generated/typechecked README examples.
- Refresh release guidance and source-install examples for 2.0.1.

## 2.0.0

### Breaking Changes

- Require TanStack Query >=5.102.8 <6. Node 22 remains the minimum CLI runtime.
- Generated path keys now include filenames. Query/infinite keys use separate kind segments and nested argument tuples. Invalidate persisted 1.x caches and update manually constructed keys.
- Remove forced infinite cache/stale times and disabled focus refetching. QueryClient defaults now apply.
- Single-array mutation payloads are passed intact. Direct multi-argument helpers require an explicit mapper or tuple mode.
- Refuse to overwrite output without this generator's ownership marker. Move legacy generated files aside and regenerate.
- Built-in generation rejects private imports, invalid identifiers, duplicate names and invalid configuration.

### Fixed

- Starter configs no longer reference missing plugins or assume an application alias.
- Correct InfiniteData, pageParam, select, default error, cache data-tag and optimistic rollback inference.
- Forward query/mutation context, including QueryClient and AbortSignal, to custom callbacks.
- Convert synchronous callback failures to rejected promises.
- Support default/local alias exports, skip ambient declarations and duplicate overload signatures.
- Preserve optional multi-argument mutation fields and handle rest/destructured parameters using tuples.
- Include source filenames in cache prefixes and avoid unused/colliding helper imports.
- Honor empty artifact lists and provide per-function artifact selection.
- Load TypeScript/CommonJS configs and plugins with relative imports through Jiti; validate options and plugin contracts.
- Exclude output directories from source scans; support standard ignore globs; detect symlink and output collisions.
- Reconcile only owned stale files after a successful analysis, avoid unchanged writes, serialize watch passes and recover after errors.
- Wait for watcher readiness and reconcile startup edits before announcing that watch is active.
- Report generation failures with nonzero exit codes; add explicit config selection and read-only output checks.

### Maintenance

- Replace the Bun-only build with a Node/esbuild build; preserve a browser-safe runtime and NodeNext-compatible declarations.
- Use one npm lockfile; remove obsolete scripts, the fs placeholder dependency and Bun ambient types.
- Add runtime, CLI, emitted-code, type-inference and installed-package tests.
- Add Node 22/24 CI and pre-publish tests, consumer checks, tag/version validation and provenance.
- Rewrite Korean/English documentation with usage, limitations and migration steps.
