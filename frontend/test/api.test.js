import test from "node:test";
import assert from "node:assert/strict";
import { createApi, ApiError } from "../src/services/api.js";
const reply = (status, data = null, message = "test") =>
  new Response(JSON.stringify({ success: status < 400, data, message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
test("sends JSON and cookies", async () => {
  const api = createApi({
    origin: "https://example.test",
    fetcher: async (url, o) => {
      assert.equal(url, "https://example.test/api/v1/users/login");
      assert.equal(o.credentials, "include");
      assert.equal(o.headers["Content-Type"], "application/json");
      assert.deepEqual(JSON.parse(o.body), {
        email: "a@b.test",
        password: "secret",
      });
      return reply(200, { user: {} });
    },
  });
  await api.request("/users/login", {
    method: "POST",
    body: { email: "a@b.test", password: "secret" },
    public: true,
  });
});
test("multipart request lets browser set boundary", async () => {
  const form = new FormData();
  form.append("content", "hello");
  const api = createApi({
    fetcher: async (_, o) => {
      assert.equal(o.body, form);
      assert.equal(o.headers["Content-Type"], undefined);
      return reply(200, {});
    },
  });
  await api.request("/messages/send/abc", { method: "POST", body: form });
});
test("concurrent 401 responses share one refresh", async () => {
  let valid = false,
    refreshes = 0;
  const api = createApi({
    fetcher: async (url) => {
      if (url.endsWith("/refresh-token")) {
        refreshes++;
        await new Promise((r) => setTimeout(r, 10));
        valid = true;
        return reply(200, {});
      }
      return valid ? reply(200, { ok: true }) : reply(401);
    },
  });
  const [a, b] = await Promise.all([
    api.request("/messages/one"),
    api.request("/messages/two"),
  ]);
  assert.equal(refreshes, 1);
  assert.equal(a.data.ok, true);
  assert.equal(b.data.ok, true);
});
test("public login failure never refreshes", async () => {
  let calls = 0;
  const api = createApi({
    fetcher: async () => {
      calls++;
      return reply(401, null, "Invalid credentials");
    },
  });
  await assert.rejects(
    api.request("/users/login", { method: "POST", public: true }),
    (e) => e instanceof ApiError && e.status === 401,
  );
  assert.equal(calls, 1);
});
test("expired refresh clears authenticated UI", async () => {
  let expired = 0;
  const api = createApi({ fetcher: async () => reply(401) });
  api.onExpired(() => expired++);
  await assert.rejects(api.request("/users/profile"), (e) => e.status === 401);
  assert.equal(expired, 1);
});
test("network errors do not clear authentication", async () => {
  let expired = 0;
  const api = createApi({
    fetcher: async () => {
      throw new TypeError("network");
    },
  });
  api.onExpired(() => expired++);
  await assert.rejects(api.request("/users/profile"), (e) => e.status === 0);
  assert.equal(expired, 0);
});
test("aborted search surfaces AbortError", async () => {
  const c = new AbortController();
  c.abort();
  const api = createApi({
    fetcher: async (_, o) => {
      assert.equal(o.signal.aborted, true);
      throw new Error("aborted");
    },
  });
  await assert.rejects(
    api.request("/users/search?q=a", { signal: c.signal }),
    (e) => e.name === "AbortError",
  );
});
