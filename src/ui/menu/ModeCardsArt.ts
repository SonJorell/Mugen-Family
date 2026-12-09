// ============================================================
// ModeCardsArt — Cached procedural textures & icons for MenuScene's Clásico / Locura drawer
// ============================================================

import Phaser from 'phaser';

export const CLASSIC_CARD_KEY = 'menu_mode_card_classic';
export const LOCURA_CARD_KEY = 'menu_mode_card_locura';

/** Generates crisp cached 2D canvas illustrations for the two expandable mode cards. */
export function ensureModeCardTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(CLASSIC_CARD_KEY)) buildClassicCard(scene);
  if (!scene.textures.exists(LOCURA_CARD_KEY)) buildLocuraCard(scene);
}

function buildClassicCard(scene: Phaser.Scene): void {
  const w = 240, h = 116;
  const tex = scene.textures.createCanvas(CLASSIC_CARD_KEY, w, h)!;
  const ctx = tex.context;

  // Dramatic steel-blue to sunset-amber split duel sky
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0f2847');
  bg.addColorStop(0.48, '#23456b');
  bg.addColorStop(0.55, '#6e3422');
  bg.addColorStop(1, '#b84b1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Diagonal burst lines radiating from center
  ctx.save();
  ctx.translate(w * 0.52, h * 0.42);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 214, 120, 0.16)' : 'rgba(120, 210, 255, 0.12)';
    ctx.lineWidth = i % 2 === 0 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
    ctx.lineTo(Math.cos(a) * 140, Math.sin(a) * 140);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle stylized clenched fist icon on the right side
  ctx.save();
  ctx.translate(w - 44, 48);
  ctx.fillStyle = '#e89d6b';
  ctx.strokeStyle = '#181214';
  ctx.lineWidth = 3;
  // Forearm cuff
  ctx.fillStyle = '#d93d26';
  ctx.beginPath();
  ctx.roundRect(14, -14, 28, 28, 4);
  ctx.fill();
  ctx.stroke();
  // Knuckles & fist body
  ctx.fillStyle = '#eba476';
  ctx.beginPath();
  ctx.roundRect(-18, -22, 36, 40, 10);
  ctx.fill();
  ctx.stroke();
  // Finger dividers
  ctx.beginPath();
  for (const fy of [-10, 0, 10]) {
    ctx.moveTo(-16, fy);
    ctx.lineTo(4, fy);
  }
  ctx.stroke();
  // Thumb tuck
  ctx.beginPath();
  ctx.roundRect(-10, -24, 22, 12, 5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Glowing central VS spark emblem
  ctx.save();
  ctx.translate(w * 0.54, 40);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  glow.addColorStop(0, 'rgba(255, 225, 110, 0.72)');
  glow.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '900 italic 26px "Black Ops One", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#141118';
  ctx.strokeText('VS', 0, 0);
  const vsGrad = ctx.createLinearGradient(0, -14, 0, 14);
  vsGrad.addColorStop(0, '#fff4b8');
  vsGrad.addColorStop(0.55, '#ffb800');
  vsGrad.addColorStop(1, '#ff4d00');
  ctx.fillStyle = vsGrad;
  ctx.fillText('VS', 0, 0);
  ctx.restore();

  // Dark bottom vignette for crisp text readability
  const vig = ctx.createLinearGradient(0, 20, 0, h);
  vig.addColorStop(0, 'rgba(12,16,24,0.08)');
  vig.addColorStop(0.65, 'rgba(12,16,24,0.62)');
  vig.addColorStop(1, 'rgba(12,16,24,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  tex.refresh();
}

function buildLocuraCard(scene: Phaser.Scene): void {
  const w = 240, h = 116;
  const tex = scene.textures.createCanvas(LOCURA_CARD_KEY, w, h)!;
  const ctx = tex.context;

  // High-voltage indigo to electric-purple chaos backdrop
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#18143b');
  bg.addColorStop(0.5, '#3b1c6e');
  bg.addColorStop(1, '#1c3a6e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Diagonal yellow/black hazard caution strips at top-left and bottom-right corners
  const drawHazard = (x0: number, y0: number, width: number, height: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, width, height);
    ctx.clip();
    ctx.fillStyle = '#f5c400';
    ctx.fillRect(x0, y0, width, height);
    ctx.fillStyle = '#18161d';
    for (let sx = x0 - height; sx < x0 + width + height; sx += 18) {
      ctx.beginPath();
      ctx.moveTo(sx, y0 + height);
      ctx.lineTo(sx + 9, y0 + height);
      ctx.lineTo(sx + 9 + height, y0);
      ctx.lineTo(sx + height, y0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
  drawHazard(0, 0, 72, 9);
  drawHazard(w - 78, h - 9, 78, 9);

  // Electric cyan lightning bolt cutting across the center
  ctx.save();
  ctx.strokeStyle = '#6cf6ff';
  ctx.shadowColor = '#00e5ff';
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.56, 4);
  ctx.lineTo(w * 0.45, 36);
  ctx.lineTo(w * 0.55, 42);
  ctx.lineTo(w * 0.41, 78);
  ctx.stroke();
  ctx.restore();

  // Cartoon bomb icon near top-center-left
  ctx.save();
  ctx.translate(82, 30);
  ctx.fillStyle = '#1a1d28';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff4b3e';
  ctx.beginPath();
  ctx.arc(-4, -4, 4, 0, Math.PI * 2);
  ctx.fill();
  // Burning fuse & spark
  ctx.strokeStyle = '#ffd84d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, -9);
  ctx.quadraticCurveTo(15, -18, 20, -13);
  ctx.stroke();
  ctx.fillStyle = '#fff08a';
  ctx.beginPath();
  ctx.arc(21, -13, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tilted comic starburst "CHAOS!" badge on the right
  ctx.save();
  ctx.translate(w - 50, 44);
  ctx.rotate(-0.14);
  ctx.fillStyle = '#ff5a1f';
  ctx.strokeStyle = '#151218';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const spikes = 10;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 34 : 21;
    const a = (i * Math.PI) / spikes;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r * 0.68;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.font = '900 15px "Black Ops One", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff5b8';
  ctx.strokeStyle = '#181214';
  ctx.lineWidth = 3;
  ctx.strokeText('CHAOS!', 0, 1);
  ctx.fillText('CHAOS!', 0, 1);
  ctx.restore();

  // Bottom vignette for crisp copy
  const vig = ctx.createLinearGradient(0, 22, 0, h);
  vig.addColorStop(0, 'rgba(14,12,26,0.06)');
  vig.addColorStop(0.65, 'rgba(14,12,26,0.62)');
  vig.addColorStop(1, 'rgba(14,12,26,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  tex.refresh();
}

/** Draws a crisp menu row icon (crossed swords, arcade stick, gear, or podium) at (x, y). */
export function drawMenuIcon(g: Phaser.GameObjects.Graphics, kind: 'swords' | 'arcade' | 'gear' | 'stats', x: number, y: number, color: number): void {
  g.lineStyle(2.5, color, 1);
  g.fillStyle(color, 1);
  if (kind === 'swords') {
    // Crossed swords
    g.lineBetween(x - 11, y + 10, x + 11, y - 10);
    g.lineBetween(x + 11, y + 10, x - 11, y - 10);
    g.lineBetween(x - 11, y + 3, x - 4, y + 10);
    g.lineBetween(x + 11, y + 3, x + 4, y + 10);
  } else if (kind === 'arcade') {
    // Arcade joystick
    g.fillRoundedRect(x - 12, y + 5, 24, 7, 2);
    g.lineBetween(x, y + 5, x, y - 6);
    g.fillCircle(x, y - 9, 5.5);
  } else if (kind === 'gear') {
    // Settings gear
    g.strokeCircle(x, y, 7.5);
    g.fillCircle(x, y, 2.8);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.lineBetween(x + Math.cos(a) * 8.5, y + Math.sin(a) * 8.5, x + Math.cos(a) * 12, y + Math.sin(a) * 12);
    }
  } else {
    // Stats bars
    g.fillRect(x - 11, y + 1, 5, 10);
    g.fillRect(x - 2.5, y - 6, 5, 17);
    g.fillRect(x + 6, y - 11, 5, 22);
  }
}

/** Draws a slanted arcade parallelogram plate with hard ink shadow & crisp top specular bevel. */
export function drawSlantedPlate(
  g: Phaser.GameObjects.Graphics,
  w: number, h: number, slant: number,
  fill: number, alpha: number,
  stroke: number, strokeAlpha: number, strokeW = 2,
): void {
  const halfH = h / 2;
  const pts = [
    new Phaser.Geom.Point(slant, -halfH),
    new Phaser.Geom.Point(w, -halfH),
    new Phaser.Geom.Point(w - slant, halfH),
    new Phaser.Geom.Point(0, halfH),
  ];
  g.clear();
  // Hard ink offset shadow
  g.fillStyle(0x0c0e14, 0.72);
  g.fillPoints(pts.map(p => new Phaser.Geom.Point(p.x + 4, p.y + 4)), true);
  // Main plate body
  g.fillStyle(fill, alpha);
  g.fillPoints(pts, true);
  // Subtle top highlight line
  g.lineStyle(1.5, 0xffffff, 0.22);
  g.lineBetween(slant + 2, -halfH + 2, w - 2, -halfH + 2);
  // Border
  g.lineStyle(strokeW, stroke, strokeAlpha);
  g.strokePoints(pts, true);
}
