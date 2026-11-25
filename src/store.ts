import type { CompElem } from "compelem"
import { batch, signal } from "compelem"
import type { Route, RouteItem } from "./types.js"

export type RouteChangeCallback = (to: Route, from: Route | undefined) => void

let currentRouteItem: RouteItem | undefined
let lastTo: Route | undefined
let lastFrom: Route | undefined
let routeVersion = 0

const listeners = new Set<RouteChangeCallback>()
const outletHosts = new Set<CompElem>()

const routeState: Route = {
  path: "/",
  fullPath: "/",
  hash: undefined,
  params: {},
  query: {},
  queryString: "",
  name: undefined,
  matched: [],
  redirectedFrom: undefined,
  meta: undefined,
}

const routeSigs = new Map<string, ReturnType<typeof signal<any>>>()

function routeSig(key: string) {
  let sig = routeSigs.get(key)
  if (!sig) {
    sig = signal((routeState as any)[key])
    routeSigs.set(key, sig)
  }
  return sig
}

export const routeProxy: Route = new Proxy(routeState, {
  get(target, key, receiver) {
    if (typeof key === "symbol") return Reflect.get(target, key, receiver)
    return routeSig(key).value
  },
  set(target, key, value, receiver) {
    if (typeof key === "symbol") return Reflect.set(target, key, value, receiver)
    routeSig(key).value = value
    return Reflect.set(target, key, value, receiver)
  },
  deleteProperty(target, key) {
    if (typeof key !== "symbol") routeSigs.delete(key)
    return Reflect.deleteProperty(target, key)
  },
})

export function useRoute(): Route {
  return routeProxy
}

export function onRouteChange(cb: RouteChangeCallback) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function registerOutletHost(comp: CompElem) {
  outletHosts.add(comp)
}

export function unregisterOutletHost(comp: CompElem) {
  outletHosts.delete(comp)
}

export function getCurrentRouteItem() {
  return currentRouteItem
}

export function getRouteVersion() {
  return routeVersion
}

export function getLastRouteChange(): [Route | undefined, Route | undefined] {
  return [lastTo, lastFrom]
}

export function setRoute(to: Route, item: RouteItem | undefined, from?: Route) {
  currentRouteItem = item
  lastTo = to
  lastFrom = from
  routeVersion++

  batch(() => {
    for (const key of Object.keys(routeState)) {
      ; (routeProxy as any)[key] = (to as any)[key]
    }
  })
  emitRouteChange(to, from)
}

export function resetRouteState() {
  currentRouteItem = undefined
  lastTo = undefined
  lastFrom = undefined
  routeVersion = 0
  outletHosts.clear()
  batch(() => {
    for (const key of Object.keys(routeState)) {
      ; (routeProxy as any)[key] = key === "path" || key === "fullPath" ? "/" : undefined
    }
    ; (routeProxy as any).params = {}
    ; (routeProxy as any).query = {}
    ; (routeProxy as any).queryString = ""
    ; (routeProxy as any).matched = []
  })
}

export function emitRouteChange(to: Route, from?: Route) {
  Array.from(listeners).forEach((cb) => cb(to, from))

  const hosts = Array.from(outletHosts)
  if (!hosts.length) return
  Promise.resolve().then(() => {
    hosts.forEach((c) => {
      if (c.isDestroyed) {
        outletHosts.delete(c)
        return
      }
      c.forceUpdate()
    })
  })
}
