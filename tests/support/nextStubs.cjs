const jar = new Map();

module.exports = {
  jar,
  cookies: async () => ({
    get: (name) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    set: () => undefined,
  }),
  headers: async () => new Headers(),
  unstable_cache: (run) => run,
  revalidatePath: () => undefined,
  revalidateTag: () => undefined,
  updateTag: () => undefined,
};
