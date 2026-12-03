require("dotenv").config({ quiet: true });
const { validateConfig } = require("./config");
const connectDB = require("./db/mongoDB");
const mongoose = require("mongoose");
async function start() {
  validateConfig();
  await connectDB();
  await Promise.all([
    require("./models/user.model").init(),
    require("./models/session.model").init(),
    require("./models/message.model").init(),
  ]);
  const { server } = require("./app");
  const { initSocket } = require("./socket");
  const io = initSocket(server);
  const port = Number(process.env.PORT || 8000);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, resolve);
  });
  console.log(`Chat API listening on port ${port}`);
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    const timer = setTimeout(() => process.exit(1), 10000);
    timer.unref();
    await new Promise((resolve) => io.close(resolve));
    await mongoose.disconnect();
    clearTimeout(timer);
    process.exit(0);
  }
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
start().catch(async (err) => {
  console.error(
    "Startup failed:",
    err.name,
    err.code || (err.name === "Error" ? err.message : ""),
  );
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
