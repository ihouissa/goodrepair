import { expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
export const PASS = 'Property-Demo-1', sample = (p: string) => fileURLToPath(new URL(`../../sample/${p}`, import.meta.url)), fixture = (p: string) => fileURLToPath(new URL(`../fixtures/${p}`, import.meta.url))
export async function enter(page: Page, email = 'manager@example.test') {
  await page.goto('/'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill(PASS); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { name: /^(Kia ora|Hello), / })).toBeVisible()
}
export const api = async (page: Page, method: string, path: string, data?: object) => { const r = await page.request.fetch(`/api/${path}`, { method, data }); expect(r.status(), `${method} ${path}: ${await r.text()}`).toBe(200); return r.json() }
/** A property with one floor and two rooms, only for this test. */
export async function house(page: Page, name: string) {
  const property = (await api(page, 'POST', 'properties', { name })).id, building = (await api(page, 'POST', 'buildings', { property_id: property, name: 'Main' })).id, floor = (await api(page, 'POST', 'floors', { property_id: property, building_id: building, name: 'Ground floor', scale: .02 })).id, room = async (n: string, x: number) => (await api(page, 'POST', 'rooms', { property_id: property, floor_id: floor, name: n, points: [[x, 100], [x + 300, 100], [x + 300, 400], [x, 400]] })).id
  return { property, building, floor, a: await room('Room A', 100), b: await room('Room B', 400) }
}
