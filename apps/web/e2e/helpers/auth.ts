import type { Page } from '@playwright/test';

export async function loginMock(page: Page) {
  // O app já injeta `Authorization: Bearer dev-token` automaticamente no axios
  // quando está rodando contra API local e não há token do Clerk.
  // Mantemos estes valores no localStorage para uso futuro e debug.
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('dev-token', 'dev-token');
    localStorage.setItem('tenant-schema', 'public');
  });
  await page.reload();
}

