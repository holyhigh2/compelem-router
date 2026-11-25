import type { Constructor } from "compelem"

export interface RouteOption {
    name?: string
    path?: string
    params?: Record<string, string | number>
    query?: Record<string, string | number> | string
}

export interface RouteItem {
    path: string
    name?: string
    component?: Constructor<any>
    redirect?: string
    children?: Array<RouteItem>
    meta?: Record<string, any>
    beforeEnter?: (to: RouteItem, from: RouteItem | undefined) => boolean | Promise<boolean>
}

export interface RouteItemDerivedInfo {
    pathSegments?: Array<{ text: string, isStatic: boolean, isWildcard: boolean, isOptional: boolean }>
    isDefault?: boolean
    parentRouteItem?: RouteItem
}

export interface RouteItemMatchedInfo {
    routeMeta: MatchableRouteMeta
    matchedPath: string[]
    params?: Record<string, string>
    query?: Record<string, string | string[] | null>
    queryString?: string
    stackPaths?: string[][]
    stackParams?: Record<string, string>[]
    redirectedFrom?: Route
}

export interface MatchableRouteMeta {
    pathSegments: Record<string, any>[]
    routeItem: RouteItem
    routeStack: RouteItem[]
    routeBoundaries: number[]
    minLength: number
}

export class Route {
    path: string = ''
    fullPath: string = ''
    hash?: string = ''
    params?: Record<string, string | string[]>
    query?: Record<string, string | string[] | null>
    queryString?: string
    name?: string
    matched?: RouteItem[]
    redirectedFrom?: Route
    meta?: Record<string, any>
}

export interface ComponentGuards {
    routeEnter: (to?: Route, from?: Route) => void
    routeUpdate: (to?: Route, from?: Route) => void
    routeLeave: (to?: Route, from?: Route) => void
}

export const RouterMode = {
    Hash: 'hash',
    History: 'history'
} as const

export type RouterMode = typeof RouterMode[keyof typeof RouterMode]

export type PromiseRouteCallback = (to?: Route, from?: Route) => boolean | Promise<boolean>
export type RouteCallback = (to?: Route, from?: Route) => void

export interface RouterOption {
    mode: RouterMode
    routes: RouteItem[]
    beforeEach?: PromiseRouteCallback
    beforeResolve?: PromiseRouteCallback
    afterEach?: RouteCallback
}
