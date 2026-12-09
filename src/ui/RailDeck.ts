import type Phaser from 'phaser';
import type { Platform, PlatformMap } from '../systems/PlatformWorld';

/** Overhead gantries and the travelling cart on the Lluta viaduct. */
export function drawRailDeck(g: Phaser.GameObjects.Graphics, p: Platform, map: PlatformMap): void {
  const { left, right, top } = p, width = right - left;
  const girder = top + 28, bays = Math.ceil(width / 73), span = width / bays;
  g.fillStyle(0x322e32).fillRect(left, top + 4, width, 8).fillRect(left, girder, width, 5);
  for (let i = 0; i < bays; i++) {
    const a = left + i * span, b = a + span;
    g.lineStyle(5, map.theme.deck).lineBetween(a, top + 10, (a+b)/2, girder).lineBetween((a+b)/2, girder, b, top + 10);
    g.fillStyle(0xe3b084).fillCircle(a + 4, top + 7, 2);
  }
  if (p.moving) {
    for (const wheel of [left+28, right-28]) {
      g.fillStyle(0x2b3037).fillCircle(wheel, girder+4, 11);
      g.fillStyle(0xd6ad7c).fillCircle(wheel, girder+4, 5);
    }
  }
  g.fillStyle(0x72534b).fillRect(left, top, width, 7);
  for (let x=left+7; x<right-12; x+=30) g.fillStyle(0xa77953).fillRect(x, top+3, 15, 5);
  g.fillStyle(map.theme.trim).fillRect(left, top, width, 3);
}
