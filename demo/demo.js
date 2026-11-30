import { attachInputMask } from './lib/index.js'

const byId = (id) => document.getElementById(id)
const entry = byId('entry')
const preset = byId('preset')
const width = byId('preserve-width')
const invalid = byId('drop-invalid')
const overflow = byId('truncate')
const samples = {
  postalCode: ['１２３４５６７', '123-4567'],
  phoneNumber: ['０４２２２４３４５６', '0422-24-3456'],
  mobilePhone: ['０９０１２３４５６７８', '090-1234-5678'],
  landlinePhone: ['０４９９２２２３４５', '04992-2-2345'],
  ipPhone: ['０５０１２３４５６７８', '050-1234-5678'],
  tollFree: ['０８００１２３４５６７', '0800-123-4567'],
  date: ['２０２４０２２９', '2024/02/29'],
  birthDate: ['１９９００１２３', '1990/01/23'],
  corporateNumber: ['０００１２３４５６７８９０', '0001234567890'],
  invoiceNumber: ['ｔ０００１２３４５６７８９０', 'T0001234567890'],
  bankAccount: ['０００１２３４', '0001234'],
  yen: ['－￥１２３４５６７', '-1,234,567'],
  custom: ['AB１２３４', 'AB·1234'],
}

let controller
let latest
let incoming = ''

function write(id, value) {
  byId(id).textContent = value
}

function render() {
  const composing = controller?.isComposing ?? false
  write('incoming', JSON.stringify(incoming))
  write('display', JSON.stringify(entry.value))
  write('raw', composing ? '変換中' : JSON.stringify(latest?.rawValue ?? ''))
  write('selection', `${entry.selectionStart}–${entry.selectionEnd} (${entry.selectionDirection})`)
  write('ime', composing ? '変換中' : '待機中')
  write('complete', composing ? '変換中' : latest?.complete ? '形式上は完成' : '未完了')
  write('rejected', composing || !latest?.rejected.length ? '—' : latest.rejected.map(({ value, index, reason }) =>
    `${JSON.stringify(value)} @${index} ${reason === 'overflow' ? '超過' : '不正'}`).join(' / '))
}

function install() {
  controller?.detach()
  const options = {
    fullWidthDigits: width.checked ? 'preserve' : 'convert',
    invalid: invalid.checked ? 'drop' : 'preserve',
    overflow: overflow.checked ? 'truncate' : 'preserve',
  }
  const mask = preset.value === 'custom'
    ? { groups: [2, 4], separator: '·', allowed: /[A-Z0-9０-９]/u, ...options }
    : { preset: preset.value, ...options }
  controller = attachInputMask(entry, { mask, onChange(result) { latest = result; render() } })
  write('hint', `表示例 ${samples[preset.value][1]}。途中への挿入、削除、貼り付けも試せます。`)
  latest = controller.sync()
  render()
}

function log(event) {
  if (event.type === 'input' || event.type === 'compositionend') incoming = entry.value
  const detail = [event.type]
  if (event.inputType) detail.push(event.inputType)
  if (typeof event.isComposing === 'boolean') detail.push(`isComposing=${event.isComposing}`)
  const item = document.createElement('li')
  item.textContent = detail.join('  /  ')
  const events = byId('log')
  events.prepend(item)
  if (events.children.length > 16) events.lastElementChild.remove()
  byId('empty-log').hidden = true
  if (event.type === 'compositionend') {
    // Refresh after the queued formatting even if the commit does not notify onChange.
    requestAnimationFrame(() => setTimeout(render, 0))
  } else {
    requestAnimationFrame(render)
  }
}

function enter(value) {
  entry.focus()
  entry.value = value
  entry.setSelectionRange(value.length, value.length)
  entry.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }))
}

for (const type of ['beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend']) {
  entry.addEventListener(type, log)
}
document.addEventListener('selectionchange', () => {
  if (document.activeElement === entry) render()
})
entry.addEventListener('select', render)
entry.addEventListener('click', render)
entry.addEventListener('keyup', render)
preset.addEventListener('change', () => { entry.value = ''; incoming = ''; install() })
for (const toggle of [width, invalid, overflow]) toggle.addEventListener('change', install)
byId('sample').addEventListener('click', () => enter(samples[preset.value][0]))
byId('reset').addEventListener('click', () => enter(''))
byId('clear-events').addEventListener('click', () => { byId('log').replaceChildren(); byId('empty-log').hidden = false })

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const value = byId(button.dataset.copy).textContent
    const status = button.closest('section').querySelector('.copy-status')
    try {
      await navigator.clipboard.writeText(value)
      status.textContent = 'コピーしました。'
    } catch {
      status.textContent = 'コピーできませんでした。コードを選択してコピーしてください。'
    }
  })
}

install()
