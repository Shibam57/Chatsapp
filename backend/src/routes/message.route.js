const router = require("express").Router();
const c = require("../controllers/message.controller");
const verify = require("../middlewares/auth.middleware");
const upload = require("../middlewares/multer.middleware");
const { rateLimit } = require("../middlewares/security");
router.use(verify);
router.get("/users-with-messages", c.getUsersForSidebar);
router.post(
  "/send/:id",
  rateLimit(60, 60000, (req) => req.user._id),
  upload.single("image"),
  c.sendMessage,
);
router.put("/mark-as-seen/:id", c.markMessagesAsSeen);
router.get("/search/:id", c.searchMessages);
router.patch("/:messageId/reaction", c.reactMessage);
router.patch("/:messageId", c.editMessage);
router.delete("/:messageId", c.deleteMessage);
router.get("/:id", c.getMessages);
module.exports = router;
