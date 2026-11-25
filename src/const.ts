import type { CompElem, Constructor } from "compelem"
import type { RouterLink } from "./components/RouterLink.js"
import type { RouteItem, RouteItemDerivedInfo, RouteItemMatchedInfo } from "./types.js"

export const RouteItemDerivedMap = new WeakMap<RouteItem, RouteItemDerivedInfo>()
export const RouteMatchedInfo = {
    last: {} as RouteItemMatchedInfo
}
export const PATH_SPLITTER = /(?<!\\)\//
export const PATH_PATTERN = /:(?<param>\w+)(\{(?<exp>[^}]+)\})?/
export const GlobalRouteNameMap = new Map<string, RouteItem>()
export const RouterLinkToMap = new Map<string, WeakRef<RouterLink>[]>()
export const RouterLinkToExactMap = new Map<string, WeakRef<RouterLink>[]>()
export const LastActiveLinks = new Array<WeakRef<RouterLink>>()
export const OutletRenderedMap = new WeakMap<Node, CompElem>()
export const NextRouteOnComp = new Map<Constructor<any>, RouteItem>()
