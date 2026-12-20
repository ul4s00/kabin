/** Sahte fetch: kuyruğa alınmış yanıtları sırayla döndürür ve istekleri kaydeder. */
export interface Recorded { url: string; method: string; headers: Record<string, string>; body: unknown }
export type Reply = { status: number; body?: unknown } | 'network' | 'hang';

export function fakeFetch(replies: Reply[] | ((r: Recorded) => Reply)) {
  const requests: Recorded[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rec: Recorded = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    requests.push(rec);
    const r = typeof replies === 'function' ? replies(rec) : replies.shift() ?? { status: 204 };
    if (r === 'network') throw new TypeError('Failed to fetch');
    if (r === 'hang') {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    const text = r.body === undefined ? null : JSON.stringify(r.body);
    return new Response(r.status === 204 ? null : text, { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { impl, requests };
}
