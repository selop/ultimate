import { settle } from '@ui-sdk/core/testing'
import { expect, it, vi } from 'vitest'

vi.mock('../../web/src/sdk/client.ts', async () => {
  const { createStore } = await import('../../web/src/sdk/store.ts')
  const { createRegistry } = await import('../../web/src/sdk/registry.ts')
  const { createUiState } = await import('../../web/src/sdk/ui-state.ts')
  return {
    store: createStore(),
    registry: createRegistry(),
    uiState: createUiState(undefined),
    api: {},
    reportCompact: () => {},
  }
})
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: query.includes('coarse'),
  addEventListener() {},
  removeEventListener() {},
}))

import { createSignal, flush, Show } from 'solid-js'
import { Panels } from '../../web/src/app/shell.solid.tsx'
import { swipeProgress } from '../../web/src/app/swipe.ts'
import { toggleTopMenu, TopMenu, useTopMenuOpen } from '../../web/src/app/top-menu.solid.tsx'
import { actions, regionOpen } from '../../web/src/sdk/actions.ts'
import { registry, uiState } from '../../web/src/sdk/client.ts'
import { renderSolid } from './solid-dom-setup.ts'

function fire(type: string, point: [number, number], at: number, target: Element = document.body) {
  const touch = [{ clientX: point[0], clientY: point[1] }] as unknown as Touch[]
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    touches: { value: type === 'touchend' ? [] : touch },
    changedTouches: { value: touch },
    timeStamp: { value: at },
  })
  target.dispatchEvent(event)
}

async function swipe(
  from: [number, number],
  to: [number, number],
  target: Element = document.body,
) {
  fire('touchstart', from, 0, target)
  for (let step = 1; step <= 5; step++)
    fire(
      'touchmove',
      [from[0] + ((to[0] - from[0]) * step) / 5, from[1] + ((to[1] - from[1]) * step) / 5],
      step * 100,
      target,
    )
  fire('touchend', to, 600, target)
  await settle()
}

async function panels() {
  await registry.setLoaders({
    'extensions/example/web.solid.tsx': async () => ({
      default: { panels: [{ id: 'inspect', title: 'Inspect', component: () => <p>content</p> }] },
    }),
  })
  registry.receiveSystem()
  uiState.set('shell.panel', 'inspect')
  uiState.set('shell.panelOpen', false)
  actions.closePanel()
}

it('opens the right panel with a swipe left and closes it with a swipe right; vertical scroll does neither', async () => {
  await panels()
  const page = renderSolid(() => <Panels />)
  await settle()
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)

  await swipe([200, 300], [190, 100])
  expect(regionOpen('panels')).toBe(false)

  await swipe([300, 300], [100, 310])
  expect(regionOpen('panels')).toBe(true)

  await swipe([200, 300], [190, 100])
  expect(regionOpen('panels')).toBe(true)

  await swipe([100, 300], [300, 305], page.querySelector('aside')!)
  expect(regionOpen('panels')).toBe(false)

  fire('touchstart', [300, 300], 0)
  fire('touchmove', [150, 302], 100)
  await settle()
  const aside = page.querySelector('aside')!
  expect(aside.style.transform).toBe('translateX(150px)')
  expect(aside.classList).not.toContain('translate-x-full')
  fire('touchend', [150, 302], 200)
  await settle()
})

function topMenu(extra?: () => unknown) {
  let header: HTMLElement | undefined
  let open!: () => boolean
  const page = renderSolid(() => {
    open = useTopMenuOpen()
    return (
      <>
        <header ref={header}>
          bar
          {extra?.() as never}
        </header>
        <TopMenu from={() => header} panels={false} />
      </>
    )
  })
  return { page, header: () => header!, open: () => open() }
}

it('pulls the top menu down from the header only, and pushes it back up', async () => {
  const { header, open } = topMenu()
  await settle()

  await swipe([200, 300], [205, 700])
  expect(open()).toBe(false)

  await swipe([200, 20], [205, 500], header())
  expect(open()).toBe(true)

  await swipe([200, 500], [195, 50], document.querySelector('[data-ui="top-menu"]')!)
  expect(open()).toBe(false)
})

it('starts a pull with the closed sheet still offscreen', async () => {
  const { header } = topMenu()
  await settle()
  fire('touchstart', [200, 20], 0, header())
  fire('touchmove', [200, 92], 100, header())
  await settle()
  const sheet = document.querySelector<HTMLElement>('[data-ui="top-menu"]')!
  expect(sheet.style.transform).toBe('translateY(-90%)')
  fire('touchend', [200, 92], 200, header())
  await settle()
})

it('leaves a drag on a touch-action: none control to the control', async () => {
  await panels()
  renderSolid(() => <Panels />)
  const { page, open } = topMenu(() => (
    <div data-testid="slider" style={{ 'touch-action': 'none' }} />
  ))
  await settle()
  const slider = page.querySelector('[data-testid="slider"]')!
  await swipe([200, 20], [205, 500], slider)
  expect(open()).toBe(false)
  await swipe([300, 20], [100, 25], slider)
  expect(regionOpen('panels')).toBe(false)
})

it('lets a sideways swipe on an SVG scroll its row instead of opening a panel', async () => {
  await panels()
  const page = renderSolid(() => (
    <>
      <Panels />
      <div data-testid="row" style={{ 'overflow-x': 'auto' }}>
        <svg>
          <rect />
        </svg>
      </div>
    </>
  ))
  await settle()
  const row = page.querySelector<HTMLElement>('[data-testid="row"]')!
  Object.defineProperties(row, {
    scrollWidth: { value: 900 },
    clientWidth: { value: 300 },
    scrollLeft: { value: 0 },
  })
  await swipe([300, 300], [100, 305], page.querySelector('rect')!)
  expect(regionOpen('panels')).toBe(false)
})

it('settles a pull that paused before release by distance, not by its old speed', async () => {
  const { header, open } = topMenu()
  await settle()
  fire('touchstart', [200, 20], 0, header())
  fire('touchmove', [200, 40], 20, header())
  fire('touchmove', [200, 60], 40, header())
  fire('touchend', [200, 60], 3040, header())
  await settle()
  expect(open()).toBe(false)
})

it('closes the top menu when an action switches the conversation', async () => {
  const { open } = topMenu()
  await settle()
  toggleTopMenu()
  await settle()
  expect(open()).toBe(true)
  actions.switchConversation(7 as never)
  await settle()
  expect(open()).toBe(false)
})

it('ends a drag whose target unmounts mid-swipe', async () => {
  const [shown, setShown] = createSignal(true)
  let header: HTMLElement | undefined
  renderSolid(() => (
    <Show when={shown()}>
      <header ref={header}>bar</header>
      <TopMenu from={() => header} panels={false} />
    </Show>
  ))
  await settle()
  fire('touchstart', [200, 20], 0, header)
  fire('touchmove', [200, 200], 100, header)
  flush()
  expect(swipeProgress('top')).toBeGreaterThan(0)
  setShown(false)
  flush()
  expect(swipeProgress('top')).toBeUndefined()
})
