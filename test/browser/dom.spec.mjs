import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

async function attach(page, mask = { preset: 'postalCode' }) {
  await page.evaluate(async (configuration) => {
    const { attachInputMask } = await import('/lib/dom.js')
    const input = document.createElement('input')
    input.id = 'test-field'
    document.body.prepend(input)
    window.results = []
    window.notifications = []
    window.field = input
    window.controller = attachInputMask(input, {
      mask: configuration,
      onChange(result, event) {
        window.results.push(result)
        window.notifications.push({ event, value: input.value, selectionStart: input.selectionStart,
          selectionEnd: input.selectionEnd, isComposing: window.controller.isComposing })
      },
    })
    input.focus()
  }, mask)
  return page.locator('#test-field')
}

async function cursor(field, start, end = start, direction = 'none') {
  await field.evaluate((input, range) => input.setSelectionRange(...range), [start, end, direction])
}

test('native typing, Backspace and Delete preserve the edit position', async ({ page }) => {
  const field = await attach(page)
  await field.pressSequentially('1234567')
  await expect(field).toHaveValue('123-4567')
  await expect(field).toHaveJSProperty('selectionStart', 8)
  await cursor(field, 4)
  await field.press('Backspace')
  await expect(field).toHaveValue('124-567')
  await expect(field).toHaveJSProperty('selectionStart', 2)
  await cursor(field, 3)
  await field.press('Delete')
  await expect(field).toHaveValue('124-67')
  await expect(field).toHaveJSProperty('selectionStart', 3)
  await cursor(field, 2)
  await field.press('9')
  await expect(field).toHaveValue('129-467')
  await expect(field).toHaveJSProperty('selectionStart', 3)
})

test('native range replacement, cut and replacing all text', async ({ page }) => {
  const field = await attach(page)
  await field.pressSequentially('1234567')
  await cursor(field, 2, 6, 'backward')
  await page.keyboard.insertText('９')
  await expect(field).toHaveValue('129-67')
  await expect(field).toHaveJSProperty('selectionStart', 3)
  await cursor(field, 0, 3)
  await field.press('ControlOrMeta+x')
  await expect(field).toHaveValue('67')
  await expect(field).toHaveJSProperty('selectionStart', 0)
  await field.press('ControlOrMeta+a')
  await page.keyboard.insertText('４２')
  await expect(field).toHaveValue('42')
  await expect(field).toHaveJSProperty('selectionStart', 2)
})

test('a clipped phone prefix replacement restores the original selection for the next edit', async ({ page }) => {
  const field = await attach(page, { preset: 'phoneNumber', overflow: 'truncate' })
  await field.fill('09012345678')
  await cursor(field, 1, 2, 'backward')
  await page.keyboard.insertText('3')
  await expect(field).toHaveValue('090-1234-5678')
  await expect(field).toHaveJSProperty('selectionStart', 1)
  await expect(field).toHaveJSProperty('selectionEnd', 2)
  await expect(field).toHaveJSProperty('selectionDirection', 'backward')
  const result = await page.evaluate(() => window.results.at(-1))
  expect(result.complete).toBe(true)
  expect(result.rejected).toEqual([{ value: '3', index: 1, reason: 'overflow' }])

  await cursor(field, 1, 3, 'backward')
  await page.keyboard.insertText('3')
  await expect(field).toHaveValue('03-1234-5678')
  expect(await page.evaluate(() => window.results.at(-1).rejected)).toEqual([])
})

test('native phone insertion restores the caret and keeps the existing number', async ({ page }) => {
  const field = await attach(page, { preset: 'phoneNumber', overflow: 'truncate' })
  await field.fill('09012345678')
  await cursor(field, 1)
  await page.keyboard.insertText('3')
  await expect(field).toHaveValue('090-1234-5678')
  await expect(field).toHaveJSProperty('selectionStart', 1)
  await expect(field).toHaveJSProperty('selectionEnd', 1)
  const result = await page.evaluate(() => window.results.at(-1))
  expect(result.complete).toBe(true)
  expect(result.rejected).toEqual([{ value: '3', index: 1, reason: 'overflow' }])
})

test('phone paste restores the caret when existing digits would be lost and accepts a safe replacement', async ({ page }) => {
  const field = await attach(page, { preset: 'phoneNumber', overflow: 'truncate' })
  await field.fill('09012345678')
  const paste = (text) => field.evaluate((input, text) => {
    input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', bubbles: true }))
    input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end')
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }))
    return window.results.at(-1)
  }, text)

  await cursor(field, 1)
  const restored = await paste('３🙂１')
  await expect(field).toHaveValue('090-1234-5678')
  await expect(field).toHaveJSProperty('selectionStart', 1)
  await expect(field).toHaveJSProperty('selectionEnd', 1)
  expect(restored.complete).toBe(true)
  expect(restored.rejected).toEqual([
    { value: '３', index: 1, reason: 'overflow' }, { value: '🙂', index: 2, reason: 'invalid' },
    { value: '１', index: 4, reason: 'overflow' },
  ])

  await cursor(field, 1, 4)
  const accepted = await paste('３９')
  await expect(field).toHaveValue('03-1234-5678')
  await expect(field).toHaveJSProperty('selectionStart', 2)
  await expect(field).toHaveJSProperty('selectionEnd', 2)
  expect(accepted.complete).toBe(true)
  expect(accepted.rejected).toEqual([{ value: '９', index: 2, reason: 'overflow' }])
})

for (const invalid of ['preserve', 'drop']) {
  test(`date fields report duplicate separators when invalid is ${invalid}`, async ({ page }) => {
    const field = await attach(page, { preset: 'date', invalid })
    const drop = invalid === 'drop'
    await field.fill('20240229')
    await cursor(field, 4)
    await page.keyboard.insertText('/')
    await expect(field).toHaveValue(drop ? '2024/02/29' : '2024//02/29')
    await expect(field).toHaveJSProperty('selectionStart', drop ? 4 : 5)
    const typed = await page.evaluate(() => window.results.at(-1))
    expect(typed.complete).toBe(drop)
    expect(typed.rejected).toEqual([{ value: '/', index: 4, reason: 'invalid' }])

    await field.fill('20240229')
    await cursor(field, 5)
    const pasted = await field.evaluate((input) => {
      input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', bubbles: true }))
      input.setRangeText('／', 5, 5, 'end')
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }))
      return window.results.at(-1)
    })
    await expect(field).toHaveValue(drop ? '2024/02/29' : '2024/／02/29')
    await expect(field).toHaveJSProperty('selectionStart', drop ? 5 : 6)
    expect(pasted.complete).toBe(drop)
    expect(pasted.rejected).toEqual([{ value: '／', index: 5, reason: 'invalid' }])
  })
}

test('paste sequence reports invalid and overflow characters without losing the old suffix', async ({ page }) => {
  const field = await attach(page, { preset: 'postalCode', invalid: 'drop', overflow: 'truncate' })
  await field.pressSequentially('1234567')
  await cursor(field, 1)
  const result = await field.evaluate((input) => {
    input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', bubbles: true }))
    input.setRangeText('🙂９', 1, 1, 'end')
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }))
    return window.results.at(-1)
  })
  await expect(field).toHaveValue('123-4567')
  await expect(field).toHaveJSProperty('selectionStart', 1)
  expect(result.rejected).toEqual([
    { value: '🙂', index: 1, reason: 'invalid' }, { value: '９', index: 3, reason: 'overflow' },
  ])
})

const orders = [
  { name: 'input before compositionend', trailing: false, commitAfterEnd: false },
  { name: 'input on both sides of compositionend', trailing: true, commitAfterEnd: false },
  { name: 'final value written after compositionend', trailing: true, commitAfterEnd: true },
]

for (const order of orders) {
  test(`synthetic IME sequence with ${order.name}`, async ({ page }) => {
    const field = await attach(page, { preset: 'postalCode', invalid: 'drop' })
    const phases = await field.evaluate((input, sequence) => {
      const composition = (type, data) => input.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }))
      const edit = (type, isComposing) => input.dispatchEvent(new InputEvent(type, {
        inputType: 'insertCompositionText', isComposing, bubbles: true,
      }))
      const snapshot = () => ({ value: input.value, selectionStart: input.selectionStart,
        selectionEnd: input.selectionEnd, selectionDirection: input.selectionDirection })
      composition('compositionstart', '')
      composition('compositionupdate', 'あ１２３')
      edit('beforeinput', true)
      input.value = 'あ１２３'
      input.setSelectionRange(1, 4, 'backward')
      edit('input', true)
      const interim = [input.value, input.selectionStart, input.selectionEnd, window.results.length, window.controller.isComposing]
      if (!sequence.commitAfterEnd) {
        input.value = '１２３４５６７'
        edit('input', true)
      }
      window.commitEvent = new CompositionEvent('compositionend', { data: '１２３４５６７', bubbles: true })
      input.dispatchEvent(window.commitEvent)
      const beforeSync = snapshot()
      const result = window.controller.sync()
      const waiting = { beforeSync, afterSync: snapshot(), result, isComposing: window.controller.isComposing,
        notifications: window.results.length }
      if (sequence.trailing) {
        input.value = '１２３４５６７'
        input.setSelectionRange(7, 7)
        edit('input', false)
      }
      return { interim, waiting, afterInput: [input.value, window.results.length, window.controller.isComposing] }
    }, order)
    expect(phases.interim).toEqual(['あ１２３', 1, 4, 0, true])
    const waitingValue = order.commitAfterEnd ? 'あ１２３' : '１２３４５６７'
    expect(phases.waiting.beforeSync.value).toBe(waitingValue)
    expect(phases.waiting.afterSync).toEqual(phases.waiting.beforeSync)
    expect(phases.waiting.result).toEqual({ ...phases.waiting.beforeSync, rawValue: waitingValue, complete: false,
      changed: false, rejected: [] })
    expect(phases.waiting.isComposing).toBe(true)
    expect(phases.waiting.notifications).toBe(0)
    expect(phases.afterInput).toEqual(['１２３４５６７', 0, true])
    await expect(field).toHaveValue('123-4567')
    const finalized = await field.evaluate((input) => {
      input.dispatchEvent(new InputEvent('input', { bubbles: true }))
      const synced = window.controller.sync()
      const { event, ...observed } = window.notifications[0]
      return { result: window.results[0], observed, eventType: event?.type, sameEvent: event === window.commitEvent,
        notifications: window.results.length, synced }
    })
    expect(finalized.result).toMatchObject({ value: '123-4567', rawValue: '1234567', complete: true,
      selectionStart: 8, selectionEnd: 8, changed: true, rejected: [] })
    expect(finalized.observed).toEqual({ value: '123-4567', selectionStart: 8, selectionEnd: 8, isComposing: false })
    expect(finalized.eventType).toBe('compositionend')
    expect(finalized.sameEvent).toBe(true)
    expect(finalized.notifications).toBe(1)
    expect(finalized.synced).toEqual({ ...finalized.result, changed: false })
  })
}

test('an unchanged IME commit leaves the waiting state without another notification', async ({ page }) => {
  const field = await attach(page)
  await field.fill('1234567')
  const result = await field.evaluate(async (input) => {
    const { value, selectionStart, selectionEnd, selectionDirection } = input
    input.dispatchEvent(new CompositionEvent('compositionstart'))
    input.value = '１２３４５６７'
    input.dispatchEvent(new InputEvent('input', { isComposing: true }))
    input.value = value
    input.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
    input.dispatchEvent(new CompositionEvent('compositionend'))
    const waiting = window.controller.isComposing
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { waiting, finished: !window.controller.isComposing, notifications: window.results.length }
  })
  expect(result).toEqual({ waiting: true, finished: true, notifications: 1 })
  await expect(field).toHaveValue('123-4567')
})

test('a custom mask receives the same composition state as the controller during sync', async ({ page }) => {
  const field = await attach(page)
  const result = await field.evaluate(async (input) => {
    const { attachInputMask } = await import('/lib/dom.js')
    const { createInputMask } = await import('/lib/core.js')
    window.controller.detach()
    const mask = createInputMask({ preset: 'postalCode' })
    const states = []
    const controller = attachInputMask(input, {
      mask(state) {
        states.push([state.isComposing, controller.isComposing])
        return mask(state)
      },
    })
    input.dispatchEvent(new CompositionEvent('compositionstart'))
    input.value = '１２３４５６７'
    controller.sync()
    input.dispatchEvent(new CompositionEvent('compositionend'))
    controller.sync()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return states
  })
  expect(result).toEqual([[true, true], [true, true], [false, false]])
  await expect(field).toHaveValue('123-4567')
})

test('isComposing alone suppresses editing until a non-composing input', async ({ page }) => {
  const field = await attach(page, { preset: 'postalCode', invalid: 'drop' })
  await field.evaluate((input) => {
    input.value = 'あ１２３４'
    input.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
  })
  await expect(field).toHaveValue('あ１２３４')
  expect(await page.evaluate(() => window.results.length)).toBe(0)
  await field.evaluate((input) => input.dispatchEvent(new InputEvent('input', { bubbles: true })))
  await expect(field).toHaveValue('123-4')
})

test('duplicate attach is idempotent and detach cancels pending composition work', async ({ page }) => {
  const field = await attach(page)
  const sameController = await field.evaluate(async (input) => {
    const { attachInputMask } = await import('/lib/dom.js')
    const other = attachInputMask(input, { mask: { preset: 'yen' } })
    return other === window.controller
  })
  expect(sameController).toBe(true)
  await page.keyboard.insertText('１２３４')
  await expect(field).toHaveValue('123-4')
  expect(await page.evaluate(() => window.results.length)).toBe(1)
  const detached = await field.evaluate(async (input) => {
    input.dispatchEvent(new CompositionEvent('compositionstart'))
    input.value = '１２３４５'
    input.dispatchEvent(new CompositionEvent('compositionend'))
    const waiting = window.controller.isComposing
    window.controller.detach()
    window.controller.detach()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { waiting, detached: !window.controller.isComposing }
  })
  expect(detached).toEqual({ waiting: true, detached: true })
  await expect(field).toHaveValue('１２３４５')
  await field.press('6')
  await expect(field).toHaveValue('１２３４５6')
  expect(await page.evaluate(() => window.results.length)).toBe(1)
  await field.evaluate(async (input) => {
    const { attachInputMask } = await import('/lib/dom.js')
    attachInputMask(input, { mask: { preset: 'yen' } }).sync()
  })
  await expect(field).toHaveValue('123,456')
})

test('textarea works and unsupported number input is rejected', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { attachInputMask } = await import('/lib/dom.js')
    const number = document.createElement('input')
    number.type = 'number'
    const text = document.createElement('textarea')
    text.value = '２０２４０２２９'
    const date = attachInputMask(text, { mask: { preset: 'date' } }).sync().value
    let rejected
    try { attachInputMask(number, { mask: { preset: 'yen' } }) } catch (error) { rejected = error instanceof TypeError }
    return { date, rejected }
  })
  expect(result).toEqual({ date: '2024/02/29', rejected: true })
})

test('interactive demo displays incoming text, display value, raw value and caret', async ({ page }) => {
  await page.locator('#preset').selectOption('tollFree')
  await page.locator('#sample').click()
  await expect(page.locator('#entry')).toHaveValue('0800-123-4567')
  await expect(page.locator('#incoming')).toHaveText('"０８００１２３４５６７"')
  await expect(page.locator('#display')).toHaveText('"0800-123-4567"')
  await expect(page.locator('#raw')).toHaveText('"08001234567"')
  await expect(page.locator('#selection')).toHaveText(/^13–13 /)
  await expect(page.locator('#ime')).toHaveText('待機中')
  await expect(page.locator('#complete')).toHaveText('形式上は完成')
  await expect(page.locator('#log')).toContainText('input')
  await page.setViewportSize({ width: 360, height: 760 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})
