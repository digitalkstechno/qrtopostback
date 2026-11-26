const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Poster = require('../models/Poster');
const {
  generateHoliPoster,
  SIZE_CONFIGS,
} = require('../services/posterGenerator');

function getBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) {
    return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto');
  const protocol = forwardedProto
    ? forwardedProto.split(',')[0].trim()
    : req.protocol;
  return `${protocol}://${req.get('host')}`;
}

function toMediaUrl(baseUrl, relPath) {
  if (!relPath) return '';
  if (/^https?:\/\//i.test(relPath)) return relPath;
  const normalized = relPath.startsWith('/') ? relPath : `/${relPath}`;
  if (normalized.startsWith('/api/')) return `${baseUrl}${normalized}`;
  return `${baseUrl}/api/media${normalized}`;
}

function serializePoster(poster, baseUrl) {
  return {
    id: poster._id,
    userName: poster.userName,
    greeting: poster.greeting,
    posterSize: poster.posterSize || `${poster.width}x${poster.height}`,
    originalPhotoName: poster.originalPhotoName,
    originalPhotoUrl: toMediaUrl(baseUrl, poster.originalPhotoUrl),
    jpgUrl: toMediaUrl(baseUrl, poster.jpgUrl),
    pngUrl: toMediaUrl(baseUrl, poster.pngUrl),
    downloadJpgUrl: `${baseUrl}/api/posters/${poster._id}/download?format=jpg`,
    downloadPngUrl: `${baseUrl}/api/posters/${poster._id}/download?format=png`,
    jpgSizeBytes: poster.jpgSizeBytes,
    pngSizeBytes: poster.pngSizeBytes,
    width: poster.width,
    height: poster.height,
    downloadCount: poster.downloadCount,
    createdAt: poster.createdAt,
  };
}

function cleanupFileQuietly(filePath) {
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
}

/**
 * POST /api/posters/generate
 * Multipart form: name (required), photo (required file), greeting (optional), theme (optional)
 */
async function createPoster(req, res, next) {
  const uploadedFile = req.file;
  const generatedArtifacts = [];

  try {
    const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!rawName) {
      cleanupFileQuietly(uploadedFile?.path);
      return res.status(400).json({
        success: false,
        code: 'MISSING_NAME',
        message: 'Please enter your name to personalize the poster.',
      });
    }

    if (rawName.length < 2 || rawName.length > 60) {
      cleanupFileQuietly(uploadedFile?.path);
      return res.status(400).json({
        success: false,
        code: 'INVALID_NAME_LENGTH',
        message: 'Name must be between 2 and 60 characters.',
      });
    }

    if (!uploadedFile) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_PHOTO',
        message: 'Please upload your profile photo (JPG, PNG, or WEBP).',
      });
    }

    const requestedSize =
      typeof req.body.size === 'string' && SIZE_CONFIGS[req.body.size]
        ? req.body.size
        : '1080x1350';

    const result = await generateHoliPoster({
      photoPath: uploadedFile.path,
      userName: rawName,
      posterSize: requestedSize,
    });

    generatedArtifacts.push(result.jpgFilePath, result.pngFilePath);

    const originalPhotoRelUrl = `/uploads/${uploadedFile.filename}`;
    const jpgRelUrl = `/posters/${result.jpgFileName}`;
    const pngRelUrl = `/posters/${result.pngFileName}`;

    const posterDoc = await Poster.create({
      userName: result.doctorName,
      posterSize: result.posterSize,
      originalPhotoName: uploadedFile.originalname,
      originalPhotoPath: uploadedFile.path,
      originalPhotoUrl: originalPhotoRelUrl,
      originalMimeType: uploadedFile.mimetype,
      originalFileSize: uploadedFile.size,
      jpgFileName: result.jpgFileName,
      jpgFilePath: result.jpgFilePath,
      jpgUrl: jpgRelUrl,
      jpgSizeBytes: result.jpgSizeBytes,
      pngFileName: result.pngFileName,
      pngFilePath: result.pngFilePath,
      pngUrl: pngRelUrl,
      pngSizeBytes: result.pngSizeBytes,
      width: result.width,
      height: result.height,
    });

    const baseUrl = getBaseUrl(req);
    return res.status(201).json({
      success: true,
      message: 'Your personalized Happy Holi poster is ready!',
      poster: serializePoster(posterDoc, baseUrl),
    });
  } catch (err) {
    cleanupFileQuietly(uploadedFile?.path);
    generatedArtifacts.forEach(cleanupFileQuietly);
    return next(err);
  }
}

/**
 * GET /api/posters
 * Admin-only listing of generated posters (requires matching x-admin-key header).
 * Public listing is disabled so users cannot view other users' uploads/posters.
 */
async function listPosters(req, res, next) {
  try {
    const adminKey = process.env.ADMIN_API_KEY;
    const providedKey = req.get('x-admin-key');
    if (!adminKey || !providedKey || providedKey !== adminKey) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Public poster listing is disabled.',
      });
    }

    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const posters = await Poster.find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const baseUrl = getBaseUrl(req);
    return res.json({
      success: true,
      count: posters.length,
      posters: posters.map((poster) => serializePoster(poster, baseUrl)),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/posters/:id
 * Retrieves a single poster by MongoDB ObjectId.
 */
async function getPosterById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_POSTER_ID',
        message: 'Invalid poster ID format.',
      });
    }

    const poster = await Poster.findById(id).lean();
    if (!poster) {
      return res.status(404).json({
        success: false,
        code: 'POSTER_NOT_FOUND',
        message: 'Poster not found.',
      });
    }

    const baseUrl = getBaseUrl(req);
    return res.json({
      success: true,
      poster: serializePoster(poster, baseUrl),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/posters/:id/download?format=jpg|png
 * Streams the poster with Content-Disposition attachment and increments downloadCount.
 */
async function downloadPoster(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_POSTER_ID',
        message: 'Invalid poster ID format.',
      });
    }

    const format = (req.query.format || 'jpg').toString().toLowerCase();
    if (format !== 'jpg' && format !== 'png') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_FORMAT',
        message: 'Format must be either "jpg" or "png".',
      });
    }

    const poster = await Poster.findByIdAndUpdate(
      id,
      { $inc: { downloadCount: 1 } },
      { new: true }
    );

    if (!poster) {
      return res.status(404).json({
        success: false,
        code: 'POSTER_NOT_FOUND',
        message: 'Poster not found.',
      });
    }

    const targetPath =
      format === 'png' ? poster.pngFilePath : poster.jpgFilePath;

    if (!targetPath || !fs.existsSync(targetPath)) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'Generated poster file no longer exists on server.',
      });
    }

    const safeSlug = poster.userName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'doctor';
    const downloadName = `happy-holi-${safeSlug}.${format}`;

    res.setHeader(
      'Content-Type',
      format === 'png' ? 'image/png' : 'image/jpeg'
    );
    return res.download(path.resolve(targetPath), downloadName);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createPoster,
  listPosters,
  getPosterById,
  downloadPoster,
};
