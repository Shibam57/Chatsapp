const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Session = require("../models/session.model");
const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");
const { cookieOptions } = require("../config");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
function issue(userId, sid) {
  const payload = { _id: String(userId), sid: String(sid) };
  const sign = (type, secret, expiry) =>
    jwt.sign({ ...payload, type }, secret, {
      algorithm: "HS256",
      expiresIn: expiry,
      jwtid: crypto.randomUUID(),
    });
  return {
    accessToken: sign(
      "access",
      process.env.ACCESS_TOKEN_SECRET,
      process.env.ACCESS_TOKEN_EXPIRY || "15m",
    ),
    refreshToken: sign(
      "refresh",
      process.env.REFRESH_TOKEN_SECRET,
      process.env.REFRESH_TOKEN_EXPIRY || "7d",
    ),
  };
}
function decode(token, type) {
  try {
    const p = jwt.verify(
      token,
      type === "access"
        ? process.env.ACCESS_TOKEN_SECRET
        : process.env.REFRESH_TOKEN_SECRET,
      { algorithms: ["HS256"] },
    );
    if (
      p.type !== type ||
      !mongoose.isObjectIdOrHexString(p._id) ||
      !mongoose.isObjectIdOrHexString(p.sid)
    )
      throw Error();
    return p;
  } catch {
    throw new ApiError(401, `Invalid or expired ${type} token`);
  }
}
const expiry = (token) => new Date(jwt.decode(token).exp * 1000);
async function createSession(userId) {
  const sid = new mongoose.Types.ObjectId();
  const tokens = issue(userId, sid);
  await Session.create({
    _id: sid,
    userId,
    refreshHash: hash(tokens.refreshToken),
    expiresAt: expiry(tokens.refreshToken),
  });
  return tokens;
}
async function authenticate(token) {
  const p = decode(token, "access");
  const session = await Session.exists({
    _id: p.sid,
    userId: p._id,
    expiresAt: { $gt: new Date() },
  });
  if (!session) throw new ApiError(401, "Session expired or revoked");
  const user = await User.findById(p._id);
  if (!user) throw new ApiError(401, "Invalid account");
  return { user, sessionId: p.sid, exp: p.exp };
}
async function rotate(token) {
  const p = decode(token, "refresh");
  const tokens = issue(p._id, p.sid);
  const updated = await Session.findOneAndUpdate(
    {
      _id: p.sid,
      userId: p._id,
      refreshHash: hash(token),
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        refreshHash: hash(tokens.refreshToken),
        expiresAt: expiry(tokens.refreshToken),
      },
    },
  );
  if (!updated)
    throw new ApiError(401, "Refresh token expired or already used");
  return { tokens, sessionId: p.sid };
}
function setCookies(res, tokens) {
  for (const k of ["accessToken", "refreshToken"])
    res.cookie(k, tokens[k], {
      ...cookieOptions(),
      expires: expiry(tokens[k]),
    });
}
function clearCookies(res) {
  for (const k of ["accessToken", "refreshToken"])
    res.clearCookie(k, cookieOptions());
}
function bearer(header) {
  return typeof header === "string" && /^Bearer\s+\S+$/i.test(header)
    ? header.split(/\s+/)[1]
    : null;
}
function cookieValue(header, name) {
  for (const piece of (header || "").split(";")) {
    const [key, ...parts] = piece.trim().split("=");
    if (key === name)
      try {
        return decodeURIComponent(parts.join("="));
      } catch {
        return null;
      }
  }
  return null;
}
module.exports = {
  createSession,
  authenticate,
  rotate,
  setCookies,
  clearCookies,
  bearer,
  cookieValue,
  decode,
  hash,
};
