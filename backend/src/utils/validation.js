const ApiError = require("./ApiError");

const id = (v, name = "ID") => {
  if (typeof v !== "string" || !/^[a-f\d]{24}$/i.test(v))
    throw new ApiError(400, `Invalid ${name}`);
  return v.toLowerCase();
};
function text(v, name, min = 1, max = 200) {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max)
    throw new ApiError(400, `${name} must contain ${min}-${max} characters`);
  return v.trim();
}
function password(v, name = "Password", min = 8) {
  if (typeof v !== "string" || v.length < min || Buffer.byteLength(v) > 72)
    throw new ApiError(
      400,
      `${name} must have at least ${min} characters and at most 72 UTF-8 bytes`,
    );
  return v;
}
function limit(v, fallback = 30, max = 100) {
  if (v === undefined) return fallback;
  if (typeof v !== "string" || !/^\d+$/.test(v) || +v < 1 || +v > max)
    throw new ApiError(400, `limit must be between 1 and ${max}`);
  return +v;
}
const escapeRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pair = (a, b) => ({
  $or: [
    { senderId: a, receiverId: b },
    { senderId: b, receiverId: a },
  ],
});

module.exports = { 
  id, 
  text, 
  password, 
  limit, 
  escapeRegex, 
  pair 
};
