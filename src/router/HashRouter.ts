import { isObject, isString } from "myfx"
import type { RouteOption } from "../types.js"
import { buildRoutePath } from "../utils.js"
import type { Routable } from "./Routable.js"

export class HashRouter implements Routable {
    static instance: HashRouter

    static getInstance() {
        if (!this.instance) this.instance = new HashRouter()
        return this.instance
    }

    go(delta: number) {
        window.history.go(delta)
    }

    back() {
        window.history.back()
    }

    forward() {
        window.history.forward()
    }

    push(route: string | RouteOption) {
        const path = isString(route) ? route : isObject(route) ? buildRoutePath(route) : ''
        window.location.hash = path
        return path
    }

    replace(route: string | RouteOption) {
        const path = isString(route) ? route : isObject(route) ? buildRoutePath(route) : ''
        const url = window.location.origin + window.location.pathname + window.location.search + '#' + path
        window.history.replaceState(null, '', url)
        return path
    }
}
