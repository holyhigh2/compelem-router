import type { CompElem } from "compelem"
import { EnterPointType, directive } from "compelem"
import { NextRouteOnComp, OutletRenderedMap } from "../const.js"
import { getCurrentRouteItem, getLastRouteChange, getRouteVersion, registerOutletHost } from "../store.js"
import type { RouteItem } from "../types.js"
import { navigate, renderRoute, setEntryComponent, useRouter } from "../utils.js"

const VersionMap = new WeakMap<Node, number>()

export const outlet = directive(function Outlet(props?: Record<string, any>) {
  return (pointNode: Node, newArgs: any[], oldArgs: any[] | undefined, meta?: { renderComponent?: CompElem }) => {
    const router = useRouter()
    const comp = meta?.renderComponent!
    const outletProps = (newArgs[0] ?? props) as Record<string, any> | undefined

    const isEntryComponent = setEntryComponent(comp, pointNode, outletProps)
    registerOutletHost(comp)

    if (!oldArgs && isEntryComponent) void navigate()

    const targetRoute: RouteItem | undefined = router?.entryComponent === comp
      ? getCurrentRouteItem()
      : NextRouteOnComp.get(comp.constructor as any)

    const version = getRouteVersion()
    const lastVersion = VersionMap.get(pointNode)
    VersionMap.set(pointNode, version)

    const lastComponent = OutletRenderedMap.get(pointNode)
    renderRoute(targetRoute, pointNode, outletProps)

    const component = OutletRenderedMap.get(pointNode) as any
    if (component && component === lastComponent && lastVersion !== undefined && lastVersion !== version) {
      const [to, from] = getLastRouteChange()
      component.routeUpdate?.(to, from)
    }
  }
}, [EnterPointType.TEXT, EnterPointType.SLOT])
