const test = require("node:test");
const assert = require("node:assert/strict");
const {
  id,
  text,
  password,
  limit,
  escapeRegex,
  pair,
} = require("../src/utils/validation");
const {
  allowedOrigin,
  cookieOptions,
  validateConfig,
} = require("../src/config");
const {
  security,
  rateLimit,
  errorHandler,
} = require("../src/middlewares/security");
const ApiResponse = require("../src/utils/ApiResponse");
const ApiError = require("../src/utils/ApiError");
test("validates ObjectIds, including malformed objects", () => {
  assert.equal(id("ABCDEF0123456789ABCDEF01"), "abcdef0123456789abcdef01");
  for (const value of [null, {}, "x", "0123456789abcdef0123456z"])
    assert.throws(() => id(value), { statusCode: 400 });
});
test("validates text and missing fields", () => {
  assert.equal(text("  hello  ", "Text"), "hello");
  for (const value of [undefined, null, {}, [], 123, "  "])
    assert.throws(() => text(value, "Text"), { statusCode: 400 });
});
test("password byte limit prevents bcrypt truncation", () => {
  assert.equal(password("abcdefgh"), "abcdefgh");
  assert.throws(() => password("a".repeat(73)), { statusCode: 400 });
  assert.throws(() => password("😀".repeat(19)), { statusCode: 400 });
});
test("pagination rejects invalid and oversized limits", () => {
  assert.equal(limit(undefined, 50), 50);
  assert.equal(limit("3"), 3);
  for (const value of ["0", "101", "-1", "1.5", {}, "1e1"])
    assert.throws(() => limit(value), { statusCode: 400 });
});
test("regex search treats metacharacters literally", () => {
  const p = new RegExp(escapeRegex("a.*[b]"));
  assert(p.test("a.*[b]"));
  assert(!p.test("abc"));
});
test("chat filter covers only the two participants", () => {
  assert.deepEqual(pair("a", "b"), {
    $or: [
      { senderId: "a", receiverId: "b" },
      { senderId: "b", receiverId: "a" },
    ],
  });
});
test("API envelope consistently returns data and message", () => {
  assert.deepEqual(
    { ...new ApiResponse(200, { x: 1 }, "ok") },
    { statusCode: 200, data: { x: 1 }, message: "ok", success: true },
  );
});
test("configured CORS allows explicit origins, not arbitrary sites", () => {
  process.env.CORS_ORIGIN = "http://localhost:5173,https://chat.example.com";
  assert(allowedOrigin("https://chat.example.com"));
  assert(!allowedOrigin("https://evil.example"));
  assert(allowedOrigin(undefined));
});
test("startup rejects weak or identical secrets", () => {
  process.env.MONGODB_URL = "mongodb://localhost/chat";
  process.env.ACCESS_TOKEN_SECRET = "short";
  process.env.REFRESH_TOKEN_SECRET = "a".repeat(40);
  assert.throws(validateConfig);
  process.env.ACCESS_TOKEN_SECRET = "b".repeat(40);
  assert.doesNotThrow(validateConfig);
  process.env.REFRESH_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET;
  assert.throws(validateConfig);
});
test("cookies are HttpOnly and secure in production", () => {
  const old = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  assert.equal(cookieOptions().httpOnly, true);
  assert.equal(cookieOptions().secure, true);
  if (old === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = old;
});
test("cross-origin state-changing requests are rejected", () => {
  const req = { method: "POST", get: () => "https://evil.example" };
  const res = { set() {} };
  security(req, res, (err) => assert.equal(err.statusCode, 403));
});
test("rate limiter blocks repeated requests", () => {
  const middleware = rateLimit(2, 60000);
  const req = { ip: "test" },
    res = { set() {} };
  middleware(req, res, (e) => assert.equal(e, undefined));
  middleware(req, res, (e) => assert.equal(e, undefined));
  middleware(req, res, (e) => assert.equal(e.statusCode, 429));
});
test("central error handler preserves validation status and JSON envelope", () => {
  let status;
  const res = {
    headersSent: false,
    status(v) {
      status = v;
      return this;
    },
    json(b) {
      assert.equal(b.success, false);
      assert.equal(b.message, "bad input");
    },
  };
  errorHandler(new ApiError(400, "bad input"), {}, res, () => {});
  assert.equal(status, 400);
});
