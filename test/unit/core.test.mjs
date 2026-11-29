import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyInputMask, createInputMask, maskBankAccount, maskBirthDate, maskCorporateNumber, maskDate,
  maskInvoiceNumber, maskIpPhone, maskLandlinePhone, maskMobilePhone, maskPhoneNumber, maskPostalCode,
  maskTollFree, maskYen,
} from 'ja-input-mask/core'

test('postal and date prefixes gain separators as the next group starts', () => {
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => maskPostalCode('1234567'.slice(0, i))),
    ['', '1', '12', '123', '123-4', '123-45', '123-456', '123-4567'])
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => maskDate('20240229'.slice(0, i))),
    ['', '2', '20', '202', '2024', '2024/0', '2024/02', '2024/02/2', '2024/02/29'])
  assert.equal(maskPostalCode('１２３－４５６７'), '123-4567')
  assert.equal(maskDate('２０２４．０２．２９'), '2024/02/29')
  assert.equal(maskBirthDate('20240229', { separator: '-' }), '2024-02-29')
})

test('phone layouts vary with the prefix and include two to five digit area codes', () => {
  const cases = [
    ['0312345678', '03-1234-5678'], ['0612345678', '06-1234-5678'],
    ['0452345678', '045-234-5678'], ['0422243456', '0422-24-3456'],
    ['0425312345', '042-531-2345'], ['0429312345', '04-2931-2345'],
    ['0499222345', '04992-2-2345'], ['0111234567', '011-123-4567'],
    ['06012345678', '060-1234-5678'], ['07012345678', '070-1234-5678'],
    ['08012345678', '080-1234-5678'], ['09012345678', '090-1234-5678'],
    ['05012345678', '050-1234-5678'], ['0120123456', '0120-123-456'],
    ['08001234567', '0800-123-4567'],
  ]
  for (const [raw, expected] of cases) {
    assert.equal(maskPhoneNumber(raw), expected, raw)
    assert.equal(applyInputMask({ value: expected }, 'phoneNumber').complete, true, raw)
  }
  assert.equal(maskPhoneNumber('０８００１２３４５６７'), '0800-123-4567')
})

test('ambiguous and unknown phone drafts retain their digits and supplied separators', () => {
  for (const draft of ['', '0', '01', '04', '042', '0499', '080', '0800', '012', '0120', '0412345678']) {
    assert.equal(maskPhoneNumber(draft), draft)
    assert.equal(applyInputMask({ value: draft }, 'phoneNumber').complete, false)
  }
  assert.equal(maskPhoneNumber('042-2'), '042-2')
  assert.equal(maskPhoneNumber('+81-90-1234-5678'), '+81-90-1234-5678')
  assert.equal(maskPhoneNumber('08001'), '0800-1')
  assert.equal(maskPhoneNumber('0801'), '080-1')
  assert.equal(maskPhoneNumber('031'), '03-1')
})

test('phone field presets apply their own layout only', () => {
  assert.equal(maskMobilePhone('09012345678'), '090-1234-5678')
  assert.equal(maskMobilePhone('08001234567'), '08001234567')
  assert.equal(maskLandlinePhone('0499222345'), '04992-2-2345')
  assert.equal(maskLandlinePhone('05012345678'), '05012345678')
  assert.equal(maskIpPhone('05012345678'), '050-1234-5678')
  assert.equal(maskTollFree('08001234567'), '0800-123-4567')
})

test('phone prefix replacement restores the selection if clipping would undo the new layout', () => {
  const value = '030-1234-5678'
  const state = { value, selectionStart: 2, inputType: 'insertText',
    previous: { value: '090-1234-5678', selectionStart: 1, selectionEnd: 2, selectionDirection: 'backward' } }
  const options = { overflow: 'truncate' }
  assert.deepEqual(applyInputMask(state, 'phoneNumber', options), {
    value: '090-1234-5678', rawValue: '09012345678', selectionStart: 1, selectionEnd: 2,
    selectionDirection: 'backward', complete: true, changed: true,
    rejected: [{ index: 1, value: '3', reason: 'overflow' }],
  })

  const accepted = applyInputMask({ ...state, value: '03-1234-5678',
    previous: { ...state.previous, selectionEnd: 3 } }, 'phoneNumber', options)
  assert.equal(accepted.value, '03-1234-5678')
  assert.equal(accepted.complete, true)
  assert.deepEqual(accepted.rejected, [])
  assert.equal(applyInputMask(state, 'phoneNumber').value, value)
  assert.equal(applyInputMask(state, 'phoneNumber', { ...options, maxDigits: 10 }).value, '00-1234-5678')
  assert.equal(applyInputMask({ value }, 'phoneNumber', options).value, '03-0123-4567')

  const unformatted = applyInputMask({ ...state, value: '03012345678',
    previous: { ...state.previous, value: '09012345678' } }, 'phoneNumber', options)
  assert.equal(unformatted.value, '09012345678')
  assert.equal(unformatted.complete, false)
  assert.deepEqual(unformatted.rejected, [{ index: 1, value: '3', reason: 'overflow' }])
})

test('toll-free prefix replacement reports all digits discarded when restoring the field', () => {
  const result = applyInputMask({ value: '０１２０-123-4567', selectionStart: 4, inputType: 'insertFromPaste',
    previous: { value: '0800-123-4567', selectionStart: 0, selectionEnd: 4 } }, 'tollFree', { overflow: 'truncate' })
  assert.equal(result.value, '0800-123-4567')
  assert.deepEqual(result.rejected, ['０', '１', '２', '０'].map((value, index) => ({ index, value, reason: 'overflow' })))
})

test('phone insertion and paste restore the number if a shorter limit would drop existing digits', () => {
  const cases = [
    { preset: 'phoneNumber', previousValue: '090-1234-5678', inputType: 'insertText', text: '3',
      rejected: [{ index: 1, value: '3', reason: 'overflow' }] },
    { preset: 'phoneNumber', previousValue: '090-1234-5678', inputType: 'insertFromPaste', text: '３🙂１',
      rejected: [{ index: 1, value: '３', reason: 'overflow' }, { index: 2, value: '🙂', reason: 'invalid' },
        { index: 4, value: '１', reason: 'overflow' }] },
    { preset: 'tollFree', previousValue: '0800-123-4567', inputType: 'insertFromPaste', text: '120',
      rejected: [{ index: 1, value: '1', reason: 'overflow' }, { index: 2, value: '2', reason: 'overflow' },
        { index: 3, value: '0', reason: 'overflow' }] },
  ]
  for (const { preset, previousValue, inputType, text, rejected } of cases) {
    const previous = { value: previousValue, selectionStart: 1 }
    const value = previousValue[0] + text + previousValue.slice(1)
    const result = applyInputMask({ value, selectionStart: 1 + text.length, inputType, previous },
      preset, { overflow: 'truncate' })
    assert.deepEqual(result, {
      value: previousValue, rawValue: previousValue.replaceAll('-', ''), selectionStart: 1, selectionEnd: 1,
      selectionDirection: 'none', complete: true, changed: true, rejected,
    })
  }
})

test('phone edits preserve existing digits even when the clipped result fits the shorter layout', () => {
  const previous = { value: '0903123456789', selectionStart: 1, selectionEnd: 3 }
  const draft = { value: '033123456789', selectionStart: 2, inputType: 'insertText', previous }
  const restored = applyInputMask(draft, 'phoneNumber', { overflow: 'truncate' })
  assert.equal(restored.value, previous.value)
  assert.deepEqual([restored.selectionStart, restored.selectionEnd], [1, 3])
  assert.deepEqual(restored.rejected, [{ index: 1, value: '3', reason: 'overflow' }])

  const clipped = applyInputMask(draft, 'phoneNumber', { overflow: 'truncate', maxDigits: 10 })
  assert.equal(clipped.value, '03-1234-5678')
  assert.equal(clipped.complete, true)
})

test('phone edits use normal clipping when the shorter limit can be kept or rollback is unavailable', () => {
  const previous = { value: '090-1234-5678', selectionStart: 1 }
  const options = { overflow: 'truncate' }
  const draft = { value: '0390-1234-5678', selectionStart: 2, inputType: 'insertText' }

  const ordinary = applyInputMask({ value: '090-91234-5678', selectionStart: 5, inputType: 'insertText',
    previous: { ...previous, selectionStart: 4 } }, 'phoneNumber', options)
  assert.equal(ordinary.value, previous.value)
  assert.equal(ordinary.selectionStart, 4)
  assert.deepEqual(ordinary.rejected, [{ index: 4, value: '9', reason: 'overflow' }])

  const replacement = applyInputMask({ value: '0３９1234-5678', selectionStart: 3, inputType: 'insertFromPaste',
    previous: { ...previous, selectionEnd: 4 } }, 'phoneNumber', options)
  assert.equal(replacement.value, '03-1234-5678')
  assert.equal(replacement.complete, true)
  assert.deepEqual(replacement.rejected, [{ index: 2, value: '９', reason: 'overflow' }])

  assert.equal(applyInputMask(draft, 'phoneNumber', options).value, '03-9012-3456')
  assert.equal(applyInputMask({ ...draft, previous: { ...previous, value: '090-1234-5677' } },
    'phoneNumber', options).value, '03-9012-3456')
  assert.equal(applyInputMask({ ...draft, previous }, 'phoneNumber', { ...options, maxDigits: 10 }).value, '090-1234-567')
  assert.equal(applyInputMask({ ...draft, previous }, 'phoneNumber', { overflow: 'preserve' }).value, draft.value)
})

test('identifier presets preserve leading zeros and invoice uses a typed T', () => {
  assert.equal(maskCorporateNumber('０００１２３４５６７８９０'), '0001234567890')
  assert.equal(maskBankAccount('０００１２３４'), '0001234')
  assert.equal(maskInvoiceNumber('ｔ０００１２３４５６７８９０'), 'T0001234567890')
  assert.equal(applyInputMask({ value: '0001234567890' }, 'invoiceNumber').complete, false)
  assert.equal(applyInputMask({ value: 'T0001234567890' }, 'invoiceNumber').complete, true)
  assert.equal(applyInputMask({ value: '1234567' }, 'bankAccount').complete, true)
})

test('yen groups signed integer strings without numeric conversion', () => {
  assert.equal(maskYen('−￥０００１２０００'), '-00,012,000')
  assert.equal(maskYen('12345678901234567890'), '12,345,678,901,234,567,890')
  assert.equal(maskYen('1234.50'), '1234.50')
  assert.equal(maskYen('-1234', { allowNegative: false }), '-1234')
  assert.equal(applyInputMask({ value: '-1234' }, 'yen', { allowNegative: false }).complete, false)
  assert.equal(applyInputMask({ value: '-' }, 'yen').complete, false)
  assert.equal(applyInputMask({ value: '-0000' }, 'yen').rawValue, '-0000')
})

test('complete describes the shape, including for impossible calendar dates', () => {
  assert.equal(applyInputMask({ value: '20249999' }, 'date').complete, true)
  const ambiguous = applyInputMask({ value: '2024/2/29' }, 'date')
  assert.equal(ambiguous.value, '2024/2/29')
  assert.equal(ambiguous.complete, false)
  assert.deepEqual(ambiguous.rejected, [{ index: 6, value: '/', reason: 'invalid' }])
  assert.equal(maskDate('2024/02/29', { separator: '' }), '20240229')
})

test('date masks reject newly inserted duplicate separators on either side of the existing one', () => {
  for (const index of [4, 5]) {
    const state = { value: '2024//02/29', selectionStart: index + 1, inputType: 'insertText',
      previous: { value: '2024/02/29', selectionStart: index } }
    const rejected = [{ index, value: '/', reason: 'invalid' }]
    const preserved = applyInputMask(state, 'date')
    assert.equal(preserved.value, state.value)
    assert.equal(preserved.selectionStart, index + 1)
    assert.equal(preserved.complete, false)
    assert.deepEqual(preserved.rejected, rejected)
    const dropped = applyInputMask(state, 'date', { invalid: 'drop' })
    assert.equal(dropped.value, state.previous.value)
    assert.equal(dropped.selectionStart, index)
    assert.equal(dropped.complete, true)
    assert.deepEqual(dropped.rejected, rejected)
  }
})

test('date masks reject pasted duplicates and relocate both surviving separators after a cut', () => {
  const pasted = applyInputMask({ value: '2024/／02/29', inputType: 'insertFromPaste', previous: { value: '' } }, 'date')
  assert.equal(pasted.value, '2024/／02/29')
  assert.deepEqual(pasted.rejected, [{ index: 5, value: '／', reason: 'invalid' }])

  const cut = applyInputMask({ value: '2024//29', selectionStart: 5, inputType: 'deleteByCut',
    previous: { value: '2024/02/29', selectionStart: 5, selectionEnd: 7 } }, 'date')
  assert.equal(cut.value, '2024/29')
  assert.deepEqual(cut.rejected, [])
})

test('date masks still identify new duplicate separators in a draft with an existing rejection', () => {
  const result = applyInputMask({ value: '2024///02/29', selectionStart: 5, inputType: 'insertText',
    previous: { value: '2024//02/29', selectionStart: 4 } }, 'date')
  assert.equal(result.value, '2024///02/29')
  assert.deepEqual(result.rejected, [
    { index: 4, value: '/', reason: 'invalid' }, { index: 6, value: '/', reason: 'invalid' },
  ])
})

test('a new date separator alias does not consume part of a surviving multi-character separator', () => {
  const result = applyInputMask({ value: '2024---02--29', selectionStart: 5, inputType: 'insertText',
    previous: { value: '2024--02--29', selectionStart: 4 } }, 'date', { separator: '--', invalid: 'drop' })
  assert.equal(result.value, '2024--02--29')
  assert.deepEqual(result.rejected, [{ index: 4, value: '-', reason: 'invalid' }])
})

test('invalid and overflow input survive by default and can be removed explicitly', () => {
  const state = { value: '１２🙂345678', selectionStart: 4 }
  const preserved = applyInputMask(state, 'postalCode')
  assert.equal(preserved.value, state.value)
  assert.equal(preserved.rawValue, '12345678')
  assert.equal(preserved.changed, false)
  assert.deepEqual(preserved.rejected, [
    { value: '🙂', index: 2, reason: 'invalid' }, { value: '8', index: 9, reason: 'overflow' },
  ])
  const dropped = applyInputMask(state, 'postalCode', { invalid: 'drop', overflow: 'truncate' })
  assert.equal(dropped.value, '123-4567')
  assert.equal(dropped.selectionStart, 2)
  assert.equal(dropped.complete, true)
  assert.equal(maskPostalCode('12345678'), '12345678')
  assert.equal(maskPostalCode('-1234567'), '-1234567')
})

test('mid-field clipping keeps the existing suffix instead of sacrificing its last digit', () => {
  const mask = createInputMask({ preset: 'postalCode', overflow: 'truncate' })
  const result = mask({ value: '1923-4567', selectionStart: 2, inputType: 'insertText',
    previous: { value: '123-4567', selectionStart: 1 } })
  assert.equal(result.value, '123-4567')
  assert.equal(result.selectionStart, 1)
  assert.deepEqual(result.rejected, [{ value: '9', index: 1, reason: 'overflow' }])
})

test('insertion, replacement, and cut track native selection at both ends', () => {
  const cases = [
    [{ value: '129-456', selectionStart: 3, previous: { value: '12-456', selectionStart: 2 }, inputType: 'insertText' }, '129-456', 3],
    [{ value: '12967', selectionStart: 3, previous: { value: '123-4567', selectionStart: 2, selectionEnd: 6 }, inputType: 'insertText' }, '129-67', 3],
    [{ value: '-4567', selectionStart: 0, previous: { value: '123-4567', selectionStart: 0, selectionEnd: 3 }, inputType: 'deleteByCut' }, '456-7', 0],
    [{ value: '９', selectionStart: 1, previous: { value: '123-4567', selectionStart: 0, selectionEnd: 8 }, inputType: 'insertText' }, '9', 1],
    [{ value: '１２３４５６７', selectionStart: 7, previous: { value: '' }, inputType: 'insertFromPaste' }, '123-4567', 8],
    [{ value: '123-456', selectionStart: 7, previous: { value: '123-4567', selectionStart: 8 }, inputType: 'deleteContentBackward' }, '123-456', 7],
  ]
  for (const [state, expected, cursor] of cases) {
    const result = applyInputMask(state, 'postalCode')
    assert.equal(result.value, expected)
    assert.deepEqual([result.selectionStart, result.selectionEnd], [cursor, cursor])
  }
  const backwardRange = applyInputMask({ value: '1234567', selectionStart: 2, selectionEnd: 5,
    selectionDirection: 'backward' }, 'postalCode')
  assert.deepEqual([backwardRange.selectionStart, backwardRange.selectionEnd, backwardRange.selectionDirection], [2, 6, 'backward'])
})

test('Backspace or Delete through an automatically inserted separator removes neighboring data', () => {
  for (const [inputType, selectionStart, expected, caret] of [
    ['deleteContentBackward', 4, '124-567', 2], ['deleteContentForward', 3, '123-567', 3],
  ]) {
    const result = applyInputMask({ value: '1234567', selectionStart: 3, inputType,
      previous: { value: '123-4567', selectionStart } }, 'postalCode')
    assert.equal(result.value, expected)
    assert.equal(result.selectionStart, caret)
  }
  const manuallyPlaced = applyInputMask({ value: '0422', selectionStart: 3, inputType: 'deleteContentForward',
    previous: { value: '042-2', selectionStart: 3 } }, 'phoneNumber')
  assert.equal(manuallyPlaced.value, '0422')
  assert.equal(applyInputMask({ value: '2024/0/29', selectionStart: 6, inputType: 'deleteContentBackward',
    previous: { value: '2024/02/29', selectionStart: 7 } }, 'date').value, '2024/02/9')
})

test('custom masks retain UTF-16 selection offsets and support multi-code-unit separators', () => {
  const mask = createInputMask({ groups: [1, 2], allowed: /[🙂A-Z\d]/gu, separator: '·🧩', fullWidthDigits: 'preserve' })
  const normalized = mask({ value: '🙂AB', selectionStart: 2, selectionEnd: 3, selectionDirection: 'backward' })
  assert.equal(normalized.value, '🙂·🧩AB')
  assert.deepEqual([normalized.selectionStart, normalized.selectionEnd, normalized.selectionDirection], [2, 6, 'backward'])
  const withinSeparator = mask({ value: '🙂·🧩AB', selectionStart: 4 })
  assert.equal(withinSeparator.selectionStart, 5)
  const removedPart = mask({ value: '🙂·AB', selectionStart: 3, inputType: 'deleteContentBackward',
    previous: { value: '🙂·🧩AB', selectionStart: 5 } })
  assert.equal(removedPart.value, 'A·🧩B')
  assert.equal(removedPart.selectionStart, 0)
  assert.equal(applyInputMask({ value: '０９０１２３４５６７８' }, 'phoneNumber', { fullWidthDigits: 'preserve' }).value,
    '０９０-１２３４-５６７８')
  assert.throws(() => createInputMask({ groups: [] }), RangeError)
  assert.throws(() => createInputMask({ preset: 'date', maxDigits: 0 }), RangeError)
  assert.throws(() => createInputMask({ preset: 'postalCode', separator: '1' }), RangeError)
})

test('composition is a passthrough, including when configured to drop characters', () => {
  const result = applyInputMask({ value: 'あ１２', selectionStart: 1, selectionEnd: 3,
    selectionDirection: 'backward', inputType: 'insertCompositionText', isComposing: true }, 'postalCode', { invalid: 'drop' })
  assert.deepEqual(result, { value: 'あ１２', rawValue: 'あ１２', selectionStart: 1, selectionEnd: 3,
    selectionDirection: 'backward', complete: false, changed: false, rejected: [] })
})
