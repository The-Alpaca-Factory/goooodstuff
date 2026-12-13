// A unit test that forgets to stub fetch must fail, not reach a real API such as Slip2Go and spend its tokens (#430).
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);
  throw new Error(
    `Unit tests must not make network calls: stub fetch for ${url}`,
  );
}) as typeof fetch;
