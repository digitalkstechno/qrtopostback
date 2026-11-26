const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const MAX_FILE_SIZE_MB = Number(process.env.MAX_UPLOAD_SIZE_MB || 10);
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.jpg';
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `photo-${uniqueSuffix}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();

  if (!ALLOWED_MIME_TYPES.has(mime) || !ALLOWED_EXTENSIONS.has(ext)) {
    const error = new Error(
      'Invalid image format. Please upload a JPG, JPEG, PNG, or WEBP photo.'
    );
    error.status = 400;
    error.code = 'INVALID_FILE_TYPE';
    return cb(error, false);
  }

  return cb(null, true);
}

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter,
});

/**
 * Middleware wrapper to turn Multer errors into clean JSON API responses.
 */
function uploadSinglePhoto(req, res, next) {
  const handler = upload.single('photo');
  handler(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          code: 'LIMIT_FILE_SIZE',
          message: `Photo is too large. Maximum allowed file size is ${MAX_FILE_SIZE_MB} MB.`,
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          success: false,
          code: 'LIMIT_UNEXPECTED_FILE',
          message: 'Please upload a single image using the "photo" field.',
        });
      }
      return res.status(400).json({
        success: false,
        code: err.code || 'UPLOAD_ERROR',
        message: err.message || 'Image upload failed.',
      });
    }

    return res.status(err.status || 400).json({
      success: false,
      code: err.code || 'INVALID_FILE',
      message: err.message || 'Invalid image upload.',
    });
  });
}

module.exports = {
  uploadSinglePhoto,
  UPLOAD_DIR,
  MAX_FILE_SIZE_MB,
};
