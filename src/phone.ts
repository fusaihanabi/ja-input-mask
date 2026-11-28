import { landlineAreaLength } from './landline.js'
import type { PresetName } from './types.js'

export type PhonePreset = Extract<PresetName, 'phoneNumber' | 'mobilePhone' | 'landlinePhone' | 'ipPhone' | 'tollFree'>

export interface PhoneLayout {
  readonly firstBreak: number
  readonly secondBreak: number
  readonly length: number
}

const mobile = { firstBreak: 3, secondBreak: 7, length: 11 }
const ip = { firstBreak: 3, secondBreak: 7, length: 11 }
const tollFree0120 = { firstBreak: 4, secondBreak: 7, length: 10 }
const tollFree0800 = { firstBreak: 4, secondBreak: 7, length: 11 }

export function phoneLayout(digits: string, preset: PhonePreset): PhoneLayout | undefined {
  const any = preset === 'phoneNumber'
  if (digits.startsWith('0120')) return any || preset === 'tollFree' ? tollFree0120 : undefined
  if (digits.startsWith('0800')) return any || preset === 'tollFree' ? tollFree0800 : undefined
  if (digits.startsWith('050')) return any || preset === 'ipPhone' ? ip : undefined
  if (/^0[6789]0/.test(digits)) return any || preset === 'mobilePhone' ? mobile : undefined
  if (any || preset === 'landlinePhone') {
    const firstBreak = landlineAreaLength(digits)
    if (firstBreak !== undefined) return { firstBreak, secondBreak: 6, length: 10 }
  }
}
