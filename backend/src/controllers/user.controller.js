const User = require("../models/user.model");
const Session = require("../models/session.model");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const { text, password, escapeRegex, limit } = require("../utils/validation");
const auth = require("../services/auth.service");
const {
  uploadOnCloudinary,
  deleteFromCloudinary,
} = require("../utils/cloudinary");
const { disconnectSession, disconnectUser } = require("../socket");
const publicFields = "username fullname avatar about lastSeen";

const respond = (res, status, data, message) =>
  res.status(status).json(new ApiResponse(status, data, message));

function usernameValue(v) {
  const value = text(v, "Username", 3, 30);
  if (!/^[a-zA-Z0-9_.]+$/.test(value))
    throw new ApiError(
      400,
      "Username may only contain letters, numbers, dots and underscores",
    );

  return value;
}

function emailValue(v) {
  const value = text(v, "Email", 3, 254).toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    throw new ApiError(400, "Invalid email");
  return value;
}
async function registerUser(req, res) {
  const body = req.body || {};
  const username = usernameValue(body.username),
    email = emailValue(body.email),
    fullname = text(body.fullname, "Full name", 3, 80),
    pass = password(body.password);
  if (await User.exists({ $or: [{ username }, { email }] }))
    throw new ApiError(409, "Username or email already exists");
  let avatar;
  try {
    if (req.file) avatar = await uploadOnCloudinary(req.file.buffer, "avatars");
    const user = await User.create({
      username,
      email,
      fullname,
      password: pass,
      avatar: avatar?.secure_url,
      avatarPublicId: avatar?.public_id,
    });
    return respond(res, 201, user, "User registered successfully");
  } catch (err) {
    await deleteFromCloudinary(avatar?.public_id);
    throw err;
  }
}
async function loginUser(req, res) {
  const b = req.body || {};
  const pass = password(b.password, "Password", 1);
  const filter =
    typeof b.email === "string" && b.email.trim()
      ? { email: emailValue(b.email) }
      : { username: text(b.username, "Username", 1, 30) };
  const user = await User.findOne(filter).select("+password");
  if (!user || !(await user.isPasswordMatch(pass)))
    throw new ApiError(401, "Invalid login credentials");
  const tokens = await auth.createSession(user._id);
  auth.setCookies(res, tokens);
  return respond(res, 200, { user, ...tokens }, "User logged in successfully");
}
async function logoutUser(req, res) {
  const access =
    auth.bearer(req.get("Authorization")) || req.cookies?.accessToken;
  const refresh = req.cookies?.refreshToken || req.body?.refreshToken;
  let p;
  try {
    p = auth.decode(access, "access");
  } catch {
    try {
      p = auth.decode(refresh, "refresh");
    } catch {}
  }
  if (p) {
    await Session.deleteOne({ _id: p.sid, userId: p._id });
    disconnectSession(p.sid);
  }
  auth.clearCookies(res);
  return respond(res, 200, null, "Logged out");
}
async function refreshAccessToken(req, res) {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  const { tokens } = await auth.rotate(token);
  auth.setCookies(res, tokens);
  return respond(res, 200, tokens, "Access token refreshed successfully");
}
async function changeUserPassword(req, res) {
  const b = req.body || {};
  const current = password(b.currentPassword, "Current password", 1),
    next = password(b.newPassword, "New password");
  if (next !== b.confirmNewPassword)
    throw new ApiError(400, "Passwords do not match");
  const user = await User.findById(req.user._id).select("+password");
  if (!user || !(await user.isPasswordMatch(current)))
    throw new ApiError(400, "Current password is incorrect");
  user.password = next;
  await user.save();
  await Session.deleteMany({ userId: user._id });
  disconnectUser(user._id);
  auth.clearCookies(res);
  return respond(res, 200, null, "Password changed. Please sign in again.");
}
async function getCurrentUser(req, res) {
  return respond(res, 200, req.user, "Current user fetched successfully");
}
async function searchUser(req, res) {
  const q = text(req.query.username ?? req.query.q, "Search query", 1, 80);
  const regex = new RegExp(escapeRegex(q), "i");
  const users = await User.find({
    _id: { $ne: req.user._id },
    $or: [{ username: regex }, { fullname: regex }],
  })
    .select(publicFields)
    .sort({ username: 1, _id: 1 })
    .limit(limit(req.query.limit, 30, 50));
  return respond(res, 200, users, "Users fetched successfully");
}
async function updateProfile(req, res) {
  const b = req.body || {};
  const update = {};
  if (b.fullname !== undefined)
    update.fullname = text(b.fullname, "Full name", 3, 80);
  if (b.about !== undefined) {
    if (typeof b.about !== "string" || b.about.trim().length > 140)
      throw new ApiError(400, "About must be at most 140 characters");
    update.about = b.about.trim();
  }
  if (b.username !== undefined) update.username = usernameValue(b.username);
  if (!Object.keys(update).length)
    throw new ApiError(400, "No profile changes supplied");
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: update },
    { new: true, runValidators: true },
  );
  return respond(res, 200, user, "Profile updated");
}
async function updateAvatar(req, res) {
  if (!req.file) throw new ApiError(400, "Avatar image required");
  const uploaded = await uploadOnCloudinary(req.file.buffer, "avatars");
  let old;
  try {
    old = await User.findOneAndUpdate(
      { _id: req.user._id },
      {
        $set: {
          avatar: uploaded.secure_url,
          avatarPublicId: uploaded.public_id,
        },
      },
    ).select("+avatarPublicId");
    if (!old) throw new ApiError(404, "Account not found");
  } catch (err) {
    await deleteFromCloudinary(uploaded.public_id);
    throw err;
  }
  await deleteFromCloudinary(old.avatarPublicId);
  return respond(res, 200, await User.findById(req.user._id), "Avatar updated");
}
async function checkUser(req, res) {
  return respond(res, 200, { exists: true }, "User exists");
}
module.exports = {
  registerUser,
  loginUser,
  logoutUser,
  refreshAccessToken,
  changeUserPassword,
  getCurrentUser,
  searchUser,
  updateProfile,
  updateAvatar,
  checkUser,
};
