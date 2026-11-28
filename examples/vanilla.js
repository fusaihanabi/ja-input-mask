import { attachInputMask } from 'ja-input-mask/dom'

const input = document.querySelector('#postal')
const output = document.querySelector('#raw')

export const controller = attachInputMask(input, {
  mask: { preset: 'postalCode' },
  onChange({ rawValue }) { output.textContent = rawValue },
})
controller.sync()
// Call controller.detach() if you remove or reuse this field.
