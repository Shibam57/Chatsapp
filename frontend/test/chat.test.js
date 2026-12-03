import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeMessages,
  receipt,
  peerOf,
  preview,
  validateImage,
  validatePassword,
  newMessageId,
} from "../src/utils/chat.js";
const message = (id, extra = {}) => ({
  _id: id,
  senderId: "a",
  receiverId: "b",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  content: "Hello",
  ...extra,
});
test("deduplicates REST response and socket event", () =>
  assert.equal(mergeMessages([message("1")], [message("1")]).length, 1));
test("orders old pages and newer messages chronologically", () =>
  assert.deepEqual(
    mergeMessages(
      [message("2", { createdAt: "2026-01-02T00:00:00Z" })],
      [message("1")],
    ).map((m) => m._id),
    ["1", "2"],
  ));
test("older history does not overwrite edit", () =>
  assert.equal(
    mergeMessages(
      [message("1", { content: "Edited", updatedAt: "2026-01-02T00:00:00Z" })],
      [message("1")],
    )[0].content,
    "Edited",
  ));
test("deleted message cannot be restored by stale history", () =>
  assert.equal(
    mergeMessages(
      [message("1", { deletedAt: "2026-01-02T00:00:00Z", content: "" })],
      [message("1")],
    )[0].content,
    "",
  ));
test("receipt survives stale history", () => {
  const seen = receipt([message("1")], ["1"], {
    seen: true,
    seenAt: "2026-01-02T00:00:00Z",
  });
  assert.equal(
    mergeMessages(seen, [message("1", { seen: false })])[0].seen,
    true,
  );
});
test("receipts only affect matching messages", () =>
  assert.equal(
    receipt([message("1"), message("2")], ["2"], { deliveredAt: "now" })[0]
      .deliveredAt,
    undefined,
  ));
test("conversation peer resolved for either direction", () => {
  assert.equal(peerOf(message("1"), "a"), "b");
  assert.equal(peerOf(message("1"), "b"), "a");
});
test("preview handles deletion and photos", () => {
  assert.equal(preview(message("1", { deletedAt: "now" })), "Message deleted");
  assert.equal(
    preview(message("1", { content: "", image: "https://example.test/photo" })),
    "Photo",
  );
});
test("rejects unsupported or oversized attachments", () => {
  assert.throws(() => validateImage({ type: "image/svg+xml", size: 10 }));
  assert.throws(() =>
    validateImage({ type: "image/png", size: 5 * 1024 * 1024 + 1 }),
  );
  assert.doesNotThrow(() => validateImage({ type: "image/jpeg", size: 10 }));
});
test("validates password UTF-8 byte limit", () => {
  assert.throws(() => validatePassword("short"));
  assert.throws(() => validatePassword("😀".repeat(19)));
  assert.doesNotThrow(() => validatePassword("abcdefgh"));
});
test("generates unique message identifiers", () =>
  assert.notEqual(newMessageId(), newMessageId()));
