export const idOf = (value) => String(value?._id ?? value ?? "");
export const peerOf = (message, me) =>
  idOf(message.senderId) === idOf(me)
    ? idOf(message.receiverId)
    : idOf(message.senderId);
export const compareMessages = (a, b) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
  idOf(a).localeCompare(idOf(b));
export function mergeMessages(previous, incoming) {
  const map = new Map(previous.map((m) => [idOf(m), m]));
  for (const next of incoming) {
    if (!next?._id) continue;
    const old = map.get(idOf(next));
    if (!old) {
      map.set(idOf(next), next);
      continue;
    }
    const newer =
      Date.parse(next.updatedAt || next.createdAt) >=
      Date.parse(old.updatedAt || old.createdAt);
    const merged = newer ? { ...old, ...next } : { ...next, ...old };
    if (old.deletedAt || next.deletedAt)
      Object.assign(merged, {
        deletedAt: old.deletedAt || next.deletedAt,
        content: "",
        image: "",
        reactions: [],
      });
    merged.seen = Boolean(old.seen || next.seen || old.seenAt || next.seenAt);
    merged.seenAt = old.seenAt || next.seenAt || null;
    merged.deliveredAt =
      old.deliveredAt || next.deliveredAt || merged.seenAt || null;
    map.set(idOf(next), merged);
  }
  return [...map.values()].sort(compareMessages);
}
export function receipt(messages, ids, patch) {
  const set = new Set(ids.map(idOf));
  return messages.map((m) =>
    set.has(idOf(m))
      ? {
          ...m,
          ...patch,
          seenAt: m.seenAt || patch.seenAt,
          deliveredAt: m.deliveredAt || patch.deliveredAt || patch.seenAt,
        }
      : m,
  );
}
export const preview = (m) =>
  !m
    ? "Start a conversation"
    : m.deletedAt
      ? "Message deleted"
      : m.content || (m.image ? "Photo" : "Message");
export const timeLabel = (value) =>
  value
    ? new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
export const dayLabel = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const nameOf = (user) =>
  user?.fullname || user?.username || "Unknown user";
export const imageTypes = "image/jpeg,image/png,image/webp,image/gif";
export function validateImage(file) {
  if (!file) return;
  if (!imageTypes.split(",").includes(file.type))
    throw Error("Choose a JPEG, PNG, WebP or GIF image.");
  if (file.size > 5 * 1024 * 1024)
    throw Error("Images must be 5 MB or smaller.");
}
export function validatePassword(value) {
  if (value.length < 8 || new TextEncoder().encode(value).length > 72)
    throw Error(
      "Password must have at least 8 characters and at most 72 UTF-8 bytes.",
    );
}
export const newMessageId = () =>
  globalThis.crypto?.randomUUID?.() ||
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
