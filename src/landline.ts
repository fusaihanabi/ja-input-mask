import { ambiguousAreaRanges, areaCodes, overlappingAreaCodes } from './landline-data.js'

export function landlineAreaLength(digits: string): number | undefined {
  if (digits.length < 3 || !digits.startsWith('0')) return undefined
  if (overlappingAreaCodes.some((code) => digits.startsWith(code))) return overlappingAreaLength(digits)
  let candidate: number | undefined
  for (const code of areaCodes) {
    if (!digits.startsWith(code) && !code.startsWith(digits)) continue
    if (candidate !== undefined && candidate !== code.length) return overlappingAreaLength(digits)
    candidate = code.length
  }
  return candidate
}

function overlappingAreaLength(digits: string): number | undefined {
  const prefix = digits.slice(0, 6)
  const lower = Number(prefix.padEnd(6, '0'))
  const upper = Number(prefix.padEnd(6, '9'))
  let left = 0
  let right = ambiguousAreaRanges.length
  while (left < right) {
    const middle = Math.floor((left + right) / 2)
    if (ambiguousAreaRanges[middle]![1] < lower) left = middle + 1
    else right = middle
  }

  let candidate: number | undefined
  for (let index = left; index < ambiguousAreaRanges.length; index++) {
    const [start, , length] = ambiguousAreaRanges[index]!
    if (start > upper) break
    if (length === 0 || candidate !== undefined && candidate !== length) return undefined
    candidate = length
  }
  return candidate
}
