// Image of a star signing for Instagram / TikTok, drawn in the browser (canvas) with the site's fonts, the player's
// photo and the clubs' crests, so it can be made the moment the signing happens (the club cards of
// scripts/clubCards.mjs are built at deploy time, too late for this). Two sizes: post 4:5 and story 9:16.
import { formatPriceShort, getPosColorClass } from './helpers.js';
import { SITE_URL } from './sharePages.js';

export const SIGNING_IMAGE_SIZES = {
  post: { width: 1080, height: 1350, label: 'Post (4:5)' },
  story: { width: 1080, height: 1920, label: 'Historia / TikTok (9:16)' },
};

const COLORS = {
  canvas: '#080b14', surface: '#101626', ink: '#f1f5f9', ink2: '#b8c2d6', crest: '#3a66c4', crestDeep: '#2c4f9c',
  lavender: '#7b78b0', accentSoft: '#93b0f2', white: '#ffffff', line: 'rgba(147,176,242,0.2)',
};
// The app's position colours (index.css --c-data-*, .pos-*), with their dark ink.
const POS_FILL = {
  'pos-delantero': '#ff4d4d', 'pos-medio': '#00b34a', 'pos-defensa': '#00aeff', 'pos-portero': '#ffc400', 'pos-default': '#b8c2d6',
};
const POS_INK = '#1e1e1e';
const DISPLAY = '"Barlow Condensed", Barlow, sans-serif';
const BODY = 'Barlow, sans-serif';
const LEAGUE_LOGO = '/landing/crest.webp';

/** Font size that keeps `text` within `maxWidth`, from `start` down to `min`. */
function fitText(ctx, text, { weight, family, start, min, maxWidth }) {
  let size = start;
  for (; size > min; size -= 4) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  ctx.font = `${weight} ${size}px ${family}`;
  return size;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    // Crests may come from the league-media bucket: without CORS the canvas could not be exported.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, radius) {
  // arcTo with a radius over half the side draws outside the box: a «pill» asks for the most that fits.
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawContained(ctx, img, cx, cy, size) {
  if (!img) return;
  const ratio = Math.min(size / img.width, size / img.height);
  ctx.drawImage(img, cx - (img.width * ratio) / 2, cy - (img.height * ratio) / 2, img.width * ratio, img.height * ratio);
}

/** A club: its crest on a white tile (as on the league's share cards) and the name under it. */
function drawClub(ctx, img, name, cx, top, { tile, muted }) {
  ctx.fillStyle = COLORS.white;
  roundRect(ctx, cx - tile / 2, top, tile, tile, 28);
  ctx.fill();
  if (img) drawContained(ctx, img, cx, top + tile / 2, tile * 0.74);
  else {
    ctx.fillStyle = COLORS.crest;
    ctx.font = `800 ${tile * 0.4}px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(name || '?').slice(0, 2).toUpperCase(), cx, top + tile * 0.64);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = muted ? COLORS.ink2 : COLORS.ink;
  fitText(ctx, name, { weight: muted ? 600 : 700, family: BODY, start: 38, min: 24, maxWidth: tile * 2.3 });
  ctx.fillText(name, cx, top + tile + 56);
}

/**
 * Draws the image and returns it as a PNG Blob. Layout: the league's blue band with its logo, the player's photo in
 * a ring taken from the logo's blue and lavender border, the name, the price on a blue plate and the two clubs.
 * @param {{ playerId: string, name: string, ovr: number|null, pos: string, price: number,
 *   teamName: string, fromTeamName: string|null }} signing
 * @param {{ size?: 'post'|'story', toCrest?: string|null, fromCrest?: string|null, leagueName?: string }} options
 */
/**
 * The buying club's crest, huge and blurred behind everything. Drawn tiny and scaled up: a blur that also works where
 * the canvas has no `filter` (Safari).
 */
function drawBlurredCrest(ctx, img, x, y, size) {
  if (!img) return;
  const small = document.createElement('canvas');
  small.width = small.height = 40;
  drawContained(small.getContext('2d'), img, 20, 20, 40);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, x - size / 2, y - size / 2, size, size);
  ctx.restore();
}

export async function renderSigningImage(signing, { size = 'post', toCrest = null, fromCrest = null, leagueName = '' } = {}) {
  const { width, height } = SIGNING_IMAGE_SIZES[size] || SIGNING_IMAGE_SIZES.post;
  const story = size === 'story';
  // The web fonts must be ready, or the canvas falls back to a system font.
  await Promise.all(['800 120px "Barlow Condensed"', '700 40px "Barlow Condensed"', '500 36px Barlow', '600 36px Barlow', '700 36px Barlow']
    .map(font => document.fonts?.load(font).catch(() => null)));
  const [photo, logo, toImg, fromImg] = await Promise.all([
    loadImage(`/fotos_jugadores/${signing.playerId}.webp`), loadImage(LEAGUE_LOGO), loadImage(toCrest), loadImage(fromCrest),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const cx = width / 2;
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = COLORS.canvas;
  ctx.fillRect(0, 0, width, height);
  drawBlurredCrest(ctx, toImg || logo, cx, height * 0.55, Math.min(width, height) * 1.05);

  // League band: logo, league name and the section, with the «fichaje estrella» tag at the right.
  const band = story ? 220 : 170;
  ctx.fillStyle = COLORS.crest;
  ctx.fillRect(0, 0, width, band);
  ctx.fillStyle = COLORS.crestDeep;
  ctx.fillRect(0, band - 10, width, 10);
  const logoSize = story ? 128 : 104;
  const logoX = 64;
  const logoY = (band - 10 - logoSize) / 2;
  if (logo) drawContained(ctx, logo, logoX + logoSize / 2, logoY + logoSize / 2, logoSize);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.white;
  const textX = logoX + logoSize + 28;
  ctx.font = `800 ${story ? 52 : 46}px ${DISPLAY}`;
  ctx.fillText(String(leagueName || 'SuperContinental League').toUpperCase(), textX, band / 2 - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `600 ${story ? 32 : 28}px ${BODY}`;
  ctx.fillText('Mercado de pases', textX, band / 2 + (story ? 40 : 34));

  // Content block, centred vertically in what is left (the story has more room).
  const ring = story ? 520 : 360;
  const blockHeight = ring + 60 + 150 + 40 + 190 + 70 + 180 + 70;
  let y = band + Math.max(story ? 120 : 56, (height - band - 90 - blockHeight) / 2);

  // «Fichaje estrella» stamp above the photo.
  ctx.font = `700 ${story ? 40 : 34}px ${DISPLAY}`;
  const stamp = 'FICHAJE ESTRELLA';
  const stampW = ctx.measureText(stamp).width + 56;
  ctx.fillStyle = 'rgba(147,176,242,0.14)';
  roundRect(ctx, cx - stampW / 2, y - (story ? 46 : 40), stampW, story ? 64 : 56, 999);
  ctx.fill();
  ctx.fillStyle = COLORS.accentSoft;
  ctx.textAlign = 'center';
  ctx.fillText(stamp, cx, y + (story ? 2 : 0));
  y += story ? 60 : 44;

  // Photo in the league ring: blue circle, a lavender arc on the lower right, as on the logo's border.
  const r = ring / 2;
  const cy = y + r;
  ctx.fillStyle = COLORS.surface;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  if (photo) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 14, 0, Math.PI * 2); ctx.clip();
    // The minifaces are 160 px with the head in the upper part: scaled to the circle, shifted down a little.
    ctx.drawImage(photo, cx - r + 14, cy - r + 30, (r - 14) * 2, (r - 14) * 2);
    ctx.restore();
  }
  ctx.lineWidth = 14;
  ctx.strokeStyle = COLORS.crest;
  ctx.beginPath(); ctx.arc(cx, cy, r - 7, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = COLORS.lavender;
  ctx.beginPath(); ctx.arc(cx, cy, r - 7, -0.15 * Math.PI, 0.32 * Math.PI); ctx.stroke();

  // Rating on a white disc over the ring, lower right.
  const d = story ? 150 : 128;
  const by = cy + r * 0.66;
  if (signing.ovr) {
    const bx = cx + r * 0.72;
    ctx.fillStyle = COLORS.white;
    ctx.beginPath(); ctx.arc(bx, by, d / 2, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = COLORS.crest; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.canvas;
    ctx.font = `800 ${d * 0.56}px ${DISPLAY}`;
    ctx.fillText(String(signing.ovr), bx, by + d * 0.2);
  }
  // Position on its own plate, lower left, in the app's colour for that line (red forwards, green midfield…).
  if (signing.pos) {
    const pos = String(signing.pos).toUpperCase();
    ctx.font = `800 ${d * 0.46}px ${DISPLAY}`;
    const pw = Math.max(d, ctx.measureText(pos).width + d * 0.5);
    const ph = d * 0.72;
    const px = cx - r * 0.72;
    ctx.fillStyle = POS_FILL[getPosColorClass(pos)] || POS_FILL['pos-default'];
    roundRect(ctx, px - pw / 2, by - ph / 2, pw, ph, 20);
    ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = COLORS.canvas; ctx.stroke();
    ctx.fillStyle = POS_INK;
    ctx.textAlign = 'center';
    ctx.fillText(pos, px, by + d * 0.16);
  }
  y = cy + r + (story ? 170 : 140);

  // Name.
  const name = String(signing.name || '').toUpperCase();
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'center';
  const nameSize = fitText(ctx, name, { weight: 800, family: DISPLAY, start: story ? 156 : 136, min: 64, maxWidth: width - 140 });
  ctx.fillText(name, cx, y);

  // Price on the league's blue plate: the news.
  y += Math.round(nameSize * 0.32);
  const price = formatPriceShort(signing.price);
  ctx.font = `800 ${story ? 150 : 128}px ${DISPLAY}`;
  const plateW = ctx.measureText(price).width + 96;
  const plateH = story ? 176 : 152;
  ctx.fillStyle = COLORS.crest;
  roundRect(ctx, cx - plateW / 2, y, plateW, plateH, 24);
  ctx.fill();
  ctx.fillStyle = COLORS.white;
  ctx.fillText(price, cx, y + plateH * 0.8);
  y += plateH + (story ? 80 : 48);

  // From → to.
  const tile = story ? 150 : 112;
  const gap = story ? 300 : 260;
  // A free signing comes from the league's market: its tile carries the league logo.
  drawClub(ctx, signing.fromTeamName ? fromImg : logo, signing.fromTeamName || 'Mercado', cx - gap / 2 - tile / 2 + 20, y, { tile, muted: true });
  drawClub(ctx, toImg, signing.teamName, cx + gap / 2 + tile / 2 - 20, y, { tile, muted: false });
  ctx.fillStyle = COLORS.accentSoft;
  ctx.font = `800 ${story ? 84 : 72}px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText('→', cx, y + tile * 0.66);

  // Where to follow the league.
  ctx.fillStyle = COLORS.ink2;
  ctx.font = `500 ${story ? 32 : 28}px ${BODY}`;
  ctx.fillText(`${String(SITE_URL).replace(/^https?:\/\//, '')}/mercado`, cx, height - (story ? 110 : 44));

  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('No se pudo generar la imagen.'))), 'image/png'));
}

/** File name for the download: «fichaje-jj-gabriel-post.png». */
export function signingImageName(signing, size = 'post') {
  const slug = String(signing?.name || 'fichaje').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'fichaje';
  return `fichaje-${slug}-${size}.png`;
}
