const { authenticate, bearer } = require("../services/auth.service");

module.exports = async (req, res, next) => {
  const auth = await authenticate(
    bearer(req.get("Authorization")) || req.cookies?.accessToken,
  );
  req.user = auth.user;
  req.sessionId = auth.sessionId;
  next();
};
