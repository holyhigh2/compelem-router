import type { RouteOption } from "../types.js"

export interface Routable {
    push(route: string | RouteOption): string
    replace(route: string | RouteOption): string
    go(delta: number): void
    back(): void
    forward(): void
}
