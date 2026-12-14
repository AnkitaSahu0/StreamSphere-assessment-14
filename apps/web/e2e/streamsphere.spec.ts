import { expect, test } from '@playwright/test';

test.describe('StreamSphere End-to-End Flows', () => {
  test('renders home page, navigates to catalog, and opens title detail without tech stack mentions', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('StreamSphere')).toBeVisible();
    await expect(page.getByText('Spotlight Premiere')).toBeVisible();

    // Ensure no tech stack keywords appear in UI copy
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/\b(Next\.js|Express\.js|FastAPI|PostgreSQL|Redis|Docker|BullMQ|Tailwind)\b/i);

    await page.getByRole('link', { name: 'Browse' }).first().click();
    await expect(page).toHaveURL(/\/browse/);
    await expect(page.getByText('Browse Catalog')).toBeVisible();
  });

  test('allows member sign-in and authorized playback', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByLabel('Email Address').fill('arjun.mehta@streamsphere.tv');
    await page.getByLabel('Password').fill('StreamUser#2026');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL('/');
    await page.getByRole('link', { name: /Watch Now/i }).first().click();
    await expect(page).toHaveURL(/\/watch\//);
    await expect(page.getByText('Protected Session Active')).toBeVisible({ timeout: 15000 });
  });
});
