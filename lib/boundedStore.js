const DEFAULT_MAX = 5000;
const DEFAULT_TTL = 6 * 60 * 60 * 1000;

function createBoundedMap({ max = DEFAULT_MAX, ttl = DEFAULT_TTL } = {}) {
  const store = new Map();

  function sweep(now) {
    for (const [key, entry] of store) {
      if (entry.expireAt <= now) store.delete(key);
      else break;
    }
  }

  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (entry.expireAt <= Date.now()) {
        store.delete(key);
        return undefined;
      }
      return entry.value;
    },

    set(key, value) {
      const now = Date.now();
      sweep(now);

      store.delete(key);
      store.set(key, { value, expireAt: now + ttl });

      while (store.size > max) {
        const oldest = store.keys().next().value;
        store.delete(oldest);
      }

      return value;
    },

    has(key) {
      return this.get(key) !== undefined;
    },

    delete(key) {
      return store.delete(key);
    },

    get size() {
      return store.size;
    },
  };
}

function createBoundedSet({ max = DEFAULT_MAX, ttl = DEFAULT_TTL } = {}) {
  const map = createBoundedMap({ max, ttl });

  return {
    has(key) {
      return map.get(key) === true;
    },
    add(key) {
      map.set(key, true);
      return this;
    },
    delete(key) {
      return map.delete(key);
    },
    get size() {
      return map.size;
    },
  };
}

export { createBoundedMap, createBoundedSet };
