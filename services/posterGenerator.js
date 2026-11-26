const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');

const TEMPLATE_PATH = path.join(__dirname, '..', 'assets', 'holika-dahan-bg.jpg');
const POSTERS_DIR = path.join(__dirname, '..', 'public', 'posters');
fs.mkdirSync(POSTERS_DIR, { recursive: true });

const DEFAULT_GREETING =
  'May the sacred fire of Holika Dahan burn away all negativity and bring joy, harmony & prosperity.';

const SIZE_CONFIGS = {
  '1080x1350': {
    id: '1080x1350',
    label: '1080 × 1350 (Portrait)',
    width: 1080,
    height: 1350,
    portraitCx: 540,
    portraitCy: 486,
    portraitDiameter: 344,
    headerEyebrowY: 78,
    headerTitleY: 138,
    headerTitleSize: 54,
    headerHindiY: 178,
    headerHindiSize: 21,
    dividerY: 196,
    wishesLabelY: 716,
    ribbonTop: 736,
    ribbonHeight: 88,
    greetingStartY: 862,
    greetingLineGap: 30,
    greetingFontSize: 21,
    footerRectY: 1280,
    footerTextY: 1303,
  },
  '1080x1080': {
    id: '1080x1080',
    label: '1080 × 1080 (Square)',
    width: 1080,
    height: 1080,
    portraitCx: 540,
    portraitCy: 358,
    portraitDiameter: 238,
    headerEyebrowY: 62,
    headerTitleY: 114,
    headerTitleSize: 48,
    headerHindiY: 149,
    headerHindiSize: 19,
    dividerY: 165,
    wishesLabelY: 536,
    ribbonTop: 554,
    ribbonHeight: 74,
    greetingStartY: 656,
    greetingLineGap: 24,
    greetingFontSize: 18,
    footerRectY: 1018,
    footerTextY: 1039,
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

function getDynamicNameFontSize(name, isSquare) {
  const len = name.length;
  const scale = isSquare ? 0.84 : 1;
  let base = 21;
  if (len <= 13) base = 50;
  else if (len <= 19) base = 42;
  else if (len <= 26) base = 36;
  else if (len <= 35) base = 29;
  else if (len <= 46) base = 24;
  return Math.round(base * scale);
}

function wrapLines(text, maxCharsPerLine = 50, maxLines = 2) {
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
 * Creates a circularly cropped PNG buffer of the user's uploaded photo.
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
 * Builds a vertical gradient alpha mask to blend two background layers seamlessly.
 */
function buildVerticalFadeMask(width, height, fadeTopPx, fadeBottomPx = 0) {
  const topStop = Math.min(1, fadeTopPx / height);
  const bottomStart = Math.max(topStop, 1 - fadeBottomPx / height);
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="vfade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="${fadeTopPx > 0 ? 0 : 1}"/>
          <stop offset="${(topStop * 100).toFixed(2)}%" stop-color="#ffffff" stop-opacity="1"/>
          <stop offset="${(bottomStart * 100).toFixed(2)}%" stop-color="#ffffff" stop-opacity="1"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="${fadeBottomPx > 0 ? 0 : 1}"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#vfade)"/>
    </svg>`
  );
}

/**
 * Builds a radial alpha mask for blending the mandala halo cleanly onto the square canvas.
 */
function buildRadialFadeMask(size) {
  const half = size / 2;
  return Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="rfade" cx="50%" cy="50%" r="50%">
          <stop offset="62%" stop-color="#ffffff" stop-opacity="1"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="${size}" height="${size}" fill="url(#rfade)"/>
    </svg>`
  );
}

/**
 * Composes the artwork background tailored specifically for 1080x1350 or 1080x1080
 * while keeping the garlands, circular mandala, and bonfire intact with zero distortion.
 */
async function buildBackgroundCanvas(sizeConfig) {
  const scaledMaster = await sharp(TEMPLATE_PATH)
    .resize(1080, 1446, {
      fit: 'fill',
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer();

  if (sizeConfig.id === '1080x1350') {
    // Top band (garlands + circular mandala) shifted up slightly by 26px to keep mandala circle intact
    const topBand = await sharp(scaledMaster)
      .extract({ left: 0, top: 26, width: 1080, height: 800 })
      .png()
      .toBuffer();

    // Bottom band (bonfire + diyas + rangoli) faded softly across its top edge into the maroon middle
    const bottomRaw = await sharp(scaledMaster)
      .extract({ left: 0, top: 926, width: 1080, height: 520 })
      .ensureAlpha()
      .composite([
        {
          input: buildVerticalFadeMask(1080, 520, 110, 0),
          blend: 'dest-in',
        },
      ])
      .png()
      .toBuffer();

    return sharp({
      create: {
        width: 1080,
        height: 1350,
        channels: 3,
        background: { r: 66, g: 12, b: 22 },
      },
    })
      .composite([
        { input: topBand, left: 0, top: 0 },
        { input: bottomRaw, left: 0, top: 830 },
      ])
      .png()
      .toBuffer();
  }

  // 1080x1080 Square composition:
  // 1) Deep indigo-maroon gradient base
  const baseGradientSvg = Buffer.from(
    `<svg width="1080" height="1080" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="sqBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#140D32"/>
          <stop offset="32%" stop-color="#360928"/>
          <stop offset="68%" stop-color="#520D1B"/>
          <stop offset="100%" stop-color="#4A1508"/>
        </linearGradient>
      </defs>
      <rect width="1080" height="1080" fill="url(#sqBg)"/>
    </svg>`
  );

  // 2) Top sky & marigold garlands (faded smoothly at bottom edge)
  const topGarlands = await sharp(scaledMaster)
    .extract({ left: 0, top: 0, width: 1080, height: 260 })
    .ensureAlpha()
    .composite([
      {
        input: buildVerticalFadeMask(1080, 260, 0, 80),
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();

  // 3) Centered circular mandala ring scaled down proportionally (360x360) for square layout
  const mandalaSize = 368;
  const mandalaHalo = await sharp(scaledMaster)
    .extract({ left: 260, top: 232, width: 560, height: 560 })
    .resize(mandalaSize, mandalaSize, { kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .composite([
      {
        input: buildRadialFadeMask(mandalaSize),
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();

  // 4) Bottom bonfire, diyas & rangoli band blended softly above flame tips
  const bottomBonfire = await sharp(scaledMaster)
    .extract({ left: 0, top: 966, width: 1080, height: 480 })
    .resize(1080, 420, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .composite([
      {
        input: buildVerticalFadeMask(1080, 420, 95, 0),
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();

  return sharp(baseGradientSvg)
    .composite([
      { input: topGarlands, left: 0, top: 0 },
      {
        input: mandalaHalo,
        left: Math.round(sizeConfig.portraitCx - mandalaSize / 2),
        top: Math.round(sizeConfig.portraitCy - mandalaSize / 2),
      },
      { input: bottomBonfire, left: 0, top: 660 },
    ])
    .png()
    .toBuffer();
}

/**
 * Builds the high-resolution SVG overlay matched to the selected poster dimensions.
 */
function buildPosterOverlaySvg({ userName, greeting, sizeConfig }) {
  const { width, height, portraitCx, portraitCy, portraitDiameter } = sizeConfig;
  const radius = portraitDiameter / 2;
  const isSquare = sizeConfig.id === '1080x1080';

  const safeName = escapeXml(userName.trim());
  const nameFontSize = getDynamicNameFontSize(userName.trim(), isSquare);
  const greetingLines = wrapLines(greeting, isSquare ? 68 : 50, isSquare ? 2 : 2);

  const estimatedTextWidth = userName.trim().length * nameFontSize * 0.58;
  const ribbonWidth = Math.max(
    isSquare ? 400 : 460,
    Math.min(780, Math.round(estimatedTextWidth + (isSquare ? 120 : 140)))
  );
  const ribbonLeft = Math.round((width - ribbonWidth) / 2);
  const ribbonRight = ribbonLeft + ribbonWidth;
  const ribbonTop = sizeConfig.ribbonTop;
  const ribbonHeight = sizeConfig.ribbonHeight;
  const ribbonMidY = ribbonTop + ribbonHeight / 2;

  const greetingSvg = greetingLines
    .map((line, index) => {
      const y = sizeConfig.greetingStartY + index * sizeConfig.greetingLineGap;
      return `<text x="540" y="${y}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${sizeConfig.greetingFontSize}" font-weight="500" fill="#FFF3DC" letter-spacing="0.4" filter="url(#softShadow)">${escapeXml(
        line
      )}</text>`;
    })
    .join('\n');

  return Buffer.from(`
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="goldTitleGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFF9E6"/>
      <stop offset="45%" stop-color="#FFD97D"/>
      <stop offset="100%" stop-color="#E58B12"/>
    </linearGradient>

    <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFF3C4"/>
      <stop offset="30%" stop-color="#FCD34D"/>
      <stop offset="70%" stop-color="#D97706"/>
      <stop offset="100%" stop-color="#FFE58F"/>
    </linearGradient>

    <linearGradient id="dividerGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#F59E0B" stop-opacity="0"/>
      <stop offset="25%" stop-color="#FDE68A" stop-opacity="0.9"/>
      <stop offset="50%" stop-color="#FFFBEB" stop-opacity="1"/>
      <stop offset="75%" stop-color="#FDE68A" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
    </linearGradient>

    <radialGradient id="portraitGlow" cx="50%" cy="50%" r="50%">
      <stop offset="68%" stop-color="#F59E0B" stop-opacity="0"/>
      <stop offset="86%" stop-color="#FBBF24" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
    </radialGradient>

    <filter id="textShadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#14040A" flood-opacity="0.88"/>
    </filter>

    <filter id="softShadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#120308" flood-opacity="0.92"/>
    </filter>
  </defs>

  <!-- Subtle outer poster double border -->
  <rect x="22" y="22" width="${width - 44}" height="${height - 44}" rx="22" ry="22"
        fill="none" stroke="url(#ringGrad)" stroke-width="2" stroke-opacity="0.52"/>
  <rect x="32" y="32" width="${width - 64}" height="${height - 64}" rx="16" ry="16"
        fill="none" stroke="#FDE68A" stroke-width="1" stroke-opacity="0.26"/>

  <!-- Top Header Typography -->
  <text x="540" y="${sizeConfig.headerEyebrowY}" text-anchor="middle"
        font-family="Segoe UI, Arial, sans-serif" font-size="${isSquare ? 17 : 19}" font-weight="700"
        fill="#FDE68A" letter-spacing="4.5" filter="url(#softShadow)">✦ SHUBH HOLIKA DAHAN ✦</text>

  <text x="540" y="${sizeConfig.headerTitleY}" text-anchor="middle"
        font-family="Georgia, Cambria, Times New Roman, serif" font-size="${sizeConfig.headerTitleSize}" font-weight="700"
        fill="url(#goldTitleGrad)" letter-spacing="1" filter="url(#textShadow)">Happy Holika Dahan</text>

  <text x="540" y="${sizeConfig.headerHindiY}" text-anchor="middle"
        font-family="Nirmala UI, Segoe UI, sans-serif" font-size="${sizeConfig.headerHindiSize}" font-weight="600"
        fill="#FFE8BA" letter-spacing="0.8" filter="url(#softShadow)">होलिका दहन की हार्दिक शुभकामनाएँ</text>

  <!-- Ornamental Divider -->
  <rect x="330" y="${sizeConfig.dividerY}" width="420" height="2" fill="url(#dividerGrad)"/>
  <polygon points="540,${sizeConfig.dividerY - 7} 548,${sizeConfig.dividerY + 1} 540,${sizeConfig.dividerY + 9} 532,${sizeConfig.dividerY + 1}" fill="#FFF3C4"/>

  <!-- Soft golden aura around mandala portrait -->
  <circle cx="${portraitCx}" cy="${portraitCy}" r="${radius + 28}" fill="url(#portraitGlow)"/>

  <!-- Ornate multi-layered metallic golden frame around circular photo -->
  <circle cx="${portraitCx}" cy="${portraitCy}" r="${radius + 7}"
          fill="none" stroke="#FDE68A" stroke-width="1.8" stroke-opacity="0.65"/>
  <circle cx="${portraitCx}" cy="${portraitCy}" r="${radius + 2}"
          fill="none" stroke="url(#ringGrad)" stroke-width="7" filter="url(#softShadow)"/>
  <circle cx="${portraitCx}" cy="${portraitCy}" r="${radius - 2}"
          fill="none" stroke="#451A03" stroke-width="1.8" stroke-opacity="0.6"/>

  <!-- Four cardinal sparkle accents on portrait frame -->
  <circle cx="${portraitCx}" cy="${portraitCy - radius - 7}" r="4" fill="#FFFBEB"/>
  <circle cx="${portraitCx}" cy="${portraitCy + radius + 7}" r="4" fill="#FFFBEB"/>
  <circle cx="${portraitCx - radius - 7}" cy="${portraitCy}" r="4" fill="#FFFBEB"/>
  <circle cx="${portraitCx + radius + 7}" cy="${portraitCy}" r="4" fill="#FFFBEB"/>

  <!-- Personalized Wishes Eyebrow -->
  <text x="540" y="${sizeConfig.wishesLabelY}" text-anchor="middle"
        font-family="Segoe UI, Arial, sans-serif" font-size="${isSquare ? 16 : 18}" font-weight="700"
        fill="#FCD34D" letter-spacing="4" filter="url(#softShadow)">WARM FESTIVE WISHES FROM</text>

  <!-- Royal Name Ribbon Banner -->
  <g filter="url(#textShadow)">
    <path d="M ${ribbonLeft + 18},${ribbonTop}
             L ${ribbonRight - 18},${ribbonTop}
             L ${ribbonRight},${ribbonMidY}
             L ${ribbonRight - 18},${ribbonTop + ribbonHeight}
             L ${ribbonLeft + 18},${ribbonTop + ribbonHeight}
             L ${ribbonLeft},${ribbonMidY} Z"
          fill="rgba(42, 8, 16, 0.80)" stroke="url(#ringGrad)" stroke-width="3"/>
    <path d="M ${ribbonLeft + 24},${ribbonTop + 6}
             L ${ribbonRight - 24},${ribbonTop + 6}
             L ${ribbonRight - 10},${ribbonMidY}
             L ${ribbonRight - 24},${ribbonTop + ribbonHeight - 6}
             L ${ribbonLeft + 24},${ribbonTop + ribbonHeight - 6}
             L ${ribbonLeft + 10},${ribbonMidY} Z"
          fill="none" stroke="#FDE68A" stroke-width="1" stroke-opacity="0.45"/>
  </g>

  <!-- Decorative diamonds flanking user name -->
  <polygon points="${ribbonLeft + 32},${ribbonMidY - 5} ${ribbonLeft + 38},${ribbonMidY} ${ribbonLeft + 32},${ribbonMidY + 5} ${ribbonLeft + 26},${ribbonMidY}" fill="#FCD34D"/>
  <polygon points="${ribbonRight - 32},${ribbonMidY - 5} ${ribbonRight - 26},${ribbonMidY} ${ribbonRight - 32},${ribbonMidY + 5} ${ribbonRight - 38},${ribbonMidY}" fill="#FCD34D"/>

  <!-- Personalized User Name -->
  <text x="540" y="${ribbonMidY + Math.round(nameFontSize * 0.34)}" text-anchor="middle"
        font-family="Georgia, Cambria, Times New Roman, serif" font-size="${nameFontSize}" font-weight="700"
        fill="#FFF9EB" letter-spacing="1" filter="url(#softShadow)">${safeName}</text>

  <!-- Festival Greeting Message -->
  ${greetingSvg}

  <!-- Subtle Bottom Footer Pill -->
  <rect x="200" y="${sizeConfig.footerRectY}" width="680" height="34" rx="17" ry="17"
        fill="rgba(30, 6, 10, 0.74)" stroke="#FCD34D" stroke-width="1" stroke-opacity="0.4"/>
  <text x="540" y="${sizeConfig.footerTextY}" text-anchor="middle"
        font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="600"
        fill="#FFE9BA" letter-spacing="1.4">✦ VICTORY OF GOOD OVER EVIL  •  STAY BLESSED &amp; HAPPY ✦</text>
</svg>
`);
}

/**
 * Generates both high-quality JPG and lossless PNG personalized Holika Dahan posters
 * in the selected output dimensions (1080x1350 or 1080x1080).
 */
async function generateHolikaPoster({
  photoPath,
  userName,
  posterSize = '1080x1350',
  greeting = DEFAULT_GREETING,
}) {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error('Poster template asset is missing on the server.');
  }

  const sizeConfig = SIZE_CONFIGS[posterSize] || SIZE_CONFIGS['1080x1350'];
  const imageMetadata = await validateUploadedImage(photoPath);

  const [backgroundCanvas, circularPortrait] = await Promise.all([
    buildBackgroundCanvas(sizeConfig),
    createCircularPortrait(photoPath, sizeConfig.portraitDiameter),
  ]);

  const overlaySvg = buildPosterOverlaySvg({
    userName,
    greeting,
    sizeConfig,
  });

  const portraitRadius = sizeConfig.portraitDiameter / 2;

  const compositeBuffer = await sharp(backgroundCanvas)
    .composite([
      {
        input: circularPortrait,
        left: Math.round(sizeConfig.portraitCx - portraitRadius),
        top: Math.round(sizeConfig.portraitCy - portraitRadius),
      },
      {
        input: overlaySvg,
        left: 0,
        top: 0,
      },
    ])
    .png()
    .toBuffer();

  const fileId = `holika-poster-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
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
  generateHolikaPoster,
  validateUploadedImage,
  SIZE_CONFIGS,
  POSTERS_DIR,
};
