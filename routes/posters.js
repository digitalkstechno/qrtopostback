const express = require('express');
const router = express.Router();

const { uploadSinglePhoto } = require('../middleware/upload');
const {
  createPoster,
  listPosters,
  getPosterById,
  downloadPoster,
} = require('../controllers/posterController');

router.get('/', listPosters);
router.post('/generate', uploadSinglePhoto, createPoster);
router.get('/:id', getPosterById);
router.get('/:id/download', downloadPoster);

module.exports = router;
