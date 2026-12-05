// Example API files offered in the playground. The first one is rendered at build time.
export const presets = [
  {
    id: "users",
    label: "fetch",
    source: `export const getUser = async (id: string) => {
  const res = await fetch(\`/api/users/\${id}\`);
  return (await res.json()) as { id: string; name: string };
};

export const createUser = async (name: string) =>
  ({ id: "new-user", name });

export const listPosts = async (cursor: number = 0) =>
  ({ posts: [{ id: cursor, title: "Hello" }], nextCursor: cursor + 1 });
`,
  },
  {
    id: "axios",
    label: "axios",
    source: `import { http } from "../http";

type Order = { id: string; status: "open" | "paid" };

export const searchOrders = (query: string, page = 1) =>
  http.get<Order[]>("/orders", { params: { query, page } }).then((r) => r.data);

export const updateOrder = (id: string, patch: Partial<Order>) =>
  http.patch<Order>(\`/orders/\${id}\`, patch).then((r) => r.data);

export const deleteOrder = (id: string) => http.delete(\`/orders/\${id}\`);
`,
  },
  {
    id: "declarations",
    label: "function",
    source: `export async function fetchProfile() {
  return { name: "Ada", plan: "free" as const };
}

export async function login(email: string, password: string) {
  return { token: "..." };
}

async function internalHelper() {
  return 1;
}
`,
  },
];
