// postgrest-js takes `error.message` from the body, and callers read an empty one as success.
export function nameEmptyErrors(fetchFn: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await fetchFn(input, init);
    if (response.status < 400) return response;
    const url = input instanceof Request ? input.url : String(input);
    if (!new URL(url).pathname.startsWith('/rest/v1/')) return response;
    const body = (await response.clone().text()).trim();
    // postgrest-js reads a blank 404 as an empty success
    if (response.status === 404 && !body) return response;
    let sent: { message?: unknown } | null = null;
    if (body) {
      try {
        sent = JSON.parse(body) as { message?: unknown };
      } catch {
        return response;
      }
    }
    if (typeof sent?.message === 'string' && sent.message) return response;
    const message = `The server returned an error (${response.status}).`;
    return new Response(JSON.stringify({ ...sent, message }), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
