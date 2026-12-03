const multer = require("multer");

module.exports = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 12,
    fieldSize: 7 * 1024 * 1024,
    parts: 13,
  },
  fileFilter(req, file, cb) {
    cb(null, true);
  },
});
