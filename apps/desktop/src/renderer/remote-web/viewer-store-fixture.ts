export function inMemoryIdb(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(structuredClone(initial)));
  const db = {
    close() {},
    transaction() {
      const tx = {
        oncomplete: () => {},
        onabort: () => {},
        objectStore: () => ({
          get: (key: string) => {
            const read = { result: structuredClone(data.get(key)), onsuccess: () => {} };
            queueMicrotask(() => read.onsuccess());
            return read;
          },
          put: (item: unknown, key: string) => {
            data.set(key, structuredClone(item));
            return { result: key };
          },
          add: (item: unknown, key: string) => {
            if (data.has(key)) throw new Error('ConstraintError');
            data.set(key, structuredClone(item));
            return { result: key };
          },
          delete: (key: string) => {
            data.delete(key);
            return { result: undefined };
          },
        }),
      };
      setTimeout(() => tx.oncomplete(), 0);
      return tx;
    },
  };
  return {
    open: () => {
      const request = { result: db, onsuccess: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
}
