const mongoose = require("mongoose");
const O = mongoose.Schema.Types.ObjectId;

const schema = new mongoose.Schema(
  {
    senderId: { type: O, ref: "User", required: true },
    receiverId: { type: O, ref: "User", required: true },
    content: { type: String, default: "", maxlength: 4000 },
    image: { type: String, default: "" },
    imagePublicId: { type: String, select: false },
    seen: { type: Boolean, default: false },
    seenAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    replyTo: { type: O, ref: "Message", default: null },
    editedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    clientMessageId: { type: String, maxlength: 100 },
    reactions: {
      type: [
        {
          _id: false,
          userId: { type: O, ref: "User", required: true },
          emoji: { type: String, required: true, maxlength: 16 },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.imagePublicId;
        delete ret.__v;
        return ret;
      },
    },
  },
);

schema.index({ senderId: 1, receiverId: 1, createdAt: -1, _id: -1 });

schema.index({ receiverId: 1, seen: 1, senderId: 1 });

schema.index(
    { 
        senderId: 1, 
        clientMessageId: 1 
    },
    {
        unique: true,
        partialFilterExpression: { 
            clientMessageId: { 
                $type: "string" 
            } 
        },
    },
);

module.exports = mongoose.model("Message", schema);
