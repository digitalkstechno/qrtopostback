const mongoose = require('mongoose');

const PosterSchema = new mongoose.Schema(
  {
    userName: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [60, 'Name cannot exceed 60 characters'],
    },
    greeting: {
      type: String,
      trim: true,
      maxlength: [160, 'Greeting cannot exceed 160 characters'],
      default:
        'Best wishes to you and your family for a Holi filled with colorful moments and memories to cherish for long. Happy Holi',
    },
    posterSize: {
      type: String,
      enum: ['1080x1350', '1080x1080'],
      default: '1080x1350',
    },
    originalPhotoName: {
      type: String,
      required: true,
    },
    originalPhotoPath: {
      type: String,
      required: true,
    },
    originalPhotoUrl: {
      type: String,
      required: true,
    },
    originalMimeType: {
      type: String,
      required: true,
    },
    originalFileSize: {
      type: Number,
      required: true,
    },
    jpgFileName: {
      type: String,
      required: true,
    },
    jpgFilePath: {
      type: String,
      required: true,
    },
    jpgUrl: {
      type: String,
      required: true,
    },
    jpgSizeBytes: {
      type: Number,
      required: true,
    },
    pngFileName: {
      type: String,
      required: true,
    },
    pngFilePath: {
      type: String,
      required: true,
    },
    pngUrl: {
      type: String,
      required: true,
    },
    pngSizeBytes: {
      type: Number,
      required: true,
    },
    width: {
      type: Number,
      default: 1080,
    },
    height: {
      type: Number,
      default: 1350,
    },
    downloadCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

PosterSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Poster', PosterSchema);
