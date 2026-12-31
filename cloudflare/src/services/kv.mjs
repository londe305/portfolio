export class KVService {
  constructor(namespace) {
    this.namespace = namespace;
  }

  get(key) {
    if (!this.namespace) return Promise.resolve(null);
    return this.namespace.get(key);
  }

  put(key, value, options) {
    if (!this.namespace) return Promise.resolve();
    return this.namespace.put(key, value, options);
  }

  delete(key) {
    if (!this.namespace) return Promise.resolve();
    return this.namespace.delete(key);
  }
}
