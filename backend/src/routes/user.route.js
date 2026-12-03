const router = require("express").Router();
const c = require("../controllers/user.controller");
const upload = require("../middlewares/multer.middleware");
const verify = require("../middlewares/auth.middleware");
const { rateLimit } = require("../middlewares/security");
const loginLimit = rateLimit(15, 15 * 60 * 1000);
router.post("/register", loginLimit, upload.single("avatar"), c.registerUser);
router.post("/login", loginLimit, c.loginUser);
router.post("/logout", c.logoutUser);
router.post("/refresh-token", rateLimit(40, 60000), c.refreshAccessToken);
router.put("/change-password", verify, loginLimit, c.changeUserPassword);
router.get("/profile", verify, c.getCurrentUser);
router.patch("/profile", verify, c.updateProfile);
router.put(
  "/avatar",
  verify,
  rateLimit(10, 60000),
  upload.single("avatar"),
  c.updateAvatar,
);
router.get("/search", verify, c.searchUser);
router.get("/check", verify, c.checkUser);
module.exports = router;
