import type { ApiResult } from "./api";

async function parse<T>(res: Response): Promise<ApiResult<T>> {
  try {
    return (await res.json()) as ApiResult<T>;
  } catch {
    return { ok: false, code: "bad_response", errors: { form: `The server returned an unexpected response (${res.status}).` } };
  }
}

const NETWORK: ApiResult<never> = { ok: false, code: "network", errors: { form: "Could not reach the server. Check your connection and try again." } };

export async function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    return await parse<T>(await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  } catch {
    return NETWORK;
  }
}

export async function postForm<T>(url: string, form: FormData): Promise<ApiResult<T>> {
  try {
    return await parse<T>(await fetch(url, { method: "POST", body: form }));
  } catch {
    return NETWORK;
  }
}
