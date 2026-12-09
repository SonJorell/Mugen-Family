import Phaser from 'phaser';
import { menuArtKey } from '../../config/characters';

/** Side, in pixels, of the generated square face textures. */
const FACE_SIZE = 256;

export const faceKey = (characterId: string) => `face_${characterId}`;

interface HeadCrop {
  sx: number;
  sy: number;
  side: number;
  width: number;
  height: number;
}

const headCropCache = new WeakMap<HTMLImageElement | HTMLCanvasElement, HeadCrop>();

/**
 * Multi-step halving downsampler using high-quality canvas smoothing so shrinking 1024×1536
 * illustrations down to menu portrait/badge sizes stays razor-sharp without WebGL aliasing.
 */
function drawSmoothDownsampled(
  src: HTMLImageElement | HTMLCanvasElement,
  sx: number, sy: number, sw: number, sh: number,
  dstCtx: CanvasRenderingContext2D,
  dx: number, dy: number, dw: number, dh: number,
): void {
  let cur: HTMLImageElement | HTMLCanvasElement = src;
  let csx = sx, csy = sy, csw = sw, csh = sh;

  // Step down in halves until within 1.8x of the destination size (true mipmap-quality filter)
  while (csw > dw * 1.85 && csh > dh * 1.85) {
    const nw = Math.max(Math.round(dw), Math.round(csw * 0.5));
    const nh = Math.max(Math.round(dh), Math.round(csh * 0.5));
    const step = document.createElement('canvas');
    step.width = nw;
    step.height = nh;
    const sctx = step.getContext('2d');
    if (!sctx) break;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(cur, csx, csy, csw, csh, 0, 0, nw, nh);
    cur = step;
    csx = 0; csy = 0; csw = nw; csh = nh;
  }

  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'high';
  dstCtx.drawImage(cur, csx, csy, csw, csh, dx, dy, dw, dh);
}

/** Finds the fighter's head square from the alpha silhouette of their full-body menu art. */
function detectHeadCrop(source: HTMLImageElement | HTMLCanvasElement): HeadCrop | null {
  const cached = headCropCache.get(source);
  if (cached) return cached;

  const width = 'naturalWidth' in source ? source.naturalWidth || source.width : source.width;
  const height = 'naturalHeight' in source ? source.naturalHeight || source.height : source.height;
  if (!width || !height) return null;

  const probeW = 128, probeH = Math.max(1, Math.round(height * probeW / width));
  const probe = document.createElement('canvas');
  probe.width = probeW; probe.height = probeH;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  let top = 0, centre = probeW / 2;
  if (ctx) {
    ctx.drawImage(source, 0, 0, probeW, probeH);
    const alpha = ctx.getImageData(0, 0, probeW, probeH).data;
    const opaque = (x: number, y: number) => alpha[(y * probeW + x) * 4 + 3] > 128;
    top = -1;
    for (let y = 0; y < probeH && top < 0; y++) {
      let count = 0;
      for (let x = 0; x < probeW; x++) if (opaque(x, y)) count++;
      if (count >= 3) top = y;
    }
    if (top < 0) top = 0;
    const rows = Math.round(probeH * 0.09);
    let sum = 0, n = 0;
    for (let y = top; y < Math.min(probeH, top + rows); y++) {
      for (let x = 0; x < probeW; x++) if (opaque(x, y)) { sum += x; n++; }
    }
    if (n) centre = sum / n;
  }

  const scale = width / probeW;
  const side = width * 0.3;
  const cx = centre * scale, cy = top * scale + side * 0.5;
  const sx = Phaser.Math.Clamp(cx - side / 2, 0, width - side);
  const sy = Phaser.Math.Clamp(cy - side / 2, 0, height - side);
  const result = { sx, sy, side, width, height };
  headCropCache.set(source, result);
  return result;
}

/**
 * Builds (once) a crisp square close-up of a fighter's face from their full-body menu art,
 * using multi-step downsampling so facial details remain sharp at any menu tile size.
 */
export function ensureFaceTexture(scene: Phaser.Scene, characterId: string): string | null {
  const key = faceKey(characterId);
  if (scene.textures.exists(key)) return key;
  const artKey = menuArtKey(characterId);
  if (!scene.textures.exists(artKey)) return null;
  const source = scene.textures.get(artKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const crop = detectHeadCrop(source);
  if (!crop) return null;

  const texture = scene.textures.createCanvas(key, FACE_SIZE, FACE_SIZE);
  if (!texture) return null;
  drawSmoothDownsampled(source, crop.sx, crop.sy, crop.side, crop.side, texture.context, 0, 0, FACE_SIZE, FACE_SIZE);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/**
 * Builds (once) a 2x-supersampled, aspect-ratio-preserving rectangular face tile directly from
 * the full-res menu portrait so roster tiles never stretch or blur faces.
 */
export function ensureTileFaceTexture(
  scene: Phaser.Scene, characterId: string, displayW: number, displayH: number,
): string | null {
  const tw = Math.max(64, Math.round(displayW * 2));
  const th = Math.max(48, Math.round(displayH * 2));
  const key = `face_tile_${characterId}_${tw}x${th}`;
  if (scene.textures.exists(key)) return key;
  const artKey = menuArtKey(characterId);
  if (!scene.textures.exists(artKey)) return null;
  const source = scene.textures.get(artKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const crop = detectHeadCrop(source);
  if (!crop) return null;

  // Match requested tile aspect ratio by cropping cleanly from the full-res head region (zero squash!)
  const targetRatio = tw / th;
  let sw = crop.side, sh = crop.side;
  if (targetRatio > 1) sh = crop.side / targetRatio;
  else sw = crop.side * targetRatio;
  const cx = crop.sx + crop.side / 2;
  const cy = crop.sy + crop.side * 0.46;
  const sx = Phaser.Math.Clamp(cx - sw / 2, 0, crop.width - sw);
  const sy = Phaser.Math.Clamp(cy - sh / 2, 0, crop.height - sh);

  const tex = scene.textures.createCanvas(key, tw, th);
  if (!tex) return null;
  const ctx = tex.context;
  const bg = ctx.createLinearGradient(0, 0, 0, th);
  bg.addColorStop(0, '#2a374f');
  bg.addColorStop(1, '#141925');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, tw, th);

  drawSmoothDownsampled(source, sx, sy, sw, sh, ctx, 0, 0, tw, th);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/**
 * Creates (once) a crisp anti-aliased circular close-up badge directly from the full-res 1024×1536
 * portrait at 2.5x supersampled resolution (104×104) so map pins look ultra-sharp with zero aliasing.
 */
export function ensureCircleFaceTexture(scene: Phaser.Scene, characterId: string): string | null {
  const key = `face_circle_hd_${characterId}`;
  if (scene.textures.exists(key)) return key;
  const artKey = menuArtKey(characterId);
  if (!scene.textures.exists(artKey)) return null;
  const source = scene.textures.get(artKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const crop = detectHeadCrop(source);
  if (!crop) return null;

  const size = 104, half = size / 2, r = half - 2;
  const tex = scene.textures.createCanvas(key, size, size);
  if (!tex) return null;
  const ctx = tex.context;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.beginPath();
  ctx.arc(half, half, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const bg = ctx.createRadialGradient(half, half * 0.72, 8, half, half, r);
  bg.addColorStop(0, '#fff4dc');
  bg.addColorStop(0.65, '#4c6282');
  bg.addColorStop(1, '#181f2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Slightly zoom in 1.08x so the face fills the circular map badge crisply
  const zoomSide = crop.side * 0.92;
  const sx = Phaser.Math.Clamp(crop.sx + (crop.side - zoomSide) / 2, 0, crop.width - zoomSide);
  const sy = Phaser.Math.Clamp(crop.sy + (crop.side - zoomSide) * 0.35, 0, crop.height - zoomSide);
  drawSmoothDownsampled(source, sx, sy, zoomSide, zoomSide, ctx, 0, 0, size, size);
  ctx.restore();

  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/**
 * Generates (once) a smoothly mip-filtered menu portrait texture (e.g. ~384×576 from 1024×1536)
 * so full-body fighter art displayed at 240–380 px height in selection & Arcade panels renders
 * crisp and smooth without WebGL NPOT single-pass downscale jaggedness.
 */
export function ensureCrispPortraitTexture(
  scene: Phaser.Scene, characterId: string, targetHeight = 560,
): string {
  const artKey = menuArtKey(characterId);
  if (!scene.textures.exists(artKey)) return artKey;
  const key = `portrait_hd_${characterId}_${targetHeight}`;
  if (scene.textures.exists(key)) return key;

  const source = scene.textures.get(artKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const sw = 'naturalWidth' in source ? source.naturalWidth || source.width : source.width;
  const sh = 'naturalHeight' in source ? source.naturalHeight || source.height : source.height;
  if (!sw || !sh || sh <= targetHeight) return artKey;

  const th = targetHeight;
  const tw = Math.max(1, Math.round((sw / sh) * th));
  const tex = scene.textures.createCanvas(key, tw, th);
  if (!tex) return artKey;
  drawSmoothDownsampled(source, 0, 0, sw, sh, tex.context, 0, 0, tw, th);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}
