import { Command as CommandIcon, PanelRight } from '@lucide/solid'
import type { JSX } from '@solidjs/web'
import { cn } from 'cn'
import { createMemo, For, onCleanup, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { Dialog, DialogContent } from '@/components/ui/dialog.solid.tsx'
import { cell } from '../../../lib/cell.web.ts'
import { useExtensions, useRegionOpen, useStore, useSystem } from '../sdk/hooks.ts'
import { actions } from '../sdk/actions.ts'
import { ContributedIcon, Slot } from '../sdk/contribution.solid.tsx'
import { HOME, surfaceItems } from '../sdk/registry.ts'
import { useExternal } from '../sdk/page.ts'
import { ContributionError } from './contribution-error.solid.tsx'
import { projectTitle } from './project.ts'
import { registerSwipeTarget, swipeProgress } from './swipe.ts'

const menu = cell(false)
export const useTopMenuOpen = () => useExternal(menu.get, menu.subscribe)
export const toggleTopMenu = () => menu.set(!menu.get())
const close = () => menu.set(false)

const inlineFailure = (extension: string, error: unknown) => (
  <ContributionError error={error} extension={extension} inline />
)

export function TopMenu(props: { panels: boolean; from: () => HTMLElement | undefined }) {
  const open = useTopMenuOpen()
  const extensions = useExtensions()
  const surfaces = createMemo(() => surfaceItems(extensions()))
  const shown = useStore((state) => state.ui.surface?.id ?? HOME)
  const system = useSystem()
  const panelOpen = useRegionOpen('panels')
  let sheet: HTMLDivElement | undefined
  registerSwipeTarget({
    side: () => 'top',
    open,
    size: () => sheet?.offsetHeight || window.innerHeight,
    startsFrom: (origin) => origin instanceof Node && !!props.from()?.contains(origin),
    onOpen: () => menu.set(true),
    onClose: close,
  })
  onCleanup(close)
  const held = () => swipeProgress('top')
  const offset = () => {
    const progress = held()
    return progress === undefined
      ? undefined
      : `translateY(${-(1 - progress) * (sheet?.offsetHeight ?? 0)}px)`
  }

  const then = (action: () => void) => () => {
    close()
    action()
  }
  const action =
    'h-10 flex-1 justify-center gap-2 rounded-lg border border-border/70 font-mono text-[0.75rem] font-normal text-muted-foreground hover:bg-accent hover:text-foreground'

  return (
    <Dialog onOpenChange={(next) => menu.set(next)} open={open() || held() !== undefined}>
      <DialogContent
        aria-label="Surfaces and status"
        backdropClass={cn('z-40', held() !== undefined && 'transition-none')}
        class={cn(
          'top-0 left-0 z-40 flex h-[calc(100%-3rem)] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none rounded-b-2xl border-0 border-b border-border/70 bg-sidebar p-0 pt-[env(safe-area-inset-top)] shadow-2xl shadow-black/40 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-ending-style:-translate-y-full data-ending-style:scale-100 data-ending-style:opacity-100 data-starting-style:-translate-y-full data-starting-style:scale-100 data-starting-style:opacity-100 sm:max-w-none',
          held() !== undefined && 'transition-none',
        )}
        data-swipe-sheet=""
        data-ui="top-menu"
        keepMounted
        ref={sheet}
        showCloseButton={false}
        style={held() === undefined ? undefined : { transform: offset() }}
      >
        <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-3 pt-4 pb-2">
          <Section label={projectTitle(system()) ?? 'Surfaces'}>
            <nav class="flex flex-col gap-0.5">
              <For each={surfaces()} keyed={(surface) => surface.id}>
                {(surface) => {
                  const active = () => surface().id === shown()
                  return (
                    <Button
                      aria-current={active() ? 'page' : undefined}
                      class={cn(
                        'h-auto w-full items-start justify-start gap-3 rounded-lg px-3 py-2.5 text-left font-normal whitespace-normal hover:bg-accent',
                        active() && 'bg-accent',
                      )}
                      data-surface={surface().id}
                      onClick={then(() => actions.showSurface(surface().id))}
                      size={null}
                      variant={null}
                    >
                      <ContributedIcon
                        class={cn(
                          'mt-0.5 size-5 shrink-0',
                          active() ? 'text-brand' : 'text-muted-foreground',
                        )}
                        icon={surface().icon}
                      />
                      <span class="min-w-0 flex-1">
                        <span
                          class={cn(
                            'block text-[0.9375rem]',
                            active() ? 'text-brand' : 'text-foreground',
                          )}
                        >
                          {surface().title}
                        </span>
                        <Show when={surface().description}>
                          <span class="mt-0.5 block text-[0.8125rem] leading-snug text-muted-foreground">
                            {surface().description}
                          </span>
                        </Show>
                      </span>
                    </Button>
                  )
                }}
              </For>
            </nav>
          </Section>
          <Section label="Status">
            <div class="flex flex-col items-start gap-2.5 px-3 font-mono text-[0.75rem] text-muted-foreground">
              <Slot fallback={inlineFailure} name="statusline.left" />
              <Slot fallback={inlineFailure} name="statusline.right" />
            </div>
          </Section>
          <div class="flex flex-wrap items-center gap-1 px-2 empty:hidden">
            <Slot fallback={inlineFailure} name="titlebar.left" phone={false} />
            <Slot fallback={inlineFailure} name="titlebar.right" phone={false} />
          </div>
          <div class="flex gap-2 px-1">
            <Show when={props.panels}>
              <Button
                aria-label={panelOpen() ? 'Hide the panel' : 'Show the panel'}
                class={action}
                onClick={then(actions.togglePanel)}
                size={null}
                variant={null}
              >
                <PanelRight aria-hidden="true" class="size-4" />
                {panelOpen() ? 'hide panel' : 'panels'}
              </Button>
            </Show>
            <Button
              aria-label="Open commands"
              class={action}
              onClick={then(actions.openPalette)}
              size={null}
              variant={null}
            >
              <CommandIcon aria-hidden="true" class="size-4" />
              commands
            </Button>
          </div>
        </div>
        <Button
          aria-label="Close"
          class="h-6 w-full shrink-0 rounded-none"
          onClick={close}
          size={null}
          variant={null}
        >
          <span class="h-1 w-10 rounded-full bg-muted-foreground/40" />
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function Section(props: { label: string; children: JSX.Element }) {
  return (
    <section class="flex flex-col gap-1.5">
      <h2 class="px-3 section-label">{props.label}</h2>
      {props.children}
    </section>
  )
}
