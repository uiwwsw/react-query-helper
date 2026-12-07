type Factory = ((...args: never[]) => object) & {
  withOptions?: (...args: never[]) => object;
};
type Callbacks = {
  onSuccess?: (...args: unknown[]) => unknown;
};

/** Keeps the factory's call shape and `withOptions`, and maps every result. */
function wrap<F extends Factory>(factory: F, map: (result: object) => object) {
  const wrapped = ((...args: never[]) => map(factory(...args))) as F;
  Object.assign(wrapped, factory);
  if (typeof factory.withOptions === "function")
    wrapped.withOptions = (...args: never[]) =>
      map(factory.withOptions!(...args));
  return wrapped;
}

/** Adds options under the ones the factory sets; `withOptions` still wins. */
export const withDefaults = <F extends Factory>(
  factory: F,
  defaults: object,
): F => wrap(factory, (result) => ({ ...defaults, ...result }));

/** Invalidates the given query keys when the mutation succeeds. */
export const withInvalidation = <F extends Factory>(
  factory: F,
  keys: readonly (readonly unknown[])[],
): F =>
  wrap(factory, (result: Callbacks) => ({
    ...result,
    // TanStack passes (data, variables, onMutateResult, context).
    onSuccess: async (...args: unknown[]) => {
      const client = (
        args[3] as
          | {
              client?: {
                invalidateQueries: (filters: {
                  queryKey: readonly unknown[];
                }) => unknown;
              };
            }
          | undefined
      )?.client;
      await Promise.all([
        ...(client
          ? keys.map((queryKey) => client.invalidateQueries({ queryKey }))
          : []),
        result.onSuccess?.(...args),
      ]);
    },
  }));

export type RqhRoute = {
  readonly key: readonly unknown[];
  readonly name: string;
  readonly source: string;
  readonly method: string;
  readonly path: string;
};

function normalizePath(path: string): string[] {
  const cleaned = path.split("?")[0]!.split("#")[0]!.replace(/\/$/, "");
  if (!cleaned) return [];
  return cleaned.split("/").filter(Boolean);
}

function matchSegment(pattern: string, pathSegment: string): boolean {
  if (pattern === "*") return true;
  if (pattern.startsWith(":") || pathSegment.startsWith(":")) return true;
  return pattern === pathSegment;
}

export function matchRoutePath(pattern: string, pathname: string): boolean {
  const patternSegments = normalizePath(pattern);
  const pathSegments = normalizePath(pathname);

  if (patternSegments.length === 0 && pathSegments.length === 0) return true;

  let i = 0;
  for (; i < patternSegments.length && i < pathSegments.length; i++) {
    const p = patternSegments[i]!;
    const s = pathSegments[i]!;
    if (p === "*") return true;
    if (!matchSegment(p, s)) return false;
  }

  if (i < patternSegments.length) {
    return patternSegments[i] === "*" && i === patternSegments.length - 1;
  }

  return i === pathSegments.length;
}

export function keysForPath(
  routes: readonly RqhRoute[],
  pathname: string,
  options?: { method?: string },
): (readonly unknown[])[] {
  const matchedKeys: (readonly unknown[])[] = [];
  for (const route of routes) {
    if (
      options?.method &&
      route.method.toUpperCase() !== options.method.toUpperCase()
    ) {
      continue;
    }
    if (matchRoutePath(route.path, pathname)) {
      matchedKeys.push(route.key);
    }
  }
  return matchedKeys;
}

function isPrefix(
  key: readonly unknown[],
  queryKey: readonly unknown[],
): boolean {
  if (key.length > queryKey.length) return false;
  for (let i = 0; i < key.length; i++) {
    const a = key[i];
    const b = queryKey[i];
    if (
      typeof a === "object" &&
      typeof b === "object" &&
      a !== null &&
      b !== null
    ) {
      if (JSON.stringify(a) !== JSON.stringify(b)) return false;
    } else if (a !== b) {
      return false;
    }
  }
  return true;
}

export function routeMatcher(
  routes: readonly RqhRoute[],
  options?: { method?: string },
) {
  const method = options?.method ?? "GET";
  return (
    query: { readonly queryKey: readonly unknown[] },
    change: { readonly paths: readonly string[] },
  ): boolean => {
    for (const path of change.paths) {
      const matchedKeys = keysForPath(routes, path, { method });
      for (const key of matchedKeys) {
        if (isPrefix(key, query.queryKey)) {
          return true;
        }
      }
    }
    return false;
  };
}
