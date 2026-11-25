import { CompElem } from "compelem"
import { RouterMode, type Route, type RouteItem, type RouteOption } from "../types.js"
import { invalidateNavigation, navigate, resolveRoutePath, type NavigationResult } from "../utils.js"
import { HashRouter } from "./HashRouter.js"
import type { Routable } from "./Routable.js"

export class Router {
    url: string | undefined
    queryString: string = ''
    query: Record<string, any> = {}
    routes: RouteItem[] = []
    routerInstance: Routable | undefined
    entryComponent: CompElem | undefined

    private lastUrl = '/'
    private expectedHash: string | undefined
    private pending: { id: number, resolve: () => void, reject: (error: Error) => void } | undefined

    constructor(mode: string) {
        if (mode !== RouterMode.Hash) {
            throw new Error(`Router mode '${mode}' is not implemented`)
        }
        this.routerInstance = HashRouter.getInstance()
        this.lastUrl = normalizeHash(window.location.hash)
        window.addEventListener('hashchange', this.onHashChange)
    }

    destroy() {
        window.removeEventListener('hashchange', this.onHashChange)
        this.pending?.reject(new Error('Router was replaced'))
        this.pending = undefined
    }

    private onHashChange = (event: HashChangeEvent) => {
        const hash = normalizeHash(window.location.hash)
        const eventHash = hashFromUrl(event.newURL)
        if (eventHash === this.expectedHash) {
            this.expectedHash = undefined
            return
        }
        if (hash !== eventHash) return

        const id = invalidateNavigation()
        this.pending?.reject(new Error('Navigation was superseded'))
        this.pending = undefined
        void this.applyNavigation(id, hash)
    }

    private async applyNavigation(id: number, url: string) {
        try {
            const result = await navigate(url, id)
            if (result.status === 'committed') {
                const fullPath = result.route?.fullPath ?? result.url
                if (fullPath !== url) this.routerInstance!.replace(fullPath)
                this.lastUrl = fullPath
                await waitForRender()
                return
            }
            this.restoreUrl()
        } catch {
            this.restoreUrl()
        }
    }

    private restoreUrl() {
        const url = window.location.origin + window.location.pathname + window.location.search + '#' + this.lastUrl
        window.history.replaceState(null, '', url)
    }

    go(delta: number) {
        this.routerInstance?.go(delta)
    }

    back() {
        this.routerInstance?.back()
    }

    forward() {
        this.routerInstance?.forward()
    }

    push(route: string | RouteOption): Promise<void> {
        return this.navigateTo('push', route)
    }

    replace(route: string | RouteOption): Promise<void> {
        return this.navigateTo('replace', route)
    }

    private navigateTo(mode: 'push' | 'replace', route: string | RouteOption): Promise<void> {
        const id = invalidateNavigation()
        this.pending?.reject(new Error('Navigation was superseded'))
        this.pending = undefined
        let path: string
        try {
            path = resolveRoutePath(route)
        } catch (error) {
            return Promise.reject(error instanceof Error ? error : new Error(String(error)))
        }

        return new Promise<void>((resolve, reject) => {
            this.pending = { id, resolve, reject }
            void (async () => {
                try {
                    const result = await navigate(path, id)
                    if (result.status !== 'committed') {
                        throw navigationError(result)
                    }
                    const fullPath = result.route?.fullPath ?? result.url
                    await waitForRender()
                    if (mode === 'push') this.routerInstance!.push(fullPath)
                    else this.routerInstance!.replace(fullPath)
                    this.lastUrl = fullPath
                    this.expectedHash = normalizeHash('#' + fullPath)
                    this.settle(id)
                    resolve()
                } catch (error) {
                    this.settle(id)
                    reject(error instanceof Error ? error : new Error(String(error)))
                }
            })()
        })
    }

    private settle(id: number) {
        if (this.pending?.id !== id) return
        this.pending = undefined
    }

    beforeEach(to?: Route, from?: Route): boolean | Promise<boolean> {
        return true
    }

    beforeResolve(to?: Route, from?: Route): boolean | Promise<boolean> {
        return true
    }

    afterEach(to?: Route, from?: Route) {
    }
}

function normalizeHash(value: string) {
    const hash = value.replace(/^#/, '')
    return hash.startsWith('/') ? hash : '/' + hash
}

function hashFromUrl(value: string) {
    const index = value.indexOf('#')
    return normalizeHash(index < 0 ? '' : value.slice(index + 1))
}

function navigationError(result: NavigationResult): Error {
    if (result.status === 'cancelled') return new Error('Navigation was cancelled by a guard')
    if (result.status === 'not-found') return new Error(`No route matches '${result.url}'`)
    if (result.status === 'redirect-loop') return new Error('Redirect loop detected')
    return new Error('Navigation was superseded')
}

function waitForRender() {
    return new Promise<void>((resolve) => setTimeout(resolve, 0))
}
