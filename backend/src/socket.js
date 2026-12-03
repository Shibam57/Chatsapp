const { Server } = require("socket.io");
const { allowedOrigin } = require("./config");
const {
  authenticate,
  bearer,
  cookieValue,
} = require("./services/auth.service");
const User = require("./models/user.model");
const Message = require("./models/message.model");
const { id } = require("./utils/validation");
let io;
const online = new Map();
const room = (userId) => `user:${userId}`;
const sessionRoom = (sid) => `session:${sid}`;
const emitToUser = (userId, event, data) =>
  io?.to(room(userId)).emit(event, data);
const emitToPair = (a, b, event, data) =>
  io?.to(room(a)).to(room(b)).emit(event, data);
const disconnectSession = (sid) =>
  io?.in(sessionRoom(sid)).disconnectSockets(true);
const disconnectUser = (uid) => io?.in(room(uid)).disconnectSockets(true);
const isOnline = (uid) => (online.get(String(uid)) || 0) > 0;
function initSocket(server) {
  if (io) throw Error("Socket.IO already initialized");
  io = new Server(server, {
    cors: {
      origin: (origin, cb) => cb(null, allowedOrigin(origin)),
      credentials: true,
    },
    allowRequest: (req, cb) => cb(null, allowedOrigin(req.headers.origin)),
    maxHttpBufferSize: 16384,
  });
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        bearer(socket.handshake.headers.authorization) ||
        cookieValue(socket.handshake.headers.cookie, "accessToken");
      const a = await authenticate(token);
      socket.data = {
        userId: String(a.user._id),
        sessionId: a.sessionId,
        exp: a.exp,
        token,
      };
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });
  io.on("connection", (socket) => {
    const { userId, sessionId, exp, token } = socket.data;
    socket.join(room(userId));
    socket.join(sessionRoom(sessionId));
    online.set(userId, (online.get(userId) || 0) + 1);
    io.emit("getOnlineUsers", [...online.keys()]);
    const expiry = setTimeout(
      () => {
        socket.emit("auth:expired");
        socket.disconnect(true);
      },
      Math.max(0, Math.min(2147483647, exp * 1000 - Date.now())),
    );
    expiry.unref();
    let windowStart = Date.now(),
      calls = 0;
    function event(name, handler) {
      socket.on(name, async (payload, ack) => {
        const reply = typeof ack === "function" ? ack : () => {};
        try {
          if (Date.now() - windowStart > 10000) {
            windowStart = Date.now();
            calls = 0;
          }
          if (++calls > 60)
            return reply({ success: false, message: "Too many events" });
          await authenticate(token);
          await handler(payload || {});
          reply({ success: true });
        } catch (err) {
          reply({
            success: false,
            message:
              err.statusCode === 400 ? "Invalid event data" : "Event rejected",
          });
          if (err.statusCode === 401) socket.disconnect(true);
        }
      });
    }
    for (const name of ["typing:start", "typing:stop"])
      event(name, async (p) => {
        const receiverId = id(p.receiverId, "receiver ID");
        if (receiverId === userId || !(await User.exists({ _id: receiverId })))
          return;
        emitToUser(receiverId, name, { senderId: userId });
      });
    event("message:delivered", async (p) => {
      const messageId = id(p.messageId, "message ID");
      const now = new Date();
      const m = await Message.findOneAndUpdate(
        { _id: messageId, receiverId: userId, deliveredAt: null },
        { $set: { deliveredAt: now } },
        { new: true },
      );
      if (m)
        emitToPair(m.senderId, m.receiverId, "message:delivered", {
          messageId,
          deliveredAt: now,
        });
    });
    socket.on("disconnect", () => {
      clearTimeout(expiry);
      const count = (online.get(userId) || 1) - 1;
      if (count > 0) online.set(userId, count);
      else {
        online.delete(userId);
        const lastSeen = new Date();
        User.updateOne({ _id: userId }, { $max: { lastSeen } }).catch(() =>
          console.error("Last seen update failed"),
        );
        io.emit("presence:lastSeen", { userId, lastSeen });
      }
      io.emit("getOnlineUsers", [...online.keys()]);
    });
  });
  return io;
}
module.exports = {
  initSocket,
  emitToUser,
  emitToPair,
  disconnectSession,
  disconnectUser,
  isOnline,
};
