const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    fullname: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 80,
    },
    avatar: { type: String, default: "" },
    avatarPublicId: { type: String, select: false },
    about: { type: String, default: "", maxlength: 140 },
    lastSeen: { type: Date, default: null },
    password: { type: String, required: true, select: false },
    refreshToken: { type: String, select: false }, // legacy field, never used for new sessions
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.password;
        delete ret.refreshToken;
        delete ret.avatarPublicId;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.pre("save", async function () {
  if (this.isModified("password"))
    this.password = await bcrypt.hash(this.password, 12);
});
userSchema.methods.isPasswordMatch = function (value) {
  return bcrypt.compare(value, this.password);
};
module.exports = mongoose.model("User", userSchema);
