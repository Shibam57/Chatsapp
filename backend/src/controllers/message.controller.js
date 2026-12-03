const Message = require("../models/message.model");
const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const { id, text, limit, pair, escapeRegex } = require("../utils/validation");
const {
  uploadOnCloudinary,
  deleteFromCloudinary,
} = require("../utils/cloudinary");
const { emitToPair, isOnline } = require("../socket");
const respond = (res, status, data, message, extra = {}) =>
  res
    .status(status)
    .json({ ...new ApiResponse(status, data, message), ...extra });
async function peer(req) {
  const value = id(req.params.id, "user ID");
  if (value === String(req.user._id))
    throw new ApiError(400, "Cannot message yourself");
  if (!(await User.exists({ _id: value })))
    throw new ApiError(404, "User not found");
  return value;
}
const visible = (uid, mid) => ({
  _id: mid,
  $or: [{ senderId: uid }, { receiverId: uid }],
});
function clean(m) {
  return m?.toJSON ? m.toJSON() : m;
}
async function sendMessage(req, res) {
  const receiverId = await peer(req),
    senderId = req.user._id,
    b = req.body || {};
  const content =
    b.content === undefined || b.content === ""
      ? ""
      : text(b.content, "Message", 1, 4000);
  const image = req.file?.buffer || b.image || null;
  if (!content && !image)
    throw new ApiError(400, "A message must contain text or an image");
  const clientMessageId =
    b.clientMessageId === undefined
      ? undefined
      : text(b.clientMessageId, "Client message ID", 1, 100);
  if (clientMessageId) {
    const old = await Message.findOne({ senderId, clientMessageId });
    if (old) {
      if (String(old.receiverId) !== receiverId)
        throw new ApiError(409, "Client message ID already used");
      return respond(res, 200, old, "Message already sent");
    }
  }
  let replyTo;
  if (b.replyTo) {
    replyTo = id(b.replyTo, "reply message ID");
    if (
      !(await Message.exists({
        _id: replyTo,
        ...pair(senderId, receiverId),
        deletedAt: null,
      }))
    )
      throw new ApiError(
        400,
        "Reply must reference an active message in this chat",
      );
  }
  let uploaded, m;
  try {
    if (image) uploaded = await uploadOnCloudinary(image, "messages");
    m = await Message.create({
      senderId,
      receiverId,
      content,
      image: uploaded?.secure_url,
      imagePublicId: uploaded?.public_id,
      replyTo,
      clientMessageId,
    });
  } catch (err) {
    await deleteFromCloudinary(uploaded?.public_id);
    if (err.code === 11000 && clientMessageId) {
      const old = await Message.findOne({ senderId, clientMessageId });
      if (old && String(old.receiverId) === receiverId)
        return respond(res, 200, old, "Message already sent");
    }
    throw err;
  }
  emitToPair(senderId, receiverId, "newMessage", clean(m));
  return respond(res, 200, m, "Message sent successfully");
}
async function getMessages(req, res) {
  const other = await peer(req),
    n = limit(req.query.limit, 50),
    filter = pair(req.user._id, other);
  if (req.query.before) {
    const before = id(req.query.before, "cursor");
    const anchor = await Message.findOne({ _id: before, ...filter }).select(
      "createdAt",
    );
    if (!anchor) throw new ApiError(400, "Cursor not found in this chat");
    filter.$and = [
      {
        $or: [
          { createdAt: { $lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, _id: { $lt: before } },
        ],
      },
    ];
  }
  const rows = await Message.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(n + 1);
  const hasMore = rows.length > n;
  const page = rows.slice(0, n);
  return respond(res, 200, page.reverse(), "Messages fetched successfully", {
    pagination: { hasMore, nextCursor: hasMore ? String(page[0]._id) : null },
  });
}
async function getUsersForSidebar(req, res) {
  const uid = req.user._id;
  const n = limit(req.query.limit, 50, 100);
  const data = await Message.aggregate([
    { $match: { $or: [{ senderId: uid }, { receiverId: uid }] } },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: {
          $cond: [{ $eq: ["$senderId", uid] }, "$receiverId", "$senderId"],
        },
        lastMessage: {
          $first: {
            _id: "$_id",
            senderId: "$senderId",
            receiverId: "$receiverId",
            content: "$content",
            image: "$image",
            createdAt: "$createdAt",
            deletedAt: "$deletedAt",
            seen: "$seen",
          },
        },
        unread: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$receiverId", uid] },
                  { $ne: ["$seen", true] },
                  { $eq: [{ $ifNull: ["$deletedAt", null] }, null] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    { $sort: { "lastMessage.createdAt": -1, "lastMessage._id": -1 } },
    { $limit: n },
  ]);
  const users = await User.find({
    _id: { $in: data.map((d) => d._id) },
  }).select("username fullname avatar about lastSeen");
  const map = new Map(users.map((u) => [String(u._id), u]));
  const filteredUsers = [],
    unseenMessages = {},
    lastMessages = {};
  for (const d of data) {
    const key = String(d._id);
    if (!map.has(key)) continue;
    filteredUsers.push({ ...map.get(key).toJSON(), online: isOnline(key) });
    unseenMessages[key] = d.unread;
    lastMessages[key] = d.lastMessage;
  }
  return respond(
    res,
    200,
    { filteredUsers, unseenMessages, lastMessages },
    "Chats fetched successfully",
  );
}
async function markMessagesAsSeen(req, res) {
  const senderId = await peer(req),
    receiverId = req.user._id,
    now = new Date();
  const filter = { senderId, receiverId, seen: { $ne: true }, deletedAt: null };
  if (req.body?.through) {
    const through = id(req.body.through, "message ID");
    const anchor = await Message.findOne({
      _id: through,
      ...pair(senderId, receiverId),
    }).select("createdAt");
    if (!anchor) throw new ApiError(400, "Invalid read cursor");
    filter.$or = [
      { createdAt: { $lt: anchor.createdAt } },
      { createdAt: anchor.createdAt, _id: { $lte: through } },
    ];
  }
  const rows = await Message.find(filter)
    .select("_id")
    .sort({ _id: 1 })
    .limit(5000);
  const ids = rows.map((m) => m._id);
  const result = await Message.updateMany(
    { ...filter, _id: { $in: ids } },
    [
      {
        $set: {
          seen: true,
          seenAt: now,
          deliveredAt: { $ifNull: ["$deliveredAt", now] },
        },
      },
    ],
    { updatePipeline: true },
  );
  if (result.modifiedCount)
    emitToPair(senderId, receiverId, "messages:seen", {
      senderId,
      receiverId,
      messageIds: ids,
      seenAt: now,
    });
  return respond(
    res,
    200,
    { modifiedCount: result.modifiedCount, hasMore: rows.length === 5000 },
    "Messages marked as seen",
  );
}
async function editMessage(req, res) {
  const mid = id(req.params.messageId, "message ID"),
    content = text(req.body?.content, "Message", 1, 4000);
  const m = await Message.findOneAndUpdate(
    { _id: mid, senderId: req.user._id, deletedAt: null },
    { $set: { content, editedAt: new Date() } },
    { new: true, runValidators: true },
  );
  if (!m) throw new ApiError(404, "Editable message not found");
  emitToPair(m.senderId, m.receiverId, "message:updated", clean(m));
  return respond(res, 200, m, "Message updated");
}
async function deleteMessage(req, res) {
  const mid = id(req.params.messageId, "message ID");
  const m = await Message.findOneAndUpdate(
    { _id: mid, senderId: req.user._id, deletedAt: null },
    {
      $set: { content: "", image: "", deletedAt: new Date(), reactions: [] },
      $unset: { imagePublicId: 1 },
    },
  ).select("+imagePublicId");
  if (!m) throw new ApiError(404, "Deletable message not found");
  await deleteFromCloudinary(m.imagePublicId);
  const updated = await Message.findById(mid);
  emitToPair(
    updated.senderId,
    updated.receiverId,
    "message:deleted",
    clean(updated),
  );
  return respond(res, 200, updated, "Message deleted for everyone");
}
async function reactMessage(req, res) {
  const mid = id(req.params.messageId, "message ID"),
    value = req.body?.emoji;
  const emoji = value === null ? null : text(value, "Reaction", 1, 16);
  const uid = req.user._id;
  const reactions = {
    $filter: {
      input: { $ifNull: ["$reactions", []] },
      as: "r",
      cond: { $ne: ["$$r.userId", uid] },
    },
  };
  const m = await Message.findOneAndUpdate(
    { ...visible(uid, mid), deletedAt: null },
    [
      {
        $set: {
          reactions:
            emoji === null
              ? reactions
              : {
                  $concatArrays: [
                    reactions,
                    [{ userId: uid, emoji: { $literal: emoji } }],
                  ],
                },
        },
      },
    ],
    { new: true, updatePipeline: true },
  );
  if (!m) throw new ApiError(404, "Message not found");
  emitToPair(m.senderId, m.receiverId, "message:updated", clean(m));
  return respond(res, 200, m, "Reaction updated");
}
async function searchMessages(req, res) {
  const other = await peer(req),
    query = text(req.query.q, "Search query", 1, 100);
  const rows = await Message.find({
    ...pair(req.user._id, other),
    deletedAt: null,
    content: new RegExp(escapeRegex(query), "i"),
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit(req.query.limit, 30, 100));
  return respond(res, 200, rows, "Search results");
}
module.exports = {
  sendMessage,
  getMessages,
  getUsersForSidebar,
  markMessagesAsSeen,
  editMessage,
  deleteMessage,
  reactMessage,
  searchMessages,
};
