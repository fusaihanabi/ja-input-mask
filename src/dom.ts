import { createInputMask } from './core.js'
import type { InputMask, InputMaskOptions, InputSnapshot, MaskResult } from './types.js'

type TextField = HTMLInputElement | HTMLTextAreaElement
type Snapshot = Required<InputSnapshot>

interface HistoryEntry {
  readonly before: Snapshot
  readonly after: Snapshot
  readonly rewritten: boolean
}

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
const historyLimit = 100

function read(field: TextField): Snapshot {
  return { value: field.value, selectionStart: field.selectionStart ?? field.value.length,
    selectionEnd: field.selectionEnd ?? field.value.length, selectionDirection: field.selectionDirection ?? 'none' }
}

function same(a: Snapshot, b: Snapshot): boolean {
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
  let compositionStart: Snapshot | undefined
  let pending: ReturnType<typeof setTimeout> | undefined
  let resetTask: ReturnType<typeof setTimeout> | undefined
  let historyKeyTask: ReturnType<typeof setTimeout> | undefined
  const pendingResets: { form: HTMLFormElement; event: Event }[] = []
  const resetTargets = new Set([field.ownerDocument, field.getRootNode()])
  let before: { event: InputEvent; state: Snapshot } | undefined
  let last: Snapshot | undefined
  const history: HistoryEntry[] = []
  let historyPosition = 0

  function isCompositionProtected(): boolean {
    return composing || inputComposing || pending !== undefined
  }

  function cancelHistoryKey(): void {
    if (historyKeyTask !== undefined) clearTimeout(historyKeyTask)
    historyKeyTask = undefined
  }

  function clearHistory(): void {
    cancelHistoryKey()
    history.length = 0
    historyPosition = 0
  }

  function historyValue(): string | undefined {
    return history[historyPosition - 1]?.after.value ?? history[historyPosition]?.before.value
  }

  function historyTarget(direction: -1 | 1, value: string): Snapshot | undefined {
    if (historyValue() !== value || !history.some((entry) => entry.rewritten)) return undefined
    if (pendingResets.some((reset) => reset.form === field.form && !reset.event.defaultPrevented)) return undefined
    return direction === -1 ? history[historyPosition - 1]?.before : history[historyPosition]?.after
  }

  function recordEdit(previous: Snapshot | undefined, current: Snapshot, updated: Snapshot): void {
    const rewritten = current.value !== updated.value
    if (!previous) {
      if (last?.value !== updated.value || rewritten) clearHistory()
      return
    }
    if (history.length > 0 && historyValue() !== previous.value) clearHistory()
    if (previous.value === updated.value) {
      // A rejected edit can still leave a native undo entry with no matching visible change.
      if (rewritten) clearHistory()
      return
    }
    history.length = historyPosition
    history.push({ before: previous, after: updated, rewritten })
    if (history.length > historyLimit) history.shift()
    historyPosition = history.length
  }

  function reconcileHistory(direction: -1 | 1, value: string): void {
    // A native undo action can cover more than one input event.
    for (let position = historyPosition + direction; position >= 0 && position <= history.length; position += direction) {
      const snapshot = direction === -1 ? history[position]?.before : history[position - 1]?.after
      if (snapshot?.value === value) {
        historyPosition = position
        return
      }
    }
    clearHistory()
  }

  function apply(event: Event | null, inputType?: string, previous?: Snapshot): MaskResult {
    const current = read(field)
    const isComposing = isCompositionProtected()
    const direction = inputType === 'historyUndo' ? -1 : inputType === 'historyRedo' ? 1 : 0
    const matchesHistory = direction !== 0 && previous !== undefined && previous.value === historyValue()
    const restored = matchesHistory && !isComposing && current.value === previous.value
      ? historyTarget(direction, current.value) : undefined
    const masked = mask({ ...(restored ?? current), isComposing, ...(inputType && { inputType }),
      ...(previous && !restored && { previous }) })
    if (!active || isComposing) return masked
    const result = restored ? { ...masked, ...restored, changed: !same(current, restored) } : masked
    if (result.value !== current.value) field.value = result.value
    if (!same(read(field), result)) field.setSelectionRange(result.selectionStart, result.selectionEnd, result.selectionDirection)
    const updated = read(field)
    if (event?.type === 'reset') clearHistory()
    else if (direction !== 0) {
      if (restored) historyPosition += direction
      else if (matchesHistory && current.value !== previous.value) reconcileHistory(direction, updated.value)
      else if (!matchesHistory) clearHistory()
    } else recordEdit(previous, current, updated)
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
    cancelHistoryKey()
    cancelCommit()
    before = undefined
    composing = true
    compositionStart = read(field)
  }

  function onCompositionUpdate(): void {
    cancelHistoryKey()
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
    // A native history attempt may be canceled before it emits input.
    cancelHistoryKey()
    const edit = event as InputEvent
    if (composing || pending !== undefined || edit.isComposing) return
    before = { event: edit, state: read(field) }
  }

  function onInput(event: Event): void {
    cancelHistoryKey()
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

  function canHandleHistoryKey(): boolean {
    return active && !isCompositionProtected() && !field.readOnly && field.matches(':focus:enabled')
  }

  function onKeyDown(event: Event): void {
    const key = event as KeyboardEvent
    if (key.defaultPrevented || key.isComposing || key.altKey || key.ctrlKey === key.metaKey) return
    const name = key.key.toLowerCase()
    const windowsRedo = name === 'y' && key.ctrlKey && !key.shiftKey &&
      field.ownerDocument.defaultView?.navigator.platform.startsWith('Win') === true
    if ((name !== 'z' && !windowsRedo) || !canHandleHistoryKey()) return
    const snapshot = read(field)
    const direction = key.shiftKey || windowsRedo ? 1 : -1
    const target = historyTarget(direction, snapshot.value)
    if (!target) return
    const position = historyPosition
    cancelHistoryKey()
    // Let the browser dispatch its history events and let other listeners cancel the shortcut.
    historyKeyTask = setTimeout(() => {
      historyKeyTask = undefined
      if (key.defaultPrevented || !canHandleHistoryKey() || historyPosition !== position ||
          !same(snapshot, read(field)) || historyTarget(direction, snapshot.value) !== target) return
      before = undefined
      apply(key, direction === -1 ? 'historyUndo' : 'historyRedo', snapshot)
    }, 0)
  }

  const listeners = [
    ['keydown', onKeyDown], ['blur', cancelHistoryKey],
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
      clearHistory()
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
