import { CompElem, event, prop, showTagError, tag, watch } from "compelem"
import { every, remove } from "myfx"
import { LastActiveLinks, RouterLinkToExactMap, RouterLinkToMap } from "../const.js"
import type { Router } from "../router/Router.js"
import type { RouteOption } from "../types.js"
import { resolveRoutePath, useRouter } from "../utils.js"

@tag('l-router-link')
export class RouterLink extends CompElem<null> {
  @prop({ type: [String, Object] }) to: string | RouteOption = ''
  @prop({ type: Boolean }) replace = false
  @prop({ type: String }) activeClass = 'router-link-active'
  @prop({ type: Boolean }) exact = false

  router!: Router
  weakThis: WeakRef<RouterLink>
  private registeredPath = ''
  private registeredExact = false
  private active = false

  constructor() {
    super()
    this.weakThis = new WeakRef(this)
  }

  beforeMount(): void {
    this.router = useRouter()
    this.tabIndex = 0
    this.setAttribute('role', 'link')
    this.reindex()
    this.matchUrl(this.registeredPath)
  }

  disconnectedCallback(): void {
    this.unindex()
    remove(LastActiveLinks, (link) => link === this.weakThis)
  }

  @event('click')
  onClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    this.navigate(event)
  }

  @event('keydown')
  onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    this.navigate(event)
  }

  private navigate(event: MouseEvent | KeyboardEvent) {
    event.preventDefault()
    if (this.replace) void this.router.replace(this.to)
    else void this.router.push(this.to)
  }

  @watch(['to', 'exact'])
  onTargetChange() {
    if (this.isDestroyed) return
    this.reindex()
    this.matchUrl(this.registeredPath)
  }

  @watch('activeClass')
  onActiveClassChange(_value: string, previous: string) {
    if (this.active && previous) this.classList.remove(previous)
    if (this.active) this.classList.add(this.activeClass)
  }

  matchUrl(linkUrl: string) {
    if (this.exact) {
      this.active = this.router.url === linkUrl
    } else {
      const linkUrlParts = linkUrl.split('/')
      const routerUrlParts = this.router.url?.split('/') ?? []
      this.active = linkUrlParts.length <= routerUrlParts.length && every(linkUrlParts, (part, index) => part === routerUrlParts[index])
    }
    this.toggleActive(this.active)
  }

  toggleActive(force: boolean) {
    this.active = force
    const className = this.activeClass ?? 'router-link-active'
    if (force) this.classList.add(className)
    else this.classList.remove(className)
  }

  _getPath(): string {
    try {
      return resolveRoutePath(this.to)
    } catch (error: any) {
      showTagError('Router', error?.message ?? String(error))
      return ''
    }
  }

  private reindex() {
    this.unindex()
    this.registeredPath = this._getPath()
    this.registeredExact = this.exact
    const registry = this.registeredExact ? RouterLinkToExactMap : RouterLinkToMap
    const links = registry.get(this.registeredPath) ?? []
    links.push(this.weakThis)
    registry.set(this.registeredPath, links)
  }

  private unindex() {
    const registry = this.registeredExact ? RouterLinkToExactMap : RouterLinkToMap
    const links = registry.get(this.registeredPath)
    if (links) remove(links, (link) => link === this.weakThis)
  }
}
