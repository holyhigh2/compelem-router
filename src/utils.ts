import type { CompElem } from "compelem"
import qs from "query-string"
import { GlobalRouteNameMap, LastActiveLinks, NextRouteOnComp, OutletRenderedMap, PATH_PATTERN, PATH_SPLITTER, RouteItemDerivedMap, RouteMatchedInfo, RouterLinkToExactMap, RouterLinkToMap } from "./const.js"
import { registerRouterDevtools, type RouterDevtoolsEntry, type RouterDevtoolsRouteNode } from "./devtools.js"
import { publishNavigator } from "./navigation.js"
import { Router } from "./router/Router.js"
import { getLastRouteChange, getRouteVersion, onRouteChange, resetRouteState, routeProxy, setRoute } from "./store.js"
import type { MatchableRouteMeta, Route, RouteItem, RouteItemDerivedInfo, RouteItemMatchedInfo, RouteOption, RouterOption } from "./types.js"

let router: Router
let MatchableRoutes: MatchableRouteMeta[] = []
let CurrentRouteInfo: RouteItemMatchedInfo = emptyMatchInfo()
let navigationGeneration = 0

export type NavigationStatus = 'committed' | 'cancelled' | 'not-found' | 'superseded' | 'redirect-loop'

export interface NavigationResult {
    status: NavigationStatus
    url: string
    route?: Route
}

export function createRouter(options: RouterOption) {
    router?.destroy()
    router = new Router(options.mode)
    if (options.beforeEach) router.beforeEach = options.beforeEach
    if (options.beforeResolve) router.beforeResolve = options.beforeResolve
    if (options.afterEach) router.afterEach = options.afterEach

    MatchableRoutes = []
    GlobalRouteNameMap.clear()
    RouterLinkToExactMap.clear()
    RouterLinkToMap.clear()
    LastActiveLinks.length = 0
    NextRouteOnComp.clear()
    CurrentRouteInfo = emptyMatchInfo()
    RouteMatchedInfo.last = emptyMatchInfo()
    resetRouteState()

    each(options.routes, (r) => {
        buildPathSegments(r, compact(r.path.split(PATH_SPLITTER)), null)
    })
    router.routes = options.routes
    registerRouterDevtools(buildRouterDevtoolsEntry(options.mode))
    // 自动向 eco 注册表发布：compelem-ui 等消费方无需额外配置即可使用 `to`
    publishNavigator(router)
    return router
}

export function useRouter() {
    return router
}

export function invalidateNavigation() {
    return ++navigationGeneration
}

export async function navigate(target?: string, navigationId = invalidateNavigation(), redirects: RouteItem[] = []): Promise<NavigationResult> {
    if (!router?.routerInstance) throw new Error('Router is not initialized')

    const rawUrl = target ?? window.location.hash.replace(/^#/, '')
    const { path: url, queryString } = splitUrl(rawUrl)
    const context: RouteItemMatchedInfo = {
        routeMeta: {} as MatchableRouteMeta,
        matchedPath: [],
        params: {},
        query: qs.parse(queryString) as RouteItemMatchedInfo['query'],
        queryString,
    }
    const targetRoute = matchRoutes(router.routes, url, context)
    if (!targetRoute) return { status: 'not-found', url }

    const redirect = targetRoute.routeItem.redirect
    if (redirect) {
        if (redirects.includes(targetRoute.routeItem) || redirects.length >= 20) {
            return { status: 'redirect-loop', url }
        }
        const result = await navigate(redirect, navigationId, [...redirects, targetRoute.routeItem])
        if (result.route) result.route.redirectedFrom = buildRoute(context, targetRoute.routeItem)
        return { ...result, url: result.url }
    }

    const fromContext = RouteMatchedInfo.last.routeMeta?.routeItem ? RouteMatchedInfo.last : emptyMatchInfo()
    const fromRouteItem = fromContext.routeMeta?.routeItem
    const fromStack = fromContext.routeMeta?.routeStack ?? []
    const fromRoute = buildRoute(fromContext, fromRouteItem)

    for (const routeItem of targetRoute.routeStack) {
        if (fromStack.includes(routeItem)) continue
        if (routeItem.beforeEnter) {
            const allowed = await routeItem.beforeEnter(routeItem, fromRouteItem)
            if (!isCurrent(navigationId)) return { status: 'superseded', url }
            if (allowed !== true) return { status: 'cancelled', url }
        }
    }

    const toRoute = buildRoute(context, targetRoute.routeItem)
    if (!toRoute) return { status: 'not-found', url }
    if (await router.beforeEach(toRoute, fromRoute) !== true) return cancelledOrSuperseded(navigationId, url)
    if (await router.beforeResolve(toRoute, fromRoute) !== true) return cancelledOrSuperseded(navigationId, url)
    if (!isCurrent(navigationId)) return { status: 'superseded', url }

    CurrentRouteInfo = context
    NextRouteOnComp.clear()
    for (let i = 0; i < targetRoute.routeStack.length - 1; i++) {
        const routeItem = targetRoute.routeStack[i]
        const nextRoute = targetRoute.routeStack[i + 1]
        if (routeItem.component) NextRouteOnComp.set(routeItem.component, nextRoute)
    }

    const rootRoute = targetRoute.routeStack.find((routeItem) => routeItem.component) ?? targetRoute.routeItem
    setRoute(toRoute, rootRoute, fromRoute)
    router.url = url
    router.queryString = queryString
    router.query = context.query ?? {}
    // 提交期间挂载的 link 在 beforeMount 时 router.url 尚未更新，提交后重算激活态。
    updateActiveLinks(url)
    RouteMatchedInfo.last = snapshotMatchInfo(context)
    router.afterEach(toRoute, fromRoute)

    return { status: 'committed', url, route: toRoute }
}

export function renderRoute(targetRoute: RouteItem | undefined, pointNode: Node, props?: Record<string, any>) {
    const [toRoute, fromRoute] = getLastRouteChange()
    const lastComponent = OutletRenderedMap.get(pointNode) as any

    if (!targetRoute?.component) {
        if (!lastComponent) return
        lastComponent.routeLeave?.(toRoute, fromRoute)
        lastComponent.remove()
        lastComponent.destroy()
        OutletRenderedMap.delete(pointNode)
        return
    }

    let component: any
    let reused = false
    if (lastComponent) {
        if (lastComponent instanceof targetRoute.component) {
            component = lastComponent
            reused = true
        } else {
            lastComponent.routeLeave?.(toRoute, fromRoute)
            component = new targetRoute.component()
            lastComponent.parentNode?.replaceChild(component, lastComponent)
            lastComponent.destroy()
        }
    } else {
        component = new targetRoute.component()
        ;(pointNode as HTMLElement).before(component)
    }

    OutletRenderedMap.set(pointNode, component)
    if (props) {
        for (const [key, value] of Object.entries(props)) set(component, key, value)
    }
    if (!reused) component.routeEnter?.(toRoute, fromRoute)
}

export function buildRoute(context: RouteItemMatchedInfo, routeItem?: RouteItem): Route | undefined {
    if (!routeItem || !context.routeMeta?.routeStack) return undefined
    const routeStack = context.routeMeta.routeStack
    const targetIndex = routeStack.indexOf(routeItem)
    if (targetIndex < 0) return undefined

    const matchedPath = context.stackPaths?.[targetIndex] ?? context.matchedPath ?? []
    const path = '/' + matchedPath.join('/')
    const queryString = context.queryString ?? ''
    return {
        path,
        fullPath: path + (queryString ? '?' + queryString : ''),
        params: Object.freeze({ ...(context.stackParams?.[targetIndex] ?? context.params ?? {}) }),
        query: context.query,
        queryString,
        name: routeItem.name,
        matched: routeStack.slice(),
        redirectedFrom: context.redirectedFrom,
        meta: routeItem.meta,
    }
}

export function matchRoutes(routeList: RouteItem[], targetUrl: string, sink: RouteItemMatchedInfo = CurrentRouteInfo) {
    const { path } = splitUrl(targetUrl)
    const targetSegments = compact(path.split('/'))

    for (const candidate of MatchableRoutes) {
        if (targetSegments.length < candidate.minLength) continue
        const matched = matchCandidate(candidate, targetSegments)
        if (!matched) continue
        sink.routeMeta = candidate
        sink.matchedPath = targetSegments.slice()
        sink.params = matched.params
        sink.stackPaths = candidate.routeBoundaries.map((boundary) => targetSegments.slice(0, matched.pathCounts[boundary]))
        sink.stackParams = candidate.routeBoundaries.map((boundary) => ({ ...matched.paramStates[boundary] }))
        sink.redirectedFrom = undefined
        return candidate
    }

    const defaultRoute = MatchableRoutes.find((candidate) => RouteItemDerivedMap.get(candidate.routeItem)?.isDefault)
        ?? buildDefaultRoute(routeList)
    if (!defaultRoute) return undefined

    sink.routeMeta = defaultRoute
    sink.matchedPath = targetSegments.slice()
    sink.params = {}
    sink.stackPaths = defaultRoute.routeStack.map(() => targetSegments.slice())
    sink.stackParams = defaultRoute.routeStack.map(() => ({}))
    sink.redirectedFrom = undefined
    return defaultRoute
}

export function tryMatchRoute(url: string) {
    const { path } = splitUrl(url)
    const sink = emptyMatchInfo()
    const meta = matchRoutes(router?.routes ?? [], path, sink)
    if (!meta || !meta.routeItem) {
        return { url, matched: false, chain: [], params: {}, matchedPath: [] }
    }
    return {
        url,
        matched: true,
        routeItem: toRouteBrief(meta.routeItem),
        chain: (meta.routeStack ?? []).map(toRouteBrief),
        params: { ...(sink.params ?? {}) },
        matchedPath: sink.matchedPath ?? [],
    }
}

export function setEntryComponent(comp: CompElem, con: Node, props?: Record<string, any>) {
    if (router.entryComponent) return false
    router.entryComponent = comp
    return true
}

function buildPathSegments(r: RouteItem, segs: string[], parentRoute: RouteItem | null, pathSegs: Record<string, any>[] = [], stackRoutes: RouteItem[] = [], routeBoundaries: number[] = []) {
    const derived: RouteItemDerivedInfo = {}
    derived.pathSegments = segs.map((seg, index) => {
        const isStatic = !seg.includes(':')
        const isWildcard = seg === '*'
        const isOptional = seg.startsWith('?') && index === segs.length - 1
        return { text: isOptional ? seg.substring(1) : seg, isStatic, isWildcard, isOptional }
    })
    if (r.path === '*') derived.isDefault = true
    if (parentRoute) derived.parentRouteItem = parentRoute
    RouteItemDerivedMap.set(r, derived)
    if (r.name) GlobalRouteNameMap.set(r.name, r)

    const nextSegments = [...pathSegs, ...derived.pathSegments]
    const nextStack = [...stackRoutes, r]
    const nextBoundaries = [...routeBoundaries, nextSegments.length]
    if (r.component || r.redirect) {
        const wildcardIndex = nextSegments.findIndex((segment) => segment.isWildcard)
        const requiredSegments = nextSegments.slice(0, wildcardIndex < 0 ? nextSegments.length : wildcardIndex)
        MatchableRoutes.push({
            routeItem: r,
            pathSegments: nextSegments,
            routeStack: nextStack,
            routeBoundaries: nextBoundaries,
            minLength: wildcardIndex < 0 ? requiredSegments.filter((segment) => !segment.isOptional).length : 0,
        })
    }

    each(r.children, (child) => {
        buildPathSegments(child, compact(child.path.split(PATH_SPLITTER)), r, nextSegments, nextStack, nextBoundaries)
    })
}

function matchCandidate(candidate: MatchableRouteMeta, targetSegments: string[]) {
    type CandidateMatch = {
        params: Record<string, string>
        pathCounts: number[]
        paramStates: Record<string, string>[]
    }

    const match = (segmentIndex: number, pathIndex: number, params: Record<string, string>, paramStates: Record<string, string>[], pathCounts: number[]): CandidateMatch | undefined => {
        const nextPathCounts = [...pathCounts, pathIndex]
        if (segmentIndex === candidate.pathSegments.length) {
            return pathIndex === targetSegments.length ? { params, pathCounts: nextPathCounts, paramStates } : undefined
        }

        const segment = candidate.pathSegments[segmentIndex]
        if (segment.isOptional) {
            const skipped = match(segmentIndex + 1, pathIndex, params, [...paramStates, { ...params }], nextPathCounts)
            if (skipped) return skipped
        }
        if (pathIndex >= targetSegments.length) return undefined

        const target = targetSegments[pathIndex]
        let nextParams = params
        let nextPathIndex = pathIndex + 1
        if (segment.isWildcard) {
            nextPathIndex = targetSegments.length
        } else if (segment.isStatic) {
            if (segment.text !== target) return undefined
        } else {
            const parsed = segment.text.match(PATH_PATTERN)
            const { param, exp } = parsed?.groups ?? {}
            if (!parsed || !param) return undefined
            if (exp) {
                try {
                    if (!new RegExp(`^(?:${exp})$`).test(target)) return undefined
                } catch {
                    return undefined
                }
            }
            nextParams = { ...params, [param]: target }
        }

        return match(segmentIndex + 1, nextPathIndex, nextParams, [...paramStates, { ...nextParams }], nextPathCounts)
    }

    return match(0, 0, {}, [{}], [])
}

function buildDefaultRoute(routeList: RouteItem[]): MatchableRouteMeta | undefined {
    for (const routeItem of routeList) {
        const derived = RouteItemDerivedMap.get(routeItem)
        if (derived?.isDefault) {
            return { routeItem, pathSegments: [], routeStack: [routeItem], routeBoundaries: [0], minLength: 0 }
        }
        const child = routeItem.children ? buildDefaultRoute(routeItem.children) : undefined
        if (child) return child
    }
    return undefined
}

export function buildRoutePath(route: RouteOption) {
    let routeItem = route.name ? GlobalRouteNameMap.get(route.name) : undefined
    if (!routeItem) throw new Error(`Cannot find RouterItem with name '${route.name}'`)
    const params = route.params ?? {}
    const segments: string[] = []
    const chain: RouteItem[] = []

    while (routeItem) {
        chain.push(routeItem)
        routeItem = RouteItemDerivedMap.get(routeItem)!.parentRouteItem
    }
    for (const item of chain.reverse()) {
        const derived = RouteItemDerivedMap.get(item)!
        for (const segment of derived.pathSegments ?? []) {
            if (segment.isStatic) {
                segments.push(segment.text)
                continue
            }
            const parsed = segment.text.match(PATH_PATTERN)
            const param = parsed?.groups?.param
            if (!param) continue
            const value = params[param]
            if (value === undefined) {
                if (segment.isOptional) continue
                throw new Error(`Missing URL param '${param}'`)
            }
            segments.push(encodeURIComponent(String(value)))
        }
    }

    const query = serializeQuery(route.query)
    return '/' + segments.join('/') + (query ? '?' + query : '')
}

export function resolveRoutePath(route: string | RouteOption) {
    if (typeof route === 'string') return normalizeRoutePath(route)
    if (route.path) {
        const { path, queryString } = splitUrl(route.path)
        const params = route.params ?? {}
        const segments = compact(path.split('/')).map((segment) => {
            const optional = segment.startsWith('?')
            const text = optional ? segment.substring(1) : segment
            const replaced = text.replace(PATH_PATTERN, (...args: any[]) => {
                const param = args[args.length - 1]?.param as string | undefined
                if (!param) return args[0]
                const value = params[param]
                if (value === undefined) {
                    if (optional) return ''
                    throw new Error(`Missing URL param '${param}'`)
                }
                return encodeURIComponent(String(value))
            })
            return replaced
        }).filter(Boolean)
        const query = queryString || serializeQuery(route.query)
        return '/' + segments.join('/') + (query ? '?' + query : '')
    }
    return buildRoutePath(route)
}

function updateActiveLinks(url: string) {
    each(LastActiveLinks, (link) => link.deref()?.toggleActive(false))
    LastActiveLinks.length = 0

    for (const [linkPath, links] of RouterLinkToMap) {
        const linkParts = compact(linkPath.split('/'))
        const urlParts = compact(url.split('/'))
        if (linkParts.length > urlParts.length) continue
        if (!linkParts.every((part, index) => part === urlParts[index])) continue
        each(links, (link) => {
            if (!link.deref() || LastActiveLinks.includes(link)) return
            link.deref()?.toggleActive(true)
            LastActiveLinks.push(link)
        })
    }

    each(RouterLinkToExactMap.get(url), (link) => {
        if (!link.deref() || LastActiveLinks.includes(link)) return
        link.deref()?.toggleActive(true)
        LastActiveLinks.push(link)
    })
}

function componentName(component?: unknown) {
    if (!component) return undefined
    return (component as any).name || 'Anonymous'
}

function toRouteBrief(routeItem: RouteItem) {
    return {
        path: routeItem.path,
        name: routeItem.name,
        component: componentName(routeItem.component),
        redirect: routeItem.redirect,
    }
}

function toRouteNode(routeItem: RouteItem): RouterDevtoolsRouteNode {
    const derived = RouteItemDerivedMap.get(routeItem)
    return {
        path: routeItem.path,
        name: routeItem.name,
        redirect: routeItem.redirect,
        component: componentName(routeItem.component),
        meta: serializable(routeItem.meta),
        hasBeforeEnter: typeof routeItem.beforeEnter === 'function',
        isDefault: !!derived?.isDefault,
        segments: derived?.pathSegments?.map((segment) => ({ ...segment })),
        children: routeItem.children?.length ? routeItem.children.map(toRouteNode) : undefined,
    }
}

function snapshotRoute(route?: Route | null) {
    if (!route) return null
    return {
        path: route.path,
        fullPath: route.fullPath,
        hash: route.hash,
        name: route.name,
        params: route.params ? { ...route.params } : undefined,
        query: route.query ? { ...route.query } : undefined,
        queryString: route.queryString,
        meta: serializable(route.meta),
        matched: route.matched?.map((routeItem) => ({ path: routeItem.path, name: routeItem.name, component: componentName(routeItem.component) })),
    }
}

function buildRouterDevtoolsEntry(mode: string): RouterDevtoolsEntry {
    return {
        id: 'router',
        routes: () => (router?.routes ?? []).map(toRouteNode),
        current: () => {
            const snapshot = snapshotRoute(routeProxy)
            if (!snapshot) return null
            const [, lastFrom] = getLastRouteChange()
            return { ...snapshot, version: getRouteVersion(), from: snapshotRoute(lastFrom), mode, url: router?.url }
        },
        match: (url) => tryMatchRoute(url),
        navigate: async (action, payload) => {
            try {
                switch (action) {
                    case 'back': router.back(); return { ok: true }
                    case 'forward': router.forward(); return { ok: true }
                    case 'go': router.go(Number(payload) || 0); return { ok: true }
                    case 'replace': await router.replace(payload); return { ok: true, url: router.url }
                    case 'push':
                    default: await router.push(payload); return { ok: true, url: router.url }
                }
            } catch (error: any) {
                return { ok: false, error: String(error?.message ?? error) }
            }
        },
        subscribe: (callback) => onRouteChange((to, from) => callback(snapshotRoute(to), snapshotRoute(from))),
    }
}

function serializable(value: any, seen = new WeakSet<object>()): any {
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return value
    if (typeof value === 'bigint') return String(value)
    if (typeof value !== 'object') return undefined
    if (seen.has(value)) return '[Circular]'
    seen.add(value)
    if (Array.isArray(value)) return value.map((item) => serializable(item, seen))
    const result: Record<string, any> = {}
    each(Object.entries(value), ([key, item]) => {
        const projected = serializable(item, seen)
        if (projected !== undefined) result[key] = projected
    })
    return result
}

function emptyMatchInfo(): RouteItemMatchedInfo {
    return { routeMeta: {} as MatchableRouteMeta, matchedPath: [], params: {}, query: {}, queryString: '' }
}

function snapshotMatchInfo(context: RouteItemMatchedInfo): RouteItemMatchedInfo {
    return {
        routeMeta: context.routeMeta,
        matchedPath: context.matchedPath.slice(),
        params: { ...context.params },
        query: { ...context.query },
        queryString: context.queryString,
        stackPaths: context.stackPaths?.map((path) => path.slice()),
        stackParams: context.stackParams?.map((params) => ({ ...params })),
        redirectedFrom: context.redirectedFrom,
    }
}

function splitUrl(url: string) {
    const value = url.replace(/^#/, '')
    const queryIndex = value.indexOf('?')
    return queryIndex < 0
        ? { path: value, queryString: '' }
        : { path: value.slice(0, queryIndex), queryString: value.slice(queryIndex + 1) }
}

function normalizeRoutePath(path: string) {
    const { path: url, queryString } = splitUrl(path)
    const normalized = '/' + compact(url.split('/')).join('/')
    return normalized + (queryString ? '?' + queryString : '')
}

function serializeQuery(query: RouteOption['query']) {
    if (!query) return ''
    if (typeof query === 'string') return query.replace(/^\?/, '')
    return qs.stringify(query)
}

function cancelledOrSuperseded(id: number, url: string): NavigationResult {
    return { status: isCurrent(id) ? 'cancelled' : 'superseded', url }
}

function isCurrent(id: number) {
    return id === navigationGeneration
}

function compact<T>(values: T[]) {
    return values.filter((value) => value !== '' && value !== null && value !== undefined)
}

function each<T>(values: T[] | undefined, callback: (value: T, index: number) => void | false) {
    if (!values) return
    for (let index = 0; index < values.length; index++) {
        if (callback(values[index], index) === false) break
    }
}

function set(target: any, key: string, value: any) {
    target[key] = value
}
