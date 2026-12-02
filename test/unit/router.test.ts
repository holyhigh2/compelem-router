import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { createRouter, onRouteChange, RouterLink, useRoute, useRouter } from "../../src/index.js"
import { matchRoutes, tryMatchRoute } from "../../src/utils.js"
import type { Route, RouteItem } from "../../src/types.js"

if (!customElements.get("l-router-link")) customElements.define("l-router-link", RouterLink as any)

class Page {}
const component = Page as any

beforeEach(async () => {
  useRouter()?.destroy()
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
  await new Promise((resolve) => setTimeout(resolve, 0))
})

test("route candidates converge on every path segment", () => {
  const router = createRouter({
    mode: "hash",
    routes: [
      { path: "/about/team", component },
      { path: "*", component },
    ],
  })

  assert.equal(matchRoutes(router.routes, "/x/y")?.routeItem.path, "*")
  assert.equal(matchRoutes(router.routes, "/about/team")?.routeItem.path, "/about/team")
  assert.equal(matchRoutes(router.routes, "/about/other")?.routeItem.path, "*")
})

test("parameter regexes are anchored", () => {
  const router = createRouter({
    mode: "hash",
    routes: [
      { path: "/post/:id{\\d+}", component },
      { path: "*", component },
    ],
  })

  assert.equal(matchRoutes(router.routes, "/post/123")?.routeItem.path, "/post/:id{\\d+}")
  assert.equal(matchRoutes(router.routes, "/post/123abc")?.routeItem.path, "*")
})

test("parameters are isolated to the winning candidate", () => {
  const router = createRouter({
    mode: "hash",
    routes: [
      { path: "/user/:id", component },
      { path: "/user/:slug", component },
    ],
  })

  const sink = {
    routeMeta: {} as any,
    matchedPath: [] as string[],
    params: {} as Record<string, string>,
  }
  const matched = matchRoutes(router.routes, "/user/42", sink)
  assert.equal(matched?.routeItem.path, "/user/:id")
  assert.deepEqual(sink.params, { id: "42" })
})

test("nested routes preserve full path and source snapshots", async () => {
  const child = { path: "profile", name: "UserProfile", component }
  const parent = { path: "/user/:id", name: "User", component, children: [child] }
  const router = createRouter({
    mode: "hash",
    routes: [parent, { path: "/home", component }],
  })

  await router.push("/user/7/profile")
  const route = useRoute()
  assert.equal(route.path, "/user/7/profile")
  assert.equal(route.fullPath, "/user/7/profile")
  assert.equal(route.name, "UserProfile")
  assert.equal(route.params?.id, "7")
  assert.equal(route.matched?.[0], parent)

  let from: Route | undefined
  router.beforeEach = (_to, previous) => {
    from = previous
    return true
  }
  await router.push("/home")
  assert.equal(from?.path, "/user/7/profile")
  assert.equal(from?.params?.id, "7")
})

test("optional parent segments can be skipped for nested children", async () => {
  const router = createRouter({
    mode: "hash",
    routes: [{
      path: "/a/?:id",
      component,
      children: [{ path: "c/:name", component }],
    }],
  })

  await router.push("/a/c/x")
  assert.equal(useRoute().path, "/a/c/x")
  assert.deepEqual(useRoute().params, { name: "x" })
})

test("path options and named routes generate concrete paths without trailing query marks", async () => {
  const router = createRouter({
    mode: "hash",
    routes: [
      { path: "/home", name: "Home", component },
      { path: "/user/:id", name: "User", component },
    ],
  })

  await router.push({ name: "User", params: { id: 7 } })
  assert.equal(window.location.hash, "#/user/7")
  await router.push({ path: "/home", query: {} })
  assert.equal(window.location.hash, "#/home")
})

test("guard rejection leaves URL and route state unchanged", async () => {
  const router = createRouter({ mode: "hash", routes: [{ path: "/home", component }, { path: "/admin", component }] })
  await router.push("/home")
  router.beforeEach = (to) => to?.path !== "/admin"

  await assert.rejects(router.push("/admin"), /cancelled/)
  assert.equal(window.location.hash, "#/home")
  assert.equal(useRoute().path, "/home")
})

test("navigation promises wait for asynchronous guards", async () => {
  const router = createRouter({ mode: "hash", routes: [{ path: "/home", component }, { path: "/slow", component }] })
  let release!: (allowed: boolean) => void
  router.beforeEach = (to) => to?.path === "/slow"
    ? new Promise<boolean>((resolve) => { release = resolve })
    : true

  let settled = false
  const navigation = router.push("/slow").then(() => { settled = true })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(settled, false)
  assert.equal(window.location.hash, "#/")
  release(true)
  await navigation
  assert.equal(useRoute().path, "/slow")
})

test("superseded asynchronous navigation cannot overwrite the newer route", async () => {
  const router = createRouter({ mode: "hash", routes: [{ path: "/home", component }, { path: "/old", component }, { path: "/new", component }] })
  await router.push("/home")
  let release!: (allowed: boolean) => void
  router.beforeEach = (to) => to?.path === "/old"
    ? new Promise<boolean>((resolve) => { release = resolve })
    : true

  const oldNavigation = router.push("/old")
  const oldRejection = assert.rejects(oldNavigation, /superseded/)
  await new Promise((resolve) => setTimeout(resolve, 5))
  await router.push("/new")
  release(true)
  await oldRejection
  assert.equal(useRoute().path, "/new")
  assert.equal(window.location.hash, "#/new")
})

test("redirect chains resolve to the final route and loops reject", async () => {
  const router = createRouter({
    mode: "hash",
    routes: [
      { path: "/start", redirect: "/middle" },
      { path: "/middle", redirect: "/home" },
      { path: "/home", component },
    ],
  })
  await router.push("/start")
  assert.equal(useRoute().path, "/home")
  assert.equal(window.location.hash, "#/home")

  const loopRouter = createRouter({
    mode: "hash",
    routes: [{ path: "/a", redirect: "/b" }, { path: "/b", redirect: "/a" }],
  })
  await assert.rejects(loopRouter.push("/a"), /Redirect loop/)
})

test("route item guards run once per entered route item", async () => {
  let calls = 0
  const router = createRouter({
    mode: "hash",
    routes: [{ path: "/home", component, beforeEnter: () => { calls++; return true } }],
  })
  await router.push("/home")
  assert.equal(calls, 1)
})

test("query strings preserve question marks inside values", async () => {
  const router = createRouter({ mode: "hash", routes: [{ path: "/search", component }] })
  await router.push("/search?redirect=/a?b=1")
  assert.equal(window.location.hash, "#/search?redirect=/a?b=1")
  assert.equal(useRoute().fullPath, "/search?redirect=/a?b=1")
  assert.equal(useRoute().query?.redirect, "/a?b=1")
  assert.equal(tryMatchRoute("/search?redirect=/a?b=1").matched, true)
})

test("external hash navigation preserves query strings", async () => {
  createRouter({ mode: "hash", routes: [{ path: "/search", component }] })
  window.location.hash = "/search?redirect=/a?b=1"
  await new Promise((resolve) => setTimeout(resolve, 20))

  assert.equal(window.location.hash, "#/search?redirect=/a?b=1")
  assert.equal(useRoute().fullPath, "/search?redirect=/a?b=1")
  assert.equal(useRoute().query?.redirect, "/a?b=1")
})

test("unsupported history mode fails fast", () => {
  assert.throws(() => createRouter({ mode: "history", routes: [] }), /not implemented/)
})

test("links mounted while the first navigation commits are activated after commit", async () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
  createRouter({ mode: "hash", routes: [{ path: "/deep", component }] })

  let link!: any
  onRouteChange(() => {
    if (link) return
    link = document.createElement("l-router-link")
    link.to = "/deep"
    document.body.appendChild(link)
  })

  window.location.hash = "#/deep"
  await settle()
  assert.ok(link)
  assert.equal(link.classList.contains("router-link-active"), true)
  link.remove()
})
