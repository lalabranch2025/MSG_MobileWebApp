import { expect, test } from '@playwright/test';

test('느린 프레임에서 낮춘 3D 해상도를 참가자 상태 갱신 후에도 유지한다', async ({ page }) => {
  // Deliver real animation callbacks at a deliberately slow cadence. This tests
  // adaptation and React updates, not the hardware's measured performance.
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const pending = new Map<number, number>();
    let next = 0;
    window.requestAnimationFrame = callback => {
      const token = ++next, started = performance.now();
      const tick = (time: number) => {
        if (time - started < 60) pending.set(token, request(tick));
        else { pending.delete(token); callback(time); }
      };
      pending.set(token, request(tick));
      return token;
    };
    window.cancelAnimationFrame = token => {
      const handle = pending.get(token);
      if (handle !== undefined) { cancel(handle); pending.delete(token); }
    };
  });
  await page.goto('/');
  await page.getByRole('textbox', { name: '닉네임', exact: true }).fill('화질확인팬');
  await page.getByRole('button', { name: '바로 관람', exact: true }).click();
  const self = page.locator('[data-self="true"]');
  await expect(self).toBeAttached();
  const resolution = () => page.locator('canvas').evaluate(canvas => canvas.width / canvas.getBoundingClientRect().width);
  await expect.poll(resolution, { timeout: 15_000 }).toBeLessThan(0.9);
  await page.getByRole('button', { name: '응원하기', exact: true }).click();
  await expect(self).toHaveAttribute('data-emote', 'cheer');
  expect(await resolution()).toBeLessThan(0.9);
  // Expiry delivers another roster and also exercises recovery from the emote.
  await expect(self).toHaveAttribute('data-emote', '');
  expect(await resolution()).toBeLessThan(0.9);
});
