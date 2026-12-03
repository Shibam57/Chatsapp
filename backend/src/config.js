const { randomBytes } = require("node:crypto");
const origins = () =>
  (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const allowedOrigin = (origin) => !origin || origins().includes(origin);
const cookieOptions = () => ({
  httpOnly: true,
  secure:
    process.env.NODE_ENV === "production" ||
    process.env.COOKIE_SECURE === "true",
  sameSite: process.env.COOKIE_SAME_SITE || "lax",
  path: "/",
});
function validateConfig() {
  for (const key of [
    "MONGODB_URL",
    "ACCESS_TOKEN_SECRET",
    "REFRESH_TOKEN_SECRET",
  ])
    if (!process.env[key]) throw new Error(`${key} is required`);
  for (const key of ["ACCESS_TOKEN_SECRET", "REFRESH_TOKEN_SECRET"])
    if (process.env[key].length < 32)
      throw new Error(`${key} must have at least 32 characters`);
  if (process.env.ACCESS_TOKEN_SECRET === process.env.REFRESH_TOKEN_SECRET)
    throw new Error("Use different JWT secrets");
  if (origins().includes("*"))
    throw new Error("CORS_ORIGIN must list explicit frontend origins");
  const opts = cookieOptions();
  if (
    !["lax", "strict", "none"].includes(opts.sameSite) ||
    (opts.sameSite === "none" && !opts.secure)
  )
    throw new Error(
      "Invalid cookie configuration; SameSite=none requires Secure",
    );
  for (const k of ["ACCESS_TOKEN_EXPIRY", "REFRESH_TOKEN_EXPIRY"])
    if (process.env[k] && !/^[1-9]\d*[smhd]$/.test(process.env[k]))
      throw new Error(`${k} must be like 15m or 7d`);
  const port = Number(process.env.PORT || 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
}
module.exports = {
  origins,
  allowedOrigin,
  cookieOptions,
  validateConfig,
  randomBytes,
};
