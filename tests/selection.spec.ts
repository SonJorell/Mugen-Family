import { test, expect, Page } from '@playwright/test';
import { passModeSelect } from './fight-helper';

async function openSelection(page: Page) {
  await page.route(/\/src\/main\.ts(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('new Phaser.Game(config)', '(window.__game = new Phaser.Game(config))') });
  });
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'));
  await page.keyboard.press('Enter');
  await passModeSelect(page);
  await expect.poll(() => page.evaluate(() => (window as any).__game.scene.isActive('SelectionScene'))).toBe(true);
}

test('keyboard selects fighters, circular Refuerzos with ↑↓, and stage all on the same screen', async ({ page }) => {
  await openSelection(page);
  // Arrows move the active side's cursor over the faces; Tab hands the cursor to the rival.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  // Refuerzo focus: pick Patón for 1P using ↓ (Polar → Toffe → Patón), Tab to rival and pick Polar with ↑.
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'assist');
  // Currently activeSide is 'opponent'; Tab back to 1P first, then pick Patón with ↓ ↓.
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  // Stage focus on the same screen: ← picks the previous stage in ORDERED_STAGES (Azotea = 5), Enter launches fight.
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'stage');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT');
  const match = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('FightScene');
    return { data: s.getMatchData(), playerTint: s.player.sprite.tintTopLeft, opponentTint: s.opponent.sprite.tintTopLeft };
  });
  expect(match.data.playerChoice).toEqual({ characterId: 'cesar', paletteId: 'original' });
  expect(match.data.opponentChoice).toEqual({ characterId: 'tilin', paletteId: 'original' });
  expect(match.data.playerAssist).toBe('paton');
  expect(match.data.opponentAssist).toBe('polar');
  expect(match.data.stageIndex).toBe(5);
  expect(match.playerTint).toBe(0xffffff); expect(match.opponentTint).toBe(0xffffff);
});

test('mouse clicks pick mode, circular Refuerzo, stage and 1-click fight on the unified screen, and mirror tints rival', async ({ page }) => {
  await openSelection(page);
  // Click Rival button -> Práctica
  await page.mouse.click(525, 544);
  // Click 1P circular Refuerzo badge (Polar -> Toffe)
  await page.mouse.click(324, 478);
  // Click right side of center Stage panel (0 -> 1)
  await page.mouse.click(750, 420);
  // 1-click ¡A PELEAR! launches immediately without extra screens
  await page.mouse.click(755, 602);
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT');
  const data = await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').getMatchData());
  expect(data.mode).toBe('training');
  expect(data.stageIndex).toBe(1);
  expect(data.playerAssist).toBe('toffe');
  expect(data.playerChoice).toEqual({ characterId: 'tilin', paletteId: 'original' });
  expect(data.opponentChoice).toEqual({ characterId: 'tilin', paletteId: 'amethyst' });
});

test('returning to menu preserves the selection and holding Enter opens the Clásico/Locura drawer without skipping', async ({ page }) => {
  await openSelection(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
  // Holding Enter (the browser repeats it) opens the Clásico/Locura drawer and stops there.
  await page.keyboard.down('Enter'); await page.keyboard.down('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('MenuScene').modeOpen === true);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__game.scene.isActive('MenuScene'))).toBe(true);
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('SelectionScene');
    return (window as any).__game.scene.isActive('SelectionScene') && s.focus;
  })).toBe('fighter');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('SelectionScene').playerChoice.characterId)).toBe('cesar');
});

test('restart and changing selection preserve the selected matchup', async ({ page }) => {
  await openSelection(page);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'assist');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'stage');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('FightScene')?.roundSystem?.phase === 'FIGHT');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('PauseScene').selectedIndex)).toBe(1);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene') && (window as any).__game.scene.getScene('FightScene').roundSystem?.phase === 'FIGHT');
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('FightScene').getMatchData().playerChoice.characterId)).toBe('cesar');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('PauseScene'));
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => page.evaluate(() => (window as any).__game.scene.getScene('PauseScene').selectedIndex)).toBe(i + 1);
  }
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).__game.scene.isActive('SelectionScene'))).toBe(true);
  const selection = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('SelectionScene');
    return [s.playerChoice.characterId, s.stageIndex];
  });
  expect(selection).toEqual(['cesar', 1]);
});

test('cancelling the versus screen prevents the pending fight from starting', async ({ page }) => {
  await openSelection(page);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'assist');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'stage');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').phase === 'versus');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1300);
  const state = await page.evaluate(() => ({
    phase: (window as any).__game.scene.getScene('SelectionScene').phase,
    focus: (window as any).__game.scene.getScene('SelectionScene').focus,
    selection: (window as any).__game.scene.isActive('SelectionScene'),
    fight: (window as any).__game.scene.isActive('FightScene'),
  }));
  expect(state).toEqual({ phase: 'fighters', focus: 'stage', selection: true, fight: false });
});

test('unified selection shows large corner portraits, top strip with Azar, circular Refuerzos and stage card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSelection(page);
  const screen = () => page.evaluate(() => {
    const game = (window as any).__game, s = game.scene.getScene('SelectionScene');
    const named = (prefix: string) => s.content.list.filter((o: any) => o.name?.startsWith(prefix));
    return {
      roster: named('selection-face-').map((o: any) => o.name.replace('selection-face-', '')),
      faces: named('selection-face-').map((o: any) => ({ x: o.x, y: o.y, size: o.displayWidth })),
      hasAzar: !!s.content.list.find((o: any) => o.name === 'selection-random'),
      hasAssistP1: !!s.content.list.find((o: any) => o.name === 'selection-assist-img-player'),
      hasAssistP2: !!s.content.list.find((o: any) => o.name === 'selection-assist-img-opponent'),
      hasStage: !!s.content.list.find((o: any) => o.name === 'selection-stage-preview'),
      portraits: named('selection-portrait-').map((o: any) => ({ name: o.name, key: o.texture.key, x: o.x, height: o.displayHeight, flipX: o.flipX })),
      player: s.playerChoice.characterId, opponent: s.opponentChoice.characterId,
      labels: s.content.list.map((o: any) => o.text).filter(Boolean),
    };
  });
  const first = await screen();
  expect(first.roster.length).toBe(7);
  expect(first.hasAzar).toBe(true);
  expect(first.hasAssistP1).toBe(true);
  expect(first.hasAssistP2).toBe(true);
  expect(first.hasStage).toBe(true);
  for (const face of first.faces) { expect(face.x).toBeGreaterThan(320); expect(face.x).toBeLessThan(960); }
  expect(first.portraits.map(p => p.name)).toEqual(['selection-portrait-player', 'selection-portrait-opponent']);
  expect(first.portraits[0].x).toBeLessThan(350); expect(first.portraits[1].x).toBeGreaterThan(930);
  expect(first.portraits[0].height).toBeGreaterThan(first.faces[0].size * 6);
  expect(first.labels.some((label: string) => /Color|Amatista|Menta|Coral/.test(label))).toBe(false);
  expect(first.portraits.map(p => p.flipX)).toEqual([false, true]);
  // Clicking a face picks that fighter for the active side and swaps the large art.
  const cesar = first.faces[first.roster.indexOf('cesar')];
  await page.mouse.click(cesar.x, cesar.y);
  const second = await screen();
  expect(second.player).toBe('cesar'); expect(second.opponent).toBe('tilin');
  expect(second.portraits[0].key).toBe('menu_cesar_3d'); expect(second.portraits[1].key).toBe('menu_tilin_3d');
});

test('MenuScene drawer switches between CLÁSICO and LOCURA (Caída Libre), and Azar tile works', async ({ page }) => {
  await page.route(/\/src\/main\.ts(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('new Phaser.Game(config)', '(window.__game = new Phaser.Game(config))') });
  });
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('MenuScene').modeOpen === true);
  // ArrowRight selects LOCURA -> Enter opens CaidaSelectScene
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('CaidaSelectScene'));
  // Esc returns directly to MenuScene
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('MenuScene'));
  // Now open CLÁSICO and click Azar tile
  await page.keyboard.press('Enter');
  await passModeSelect(page);
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
  const before = await page.evaluate(() => (window as any).__game.scene.getScene('SelectionScene').playerChoice.characterId);
  const azar = await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('SelectionScene');
    const b = s.content.list.find((o: any) => o.name === 'selection-random').getBounds();
    return { x: b.centerX, y: b.centerY };
  });
  await page.mouse.click(azar.x, azar.y);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('SelectionScene').playerChoice.characterId)).not.toBe(before);
});
