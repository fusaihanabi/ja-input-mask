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

async function attachForm(page, defaultValue = '１２３４５６７', external = false) {
  const field = await attach(page)
  await field.evaluate((input, { defaultValue, external }) => {
    const form = document.createElement('form')
    form.id = 'test-form'
    const button = document.createElement('button')
    button.type = 'reset'
    button.textContent = 'Reset test form'
    form.append(button)
    input.before(form)
    if (external) input.setAttribute('form', form.id)
    else form.prepend(input)
    input.defaultValue = defaultValue
    input.value = defaultValue
    window.controller.sync()
  }, { defaultValue, external })
  return field
}

async function historyInput(field, inputType, nativeValue) {
  return field.evaluate((input, { inputType, nativeValue }) => {
    input.dispatchEvent(new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }))
    if (nativeValue !== undefined) input.value = nativeValue
    const event = new InputEvent('input', { inputType, bubbles: true })
    const previousCount = window.results.length
    input.dispatchEvent(event)
    return { value: input.value, selection: [input.selectionStart, input.selectionEnd, input.selectionDirection],
      notifications: window.results.length - previousCount, sameEvent: window.notifications.at(-1)?.event === event,
      result: window.results.at(-1) }
  }, { inputType, nativeValue })
}

for (const { continued, redoShortcut, suffix } of [
  { continued: false, redoShortcut: 'ControlOrMeta+Shift+z', suffix: '' },
  { continued: true, redoShortcut: 'ControlOrMeta+Shift+z', suffix: ' followed by ordinary typing' },
  { continued: false, redoShortcut: 'Control+y', suffix: ' with Windows Ctrl+Y' },
]) {
  test(`keyboard Undo and Redo restore a masked edit${suffix}`, async ({ page }) => {
    const field = await attach(page)
    await field.evaluate((input, windowsShortcut) => {
      // The browser job in CI runs on Linux. Exercise Windows shortcut recognition there as well.
      if (windowsShortcut && !navigator.platform.startsWith('Win')) {
        Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true })
      }
      input.addEventListener('input', (event) => {
        if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') window.historyEvent = event
      })
      input.addEventListener('keydown', (event) => {
        if (['z', 'y'].includes(event.key.toLowerCase())) window.historyKey = event
      })
      input.value = '123'
      input.setSelectionRange(3, 3)
      window.controller.sync()
    }, redoShortcut === 'Control+y')
    const step = async (type, value) => {
      const count = await page.evaluate(() => {
        window.historyEvent = undefined
        return window.notifications.length
      })
      await field.press(type === 'historyUndo' ? 'ControlOrMeta+z' : redoShortcut)
      await expect(field).toHaveValue(value)
      const notice = await field.evaluate(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
        const { event, value } = window.notifications.at(-1)
        return { count: window.notifications.length, value, nativeType: window.historyEvent?.inputType,
          eventType: event.type, originalEvent: event === (window.historyEvent ?? window.historyKey) }
      })
      expect(notice).toEqual({ count: count + 1, value, nativeType: notice.nativeType,
        eventType: notice.nativeType ? 'input' : 'keydown', originalEvent: true })
      if (notice.nativeType) expect(notice.nativeType).toBe(type)
    }
    await field.press('4')
    await expect(field).toHaveValue('123-4')
    if (continued) {
      await field.press('5')
      await expect(field).toHaveValue('123-45')
      await step('historyUndo', '123-4')
    }
    await step('historyUndo', '123')
    await expect(field).toHaveJSProperty('selectionStart', 3)
    await step('historyRedo', '123-4')
    await expect(field).toHaveJSProperty('selectionStart', 5)
    if (continued) await step('historyRedo', '123-45')
  })
}

test('Windows Ctrl+Y fallback honors cancellation, IME protection, and a new edit after Undo', async ({ page }) => {
  const field = await attach(page)
  await field.fill('123')
  await field.press('4')
  expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123' })
  const shortcut = (guard) => field.evaluate(async (input, guard) => {
    Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true })
    const key = new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true })
    const count = window.notifications.length
    if (guard === 'keydown' || guard === 'beforeinput') {
      document.addEventListener(guard, (event) => event.preventDefault(), { once: true })
    } else if (guard === 'composition') {
      input.dispatchEvent(new CompositionEvent('compositionstart'))
    }
    input.dispatchEvent(key)
    if (guard === 'beforeinput') {
      input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyRedo', bubbles: true, cancelable: true }))
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (guard === 'composition') {
      input.dispatchEvent(new CompositionEvent('compositionend'))
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { value: input.value, notifications: window.notifications.length - count,
      sameEvent: window.notifications.at(-1).event === key }
  }, guard)
  for (const guard of ['keydown', 'beforeinput', 'composition']) {
    expect(await shortcut(guard)).toEqual({ value: '123', notifications: 0, sameEvent: false })
  }
  expect(await shortcut(null)).toEqual({ value: '123-4', notifications: 1, sameEvent: true })
  expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123' })
  await field.press('5')
  expect(await shortcut(null)).toEqual({ value: '123-5', notifications: 0, sameEvent: false })
})

test('Ctrl+Y fallback requires Windows and the Ctrl modifier alone', async ({ page }) => {
  const field = await attach(page)
  await field.fill('123')
  await field.press('4')
  expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123' })
  const result = await field.evaluate(async (input) => {
    const count = window.notifications.length
    for (const [platform, modifiers] of [
      ['MacIntel', { ctrlKey: true }], ['Linux x86_64', { ctrlKey: true }],
      ['Win32', { metaKey: true }], ['Win32', { ctrlKey: true, shiftKey: true }],
      ['Win32', { ctrlKey: true, altKey: true }], ['Win32', { ctrlKey: true, metaKey: true }],
    ]) {
      Object.defineProperty(navigator, 'platform', { value: platform, configurable: true })
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ...modifiers }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { value: input.value, notifications: window.notifications.length - count }
  })
  expect(result).toEqual({ value: '123', notifications: 0 })
})

test('keyboard fallback restores backward selections and uses the original Meta shortcut', async ({ page }) => {
  const field = await attach(page)
  await field.fill('1234567')
  await cursor(field, 2, 6, 'backward')
  await page.keyboard.insertText('９')
  const shortcut = (shiftKey) => field.evaluate(async (input, shiftKey) => {
    const key = new KeyboardEvent('keydown', { key: shiftKey ? 'Z' : 'z', metaKey: true, shiftKey, bubbles: true, cancelable: true })
    const count = window.notifications.length
    input.dispatchEvent(key)
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { value: input.value, selection: [input.selectionStart, input.selectionEnd, input.selectionDirection],
      notifications: window.notifications.length - count, sameEvent: window.notifications.at(-1).event === key,
      result: window.results.at(-1) }
  }, shiftKey)

  expect(await shortcut(false)).toMatchObject({ value: '123-4567', selection: [2, 6, 'backward'], notifications: 1,
    sameEvent: true, result: { rawValue: '1234567', complete: true, changed: true } })
  expect(await shortcut(true)).toMatchObject({ value: '129-67', notifications: 1, sameEvent: true,
    result: { rawValue: '12967', complete: false, changed: true } })

  await shortcut(false)
  await page.keyboard.insertText('８')
  expect(await shortcut(true)).toMatchObject({ value: '128-67', notifications: 0 })
})

for (const canceledEvent of ['keydown', 'beforeinput']) {
  test(`a canceled ${canceledEvent} prevents keyboard history fallback`, async ({ page }) => {
    const field = await attach(page)
    await field.fill('123')
    await field.press('4')
    const result = await field.evaluate(async (input, canceledEvent) => {
      const count = window.notifications.length
      const key = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })
      const history = new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true })
      document.addEventListener(canceledEvent, (event) => event.preventDefault(), { once: true })
      input.dispatchEvent(key)
      if (canceledEvent === 'beforeinput') input.dispatchEvent(history)
      await new Promise((resolve) => setTimeout(resolve, 0))
      return { value: input.value, count: window.notifications.length - count,
        canceled: (canceledEvent === 'keydown' ? key : history).defaultPrevented }
    }, canceledEvent)
    expect(result).toEqual({ value: '123-4', count: 0, canceled: true })
    expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123', notifications: 1 })
  })
}

for (const boundary of ['blur', 'edit', 'reset', 'detach', 'compositionstart', 'compositionend', 'isComposing']) {
  test(`keyboard history fallback respects ${boundary}`, async ({ page }) => {
    const field = await attachForm(page, '123')
    await field.focus()
    await cursor(field, 3)
    await field.press('4')
    const result = await field.evaluate(async (input, boundary) => {
      const key = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true,
        isComposing: boundary === 'isComposing' })
      if (boundary === 'compositionend') {
        input.dispatchEvent(new CompositionEvent('compositionstart'))
        input.dispatchEvent(new CompositionEvent('compositionend'))
      }
      input.dispatchEvent(key)
      if (boundary === 'blur') {
        const { selectionStart, selectionEnd, selectionDirection } = input
        input.blur()
        input.focus()
        input.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
      } else if (boundary === 'edit') {
        for (const [inputType, value] of [['insertText', '123-45'], ['deleteContentBackward', '123-4']]) {
          input.dispatchEvent(new InputEvent('beforeinput', { inputType }))
          input.value = value
          input.dispatchEvent(new InputEvent('input', { inputType }))
        }
      } else if (boundary === 'reset') {
        input.defaultValue = input.value
        input.form.reset()
      } else if (boundary === 'detach') {
        window.controller.detach()
      } else if (boundary === 'compositionstart') {
        input.dispatchEvent(new CompositionEvent('compositionstart'))
      }
      await new Promise((resolve) => setTimeout(resolve, 0))
      return { value: input.value, fallback: window.notifications.some(({ event }) => event === key) }
    }, boundary)
    expect(result).toEqual({ value: '123-4', fallback: false })
  })
}

test('Undo restores a replaced selection and Redo reports the applied result once', async ({ page }) => {
  const field = await attach(page)
  await field.fill('1234567')
  await cursor(field, 2, 6, 'backward')
  await page.keyboard.insertText('９')
  await expect(field).toHaveValue('129-67')
  const undone = await historyInput(field, 'historyUndo')
  expect(undone).toMatchObject({ value: '123-4567', selection: [2, 6, 'backward'], notifications: 1, sameEvent: true,
    result: { value: '123-4567', rawValue: '1234567', complete: true, changed: true, rejected: [] } })
  const redone = await historyInput(field, 'historyRedo')
  expect(redone).toMatchObject({ value: '129-67', notifications: 1, sameEvent: true,
    result: { value: '129-67', rawValue: '12967', complete: false, changed: true, rejected: [] } })
  expect(redone.selection.slice(0, 2)).toEqual([3, 3])
})

test('one Undo and Redo move across the entire IME composition', async ({ page }) => {
  const field = await attach(page)
  await field.fill('123')
  await field.evaluate((input) => {
    input.dispatchEvent(new CompositionEvent('compositionstart'))
    for (const value of ['123４', '123４５']) {
      input.value = value
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', isComposing: true }))
    }
    input.dispatchEvent(new CompositionEvent('compositionend'))
  })
  await expect(field).toHaveValue('123-45')
  expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123', notifications: 1, sameEvent: true })
  expect(await historyInput(field, 'historyRedo')).toMatchObject({ value: '123-45', notifications: 1, sameEvent: true })
})

test('native changes take priority and new edits discard the previous Redo branch', async ({ page }) => {
  const field = await attach(page)
  await field.fill('123')
  await field.press('4')
  await field.press('5')
  expect(await historyInput(field, 'historyUndo', '123-4')).toMatchObject({ value: '123-4', notifications: 1, sameEvent: true })
  expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123', notifications: 1, sameEvent: true })
  await field.press('6')
  expect(await historyInput(field, 'historyRedo')).toMatchObject({ value: '123-6', notifications: 0 })
  expect(await historyInput(field, 'historyUndo', '8765432')).toMatchObject({ value: '876-5432', notifications: 1 })
  expect(await historyInput(field, 'historyRedo')).toMatchObject({ value: '876-5432', notifications: 0 })
})

test('a rejected edit cannot accidentally undo an earlier edit', async ({ page }) => {
  const field = await attach(page, { preset: 'postalCode', invalid: 'drop' })
  await field.fill('123')
  await field.press('4')
  await field.press('x')
  await expect(field).toHaveValue('123-4')
  expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123-4', notifications: 0 })
})

for (const boundary of ['reset', 'canceled reset', 'sync', 'detach']) {
  test(`Undo respects the history boundary for ${boundary}`, async ({ page }) => {
    const field = await attachForm(page, '123')
    await field.focus()
    await cursor(field, 3)
    await field.press('4')
    await expect(field).toHaveValue('123-4')
    await field.evaluate(async (input, boundary) => {
      if (boundary === 'reset' || boundary === 'canceled reset') {
        input.defaultValue = input.value
        if (boundary === 'canceled reset') input.form.addEventListener('reset', (event) => event.preventDefault(), { once: true })
        input.form.reset()
        await new Promise((resolve) => setTimeout(resolve, 0))
      } else if (boundary === 'sync') {
        input.value = '987'
        window.controller.sync()
        input.value = '123-4'
        window.controller.sync()
      } else {
        const { attachInputMask } = await import('/lib/dom.js')
        window.controller.detach()
        window.controller = attachInputMask(input, { mask: { preset: 'postalCode' } })
        window.controller.sync()
      }
    }, boundary)
    if (boundary === 'canceled reset') {
      expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123', notifications: 1, sameEvent: true })
    } else {
      expect(await historyInput(field, 'historyUndo')).toMatchObject({ value: '123-4', notifications: 0 })
    }
  })
}

for (const method of ['button', 'form.reset()']) {
  test(`formats the default value after a reset via ${method}`, async ({ page }) => {
    const field = await attachForm(page)
    await field.fill('9876543')
    await field.evaluate((input) => {
      input.form.addEventListener('reset', (event) => {
        window.resetEvent = event
        window.duringReset = { value: input.value, count: window.results.length }
      }, { once: true })
    })
    if (method === 'button') await page.getByRole('button', { name: 'Reset test form' }).click()
    else {
      const immediate = await field.evaluate((input) => {
        input.form.reset()
        return { value: input.value, count: window.results.length }
      })
      expect(immediate).toEqual({ value: '１２３４５６７', count: 2 })
    }
    await expect(field).toHaveValue('123-4567')
    const result = await field.evaluate((input) => {
      const notice = window.notifications.at(-1)
      return { during: window.duringReset, count: window.results.length, result: window.results.at(-1),
        notifiedValue: notice.value, sameEvent: notice.event === window.resetEvent, defaultValue: input.defaultValue }
    })
    expect(result.during).toEqual({ value: '987-6543', count: 2 })
    expect(result).toMatchObject({ count: 3, result: { value: '123-4567', rawValue: '1234567', complete: true },
      notifiedValue: '123-4567', sameEvent: true, defaultValue: '１２３４５６７' })
  })
}

test('a reset with no changes skips notification, but reformatting the default value notifies', async ({ page }) => {
  const field = await attachForm(page, '123-4567')
  const counts = await field.evaluate(async (input) => {
    input.setSelectionRange(input.value.length, input.value.length)
    window.controller.sync()
    const initialCount = window.results.length
    input.form.reset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const unchanged = window.results.length - initialCount
    input.defaultValue = '１２３４５６７'
    input.form.reset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { unchanged, reformatted: window.results.length - initialCount, eventType: window.notifications.at(-1).event?.type }
  })
  expect(counts).toEqual({ unchanged: 0, reformatted: 1, eventType: 'reset' })
  await expect(field).toHaveValue('123-4567')
})

test('a later reset listener can prevent formatting and notification', async ({ page }) => {
  const field = await attachForm(page)
  await field.fill('9876543')
  await cursor(field, 1, 4, 'backward')
  const result = await field.evaluate(async (input) => {
    input.form.addEventListener('reset', (event) => event.preventDefault(), { once: true })
    input.form.reset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { selection: [input.selectionStart, input.selectionEnd, input.selectionDirection], count: window.results.length }
  })
  expect(result).toEqual({ selection: [1, 4, 'backward'], count: 2 })
  await expect(field).toHaveValue('987-6543')
})

test('an external field responds only to its owning form', async ({ page }) => {
  const field = await attachForm(page, '１２３４５６７', true)
  await field.fill('9876543')
  const unrelated = await field.evaluate(async (input) => {
    const other = document.createElement('form')
    document.body.append(other)
    other.reset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { value: input.value, count: window.results.length }
  })
  expect(unrelated).toEqual({ value: '987-6543', count: 2 })
  await field.evaluate((input) => input.form.reset())
  await expect(field).toHaveValue('123-4567')
  expect(await page.evaluate(() => window.notifications.at(-1).event?.type)).toBe('reset')
})

test('detaching after reset cancels pending formatting and stops observing the form', async ({ page }) => {
  const field = await attachForm(page)
  await field.fill('9876543')
  const result = await field.evaluate(async (input) => {
    input.form.reset()
    window.controller.detach()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const afterDetach = input.value
    input.defaultValue = '７６５４３２１'
    input.form.reset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    return { afterDetach, afterAnotherReset: input.value, count: window.results.length }
  })
  expect(result).toEqual({ afterDetach: '１２３４５６７', afterAnotherReset: '７６５４３２１', count: 2 })
})

for (const order of ['commit first', 'reset first', 'canceled reset']) {
  test(`form reset and IME commit produce one finalized result with ${order}`, async ({ page }) => {
    const field = await attachForm(page)
    await field.fill('9876543')
    const result = await field.evaluate(async (input, order) => {
      const form = input.form
      const commit = new CompositionEvent('compositionend')
      let reset
      form.addEventListener('reset', (event) => {
        reset = event
        if (order === 'canceled reset') event.preventDefault()
      }, { once: true })
      input.dispatchEvent(new CompositionEvent('compositionstart'))
      input.value = '７６５４３２１'
      if (order === 'reset first') {
        form.reset()
        input.dispatchEvent(commit)
      } else {
        input.dispatchEvent(commit)
        form.reset()
      }
      await new Promise((resolve) => setTimeout(resolve, 0))
      const notice = window.notifications.at(-1)
      return { value: input.value, count: window.results.length, eventType: notice.event?.type,
        sameEvent: notice.event === (order === 'canceled reset' ? commit : reset), isComposing: notice.isComposing }
    }, order)
    const canceled = order === 'canceled reset'
    expect(result).toEqual({ value: canceled ? '765-4321' : '123-4567', count: 3,
      eventType: canceled ? 'compositionend' : 'reset', sameEvent: true, isComposing: false })
  })
}

for (const endEvent of ['compositionend', 'input']) {
  test(`an accepted reset waits for composition to end via ${endEvent}`, async ({ page }) => {
    const field = await attachForm(page)
    await field.fill('9876543')
    const result = await field.evaluate(async (input, endEvent) => {
      if (endEvent === 'compositionend') input.dispatchEvent(new CompositionEvent('compositionstart'))
      input.value = '９８７'
      input.dispatchEvent(new InputEvent('input', { isComposing: true }))
      input.form.reset()
      await new Promise((resolve) => setTimeout(resolve, 0))
      const waiting = { value: input.value, count: window.results.length, isComposing: window.controller.isComposing }
      input.dispatchEvent(endEvent === 'compositionend' ? new CompositionEvent('compositionend') : new InputEvent('input'))
      await new Promise((resolve) => setTimeout(resolve, 0))
      return { waiting, value: input.value, count: window.results.length, eventType: window.notifications.at(-1).event?.type }
    }, endEvent)
    expect(result).toEqual({ waiting: { value: '１２３４５６７', count: 2, isComposing: true },
      value: '123-4567', count: 3, eventType: 'reset' })
  })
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
