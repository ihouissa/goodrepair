import { expect, test } from '@playwright/test'
import { api, enter } from './help'

test('Arabic: the screens go from right to left, the words of people stay, English comes back', async ({ page }, info) => {
  await enter(page); const name = `Lang House ${info.project.name}`; await api(page, 'POST', 'properties', { name, type: 'house' })
  await page.goto('/settings'); await page.getByText('العربية').click(); await expect(page.locator('html')).toHaveAttribute('dir', 'rtl'); await expect(page.getByRole('heading', { name: 'الإعدادات' })).toBeVisible()
  await page.goto('/properties'); await expect(page.getByRole('heading', { name: 'العقارات', exact: true })).toBeVisible(); await expect(page.getByText(name).first()).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'إضافة منزل' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape')
  await page.goto('/settings'); await page.getByText('English', { exact: true }).click(); await expect(page.locator('html')).not.toHaveAttribute('dir', 'rtl'); await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
})
