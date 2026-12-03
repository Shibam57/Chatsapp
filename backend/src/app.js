const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const http = require("node:http");
const mongoose = require("mongoose");
const { allowedOrigin } = require("./config");
const { security, rateLimit, errorHandler } = require("./middlewares/security");
const ApiError = require("./utils/ApiError");
const app = express();
const server = http.createServer(app);
app.disable("x-powered-by");

if (process.env.TRUST_PROXY_HOPS)
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
app.use(security);
app.use(
  cors({
    origin: (origin, cb) => cb(null, allowedOrigin(origin)),
    credentials: true,
  }),
);
app.use(rateLimit(300, 60000));
app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: false, limit: "8mb" }));
app.use(cookieParser());
app.get("/health", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res
    .status(ready ? 200 : 503)
    .json({
      status: ready ? "ok" : "unavailable",
      database: ready ? "connected" : "disconnected",
    });
});
app.use("/api/v1/users", require("./routes/user.route"));
app.use("/api/v1/messages", require("./routes/message.route"));
app.use((req, res, next) => next(new ApiError(404, "Route not found")));
app.use(errorHandler);
module.exports = { app, server };
