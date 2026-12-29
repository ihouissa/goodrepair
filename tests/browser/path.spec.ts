import { expect, test } from '@playwright/test'
import { api, enter, fixture, house, sample } from './help'

test('from nothing to a record: property, plan, room, inspection, problem, job', async ({ page }, info) => {
  const name = `Test House ${info.project.name}`, phone = info.project.name === 'phone'; await enter(page); await page.goto('/properties')
  await page.getByRole('button', { name: 'Add a property' }).click(); await page.getByLabel('Name', { exact: true }).fill(name); await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('heading', { name })).toBeVisible()
  await page.getByRole('link', { name: 'Floors and plans' }).click(); await page.getByRole('button', { name: 'Add a building' }).click(); await page.getByRole('button', { name: 'Save' }).click(); await page.getByRole('button', { name: 'Add a floor' }).click(); await page.getByRole('button', { name: 'Save' }).click()
  // The plan, a scale, and one room drawn with the mouse
  if (phone) await page.getByRole('button', { name: 'Rooms', exact: true }).click()
  await page.locator('input[type=file][accept*=pdf]').setInputFiles(sample('plans/villa-ground.png')); await expect(page.locator('svg.pa-plan image')).toBeVisible(); await expect(page.getByRole('button', { name: 'Change the plan' })).toBeVisible()
  const at = async (x: number, y: number) => page.evaluate(([x, y]) => { const m = document.querySelector<SVGSVGElement>('svg.pa-plan')!.getScreenCTM()!, p = new DOMPoint((x + 1.6) * 60, (y + 1.6) * 60).matrixTransform(m); return [p.x, p.y] as const }, [x, y]), tool = (n: string) => page.getByRole('toolbar').getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Set', exact: true }).click(); await page.mouse.click(...await at(0, 0)); await page.mouse.click(...await at(8, 0)); await page.getByLabel('Metres').fill('8'); await page.getByRole('button', { name: 'Save the scale' }).click(); await expect(page.getByText('How long is this line?')).toBeHidden()
  await tool('Rectangle'); await page.mouse.move(...await at(0, 0)); await page.mouse.down(); await page.mouse.move(...await at(4, 3)); await page.mouse.move(...await at(8, 6), { steps: 4 }); await page.mouse.up(); await expect(page.getByText(/^4[78]\.\d m²$/)).toBeVisible(); await page.getByLabel('Name', { exact: true }).fill('Living room'); await page.getByRole('button', { name: 'Add the room' }).click(); await expect(page.locator('polygon[data-room]')).toHaveCount(1)
  // The inspection
  const id = page.url().split('/')[4]; await page.goto(`/inspections/new?property=${id}`); await expect(page.getByText('1 of 1').first()).toBeVisible(); await page.getByRole('button', { name: 'Start' }).click(); await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: '4 Poor' }).click(); await page.locator('input[type=file][multiple]').first().setInputFiles(sample('photos/damp.jpg')); await expect(page.locator('.pa-pics img')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add a problem' }).click(); const d = page.getByRole('dialog'); await d.getByLabel('What is wrong?').fill('Damp wall'); await d.locator('input[type=file][multiple]').setInputFiles(sample('photos/damp.jpg')); await d.getByRole('button', { name: 'Save' }).click(); await expect(page.getByText('Damp wall')).toBeVisible()
  await page.getByLabel('Notes').fill('Wet near the window'); await expect(page.getByText('All sent')).toBeVisible(); await page.locator('.fam-actions').getByRole('button', { name: 'All rooms' }).click(); await page.getByRole('button', { name: 'Finish the inspection' }).click(); await page.getByLabel('Summary for the report').fill('One wet wall.'); await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible(); await expect(page.getByText('One wet wall.')).toBeVisible(); await expect(page.getByText('Wet near the window')).toBeVisible(); await expect(page.locator('.pa-report img')).toHaveCount(2)
  // Problem, job, record
  await page.goto(`/p/${id}/maintenance`); await page.getByRole('button', { name: 'Make a job' }).click(); await page.getByLabel(/Expected cost/).fill('1,200'); await page.getByRole('button', { name: 'Save' }).click(); await expect(page.getByRole('button', { name: 'Mark as done' })).toBeVisible()
  await page.getByRole('button', { name: 'Mark as done' }).click(); await page.getByLabel(/Real cost/).fill('1350.50'); await page.getByLabel('What was done?').fill('New paint'); await page.getByRole('button', { name: 'Done', exact: true }).click(); await expect(page.getByText('AED 1,350.50')).toBeVisible()
  await page.getByRole('link', { name: 'Open the room' }).click(); await expect(page.getByText('Job done: Damp wall')).toBeVisible(); await expect(page.getByText('Problem: Damp wall')).toBeVisible()
})

test('a PDF plan with two pages', async ({ page }, info) => {
  await enter(page); const h = await house(page, `PDF ${info.project.name}`); await page.goto(`/p/${h.property}/plan/${h.floor}`); await expect(page.locator('polygon[data-room]')).toHaveCount(2)
  await page.locator('input[type=file][accept*=pdf]').setInputFiles(fixture('two-pages.pdf')); await expect(page.getByText('This PDF has 2 pages.')).toBeVisible(); await page.getByLabel('Page', { exact: true }).fill('2'); await page.getByRole('button', { name: 'Use this page' }).click(); await expect(page.locator('svg.pa-plan image')).toBeVisible({ timeout: 15000 })
  const b = await api(page, 'GET', `properties/${h.property}`); expect(b.floors[0].plan_w).toBe(2600); await expect.poll(async () => (await api(page, 'GET', `properties/${h.property}`)).files.filter((f: { kind: string }) => f.kind === 'document').length).toBe(1)
})

test('suggested rooms are saved only after a person accepts', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The same code; tried at computer size'); await enter(page); const property = (await api(page, 'POST', 'properties', { name: 'Suggest' })).id, building = (await api(page, 'POST', 'buildings', { property_id: property, name: 'M' })).id, floor = (await api(page, 'POST', 'floors', { property_id: property, building_id: building, name: 'G' })).id
  await page.goto(`/p/${property}/plan/${floor}`); await page.locator('input[type=file][accept*=pdf]').setInputFiles(sample('plans/villa-ground.png')); await page.getByRole('button', { name: 'Suggest rooms' }).click(); await expect(page.getByText('7 rooms suggested')).toBeVisible(); expect((await api(page, 'GET', `properties/${property}`)).rooms).toHaveLength(0); await expect(page.locator('.pa-planlabel').filter({ hasText: 'Kitchen' })).toHaveCount(1, { timeout: 30000 })
  await page.locator('polygon.found').first().click(); await page.getByRole('button', { name: 'Add 6 rooms' }).click(); await expect(page.locator('polygon[data-room]')).toHaveCount(6)
})

test('drag a corner, and undo', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'With a mouse'); await enter(page); const h = await house(page, 'Corner'), pts = async () => (await api(page, 'GET', `properties/${h.property}`)).rooms.find((r: { id: string }) => r.id === h.a).points; await page.goto(`/p/${h.property}/plan/${h.floor}?room=${h.a}`)
  const c = (await page.locator('[data-corner="0"]').boundingBox())!; await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.mouse.move(c.x - 40, c.y - 40, { steps: 5 }); await page.mouse.up(); await expect.poll(async () => (await pts())[0][0]).toBeLessThan(90); await page.getByRole('button', { name: 'Undo' }).click(); await expect.poll(async () => (await pts())[0]).toEqual([100, 100])
})

test('3D: press a room and open it', async ({ page }, info) => {
  const faults: string[] = []; page.on('pageerror', e => faults.push(e.message)); await enter(page); const h = await house(page, `3D ${info.project.name}`); await page.goto(`/p/${h.property}/model`); await expect(page.locator('.pa-3d canvas')).toBeVisible(); await page.waitForTimeout(500)
  const b = (await page.locator('.pa-3d canvas').boundingBox())!; await page.mouse.click(b.x + b.width * .5 - 20, b.y + b.height * .52); await expect(page.getByRole('link', { name: 'Open the room' })).toBeVisible(); await page.getByRole('link', { name: 'Open the room' }).click(); await expect(page.getByRole('heading', { name: /Room [AB]/ })).toBeVisible(); expect(faults).toEqual([])
})

test('models from other programs: glTF and IFC', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The same code; tried at computer size'); await enter(page); const h = await house(page, 'Models')
  await page.goto(`/p/${h.property}/documents`); for (const f of ['box.gltf', 'wall.ifc']) { await page.locator('input[type=file][accept*=ifc]').setInputFiles(fixture(f)); await expect(page.getByText(f, { exact: true })).toBeVisible() }
  await page.goto(`/p/${h.property}/model`); for (const [f, text] of [['box.gltf', null], ['wall.ifc', /Test wall, wall/i]] as const) { await page.getByRole('combobox', { name: 'Model' }).click(); await page.getByRole('option', { name: f }).click(); await expect(page.locator('.pa-3dstate')).toBeHidden({ timeout: 20000 }); await page.waitForTimeout(400); if (text) { const b = (await page.locator('.pa-3d canvas').boundingBox())!; await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await expect(page.getByText(text)).toBeVisible() } }
})

test('the summary and the water meter stay: after "Not yet", a room, a new start of the page, and when a manager opens the report again', async ({ page }, info) => {
  await enter(page); const h = await house(page, `Meter ${info.project.name}`), i = (await api(page, 'POST', 'inspections', { property_id: h.property, name: 'Start of tenancy', kind: 'in', rooms: [h.a, h.b] })).id, ask = page.getByRole('dialog'), words = ask.getByLabel('Summary for the report'), meter = ask.getByLabel('Water meter')
  await page.goto(`/inspection/${i}/${h.a}`); await page.getByRole('button', { name: '2 Good' }).click(); await page.getByRole('button', { name: 'All rooms' }).first().click(); await page.getByRole('button', { name: 'Finish now' }).click()
  await words.fill('Clean and dry.'); await meter.fill('1182'); await ask.getByRole('button', { name: 'Not yet' }).click(); await page.getByRole('button', { name: 'Go on: Room B' }).click(); await page.getByRole('button', { name: '3 Fair' }).click(); await page.locator('.fam-actions').getByRole('button', { name: 'All rooms' }).click(); await expect(page.getByText('All sent')).toBeVisible(); await page.reload()
  await page.getByRole('button', { name: 'Finish the inspection' }).click(); await expect(words).toHaveValue('Clean and dry.'); await expect(meter).toHaveValue('1182'); await meter.fill('1183'); await ask.getByRole('button', { name: 'Finish', exact: true }).click(); await expect(page.getByText('Water meter: 1183')).toBeVisible()
  await page.getByRole('button', { name: 'Open again' }).click(); await ask.getByRole('button', { name: 'Open again' }).click(); await page.getByRole('button', { name: 'Finish the inspection' }).click(); await expect(meter).toHaveValue('1183'); await ask.getByRole('button', { name: 'Finish', exact: true }).click(); await expect(page.getByText('Water meter: 1183')).toBeVisible(); await expect(page.getByText('Clean and dry.')).toBeVisible()
})
