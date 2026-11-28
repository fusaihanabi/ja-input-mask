import { useEffect, useRef, useState } from 'react'
import { attachInputMask } from 'ja-input-mask/dom'

export function PostalField() {
  const input = useRef<HTMLInputElement>(null)
  const [raw, setRaw] = useState('')

  useEffect(() => {
    if (!input.current) return
    const controller = attachInputMask(input.current, {
      mask: { preset: 'postalCode' },
      onChange: ({ rawValue }) => setRaw(rawValue),
    })
    controller.sync()
    return () => controller.detach()
  }, [])

  return (
    <div>
      <label>郵便番号 <input ref={input} name="postal" type="text" inputMode="numeric" autoComplete="postal-code" /></label>
      <output>{raw}</output>
    </div>
  )
}
