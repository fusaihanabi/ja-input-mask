import { phoneLayout } from './phone.js'
import type { PhonePreset } from './phone.js'
import type {
  InputMask, InputMaskOptions, InputSnapshot, InputState, MaskOptions, MaskResult, PresetName,
  RejectedCharacter, YenOptions,
} from './types.js'

export type * from './types.js'

interface Layout {
  readonly breaks: readonly number[]
  readonly length?: number
}

interface Definition {
  readonly separator: string
  readonly aliases?: readonly string[]
  readonly length?: number
  readonly layout: (data: string) => Layout | undefined
  readonly allowed?: RegExp
  readonly prefix?: 'invoice' | 'yen'
  readonly date?: boolean
  readonly yen?: boolean
}

interface Token {
  readonly source: string
  readonly text: string
  readonly start: number
  readonly end: number
  kind: 'data' | 'prefix' | 'separator' | 'invalid'
  rejection?: 'invalid' | 'overflow'
  dropped?: boolean
}

interface Piece {
  readonly token: Token
  readonly start: number
  readonly text: string
}

const dashAliases = ['-', '－', '−', '‐', '‑']
const digit = /^[0-9０-９]$/u
const asciiDigits = (value: string): string => value.replace(/[０-９]/gu,
  (character) => String.fromCharCode(character.charCodeAt(0) - 0xfee0))

function fixed(length: number, breaks: readonly number[], separator = '', aliases?: readonly string[]): Definition {
  return { length, separator, ...(aliases && { aliases }), layout: () => ({ length, breaks }) }
}

function phone(preset: PhonePreset): Definition {
  return {
    separator: '-', aliases: [...dashAliases, ' ', '　'], length: preset === 'landlinePhone' ? 10 : 11,
    layout(data) {
      const format = phoneLayout(data, preset)
      return format && { breaks: [format.firstBreak, format.secondBreak], length: format.length }
    },
  }
}

const postalCode = /* @__PURE__ */ fixed(7, [3], '-', dashAliases)
const date = { .../* @__PURE__ */ fixed(8, [4, 6], '/', ['/', '／', '.', '．', ...dashAliases]), date: true }
const corporateNumber = /* @__PURE__ */ fixed(13, [])
const invoiceNumber = { ...corporateNumber, prefix: 'invoice' } as const
const bankAccount = /* @__PURE__ */ fixed(7, [])

function yen(allowNegative: boolean): Definition {
  return {
    separator: ',', aliases: [',', '，'], ...(allowNegative && { prefix: 'yen' }), yen: true,
    layout(data) {
      const breaks: number[] = []
      for (let index = data.length % 3 || 3; index < data.length; index += 3) breaks.push(index)
      return { breaks }
    },
  }
}

function definition(options: InputMaskOptions): Definition {
  if ('groups' in options) {
    if (options.groups.length === 0 || options.groups.some((size) => !Number.isSafeInteger(size) || size < 1)) {
      throw new RangeError('groups must contain positive safe integers')
    }
    let length = 0
    const breaks = options.groups.map((size) => length += size).slice(0, -1)
    if (!Number.isSafeInteger(length)) throw new RangeError('the sum of groups must be a safe integer')
    const allowed = options.allowed && new RegExp(`^(?:${options.allowed.source})(?![\\s\\S])`,
      options.allowed.flags.replace(/[gmy]/gu, ''))
    return { ...fixed(length, breaks, '-'), ...(allowed && { allowed }) }
  }

  switch (options.preset) {
    case 'postalCode': return postalCode
    case 'date':
    case 'birthDate': return date
    case 'corporateNumber': return corporateNumber
    case 'invoiceNumber': return invoiceNumber
    case 'bankAccount': return bankAccount
    case 'yen': return yen(options.allowNegative ?? true)
    case 'phoneNumber':
    case 'mobilePhone':
    case 'landlinePhone':
    case 'ipPhone':
    case 'tollFree': return phone(options.preset)
  }
}

function selection(state: InputSnapshot): Required<InputSnapshot> {
  const clamp = (offset: number | undefined, fallback: number) => offset === undefined || Number.isNaN(offset)
    ? fallback : Math.max(0, Math.min(state.value.length, Math.trunc(offset)))
  const start = clamp(state.selectionStart, state.value.length)
  const end = clamp(state.selectionEnd, start)
  return { value: state.value, selectionStart: Math.min(start, end), selectionEnd: end,
    selectionDirection: state.selectionDirection ?? 'none' }
}

function tokenize(value: string, mask: Definition, separators: readonly string[], normalize: (text: string) => string,
  allowed: RegExp, separatorBoundary = 0): Token[] {
  const tokens: Token[] = []
  for (let start = 0; start < value.length;) {
    const character = String.fromCodePoint(value.codePointAt(start)!)
    const prefix = start === 0 && (mask.prefix === 'invoice' && /^[TtＴｔ]$/u.test(character)
      ? 'T' : mask.prefix === 'yen' && /^[-－−]$/u.test(character) ? '-' : undefined)
    const currency = mask.yen && /^[¥￥]$/u.test(character) && (start === 0 ||
      tokens.length === 1 && tokens[0]?.kind === 'prefix')
    const separator = separators.find((candidate) => value.startsWith(candidate, start) &&
      (start >= separatorBoundary || start + candidate.length <= separatorBoundary))
    const source = !prefix && separator ? separator : character
    const text = prefix || normalize(source)
    const kind = prefix ? 'prefix' : separator || currency ? 'separator' : allowed.test(text) ? 'data' : 'invalid'
    const end = start + source.length
    tokens.push({ source, text, kind, start, end })
    start = end
  }
  return tokens
}

function matchingEdges(current: Required<InputSnapshot>, previous: Required<InputSnapshot> | undefined) {
  if (!previous) return { leading: 0, trailing: current.value.length }
  const limit = Math.min(previous.selectionStart, current.selectionStart)
  let leading = 0
  while (leading < limit && previous.value[leading] === current.value[leading]) leading++
  const trailingLimit = Math.min(previous.value.length - previous.selectionEnd, current.value.length - leading)
  let trailing = 0
  while (trailing < trailingLimit && previous.value.at(-trailing - 1) === current.value.at(-trailing - 1)) trailing++
  return { leading, trailing: current.value.length - trailing }
}

function rejectedCharacters(tokens: readonly Token[]): RejectedCharacter[] {
  return tokens.flatMap<RejectedCharacter>((token) => token.rejection
    ? [{ value: token.source, index: token.start, reason: token.rejection }] : [])
}

function remap(offset: number, pieces: readonly Piece[], tokens: readonly Token[], formatted: boolean): number {
  let left = 0
  let tokenIndex = 0
  for (const piece of pieces) {
    const { token, start, text } = piece
    if (offset <= token.start) {
      if (!formatted) return start
      while (tokens[tokenIndex] && tokens[tokenIndex]!.start < offset) {
        const skipped = tokens[tokenIndex++]!
        if (skipped.kind === 'separator') return start
      }
      return left
    }
    if (offset <= token.end) return start + Math.min(offset - token.start, text.length)
    left = start + text.length
    while (tokens[tokenIndex] && tokens[tokenIndex]!.end <= token.end) tokenIndex++
  }
  return left
}

function deletedSeparator(current: Required<InputSnapshot>, previous: InputSnapshot | undefined, inputType: string | undefined,
  parse: (value: string) => Token[], format: (state: InputState) => MaskResult): Required<InputSnapshot> {
  const backward = inputType === 'deleteContentBackward'
  if (!previous || !backward && inputType !== 'deleteContentForward') return current
  const old = selection(previous)
  const removed = old.value.length - current.value.length
  if (old.selectionStart !== old.selectionEnd || removed <= 0) return current
  const start = old.selectionStart - (backward ? removed : 0)
  const end = start + removed
  if (start < 0 || old.value.slice(0, start) + old.value.slice(end) !== current.value) return current
  const tokens = parse(old.value)
  const index = tokens.findIndex((token) => token.kind === 'separator' && token.start <= start && token.end >= end)
  if (index < 0) return current
  const { rawValue } = format(old)
  if (format({ value: rawValue }).value !== old.value) return current
  const neighbor = tokens[index + (backward ? -1 : 1)]
  if (neighbor?.kind !== 'data') return current
  const separator = tokens[index]!
  const from = Math.min(neighbor.start, separator.start)
  const to = Math.max(neighbor.end, separator.end)
  return { value: old.value.slice(0, from) + old.value.slice(to), selectionStart: from,
    selectionEnd: from, selectionDirection: current.selectionDirection }
}

/** Compile reusable options into a pure, DOM-independent mask. */
export function createInputMask(options: InputMaskOptions): InputMask {
  return compileMask(definition(options), options)
}

function compileMask(mask: Definition, options: MaskOptions): InputMask {
  const { maxDigits, invalid = 'preserve', overflow = 'preserve', fullWidthDigits = 'convert' } = options
  if (maxDigits !== undefined && (!Number.isSafeInteger(maxDigits) || maxDigits < 1)) {
    throw new RangeError('maxDigits must be a positive safe integer')
  }
  const normalize = fullWidthDigits === 'convert' ? asciiDigits : (value: string) => value
  const allowed = mask.allowed ?? digit
  const separator = options.separator ?? mask.separator
  const separators = [...new Set([separator, ...mask.aliases ?? []])].filter(Boolean).sort((a, b) => b.length - a.length)
  if (separators.some((value) => [...value].some((unit) => allowed.test(normalize(unit)))) ||
      /^[TtＴｔ]/u.test(separator) && mask.prefix === 'invoice' ||
      /^[-－−¥￥]/u.test(separator) && mask.yen) {
    throw new RangeError('separator characters must be distinct from data and field prefixes')
  }
  const parse = (value: string, boundary?: number) => tokenize(value, mask, separators, normalize, allowed, boundary)
  const layoutFor = (data: Token[]) => mask.layout(mask.allowed ? '' : asciiDigits(data.map((token) => token.text).join('')))

  function format(state: InputState): MaskResult {
    const original = selection(state)
    if (state.isComposing) return { ...original, rawValue: state.value, complete: false, rejected: [], changed: false }
    const previous = state.previous && selection(state.previous)
    const current = deletedSeparator(original, state.previous, state.inputType, parse, format)
    const { leading, trailing } = matchingEdges(current, previous)
    // An inserted alias must not absorb the start of an intact multi-character date separator.
    const separatorBoundary = mask.date && separator.length > 1 && current.value.startsWith(separator, trailing)
      ? trailing : undefined
    const tokens = parse(current.value, separatorBoundary)
    const data = tokens.filter((token) => token.kind === 'data')
    const initialLayout = layoutFor(data)
    const maximum = maxDigits ?? initialLayout?.length ?? mask.length ?? Infinity
    const survived = (token: Token) => token.end <= leading || token.start >= trailing

    // When clipping a native edit, give existing suffix data the same priority as the prefix.
    const priorities = overflow === 'truncate' && previous && data.length > maximum
      ? [...data.filter(survived), ...data.filter((token) => !survived(token))] : data
    const excess = priorities.slice(maximum)
    for (const token of excess) {
      token.rejection = 'overflow'
      token.dropped = overflow === 'truncate'
    }

    let previousFormatted: boolean | undefined
    const wasDecoration = (token: Token): boolean => {
      if (!previous || !survived(token)) return false
      if (previousFormatted === undefined) {
        const { rawValue } = format({ value: previous.value })
        previousFormatted = format({ value: rawValue }).value === previous.value
      }
      return previousFormatted
    }
    let dataBefore = 0
    let dateSeparator: Token | undefined
    for (const token of tokens) {
      if (token.kind === 'data') {
        dataBefore++
        dateSeparator = undefined
      }
      if (token.kind !== 'separator') continue
      if (mask.date) {
        if (dateSeparator) {
          if (survived(token) && !survived(dateSeparator)) {
            dateSeparator.kind = 'invalid'
            dateSeparator = token
          } else if (!wasDecoration(token)) {
            token.kind = 'invalid'
          }
        } else if (initialLayout?.breaks.includes(dataBefore) || wasDecoration(token)) {
          dateSeparator = token
        } else {
          token.kind = 'invalid'
        }
      } else if (dataBefore === 0 && !(mask.yen && /^[¥￥]$/u.test(token.source)) && !wasDecoration(token)) {
        token.kind = 'invalid'
      }
    }
    for (const token of tokens) {
      if (token.kind === 'invalid') {
        token.rejection = 'invalid'
        token.dropped = invalid === 'drop'
      }
    }

    const digits = data.filter((token) => !token.dropped)
    const layout = digits.length === data.length ? initialLayout : layoutFor(digits)
    // A shorter phone layout may clip either existing digits or the prefix that selected it.
    if (overflow === 'truncate' && maxDigits === undefined && initialLayout?.length === maximum && excess.length > 0 &&
        previous && leading === previous.selectionStart &&
        current.value.length - trailing === previous.value.length - previous.selectionEnd &&
        data.some((token) => !survived(token)) && (layout?.length !== maximum || excess.some(survived))) {
      const restored = format(previous)
      const previousLength = mask.layout(asciiDigits(restored.rawValue))?.length ?? 0
      if (previousLength > maximum) {
        const discarded = tokens.filter((token) => !survived(token))
        for (const token of discarded) {
          if (token.kind === 'data') token.rejection = 'overflow'
        }
        return { ...restored, ...previous, complete: restored.complete && restored.value === previous.value,
          changed: true, rejected: rejectedCharacters(discarded) }
      }
    }

    const kept = tokens.filter((token) => !token.dropped)
    const accepted = kept.filter((token) => token.kind === 'data' || token.kind === 'prefix')
    const rawValue = accepted.map((token) => token.text).join('')
    const preserve = kept.some((token) => token.rejection)
    const formatted = !preserve && layout !== undefined
    const breaks = new Set(layout?.breaks)
    let value = ''
    let count = 0
    const pieces: Piece[] = []
    for (const token of kept) {
      if (formatted && token.kind === 'separator') continue
      if (formatted && token.kind === 'data' && breaks.has(count)) value += separator
      if (token.kind === 'data') count++
      const text = preserve || token.kind === 'separator' ? token.source : token.text
      pieces.push({ token, start: value.length, text })
      value += text
    }

    const selectionStart = remap(current.selectionStart, pieces, tokens, formatted)
    const selectionEnd = remap(current.selectionEnd, pieces, tokens, formatted)
    const complete = formatted && (mask.yen ? digits.length > 0 : digits.length === layout.length) &&
      (mask.prefix !== 'invoice' || rawValue.startsWith('T'))
    return { value, rawValue, complete, rejected: rejectedCharacters(tokens), selectionStart, selectionEnd,
      selectionDirection: current.selectionDirection, changed: value !== original.value ||
        selectionStart !== original.selectionStart || selectionEnd !== original.selectionEnd }
  }

  return format
}

const defaults = /* @__PURE__ */ new Map<PresetName, InputMask>()

export function applyInputMask(state: InputState, mask: InputMask): MaskResult
export function applyInputMask(state: InputState, mask: 'yen', options?: YenOptions): MaskResult
export function applyInputMask(state: InputState, mask: PresetName, options?: MaskOptions): MaskResult
export function applyInputMask(state: InputState, mask: InputMask | PresetName, options?: YenOptions): MaskResult {
  if (typeof mask === 'function') return mask(state)
  if (options) {
    const { allowNegative, ...common } = options
    return createInputMask(mask === 'yen' && allowNegative !== undefined
      ? { ...common, preset: mask, allowNegative } : { ...common, preset: mask })(state)
  }
  let compiled = defaults.get(mask)
  if (!compiled) {
    compiled = createInputMask({ preset: mask })
    defaults.set(mask, compiled)
  }
  return compiled(state)
}

function formatter(mask: Definition): (value: string, options?: MaskOptions) => string {
  const defaultMask = compileMask(mask, {})
  return (value, options) => (options ? compileMask(mask, options) : defaultMask)({ value }).value
}

export const maskPostalCode = /* @__PURE__ */ formatter(postalCode)
export const maskPhoneNumber = /* @__PURE__ */ formatter(/* @__PURE__ */ phone('phoneNumber'))
export const maskMobilePhone = /* @__PURE__ */ formatter(/* @__PURE__ */ phone('mobilePhone'))
export const maskLandlinePhone = /* @__PURE__ */ formatter(/* @__PURE__ */ phone('landlinePhone'))
export const maskIpPhone = /* @__PURE__ */ formatter(/* @__PURE__ */ phone('ipPhone'))
export const maskTollFree = /* @__PURE__ */ formatter(/* @__PURE__ */ phone('tollFree'))
export const maskDate = /* @__PURE__ */ formatter(date)
export const maskBirthDate = maskDate
export const maskCorporateNumber = /* @__PURE__ */ formatter(corporateNumber)
export const maskInvoiceNumber = /* @__PURE__ */ formatter(invoiceNumber)
export const maskBankAccount = /* @__PURE__ */ formatter(bankAccount)
const formatSignedYen = /* @__PURE__ */ formatter(/* @__PURE__ */ yen(true))
const formatUnsignedYen = /* @__PURE__ */ formatter(/* @__PURE__ */ yen(false))

export function maskYen(value: string, options?: YenOptions): string {
  return (options?.allowNegative === false ? formatUnsignedYen : formatSignedYen)(value, options)
}
