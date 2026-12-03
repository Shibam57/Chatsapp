const ApiError = require("../utils/ApiError");
const { allowedOrigin } = require("../config");

function security(req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    !allowedOrigin(req.get("Origin"))
  )
    return next(new ApiError(403, "Origin not allowed"));
  next();
}

function rateLimit(max, windowMs, keyFn = (req) => req.ip) {
  const buckets = new Map();
  let lastSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now - lastSweep > windowMs) {
      for (const [k, v] of buckets) if (v.end <= now) buckets.delete(k);
      lastSweep = now;
    }
    const key = String(keyFn(req));
    let v = buckets.get(key);
    if (!v || v.end <= now) {
      if (buckets.size >= 20000)
        return next(new ApiError(429, "Server rate limit reached"));
      v = { count: 0, end: now + windowMs };
      buckets.set(key, v);
    }
    if (++v.count > max) {
      res.set("Retry-After", String(Math.ceil((v.end - now) / 1000)));
      return next(new ApiError(429, "Too many requests"));
    }
    next();
  };
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let status = err.statusCode || err.status || 500;
  let message = err.message;
  if (err.code === 11000) {
    status = 409;
    message = "A record with these details already exists";
  } else if (err.name === "ValidationError" || err.name === "CastError") {
    status = 400;
    message = "Invalid request data";
  } else if (err.name === "MulterError") {
    status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message = "Invalid upload or upload limit exceeded";
  }
  if (status >= 500) {
    console.error("Request failed:", err.name, err.code || status);
    if (!(err instanceof ApiError)) message = "Internal server error";
  }
  if (!Number.isInteger(status) || status < 400 || status > 599) status = 500;
  res
    .status(status)
    .json({
      statusCode: status,
      success: false,
      data: null,
      message: message || "Request failed",
      errors: [],
    });
}

module.exports = { 
    security, 
    rateLimit, 
    errorHandler 
};
