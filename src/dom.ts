import { createInputMask } from './core.js'
import type { InputMask, InputMaskOptions, InputSnapshot, MaskResult } from './types.js'

type TextField = HTMLInputElement | HTMLTextAreaElement

export interface AttachInputMaskOptions {
  readonly mask: InputMask | InputMaskOptions
  /** Runs after the field reflects the finalized result. event is null for sync(). */
  readonly onChange?: (result: MaskResult, event: Event | null) => void
}

export interface InputMaskController {
  /** True during composition and while the committed value is waiting to be formatted. */
  readonly isComposing: boolean
  sync(): MaskResult
  detach(): void
}

const attached = new WeakMap<TextField, InputMaskController>()

function read(field: TextField): Required<InputSnapshot> {
  return { value: field.value, selectionStart: field.selectionStart ?? field.value.length,
    selectionEnd: field.selectionEnd ?? field.value.length, selectionDirection: field.selectionDirection ?? 'none' }
}

function same(a: Required<InputSnapshot>, b: Required<InputSnapshot>): boolean {
  return a.value === b.value && a.selectionStart === b.selectionStart && a.selectionEnd === b.selectionEnd &&
    a.selectionDirection === b.selectionDirection
}

/** Attach to a text-like field. Attaching twice returns the existing controller. */
export function attachInputMask(field: TextField, options: AttachInputMaskOptions): InputMaskController {
  const existing = attached.get(field)
  if (existing) return existing
  if (field.selectionStart === null) throw new TypeError('attachInputMask requires an input with selection support')

  const mask = typeof options.mask === 'function' ? options.mask : createInputMask(options.mask)
  let active = true
  let composing = false
  let inputComposing = false
  let compositionStart: InputSnapshot | undefined
  let pending: ReturnType<typeof setTimeout> | undefined
  let resetTask: ReturnType<typeof setTimeout> | undefined
  const pendingResets: { form: HTMLFormElement; event: Event }[] = []
  const resetTargets = new Set([field.ownerDocument, field.getRootNode()])
  let before: { event: InputEvent; state: InputSnapshot } | undefined
  let last: Required<InputSnapshot> | undefined

  function isCompositionProtected(): boolean {
    return composing || inputComposing || pending !== undefined
  }

  function apply(event: Event | null, inputType?: string, previous?: InputSnapshot): MaskResult {
    const current = read(field)
    const isComposing = isCompositionProtected()
    const result = mask({ ...current, isComposing, ...(inputType && { inputType }), ...(previous && { previous }) })
    if (!active || isComposing) return result
    if (result.value !== current.value) field.value = result.value
    if (!same(read(field), result)) field.setSelectionRange(result.selectionStart, result.selectionEnd, result.selectionDirection)
    const updated = read(field)
    const notify = !last || !same(last, updated) || !same(current, updated)
    last = updated
    if (notify) options.onChange?.(result, event)
    return result
  }

  function cancelCommit(): void {
    if (pending !== undefined) clearTimeout(pending)
    pending = undefined
  }

  function cancelReset(): void {
    if (resetTask !== undefined) clearTimeout(resetTask)
    resetTask = undefined
    pendingResets.length = 0
  }

  function applyPendingReset(): boolean {
    if (pendingResets.length === 0) return false
    const form = field.form
    const reset = pendingResets.filter((reset) => reset.form === form && !reset.event.defaultPrevented).at(-1)
    cancelReset()
    if (!reset) return false
    if (isCompositionProtected()) {
      pendingResets.push(reset)
      return false
    }
    before = undefined
    apply(reset.event)
    return true
  }

  function onReset(event: Event): void {
    const form = field.form
    if (!form || event.target !== form) return
    pendingResets.push({ form, event })
    if (resetTask !== undefined) return
    // The form restores its defaults after all reset listeners have had a chance to cancel.
    resetTask = setTimeout(() => {
      resetTask = undefined
      applyPendingReset()
    }, 0)
  }

  function onCompositionStart(): void {
    cancelCommit()
    before = undefined
    composing = true
    compositionStart = read(field)
  }

  function onCompositionUpdate(): void {
    composing = true
  }

  function onCompositionEnd(event: Event): void {
    composing = false
    inputComposing = false
    before = undefined
    cancelCommit()
    // Some engines apply one last mutation after compositionend. Read the live value on the next task.
    pending = setTimeout(() => {
      pending = undefined
      const previous = compositionStart
      compositionStart = undefined
      if (!applyPendingReset()) apply(event, 'insertCompositionText', previous)
    }, 0)
  }

  function onBeforeInput(event: Event): void {
    const edit = event as InputEvent
    if (composing || pending !== undefined || edit.isComposing) return
    before = { event: edit, state: read(field) }
  }

  function onInput(event: Event): void {
    const edit = event as InputEvent
    if (pending !== undefined) return
    inputComposing = edit.isComposing === true
    const captured = before
    before = undefined
    if (composing || inputComposing) return
    // Resume a deferred reset when input clears the composition flag.
    if (resetTask === undefined && applyPendingReset()) return
    const previous = captured && !captured.event.defaultPrevented && captured.event.inputType === edit.inputType
      ? captured.state : undefined
    if (!previous && last && same(last, read(field))) return
    apply(event, edit.inputType, previous)
  }

  const listeners = [
    ['beforeinput', onBeforeInput], ['input', onInput], ['compositionstart', onCompositionStart],
    ['compositionupdate', onCompositionUpdate], ['compositionend', onCompositionEnd],
  ] as const
  const controller: InputMaskController = {
    get isComposing() { return isCompositionProtected() },
    sync() { return apply(null) },
    detach() {
      if (!active) return
      active = false
      cancelCommit()
      cancelReset()
      composing = inputComposing = false
      compositionStart = before = undefined
      for (const [type, listener] of listeners) field.removeEventListener(type, listener)
      for (const target of resetTargets) target.removeEventListener('reset', onReset, true)
      attached.delete(field)
    },
  }
  for (const [type, listener] of listeners) field.addEventListener(type, listener)
  for (const target of resetTargets) target.addEventListener('reset', onReset, true)
  attached.set(field, controller)
  return controller
}
