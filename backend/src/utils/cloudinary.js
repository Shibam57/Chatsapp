const { v2: cloudinary } = require("cloudinary");
const ApiError = require("./ApiError");
const MAX = 5 * 1024 * 1024;
function imageBuffer(input) {
  let b = input;
  if (typeof input === "string") {
    const match =
      /^data:image\/(?:jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
        input,
      );
    if (!match || match[1].length > Math.ceil(MAX / 3) * 4)
      throw new ApiError(400, "Provide a supported image data URL (max 5 MB)");
    b = Buffer.from(match[1], "base64");
  }
  if (!Buffer.isBuffer(b) || !b.length || b.length > MAX)
    throw new ApiError(400, "Image must be at most 5 MB");
  const valid =
    b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString()) ||
    (b.subarray(0, 4).toString() === "RIFF" &&
      b.subarray(8, 12).toString() === "WEBP");
  if (!valid)
    throw new ApiError(
      400,
      "Only JPEG, PNG, GIF and WebP images are supported",
    );
  return b;
}
async function uploadOnCloudinary(input, folder = "messages") {
  const buffer = imageBuffer(input);
  if (
    ![
      "CLOUDINARY_CLOUD_NAME",
      "CLOUDINARY_API_KEY",
      "CLOUDINARY_API_SECRET",
    ].every((k) => process.env[k])
  )
    throw new ApiError(503, "Image uploads are not configured");
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  try {
    return await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `chat-app/${folder}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp", "gif"],
          timeout: 30000,
        },
        (err, result) => (err ? reject(err) : resolve(result)),
      );
      stream.on("error", reject);
      stream.end(buffer);
    });
  } catch {
    throw new ApiError(502, "Image upload failed");
  }
}
async function deleteFromCloudinary(publicId) {
  if (publicId)
    try {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: "image",
        invalidate: true,
      });
    } catch {
      console.error("Cloudinary cleanup failed");
    }
}

module.exports = { 
    uploadOnCloudinary, 
    deleteFromCloudinary, 
    imageBuffer 
};
