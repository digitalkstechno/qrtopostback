const express = require('express');
const router = express.Router();
const { getDbStatus } = require('../config/db');

router.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'Holika Dahan Personalized Poster Generator API',
    version: '1.0.0',
    endpoints: {
      health: 'GET /api/health',
      generatePoster: 'POST /api/posters/generate',
      getPoster: 'GET /api/posters/:id',
      downloadPoster: 'GET /api/posters/:id/download?format=jpg|png',
      adminListPosters: 'GET /api/posters (admin key required)',
    },
  });
});

router.get('/api/health', (_req, res) => {
  const db = getDbStatus();
  res.status(db.connected ? 200 : 503).json({
    success: db.connected,
    status: db.connected ? 'ok' : 'degraded',
    database: db,
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
