import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyUpdate, registerServiceWorker, update } from './sw'

/** A fake worker and container, enough for registration, an update and the reload. */
function fakes({ controlled }: { controlled: boolean }) {
  const worker = Object.assign(new EventTarget(), { state: 'installing' as ServiceWorkerState, postMessage: vi.fn() })
  const reg = Object.assign(new EventTarget(), { installing: null as unknown, waiting: null as unknown })
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? {} : null,
    register: vi.fn(async () => reg),
  })
  const reload = vi.fn()
  const win = Object.assign(new EventTarget(), { location: { reload } })
  const doc = { readyState: 'complete' }
  registerServiceWorker({ container: container as never, win: win as never, doc: doc as never })
  return { worker, reg, container, reload, win }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => update.reset())

describe('service worker registration', () => {
  it('registers /sw.js at the root with no HTTP caching of the worker', async () => {
    const { container } = fakes({ controlled: false })
    await flush()
    expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/', updateViaCache: 'none' })
  })

  it('waits for the page to load before registering', async () => {
    const container = Object.assign(new EventTarget(), { controller: null, register: vi.fn(async () => new EventTarget()) })
    const win = new EventTarget()
    registerServiceWorker({ container: container as never, win: win as never, doc: { readyState: 'loading' } as never })
    await flush()
    expect(container.register).not.toHaveBeenCalled()
    win.dispatchEvent(new Event('load'))
    await flush()
    expect(container.register).toHaveBeenCalledOnce()
  })

  it('the first install is not an update', async () => {
    const { worker, reg } = fakes({ controlled: false })
    await flush()
    reg.installing = worker
    reg.dispatchEvent(new Event('updatefound'))
    worker.state = 'installed'
    worker.dispatchEvent(new Event('statechange'))
    expect(update.get()).toBe(false)
  })

  it('a new version waits until Reload: then SKIP_WAITING, and this tab reloads once it takes over', async () => {
    const { worker, reg, container, reload } = fakes({ controlled: true })
    await flush()
    reg.installing = worker
    reg.dispatchEvent(new Event('updatefound'))
    expect(update.get()).toBe(false)
    worker.state = 'installed'
    worker.dispatchEvent(new Event('statechange'))
    expect(update.get()).toBe(true)
    expect(worker.postMessage).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
    applyUpdate()
    expect(worker.postMessage).toHaveBeenCalledWith('SKIP_WAITING')
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('another tab taking over does not reload this one', async () => {
    const { container, reload } = fakes({ controlled: true })
    await flush()
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled()
  })

  it('a version already waiting when the page opens shows the notice', async () => {
    const worker = Object.assign(new EventTarget(), { state: 'installed', postMessage: vi.fn() })
    const reg = Object.assign(new EventTarget(), { installing: null, waiting: worker })
    const container = Object.assign(new EventTarget(), { controller: {}, register: vi.fn(async () => reg) })
    registerServiceWorker({ container: container as never, win: new EventTarget() as never, doc: { readyState: 'complete' } as never })
    await flush()
    expect(update.get()).toBe(true)
  })
})
