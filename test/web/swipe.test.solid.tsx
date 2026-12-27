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

import { Panels } from '../../web/src/app/shell.solid.tsx'
import { regionOpen } from '../../web/src/sdk/actions.ts'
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

it('opens the right panel with a swipe left and closes it with a swipe right; vertical scroll does neither', async () => {
  await registry.setLoaders({
    'extensions/example/web.solid.tsx': async () => ({
      default: { panels: [{ id: 'inspect', title: 'Inspect', component: () => <p>content</p> }] },
    }),
  })
  registry.receiveSystem()
  uiState.set('shell.panel', 'inspect')
  uiState.set('shell.panelOpen', false)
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

it('pulls the top menu down from the header only, and pushes it back up', async () => {
  const { TopMenu, useTopMenuOpen } = await import('../../web/src/app/top-menu.solid.tsx')
  let header: HTMLElement | undefined
  let open!: () => boolean
  renderSolid(() => {
    open = useTopMenuOpen()
    return (
      <>
        <header ref={header}>bar</header>
        <TopMenu from={() => header} panels={false} />
      </>
    )
  })
  await settle()
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)

  await swipe([200, 300], [205, 700])
  expect(open()).toBe(false)

  await swipe([200, 20], [205, 500], header)
  expect(open()).toBe(true)

  await swipe([200, 500], [195, 50], document.querySelector('[data-ui="top-menu"]')!)
  expect(open()).toBe(false)
})
