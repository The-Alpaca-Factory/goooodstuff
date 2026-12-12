// Workers supports AsyncLocalStorage under the nodejs_als flag; the worker config loads no Node types.
declare module 'node:async_hooks' {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, callback: () => R): R;
    getStore(): T | undefined;
  }
}
