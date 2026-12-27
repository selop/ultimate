import { createSignal, onCleanup } from 'solid-js'
import { touchKeyboard } from '../sdk/viewport.ts'

export type Side = 'left' | 'right' | 'top'

export type SwipeTarget = {
  side: () => Side
  open: () => boolean
  size: () => number
  startsFrom?: (origin: EventTarget | null) => boolean
  onOpen: () => void
  onClose: () => void
}

const LOCK_DISTANCE = 10
const LOCK_RATIO = 1.5
const FLING_SPEED = 0.4
const FLING_PAUSE = 100
const SKIPPED =
  'textarea, input, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="menu"], [popover]'

const [swipe, setSwipe] = createSignal<{ side: Side; progress: number }>()

export const swipeProgress = (side: Side) => {
  const current = swipe()
  return current?.side === side ? current.progress : undefined
}

const targets = new Set<SwipeTarget>()
let detach: (() => void) | undefined

export function registerSwipeTarget(target: SwipeTarget) {
  targets.add(target)
  detach ??= listen()
  onCleanup(() => {
    targets.delete(target)
    if (targets.size === 0) {
      detach?.()
      detach = undefined
      setSwipe(undefined)
    }
  })
}

function holdsTouch(from: EventTarget | null) {
  for (let node = from; node instanceof Element; node = node.parentElement)
    if (getComputedStyle(node).touchAction === 'none') return true
  return false
}

function canScroll(from: EventTarget | null, axis: 'x' | 'y', toward: 1 | -1) {
  for (let node = from; node instanceof Element; node = node.parentElement) {
    const style = getComputedStyle(node)
    const overflow = axis === 'x' ? style.overflowX : style.overflowY
    if (overflow !== 'auto' && overflow !== 'scroll') continue
    const [offset, size, client] =
      axis === 'x'
        ? [node.scrollLeft, node.scrollWidth, node.clientWidth]
        : [node.scrollTop, node.scrollHeight, node.clientHeight]
    if (size <= client + 1) continue
    const room = toward > 0 ? offset : size - client - offset
    if (room > 1) return true
  }
  return false
}

function pickSideways(toward: 1 | -1) {
  const all = [...targets]
  const open = all.find((target) => target.open())
  if (open)
    return open.side() !== 'top' && (open.side() === 'left') === toward < 0 ? open : undefined
  return all.find((target) => target.side() === (toward > 0 ? 'left' : 'right'))
}

function pickDown(toward: 1 | -1, origin: EventTarget | null) {
  const all = [...targets]
  const top = all.find((target) => target.side() === 'top')
  if (!top) return undefined
  if (top.open()) return toward < 0 ? top : undefined
  if (toward < 0 || all.some((target) => target.open())) return undefined
  return top.startsFrom?.(origin) === false ? undefined : top
}

const along = (side: Side, point: { x: number; y: number }) => (side === 'top' ? point.y : point.x)
const opening = (side: Side) => (side === 'right' ? -1 : 1)

function listen() {
  type Touch = {
    x: number
    y: number
    origin: EventTarget | null
    locked?: { target: SwipeTarget; wasOpen: boolean; size: number }
    last: { at: number; position: number }
    speed: number
  }
  let touch: Touch | undefined

  const progress = (current: Touch, position: number) => {
    const { target, wasOpen, size } = current.locked!
    const side = target.side()
    const dragged = ((position - along(side, current)) * opening(side)) / size
    return Math.min(1, Math.max(0, wasOpen ? 1 + dragged : dragged))
  }

  const start = (event: TouchEvent) => {
    if (touch?.locked) setSwipe(undefined)
    touch = undefined
    if (event.touches.length !== 1 || !touchKeyboard()) return
    const origin = event.target
    const skipped = origin instanceof Element ? origin.closest(SKIPPED) : null
    if (skipped && !skipped.matches('[data-swipe-sheet]')) return
    if (holdsTouch(origin)) return
    if (getSelection()?.toString()) return
    const { clientX: x, clientY: y } = event.touches[0]
    touch = { x, y, origin, last: { at: event.timeStamp, position: 0 }, speed: 0 }
  }

  const move = (event: TouchEvent) => {
    const current = touch
    if (!current) return
    const { clientX: x, clientY: y } = event.touches[0]
    if (!current.locked) {
      const dx = x - current.x
      const dy = y - current.y
      const vertical = Math.abs(dy) > LOCK_DISTANCE && Math.abs(dy) * LOCK_RATIO >= Math.abs(dx)
      const sideways = Math.abs(dx) > LOCK_DISTANCE && Math.abs(dx) > Math.abs(dy) * LOCK_RATIO
      if (!vertical && !sideways) return
      const toward = (vertical ? dy : dx) > 0 ? 1 : -1
      const target = canScroll(current.origin, vertical ? 'y' : 'x', toward)
        ? undefined
        : vertical
          ? pickDown(toward, current.origin)
          : pickSideways(toward)
      if (!target) {
        touch = undefined
        return
      }
      current.locked = { target, wasOpen: target.open(), size: target.size() }
      current.last = { at: current.last.at, position: along(target.side(), current) }
    }
    const side = current.locked.target.side()
    const position = along(side, { x, y })
    const elapsed = event.timeStamp - current.last.at
    if (elapsed > 0) current.speed = (position - current.last.position) / elapsed
    current.last = { at: event.timeStamp, position }
    if (event.cancelable) event.preventDefault()
    setSwipe({ side, progress: progress(current, position) })
  }

  const end = (event: TouchEvent) => {
    const current = touch
    touch = undefined
    if (!current?.locked) return
    const { target, wasOpen } = current.locked
    const side = target.side()
    const lifted = event.changedTouches[0]
    const position = lifted
      ? along(side, { x: lifted.clientX, y: lifted.clientY })
      : current.last.position
    const flung =
      event.timeStamp - current.last.at <= FLING_PAUSE && Math.abs(current.speed) > FLING_SPEED
    const wantsOpen =
      event.type === 'touchcancel'
        ? wasOpen
        : flung
          ? current.speed * opening(side) > 0
          : progress(current, position) > 0.5
    if (wantsOpen !== wasOpen) (wantsOpen ? target.onOpen : target.onClose)()
    setSwipe(undefined)
  }

  document.addEventListener('touchstart', start, { passive: true })
  document.addEventListener('touchmove', move, { passive: false })
  document.addEventListener('touchend', end)
  document.addEventListener('touchcancel', end)
  return () => {
    document.removeEventListener('touchstart', start)
    document.removeEventListener('touchmove', move)
    document.removeEventListener('touchend', end)
    document.removeEventListener('touchcancel', end)
  }
}
