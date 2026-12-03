/**
 * 与 compelem-ui 共享的导航注册表契约。
 *
 * 路由器创建后自动写入 globalThis，使 compelem-ui 等消费方的 `to` 属性零配置生效；
 * 双方通过 Symbol.for 共享同一个键，不需要互相 import，因此不产生构建期依赖。
 */
export const NAVIGATION_KEY = Symbol.for('compelem.navigation')

/** 注册表接受的最小导航契约。 */
export interface Navigable {
    push(target: string): unknown
}

/**
 * 发布/撤销当前路由器。
 * @param router 路由器实例；传 undefined 时清除既有注册
 */
export function publishNavigator(router: Navigable | undefined): void {
    const host = globalThis as unknown as Record<PropertyKey, unknown>
    if (router) host[NAVIGATION_KEY] = router
    else if (host[NAVIGATION_KEY]) delete host[NAVIGATION_KEY]
}
