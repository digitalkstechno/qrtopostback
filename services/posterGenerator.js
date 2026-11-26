const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');

const HERO_ARTWORK_PATH = path.join(
  __dirname,
  '..',
  'assets',
  'happy-holi-medical-hero.png'
);
const POSTERS_DIR = path.join(__dirname, '..', 'public', 'posters');
fs.mkdirSync(POSTERS_DIR, { recursive: true });

const DEFAULT_GREETING =
  'Best wishes to you and your family for a Holi filled with colorful moments and memories to cherish for long. Happy Holi';

const SIZE_CONFIGS = {
  '1080x1350': {
    id: '1080x1350',
    label: '1080 × 1350 (Portrait)',
    width: 1080,
    height: 1350,
    heroWidth: 800,
    heroHeight: 552,
    heroTop: 88,
    quoteStartY: 676,
    quoteLineGap: 40,
    quoteFontSize: 28,
    quoteMaxChars: 48,
    portraitDiameter: 194,
    portraitCy: 912,
    cardWidth: 680,
    cardTop: 912,
    cardHeight: 266,
    footerHeight: 62,
  },
  '1080x1080': {
    id: '1080x1080',
    label: '1080 × 1080 (Square)',
    width: 1080,
    height: 1080,
    heroWidth: 640,
    heroHeight: 441,
    heroTop: 58,
    quoteStartY: 534,
    quoteLineGap: 35,
    quoteFontSize: 24,
    quoteMaxChars: 54,
    portraitDiameter: 162,
    portraitCy: 730,
    cardWidth: 620,
    cardTop: 730,
    cardHeight: 228,
    footerHeight: 54,
  },
};

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Normalizes doctor name with a clean "Dr. " prefix and neat capitalization.
 */
function formatDoctorName(rawName) {
  const cleaned = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Dr.';
  const withoutPrefix = cleaned.replace(/^dr\.?\s+/i, '').trim();
  if (!withoutPrefix) return 'Dr.';

  const formatted = withoutPrefix
    .split(' ')
    .map((word) => {
      if (!word) return word;
      // Preserve existing mixed/all-caps acronyms or initials like A.K.
      if (/^[A-Z0-9.&]+$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');

  return `Dr. ${formatted}`;
}

function getDynamicNameFontSize(name, isSquare) {
  const len = name.length;
  const scale = isSquare ? 0.88 : 1;
  let base = 24;
  if (len <= 16) base = 44;
  else if (len <= 24) base = 37;
  else if (len <= 32) base = 31;
  else if (len <= 42) base = 26;
  return Math.round(base * scale);
}

function wrapLines(text, maxCharsPerLine = 48, maxLines = 3) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  return lines.slice(0, maxLines);
}

/**
 * Validates that the uploaded file is a genuine, decodable image and checks dimensions.
 */
async function validateUploadedImage(filePath) {
  let metadata;
  try {
    metadata = await sharp(filePath).metadata();
  } catch (_err) {
    const error = new Error(
      'Uploaded file appears corrupted or is not a valid image.'
    );
    error.status = 400;
    error.code = 'CORRUPT_IMAGE';
    throw error;
  }

  const allowedFormats = new Set(['jpeg', 'png', 'webp']);
  if (!metadata || !allowedFormats.has(metadata.format)) {
    const error = new Error(
      'Unsupported image format detected. Please upload a valid JPG, PNG, or WEBP photo.'
    );
    error.status = 400;
    error.code = 'UNSUPPORTED_IMAGE_FORMAT';
    throw error;
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width < 100 ||
    metadata.height < 100
  ) {
    const error = new Error(
      'Image resolution is too small. Please upload a photo at least 100×100 pixels.'
    );
    error.status = 400;
    error.code = 'IMAGE_TOO_SMALL';
    throw error;
  }

  return metadata;
}

/**
 * Creates a circularly cropped PNG buffer of the doctor's uploaded photo.
 */
async function createCircularPortrait(photoPath, diameter) {
  const radius = diameter / 2;
  const circleMaskSvg = Buffer.from(
    `<svg width="${diameter}" height="${diameter}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${radius}" cy="${radius}" r="${radius}" fill="#ffffff"/>
    </svg>`
  );

  return sharp(photoPath)
    .rotate()
    .resize(diameter, diameter, {
      fit: 'cover',
      position: 'attention',
      kernel: sharp.kernel.lanczos3,
    })
    .ensureAlpha()
    .composite([
      {
        input: circleMaskSvg,
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Prepares the exact user-supplied Medical-Holi hero artwork:
 * trims the faint outer margin, lifts near-white background gray to pure white,
 * upscales crisply, and composites using multiply so zero box edge appears.
 */
async function prepareHeroArtwork(heroWidth, heroHeight) {
  if (!fs.existsSync(HERO_ARTWORK_PATH)) {
    throw new Error('Medical Holi hero artwork asset is missing on the server.');
  }

  const meta = await sharp(HERO_ARTWORK_PATH).metadata();
  const trimX = 6;
  const trimY = 6;
  const cropW = Math.max(100, (meta.width || 290) - trimX * 2);
  const cropH = Math.max(100, (meta.height || 200) - trimY * 2);

  return sharp(HERO_ARTWORK_PATH)
    .extract({ left: trimX, top: trimY, width: cropW, height: cropH })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .linear(1.075, -2)
    .resize(heroWidth, heroHeight, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
      kernel: sharp.kernel.lanczos3,
    })
    .sharpen({ sigma: 0.75, m1: 0.5, m2: 1.4 })
    .png()
    .toBuffer();
}

/**
 * Builds the minimal off-white & burgundy poster base with a centered
 * overlapping medallion Doctor profile card.
 */
function buildPosterLayoutSvg({ doctorName, greeting, sizeConfig }) {
  const { width, height, portraitDiameter, portraitCy, cardWidth, cardTop, cardHeight } =
    sizeConfig;
  const isSquare = sizeConfig.id === '1080x1080';
  const portraitRadius = portraitDiameter / 2;
  const portraitCx = Math.round(width / 2);

  const safeName = escapeXml(doctorName);
  const nameFontSize = getDynamicNameFontSize(doctorName, isSquare);
  const quoteLines = wrapLines(greeting, sizeConfig.quoteMaxChars, 3);

  const quoteSvg = quoteLines
    .map((line, idx) => {
      const y = sizeConfig.quoteStartY + idx * sizeConfig.quoteLineGap;
      const openQuote = idx === 0 ? '“' : '';
      const closeQuote = idx === quoteLines.length - 1 ? '”' : '';
      return `<text x="540" y="${y}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${sizeConfig.quoteFontSize}" font-weight="500" fill="#4A2332">${escapeXml(
        `${openQuote}${line}${closeQuote}`
      )}</text>`;
    })
    .join('\n  ');

  const cardLeft = Math.round((width - cardWidth) / 2);
  const portraitBottomY = portraitCy + portraitRadius;

  const eyebrowY = portraitBottomY + (isSquare ? 28 : 34);
  const nameY = eyebrowY + (isSquare ? 42 : 48);
  const dividerY = nameY + (isSquare ? 20 : 22);
  const taglineY = dividerY + (isSquare ? 28 : 32);

  const footerTop = height - sizeConfig.footerHeight;

  return {
    portraitLeft: Math.round(portraitCx - portraitRadius),
    portraitTop: Math.round(portraitCy - portraitRadius),
    heroLeft: Math.round((width - sizeConfig.heroWidth) / 2),
    heroTop: sizeConfig.heroTop,
    svgBuffer: Buffer.from(`
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="cardShadow" x="-10%" y="-10%" width="120%" height="125%">
      <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#4A2332" flood-opacity="0.10"/>
    </filter>
    <filter id="avatarShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#4A2332" flood-opacity="0.18"/>
    </filter>
    <clipPath id="cardClip">
      <rect x="${cardLeft}" y="${cardTop}" width="${cardWidth}" height="${cardHeight}" rx="28" ry="28"/>
    </clipPath>
  </defs>

  <!-- Clean Minimal Off-White Canvas (#F4F1F2) -->
  <rect width="${width}" height="${height}" fill="#F4F1F2"/>

  <!-- Subtle Hairline Framing Border -->
  <rect x="26" y="26" width="${width - 52}" height="${height - sizeConfig.footerHeight - 40}"
        fill="none" stroke="#E2D8DC" stroke-width="1.5"/>

  <!-- Minimal Burgundy Quote / Wishes Text -->
  ${quoteSvg}

  <!-- Centered Editorial Doctor Signature Card -->
  <g filter="url(#cardShadow)">
    <rect x="${cardLeft}" y="${cardTop}" width="${cardWidth}" height="${cardHeight}" rx="28" ry="28"
          fill="#FFFFFF" stroke="#E2D5DA" stroke-width="1.8"/>
  </g>

  <!-- Crisp Solid Burgundy Bottom Accent Ribbon clipped cleanly to card rounded corners -->
  <g clip-path="url(#cardClip)">
    <rect x="${cardLeft}" y="${cardTop + cardHeight - 10}" width="${cardWidth}" height="10" fill="#722F46"/>
  </g>

  <!-- Delicate Minimal Festive Color Dots Flanking Medallion on Card Top -->
  <circle cx="${portraitCx - portraitRadius - 34}" cy="${cardTop + 34}" r="4.5" fill="#F59E0B" fill-opacity="0.85"/>
  <circle cx="${portraitCx - portraitRadius - 54}" cy="${cardTop + 34}" r="3" fill="#EC4899" fill-opacity="0.75"/>
  <circle cx="${portraitCx + portraitRadius + 34}" cy="${cardTop + 34}" r="4.5" fill="#0EA5E9" fill-opacity="0.85"/>
  <circle cx="${portraitCx + portraitRadius + 54}" cy="${cardTop + 34}" r="3" fill="#22C55E" fill-opacity="0.75"/>

  <!-- Double-Ring Overlapping Doctor Portrait Frame -->
  <g filter="url(#avatarShadow)">
    <circle cx="${portraitCx}" cy="${portraitCy}" r="${portraitRadius + 10}" fill="#FFFFFF"/>
  </g>
  <circle cx="${portraitCx}" cy="${portraitCy}" r="${portraitRadius + 6}" fill="#722F46"/>
  <circle cx="${portraitCx}" cy="${portraitCy}" r="${portraitRadius + 2}" fill="#FFFFFF"/>

  <!-- Centered Doctor Identity & Wishes -->
  <text x="${portraitCx}" y="${eyebrowY}" text-anchor="middle"
        font-family="Segoe UI, Arial, sans-serif" font-size="${isSquare ? 13 : 14}" font-weight="700"
        fill="#8E566A" letter-spacing="3.5">✚  WARM HOLI WISHES FROM  ✚</text>

  <text x="${portraitCx}" y="${nameY}" text-anchor="middle"
        font-family="Georgia, Cambria, Times New Roman, serif" font-size="${nameFontSize}" font-weight="700"
        fill="#722F46">${safeName}</text>

  <!-- Centered Minimal Diamond Divider -->
  <line x1="${portraitCx - 110}" y1="${dividerY}" x2="${portraitCx + 110}" y2="${dividerY}"
        stroke="#DFCFD5" stroke-width="1.5"/>
  <polygon points="${portraitCx},${dividerY - 5} ${portraitCx + 5},${dividerY} ${portraitCx},${dividerY + 5} ${portraitCx - 5},${dividerY}"
           fill="#722F46"/>

  <text x="${portraitCx}" y="${taglineY}" text-anchor="middle"
        font-family="Segoe UI, Arial, sans-serif" font-size="${isSquare ? 15 : 17}" font-weight="600"
        fill="#5E434E">Wishing You Good Health, Peace &amp; Colorful Joy</text>

  <!-- Solid Burgundy Footer Strip with Minimal White Pill Badge -->
  <rect x="0" y="${footerTop}" width="${width}" height="${sizeConfig.footerHeight}" fill="#722F46"/>
  <rect x="190" y="${footerTop + 11}" width="${width - 380}" height="${sizeConfig.footerHeight - 22}" rx="${(sizeConfig.footerHeight - 22) / 2}"
        fill="#FFFFFF" stroke="#531F31" stroke-width="2"/>
  <text x="540" y="${footerTop + Math.round(sizeConfig.footerHeight * 0.62)}" text-anchor="middle"
        font-family="Segoe UI, Arial, sans-serif" font-size="${isSquare ? 15 : 17}" font-weight="700"
        fill="#722F46" letter-spacing="2.5">✚  HAPPY HOLI  •  COLORS OF CARE &amp; WELLNESS  ✚</text>
</svg>
`),
  };
}

/**
 * Generates both high-quality JPG and lossless PNG personalized Doctor Holi posters
 * in the selected output dimensions (1080x1350 or 1080x1080).
 */
async function generateHoliPoster({
  photoPath,
  userName,
  posterSize = '1080x1350',
  greeting = DEFAULT_GREETING,
}) {
  const sizeConfig = SIZE_CONFIGS[posterSize] || SIZE_CONFIGS['1080x1350'];
  const imageMetadata = await validateUploadedImage(photoPath);
  const doctorName = formatDoctorName(userName);

  const [heroArtwork, circularPortrait, layout] = await Promise.all([
    prepareHeroArtwork(sizeConfig.heroWidth, sizeConfig.heroHeight),
    createCircularPortrait(photoPath, sizeConfig.portraitDiameter),
    Promise.resolve(
      buildPosterLayoutSvg({
        doctorName,
        greeting,
        sizeConfig,
      })
    ),
  ]);

  const compositeBuffer = await sharp(layout.svgBuffer)
    .composite([
      {
        input: heroArtwork,
        left: layout.heroLeft,
        top: layout.heroTop,
        blend: 'multiply',
      },
      {
        input: circularPortrait,
        left: layout.portraitLeft,
        top: layout.portraitTop,
      },
    ])
    .png()
    .toBuffer();

  const fileId = `holi-poster-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
  const jpgFileName = `${fileId}.jpg`;
  const pngFileName = `${fileId}.png`;

  const jpgFilePath = path.join(POSTERS_DIR, jpgFileName);
  const pngFilePath = path.join(POSTERS_DIR, pngFileName);

  await Promise.all([
    sharp(compositeBuffer)
      .jpeg({
        quality: 94,
        mozjpeg: true,
        chromaSubsampling: '4:4:4',
      })
      .toFile(jpgFilePath),
    sharp(compositeBuffer)
      .png({
        compressionLevel: 8,
        adaptiveFiltering: true,
      })
      .toFile(pngFilePath),
  ]);

  const [jpgStats, pngStats] = await Promise.all([
    fs.promises.stat(jpgFilePath),
    fs.promises.stat(pngFilePath),
  ]);

  return {
    doctorName,
    posterSize: sizeConfig.id,
    width: sizeConfig.width,
    height: sizeConfig.height,
    originalImageMeta: {
      width: imageMetadata.width,
      height: imageMetadata.height,
      format: imageMetadata.format,
    },
    jpgFileName,
    jpgFilePath,
    jpgSizeBytes: jpgStats.size,
    pngFileName,
    pngFilePath,
    pngSizeBytes: pngStats.size,
  };
}

module.exports = {
  generateHoliPoster,
  formatDoctorName,
  validateUploadedImage,
  SIZE_CONFIGS,
  POSTERS_DIR,
};
