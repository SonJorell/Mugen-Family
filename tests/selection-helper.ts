import { Page } from '@playwright/test';

/** Complete the real selection UI for combat-focused tests. */
export async function confirmSelection(page: Page) {
  // From the menu, Enter opens the Clásico / Locura drawer; a second Enter opens SelectionScene.
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene')
    || (window as any).__game.scene.isActive('ModeSelectScene')
    || (window as any).__game.scene.getScene('MenuScene')?.modeOpen === true);
  if (await page.evaluate(() => (window as any).__game.scene.isActive('MenuScene'))) {
    await page.keyboard.press('Enter');
  } else if (await page.evaluate(() => (window as any).__game.scene.isActive('ModeSelectScene'))) {
    if (await page.evaluate(() => (window as any).__game.scene.getScene('ModeSelectScene').step === 'mode')) {
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => (window as any).__game.scene.getScene('ModeSelectScene').step === 'setup');
    }
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => (window as any).__game.scene.isActive('SelectionScene'));
  let focus = await page.evaluate(() => (window as any).__game.scene.getScene('SelectionScene').focus);
  if (focus === 'fighter') {
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'assist');
    focus = 'assist';
  }
  if (focus === 'assist') {
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as any).__game.scene.getScene('SelectionScene').focus === 'stage');
  }
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__game.scene.isActive('FightScene'));
}
