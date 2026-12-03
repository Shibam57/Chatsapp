export const backendOrigin = (import.meta.env?.VITE_BACKEND_URL || "").replace(
  /\/+$/,
  "",
);
export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}
export function createApi({
  fetcher = globalThis.fetch,
  origin = backendOrigin,
  lock = globalThis.navigator?.locks,
} = {}) {
  let refreshing,
    generation = 0,
    expired = () => {};
  async function raw(
    path,
    { method = "GET", body, signal, timeout = 30000 } = {},
  ) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, timeout);
    try {
      const form = body instanceof FormData;
      const res = await fetcher(`${origin}/api/v1${path}`, {
        method,
        credentials: "include",
        headers: {
          Accept: "application/json",
          ...(body !== undefined && !form
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body:
          body === undefined ? undefined : form ? body : JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success)
        throw new ApiError(
          data?.message || `Request failed (${res.status})`,
          res.status,
        );
      return data;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      throw new ApiError(
        controller.signal.aborted
          ? "Request timed out. Please try again."
          : "Unable to reach the server. Check your connection.",
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
  function refresh() {
    if (refreshing) return refreshing;
    const epoch = generation;
    const work = async () => {
      if (epoch !== generation) throw new ApiError("Session changed", 401);
      // Another tab may have refreshed while this tab was waiting for the lock.
      try {
        await raw("/users/profile");
        return;
      } catch (err) {
        if (err.status !== 401) throw err;
      }
      await raw("/users/refresh-token", { method: "POST" });
    };
    const promise = Promise.resolve()
      .then(() =>
        lock?.request ? lock.request("chatverse-session", work) : work(),
      )
      .catch((err) => {
        if (err.status === 401 && epoch === generation) expired();
        throw err;
      })
      .finally(() => {
        if (refreshing === promise) refreshing = undefined;
      });
    refreshing = promise;
    return promise;
  }
  async function request(path, options = {}) {
    const epoch = generation;
    try {
      return await raw(path, options);
    } catch (err) {
      if (err.status !== 401 || options.public || epoch !== generation)
        throw err;
      await refresh();
      if (epoch !== generation || options.signal?.aborted)
        throw new DOMException("Aborted", "AbortError");
      try {
        return await raw(path, options);
      } catch (next) {
        if (next.status === 401 && epoch === generation) expired();
        throw next;
      }
    }
  }
  // Serialize login/logout with refresh where Web Locks is available.
  async function sessionRequest(path, options) {
    generation++;
    const pending = refreshing;
    if (pending) await pending.catch(() => {});
    const run = () => raw(path, options);
    return lock?.request ? lock.request("chatverse-session", run) : run();
  }
  return {
    request,
    refresh,
    sessionRequest,
    onExpired(fn) {
      expired = fn;
      return () => {
        if (expired === fn) expired = () => {};
      };
    },
    invalidate() {
      generation++;
    },
  };
}
export const api = createApi();
