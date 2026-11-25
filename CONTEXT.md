# CONTEXT.md - 项目上下文

## 项目背景

compelem-router 是为 compelem Web Components 框架设计的路由解决方案。compelem 是一个轻量级的 Web Components 库，提供声明式渲染、响应式状态管理和结构指令。

## 核心概念

### 路由器架构
- **Router**: 主路由器类，管理事务式导航、守卫、URL 提交和异步导航代次
- **HashRouter**: Hash 模式的历史记录适配器
- **Routable**: 历史操作接口
- **utils**: 路由表构建、完整路径匹配、重定向和路由快照
- **Store**: 路由状态管理，维护当前路由信息

### 组件系统
- **RouterLink**: 路由链接组件，支持激活样式和命名路由
- **outlet**: 结构指令，渲染路由出口

### 路由守卫
- **全局守卫**: beforeEach, beforeResolve, afterEach
- **路由项守卫**: beforeEnter
- **组件守卫**: routeEnter, routeUpdate, routeLeave

## 文件依赖关系

```
index.ts
├── router/Router.ts
│   ├── router/HashRouter.ts
│   └── router/Routable.ts
├── store.ts
├── types.ts
├── utils.ts
├── const.ts
├── components/RouterLink.ts
└── directives/Outlet.ts
```

## 状态管理

路由状态通过store.ts实现单例模式，包含以下状态：
- 当前路由对象
- 路由历史记录
- 匹配的路由配置

## 路由匹配流程

1. 程序化导航解析目标路径，或由 hashchange 触发浏览器导航
2. 在候选路由表中执行完整路径匹配，提取动态参数和查询参数
3. 按层级执行路由项守卫和全局前置/解析守卫
4. 守卫通过且导航代次仍有效时提交路由状态和快照
5. 提交最终 URL，并驱动 outlet 渲染和全局后置钩子
6. 守卫拒绝、无匹配或导航过期时保留原 URL 和状态

## 性能考虑

- 路由匹配使用扁平化路由表，避免深度遍历
- 组件渲染使用结构指令，支持过渡动画
- 状态更新采用响应式通知，减少不必要的重渲染

## 扩展性

- 当前仅支持 Hash 模式；History 模式会抛出未实现错误
- 支持路由懒加载
- 支持路由元数据（meta）
- 支持路由重定向

## 测试覆盖

- 使用 Node.js 原生测试 runner、`tsx` 和 `happy-dom`
- 单元测试位于 `test/unit/`，覆盖：
  - 路由完整匹配、可选段回溯和参数隔离
  - 嵌套路径与各级路由快照
  - 守卫拒绝、异步完成和过期导航
  - 重定向链、循环和查询参数
  - 浏览器示例覆盖 Outlet、RouterLink 和组件生命周期
