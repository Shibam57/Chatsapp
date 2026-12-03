const mongoose = require("mongoose");
module.exports = async () => {
  const conn = await mongoose.connect(process.env.MONGODB_URL, {
    serverSelectionTimeoutMS: 10000,
  });
  console.log("MongoDB connected");
  return conn;
};
