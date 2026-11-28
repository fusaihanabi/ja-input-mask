export type PresetName =
  | 'postalCode' | 'phoneNumber' | 'mobilePhone' | 'landlinePhone' | 'ipPhone' | 'tollFree'
  | 'date' | 'birthDate' | 'corporateNumber' | 'invoiceNumber' | 'bankAccount' | 'yen'

export interface MaskOptions {
  readonly separator?: string
  readonly maxDigits?: number
  readonly fullWidthDigits?: 'convert' | 'preserve'
  readonly invalid?: 'preserve' | 'drop'
  readonly overflow?: 'preserve' | 'truncate'
}

export interface YenOptions extends MaskOptions {
  readonly allowNegative?: boolean
}

export type PresetOptions = MaskOptions & (
  | { readonly preset: 'yen'; readonly allowNegative?: boolean }
  | { readonly preset: Exclude<PresetName, 'yen'>; readonly allowNegative?: never }
)

export interface CustomMaskOptions extends MaskOptions {
  readonly groups: readonly number[]
  /** Matches one Unicode code point at a time, after optional width conversion. */
  readonly allowed?: RegExp
}

export type InputMaskOptions = PresetOptions | CustomMaskOptions
export type SelectionDirection = 'forward' | 'backward' | 'none'

export interface InputSnapshot {
  readonly value: string
  readonly selectionStart?: number
  readonly selectionEnd?: number
  readonly selectionDirection?: SelectionDirection
}

export interface InputState extends InputSnapshot {
  readonly inputType?: string
  readonly isComposing?: boolean
  /** The field before the native edit, typically captured in beforeinput. */
  readonly previous?: InputSnapshot
}

export interface RejectedCharacter {
  readonly value: string
  readonly index: number
  readonly reason: 'invalid' | 'overflow'
}

export interface MaskResult extends Required<InputSnapshot> {
  readonly rawValue: string
  readonly complete: boolean
  readonly rejected: readonly RejectedCharacter[]
  readonly changed: boolean
}

export type InputMask = (state: InputState) => MaskResult
