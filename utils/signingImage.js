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

/** The picture's silhouette in one colour, `size` px square. */
function tinted(img, size, color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawContained(ctx, img, size / 2, size / 2, size);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * The buying club's crest, huge behind everything, as a soft 3D slab: a dark extrusion below, a lit rim, a highlight
 * from the upper left and a blue glow. Built at 720 px (an HD crest keeps its detail; at 200 px it showed pixels once
 * scaled to the canvas), then drawn about 1.5× bigger.
 */
function drawCrest3D(ctx, img, x, y, size) {
  if (!img) return;
  const S = 720;
  const u = S / 200; // the depth and rim offsets were tuned at 200 px
  const pad = S * 0.15;
  const layer = document.createElement('canvas');
  layer.width = layer.height = S + pad * 2;
  const l = layer.getContext('2d');
  const depth = tinted(img, S, '#02040c');
  for (let i = 14; i > 0; i -= 1) l.drawImage(depth, pad + i * 0.5 * u, pad + i * 1.1 * u);
  l.drawImage(tinted(img, S, 'rgba(160,190,255,0.9)'), pad - 1.5 * u, pad - 1.5 * u);
  const face = document.createElement('canvas');
  face.width = face.height = S;
  const f = face.getContext('2d');
  drawContained(f, img, S / 2, S / 2, S);
  f.globalCompositeOperation = 'source-atop';
  const light = f.createLinearGradient(0, 0, S * 0.4, S);
  light.addColorStop(0, 'rgba(255,255,255,0.55)');
  light.addColorStop(0.45, 'rgba(255,255,255,0)');
  light.addColorStop(1, 'rgba(0,0,20,0.45)');
  f.fillStyle = light;
  f.fillRect(0, 0, S, S);
  l.drawImage(face, pad, pad);
  ctx.save();
  ctx.shadowColor = 'rgba(58,102,196,0.9)';
  ctx.shadowBlur = 120;
  ctx.globalAlpha = 0.34;
  ctx.imageSmoothingQuality = 'high';
  const k = size / S;
  ctx.drawImage(layer, x - (pad + S / 2) * k, y - (pad + S / 2) * k, layer.width * k, layer.height * k);
  ctx.restore();
}

/** The league's blue band: logo, league name and the section. Returns its height. */
function drawBand(ctx, { width, story, logo, leagueName }) {
  const band = story ? 220 : 170;
  ctx.fillStyle = COLORS.crest;
  ctx.fillRect(0, 0, width, band);
  ctx.fillStyle = COLORS.crestDeep;
  ctx.fillRect(0, band - 10, width, 10);
  const logoSize = story ? 128 : 104;
  const logoX = 64;
  if (logo) drawContained(ctx, logo, logoX + logoSize / 2, (band - 10) / 2, logoSize);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.white;
  const textX = logoX + logoSize + 28;
  ctx.font = `800 ${story ? 52 : 46}px ${DISPLAY}`;
  ctx.fillText(String(leagueName || 'SuperContinental League').toUpperCase(), textX, band / 2 - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `600 ${story ? 32 : 28}px ${BODY}`;
  ctx.fillText('Mercado de pases', textX, band / 2 + (story ? 40 : 34));
  return band;
}

/** «Fichaje estrella» pill; `x` is its centre, or its left edge with align 'left'. */
function drawStamp(ctx, x, y, story, align = 'center') {
  ctx.font = `700 ${story ? 40 : 34}px ${DISPLAY}`;
  const stamp = 'FICHAJE ESTRELLA';
  const w = ctx.measureText(stamp).width + 56;
  const left = align === 'left' ? x : x - w / 2;
  ctx.fillStyle = 'rgba(147,176,242,0.14)';
  roundRect(ctx, left, y - (story ? 46 : 40), w, story ? 64 : 56, 999);
  ctx.fill();
  ctx.fillStyle = COLORS.accentSoft;
  ctx.textAlign = 'center';
  ctx.fillText(stamp, left + w / 2, y + (story ? 2 : 0));
}

/** Rating on a white disc centred at (x, y). */
function drawRating(ctx, ovr, x, y, d) {
  ctx.fillStyle = COLORS.white;
  ctx.beginPath(); ctx.arc(x, y, d / 2, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = COLORS.crest; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.canvas;
  ctx.font = `800 ${d * 0.56}px ${DISPLAY}`;
  ctx.fillText(String(ovr), x, y + d * 0.2);
}

/** Position on its own plate centred at (x, y), in the app's colour for that line (red forwards, green midfield…). */
function drawPosition(ctx, position, x, y, d) {
  const pos = String(position).toUpperCase();
  ctx.font = `800 ${d * 0.46}px ${DISPLAY}`;
  const w = Math.max(d, ctx.measureText(pos).width + d * 0.5);
  const h = d * 0.72;
  ctx.fillStyle = POS_FILL[getPosColorClass(pos)] || POS_FILL['pos-default'];
  roundRect(ctx, x - w / 2, y - h / 2, w, h, 20);
  ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = COLORS.canvas; ctx.stroke();
  ctx.fillStyle = POS_INK;
  ctx.textAlign = 'center';
  ctx.fillText(pos, x, y + d * 0.16);
}

/** Price on the league's blue plate, centred; returns the plate's height. */
function drawPrice(ctx, price, cx, top, fontSize, plateH) {
  const text = formatPriceShort(price);
  ctx.font = `800 ${fontSize}px ${DISPLAY}`;
  const w = ctx.measureText(text).width + 96;
  ctx.fillStyle = COLORS.crest;
  roundRect(ctx, cx - w / 2, top, w, plateH, 24);
  ctx.fill();
  ctx.fillStyle = COLORS.white;
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, top + plateH * 0.8);
}

/**
 * Both clubs in one row: name, crest tile, arrow, crest tile, name. The row is centred as a whole, measured with both
 * names, so a short one («Mercado») next to a long one does not push it to a side.
 */
function drawClubRow(ctx, { fromImg, fromName, toImg, toName }, cx, top, tile, story) {
  const fontSize = story ? 34 : 28;
  const gap = 18;
  const arrowSpace = story ? 110 : 90;
  const maxName = (cx * 2 - 120 - tile * 2 - arrowSpace - gap * 2) / 2;
  const setFont = buyer => fitText(ctx, buyer ? toName : fromName, { weight: buyer ? 700 : 600, family: BODY, start: fontSize, min: 20, maxWidth: maxName });
  setFont(false);
  const fromW = ctx.measureText(fromName).width;
  const fromFont = ctx.font;
  setFont(true);
  const toW = ctx.measureText(toName).width;
  const toFont = ctx.font;
  const total = fromW + gap + tile + arrowSpace + tile + gap + toW;
  const left = cx - total / 2;
  const fromX = left + fromW + gap + tile / 2;
  const toX = fromX + tile / 2 + arrowSpace + tile / 2;
  const baseline = top + tile / 2 + fontSize * 0.36;
  const tileAt = (img, x) => {
    ctx.fillStyle = COLORS.white;
    roundRect(ctx, x - tile / 2, top, tile, tile, 20);
    ctx.fill();
    if (img) drawContained(ctx, img, x, top + tile / 2, tile * 0.74);
  };
  tileAt(fromImg, fromX);
  tileAt(toImg, toX);
  ctx.textAlign = 'right';
  ctx.font = fromFont;
  ctx.fillStyle = COLORS.ink2;
  ctx.fillText(fromName, fromX - tile / 2 - gap, baseline);
  ctx.textAlign = 'left';
  ctx.font = toFont;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(toName, toX + tile / 2 + gap, baseline);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.accentSoft;
  ctx.font = `700 ${story ? 44 : 38}px ${DISPLAY}`;
  ctx.fillText('→', (fromX + toX) / 2, top + tile / 2 + 14);
}

/**
 * Layout with a cut-out photo (league_content/player_cutouts): the player big in the middle, fading into the canvas
 * from the waist down; rating and position in a column at the left; name, price, clubs and the site at the bottom.
 */
function drawCutoutLayout(ctx, { width, height, story, band, signing, cutout, fromImg, toImg, logo }) {
  const cx = width / 2;
  // Laid out from the bottom up, so the photo takes whatever is left.
  const tile = story ? 96 : 76;
  const plateH = story ? 164 : 136;
  const urlY = height - (story ? 70 : 40);
  const clubsTop = urlY - (story ? 70 : 54) - tile;
  const priceTop = clubsTop - (story ? 90 : 46) - plateH;
  const nameY = priceTop - (story ? 36 : 26);
  const photoTop = band + (story ? 90 : 40);
  const photoH = nameY + (story ? 60 : 40) - photoTop;
  const photoW = (photoH * cutout.width) / cutout.height;
  // Wide pictures (a celebration with open arms) are capped at the canvas width.
  const scale = Math.min(1, (width * 0.92) / photoW);
  const w = photoW * scale;
  const h = photoH * scale;
  ctx.drawImage(cutout, cx - w / 2, photoTop + photoH - h, w, h);
  const fadeTop = photoTop + photoH * 0.5;
  const fade = ctx.createLinearGradient(0, fadeTop, 0, photoTop + photoH);
  fade.addColorStop(0, 'rgba(8,11,20,0)');
  fade.addColorStop(0.75, 'rgba(8,11,20,0.92)');
  fade.addColorStop(1, COLORS.canvas);
  ctx.fillStyle = fade;
  ctx.fillRect(0, fadeTop, width, height - fadeTop);

  const lx = 64;
  let y = band + (story ? 80 : 60);
  drawStamp(ctx, lx, y, story, 'left');
  const d = story ? 170 : 150;
  y += 50;
  if (signing.ovr) { drawRating(ctx, signing.ovr, lx + d / 2, y + d / 2, d); y += d + 24; }
  if (signing.pos) drawPosition(ctx, signing.pos, lx + d / 2, y + d * 0.36, d);

  const name = String(signing.name || '').toUpperCase();
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'center';
  fitText(ctx, name, { weight: 800, family: DISPLAY, start: story ? 170 : 150, min: 64, maxWidth: width - 120 });
  ctx.fillText(name, cx, nameY);
  drawPrice(ctx, signing.price, cx, priceTop, story ? 140 : 116, plateH);
  drawClubRow(ctx, {
    // A free signing comes from the league's market: its tile carries the league logo.
    fromImg: signing.fromTeamName ? fromImg : logo, fromName: signing.fromTeamName || 'Mercado', toImg, toName: signing.teamName,
  }, cx, clubsTop, tile, story);
  return urlY;
}

/**
 * Draws the image and returns it as a PNG Blob. The league's blue band with its logo and the buying club's crest in
 * 3D behind; with a cut-out photo the player goes big (drawCutoutLayout), otherwise the market face sits in a ring
 * taken from the logo's blue and lavender border.
 * @param {{ playerId: string, name: string, ovr: number|null, pos: string, price: number,
 *   teamName: string, fromTeamName: string|null }} signing
 * @param {{ size?: 'post'|'story', toCrest?: string|null, fromCrest?: string|null, cutout?: string|null,
 *   leagueName?: string }} options
 */
export async function renderSigningImage(signing, { size = 'post', toCrest = null, fromCrest = null, cutout = null, leagueName = '' } = {}) {
  const { width, height } = SIGNING_IMAGE_SIZES[size] || SIGNING_IMAGE_SIZES.post;
  const story = size === 'story';
  // The web fonts must be ready, or the canvas falls back to a system font.
  await Promise.all(['800 120px "Barlow Condensed"', '700 40px "Barlow Condensed"', '500 36px Barlow', '600 36px Barlow', '700 36px Barlow']
    .map(font => document.fonts?.load(font).catch(() => null)));
  const [cutoutImg, logo, toImg, fromImg] = await Promise.all([
    loadImage(cutout), loadImage(LEAGUE_LOGO), loadImage(toCrest), loadImage(fromCrest),
  ]);
  // The market face only when there is no cut-out (or it failed to load).
  const photo = cutoutImg ? null : await loadImage(`/fotos_jugadores/${signing.playerId}.webp`);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const cx = width / 2;
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = COLORS.canvas;
  ctx.fillRect(0, 0, width, height);
  if (cutoutImg) {
    // Blue light behind the player.
    const glow = ctx.createRadialGradient(cx, height * 0.42, 50, cx, height * 0.42, width * 0.8);
    glow.addColorStop(0, 'rgba(58,102,196,0.45)');
    glow.addColorStop(1, 'rgba(58,102,196,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  drawCrest3D(ctx, toImg || logo, cx, height * (cutoutImg ? 0.43 : 0.55), width * 1.05);
  const band = drawBand(ctx, { width, story, logo, leagueName });

  if (cutoutImg) {
    const urlY = drawCutoutLayout(ctx, { width, height, story, band, signing, cutout: cutoutImg, fromImg, toImg, logo });
    drawSiteUrl(ctx, cx, urlY, story);
    return toPng(canvas);
  }

  // Content block, centred vertically in what is left (the story has more room).
  const ring = story ? 520 : 360;
  const blockHeight = ring + 60 + 150 + 40 + 190 + 70 + 180 + 70;
  let y = band + Math.max(story ? 120 : 56, (height - band - 90 - blockHeight) / 2);

  drawStamp(ctx, cx, y, story);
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
  if (signing.ovr) drawRating(ctx, signing.ovr, cx + r * 0.72, by, d);
  // Position lower left, mirroring the rating.
  if (signing.pos) drawPosition(ctx, signing.pos, cx - r * 0.72, by, d);
  y = cy + r + (story ? 170 : 140);

  // Name.
  const name = String(signing.name || '').toUpperCase();
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'center';
  const nameSize = fitText(ctx, name, { weight: 800, family: DISPLAY, start: story ? 156 : 136, min: 64, maxWidth: width - 140 });
  ctx.fillText(name, cx, y);

  // Price on the league's blue plate: the news.
  y += Math.round(nameSize * 0.32);
  const plateH = story ? 176 : 152;
  drawPrice(ctx, signing.price, cx, y, story ? 150 : 128, plateH);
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

  drawSiteUrl(ctx, cx, height - (story ? 110 : 44), story);
  return toPng(canvas);
}

/** Where to follow the league. */
function drawSiteUrl(ctx, cx, y, story) {
  ctx.fillStyle = COLORS.ink2;
  ctx.textAlign = 'center';
  ctx.font = `500 ${story ? 32 : 28}px ${BODY}`;
  ctx.fillText(`${String(SITE_URL).replace(/^https?:\/\//, '')}/mercado`, cx, y);
}

function toPng(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('No se pudo generar la imagen.'))), 'image/png'));
}

/** File name for the download: «fichaje-jj-gabriel-post.png». */
export function signingImageName(signing, size = 'post') {
  const slug = String(signing?.name || 'fichaje').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'fichaje';
  return `fichaje-${slug}-${size}.png`;
}
