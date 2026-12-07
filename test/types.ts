import {
  QueryClient,
  useQuery,
  useSuspenseQuery,
  useInfiniteQuery,
  useMutation,
  skipToken,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  queryOption,
  mutationOption,
  infiniteOption,
  RQH_KEY_VERSION,
  TemplateContract,
  withDefaults,
  withInvalidation,
} from "../dist/index.js";

const client = new QueryClient();
const user = queryOption(["user"], async (id: string) => ({
  id,
  name: "Name",
}));
const options = user("1");
const cached = client.getQueryData(options.queryKey);
const cacheShape: { id: string; name: string } | undefined = cached;
const fetched: Promise<{ id: string; name: string }> =
  client.fetchQuery(options);
const selected = user.withOptions({ select: (data) => data.name }, "1");
const selectedData: string | undefined = useQuery(selected).data;
const initialized: string = useQuery(
  user.withOptions(
    {
      initialData: { id: "1", name: "Initial" },
      select: (data) => data.name,
    },
    "1",
  ),
).data;
const suspenseData: string = useSuspenseQuery(selected).data;
const err: Error | null = useQuery(options).error;
useQuery({ ...options, queryFn: Math.random() ? options.queryFn : skipToken });
user.withOptions(
  {
    queryFn: ({ client, signal, args }) => {
      client.getQueryData(["another"]);
      signal.throwIfAborted();
      return { id: args[0], name: "Name" };
    },
  },
  "1",
);
// @ts-expect-error query argument types must be preserved
user(1);
// @ts-expect-error cached data is associated with the function result
const wrongCache: string | undefined = cached;

const pages = infiniteOption(["items"], (params: { page: number }) => ({
  next: params.page + 1,
  items: ["a"],
}));
const paged = pages.withOptions(
  {
    initialPageParam: 0,
    pageParamToArgs: (page, [params]) => [{ ...params, page }],
    getNextPageParam: (last) => (last.next < 3 ? last.next : undefined),
    maxPages: 2,
  },
  { page: 0 },
);
const infiniteData:
  InfiniteData<{ next: number; items: string[] }, number> | undefined =
  useInfiniteQuery(paged).data;
const names = pages.withOptions(
  {
    initialPageParam: 0,
    getNextPageParam: (last) => last.next,
    select: (data) => data.pages.flatMap((p) => p.items),
  },
  { page: 0 },
);
const selectedPages: string[] | undefined = useInfiniteQuery(names).data;
client.fetchInfiniteQuery(paged);

const arrayMutation = mutationOption(["save"], (ids: string[]) => ids.length);
mutationOption(["array"], (ids: string[]) => ids.length, {
  // @ts-expect-error single arrays use single-variable mode, not tuple mode
  variablesMode: "tuple",
});
useMutation(arrayMutation()).mutate(["a"]);
const optional = mutationOption(["optional"], (id?: string) => id ?? "none");
useMutation(optional()).mutate();
const noargs = mutationOption(["noargs"], () => 1);
useMutation(noargs()).mutate();
const tuple = mutationOption(
  ["multi"],
  (id: string, active: boolean) => ({ id, active }),
  { variablesMode: "tuple" },
);
useMutation(tuple()).mutate(["1", true]);
// @ts-expect-error multiple parameters require explicit argument mapping
mutationOption(["bad"], (id: string, active: boolean) => id);
// @ts-expect-error array payload must be an array
useMutation(arrayMutation()).mutate("a");
const optimistic = arrayMutation.withOptions({
  onMutate: (ids) => ({ previous: ids.length }),
  onError: (_error, _variables, rollback, context) => {
    const previous: number | undefined = rollback?.previous;
    context.client.getQueryData(["saved"]);
  },
  mutationFn: ({ args, client }) => {
    client.getQueryData(["saved"]);
    return args[0].length;
  },
});
useMutation(optimistic);

// ---- First-arg mode tests ----
const firstArg = mutationOption(
  ["first"],
  (body: { name: string }, config?: { signal?: AbortSignal }) => body.name,
  { variablesMode: "first-arg" },
);
useMutation(firstArg()).mutate({ name: "a" });
// @ts-expect-error first-arg mode expects an object, not an array
useMutation(firstArg()).mutate([{ name: "a" }]);
// @ts-expect-error second parameter is required (not optional or rest)
mutationOption(["bad-first"], (id: string, active: boolean) => id, {
  variablesMode: "first-arg",
});
// rest-parameter case that must compile
mutationOption(["rest"], (id: string, ...tags: string[]) => id, {
  variablesMode: "first-arg",
});

// Version constant
const version: "2" = RQH_KEY_VERSION;

// Explicit three type arguments must still compile
mutationOption<[string, boolean], string, { id: string; active: boolean }>(
  ["mapped"],
  (id: string, active: boolean) => id,
  { mapVariablesToArgs: (v) => [v.id, v.active] },
);

// Verify built-in helpers satisfy TemplateContract
({ queryOption, mutationOption, infiniteOption }) satisfies TemplateContract;

// ---- Type tests for extras.ts ----
const original = queryOption(["k"], async (id: string) => id);
const withDefaultsResult = withDefaults(original, { staleTime: 1 });
const _checkDefaults: typeof original = withDefaultsResult;

const originalMutation = mutationOption(["k"], async (id: string) => id);
const withInvalidationResult = withInvalidation(originalMutation, [["a"]]);
const _checkInvalidation: typeof originalMutation = withInvalidationResult;
