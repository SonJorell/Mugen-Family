import { test, expect, Page } from '@playwright/test';
import { passModeSelect, startFight } from './fight-helper';

async function menu(page: Page) {
  await page.route(/\/src\/main\.ts(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('new Phaser.Game(config)', '(window.__game = new Phaser.Game(config))') });
  });
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__game?.scene.isActive('MenuScene'));
}

test('all nine stages (Arica circuit and classic arenas) are selectable inline and usable in combat', async ({ page }) => {
  await menu(page);
  await page.keyboard.press('Enter');
  await passModeSelect(page);
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'assist');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'stage');
  const index = () => page.evaluate(() => (window as any).__game.scene.getScene('SelectionScene').stageIndex);
  // Tab flips between Arica y Parinacota (0) and Arenas clásicas (3)
  await page.keyboard.press('Tab');
  await expect.poll(index).toBe(3);
  await page.keyboard.press('Tab');
  await expect.poll(index).toBe(0);
  // ArrowRight cycles to 1 (Chinchorro) and 2 (Catedral San Marcos)
  await page.keyboard.press('ArrowRight');
  await expect.poll(index).toBe(1);
  await page.keyboard.press('ArrowRight');
  await expect.poll(index).toBe(2);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'));
  const background = () => page.evaluate(() => (window as any).__game.scene.getScene('FightScene').stageBgImage.texture.key);
  await expect.poll(background).toBe('stage_arica_catedral');
  for (const key of ['stage_arena_urbana', 'stage_templo_antiguo', 'stage_azotea', 'stage_arica_muelle',
    'stage_arica_estacion', 'stage_arica_sanjose', 'stage_arica_morro', 'stage_arica_chinchorro']) {
    await page.keyboard.press('F2');
    await expect.poll(background).toBe(key);
  }
});

test('el salto alto mantiene el fondo cubierto en los nueve escenarios clásicos', async ({ page }) => {
  await startFight(page, 'tilin', 'tilin');
  const gaps = await page.evaluate(() => {
    const game = (window as any).__game;
    const scene = game.scene.getScene('FightScene');
    const camera = scene.cameras.main;
    camera.setBackgroundColor('#ff00ff');
    const canvas = document.createElement('canvas');
    canvas.width = game.canvas.width; canvas.height = game.canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const gaps: string[] = [];
    for (let stage = 0; stage < 9; stage++) {
      scene.enterStage(stage);
      for (const x of [140, 960, 1780]) {
        scene.player.x = x - 50; scene.opponent.x = x + 50;
        scene.player.y = 110;
        for (let i = 0; i < 120; i++) scene.updateCamera();
        if (camera.scrollY > -70) throw Error('La cámara no siguió el salto');
        game.renderer.preRender();
        game.scene.render(game.renderer);
        game.renderer.postRender();
        ctx.drawImage(game.canvas, 0, 0);
        const topRow = ctx.getImageData(0, 4, canvas.width, 1).data;
        const botRow = ctx.getImageData(0, canvas.height - 4, canvas.width, 1).data;
        let uncovered = 0;
        for (const row of [topRow, botRow]) {
          for (let i = 0; i < row.length; i += 4) {
            if (row[i] > 120 && row[i+1] < 35 && row[i+2] > 120) uncovered++;
          }
        }
        // Main stage stays anchored at y = 360 with zero stretch while skyBleed covers negative scrollY.
        const stretched = Math.abs(scene.stageBgImage.y - 360) > 0.5 || Math.abs(scene.stageBgImage.displayHeight - 720) > 0.5;
        if (uncovered > 12 || stretched) gaps.push(scene.stageBgImage.texture.key + '@' + x);
      }
    }
    return gaps;
  });
  expect(gaps).toEqual([]);
});

test('menu depth responds to the pointer while navigation stays fixed', async ({ page }) => {
  await menu(page);
  const positions = () => page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('MenuScene');
    const background = s.children.getByName('menu-coast');
    const fighter = s.children.getByName('menu-fighter');
    return { background: background?.x, fighter: fighter?.x, row: s.rows[0].x };
  });
  await page.mouse.move(640, 360);
  await page.waitForTimeout(500);
  const before = await positions();
  expect(before.background).toBeDefined(); expect(before.fighter).toBeDefined();
  await page.mouse.move(1200, 160);
  await expect.poll(async () => Math.abs((await positions()).background - before.background)).toBeGreaterThan(3);
  await expect.poll(async () => Math.abs((await positions()).fighter - before.fighter)).toBeGreaterThan(8);
  expect((await positions()).row).toBe(before.row);
});

test('reduced motion disables menu parallax, including changes while open', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await menu(page);
  const positions = () => page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('MenuScene');
    return ['menu-coast', 'menu-fighter'].map(name => {
      const image = s.children.getByName(name); return image ? [image.x, image.y] : null;
    });
  });
  const before = await positions(); expect(before[0]).not.toBeNull();
  await page.mouse.move(1220, 140); await page.waitForTimeout(500);
  expect(await positions()).toEqual(before);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(positions).not.toEqual(before);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(positions).toEqual(before);
});
