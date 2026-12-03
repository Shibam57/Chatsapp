// Requires an explicitly supplied MongoDB test URI. Uses and drops only a random test database.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
test(
  "HTTP integration: accounts, sessions, direct chat, authorization and receipts",
  { skip: !process.env.TEST_MONGODB_URL, timeout: 120000 },
  async () => {
    const mongoose = require("mongoose");
    process.env.ACCESS_TOKEN_SECRET = "integration-access-" + randomUUID();
    process.env.REFRESH_TOKEN_SECRET = "integration-refresh-" + randomUUID();
    const dbName = "chat_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(process.env.TEST_MONGODB_URL, { dbName });
    const { server } = require("../src/app");
    try {
      await Promise.all([
        require("../src/models/user.model").init(),
        require("../src/models/message.model").init(),
        require("../src/models/session.model").init(),
      ]);
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      async function call(method, path, body, token, status = 200) {
        const res = await fetch(base + path, {
          method,
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            "Content-Type": "application/json",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const json = await res.json();
        assert.equal(res.status, status, JSON.stringify(json));
        return json;
      }
      async function account(username) {
        const b = {
          username,
          email: `${username}@example.com`,
          fullname: `${username} User`,
          password: "Password123!",
        };
        const r = await call("POST", "/users/register", b, undefined, 201);
        assert(!("password" in r.data));
        return (
          await call("POST", "/users/login", { username, password: b.password })
        ).data;
      }
      const a = await account("alice"),
        b = await account("bob"),
        c = await account("charlie");
      await call(
        "POST",
        `/messages/send/${b.user._id}`,
        { content: "bad" },
        undefined,
        401,
      );
      await call(
        "POST",
        `/messages/send/${b.user._id}`,
        {},
        a.accessToken,
        400,
      );
      const m = (
        await call(
          "POST",
          `/messages/send/${b.user._id}`,
          { content: "Hello", clientMessageId: "one" },
          a.accessToken,
        )
      ).data;
      const retry = (
        await call(
          "POST",
          `/messages/send/${b.user._id}`,
          { content: "Hello", clientMessageId: "one" },
          a.accessToken,
        )
      ).data;
      assert.equal(retry._id, m._id);
      const h = await call(
        "GET",
        `/messages/${a.user._id}`,
        undefined,
        b.accessToken,
      );
      assert.equal(h.data[0].content, "Hello");
      assert.equal(h.data[0].seen, false);
      await call(
        "PATCH",
        `/messages/${m._id}`,
        { content: "not mine" },
        c.accessToken,
        404,
      );
      await call(
        "PATCH",
        `/messages/${m._id}/reaction`,
        { emoji: "❤️" },
        b.accessToken,
      );
      await call(
        "PUT",
        `/messages/mark-as-seen/${a.user._id}`,
        {},
        b.accessToken,
      );
      const seen = await call(
        "GET",
        `/messages/${b.user._id}`,
        undefined,
        a.accessToken,
      );
      assert.equal(seen.data[0].seen, true);
      assert.equal(seen.data[0].reactions[0].emoji, "❤️");
      const chats = (
        await call(
          "GET",
          "/messages/users-with-messages",
          undefined,
          b.accessToken,
        )
      ).data;
      assert.equal(chats.unseenMessages[a.user._id], 0);
      await call(
        "PATCH",
        `/messages/${m._id}`,
        { content: "Edited" },
        a.accessToken,
      );
      await call("DELETE", `/messages/${m._id}`, undefined, b.accessToken, 404);
      await call("DELETE", `/messages/${m._id}`, undefined, a.accessToken);
      const deleted = await call(
        "GET",
        `/messages/${a.user._id}`,
        undefined,
        b.accessToken,
      );
      assert.equal(deleted.data[0].content, "");
      assert(deleted.data[0].deletedAt);
      const refreshed = (
        await call("POST", "/users/refresh-token", {
          refreshToken: a.refreshToken,
        })
      ).data;
      await call(
        "POST",
        "/users/refresh-token",
        { refreshToken: a.refreshToken },
        undefined,
        401,
      );
      await call("POST", "/users/logout", {}, refreshed.accessToken);
      await call(
        "GET",
        "/users/profile",
        undefined,
        refreshed.accessToken,
        401,
      );
    } finally {
      if (server.listening)
        await new Promise((resolve) => server.close(resolve));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
