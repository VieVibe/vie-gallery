# 空间与预览布局实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 实现已确认效果图的导航、空间展示、上传状态及实时预览入口。
**Architecture:** 共享展厅导航组件，保留 Vue 路由和现有业务状态；工作区采用响应式照片主区及空间侧栏。
**Tech Stack:** Vue 3、TypeScript、CSS、Playwright。
**Spec:** [设计文档](../specs/2026-12-08-admin-navigation-layout-design.md)

## Global Constraints

直接在 main 修改；不推送；不修改后台、预览鉴权或上传生命周期。效果图示意控件不新增为产品功能。

## Review Focus

- 320px 屏幕与长标题：导航和操作无溢出。
- CONFIG_READ 只读成员：可查看配置，不可修改。
- 上传与草稿未保存：路由保护继续生效。
- 历史任务折叠：失败任务不能被隐藏。
- 预览未连接：独立窗口入口仍可发现，字段无效时解释原因。

## Tasks

- [x] 在 presentation-studio.spec.ts 加入导航、默认风格可见、窄屏预览入口和回程测试，确认旧实现失败。
- [x] 新增 GalleryNavigation.vue（galleryId、galleryName、active、canReadConfig），两个页面共用；保留路由保护。
- [x] GalleryWorkspaceView.vue 和 album-workspace.css：任务摘要常显，照片与空间双列/单列；QuickStylePicker 紧凑布局；UploadTaskCenter 完成历史收起但失败显露。
- [x] GalleryConfigPanel.vue：独立预览入口在画面外常显，导航与状态布局适配手机。
- [x] OverviewView.vue：直接配置入口、缩短欢迎区；main.ts 页面命名一致。
- [x] 更新受布局影响的既有测试，运行 npm run verify 与 Admin E2E；截图验证桌面及手机。
- [x] 独立审阅整体改动，修复问题并记录结果，保留本地改动供用户验收。

## 执行记录

- 2026-12-09：用户已确认开始实现；按效果图落实布局，真实风格名称沿用现有产品。

- 实现完成：共用导航、总览直达入口、空间展示侧栏、常驻任务摘要和吸顶详情、手机独立预览入口。
- 首次导航回归在旧实现失败；修复后通过。卡片点击遮挡由新增指针测试复现并修复；长列表跳跃滚动导致吸顶状态未更新的问题也已修复。
- 独立审阅的两项问题（卡片链接被覆盖、排队/本地失败缺少吸顶入口）已修复，复核未发现剩余具体问题。
- `npm run verify` 通过：Admin 19 项、Viewer/contracts 139 项，文档链接、类型检查和构建通过。
- Admin Playwright 全套 136 项通过（38.8 秒），含上传离开保护、任务恢复、发布/分享、只读角色、实际内嵌及独立窗口预览同步。
- 已检查 1440px、375px、320px 页面截图；最终实际截图保存于 `.cache/admin-layout/`，验证日志为 `.cache/admin-layout-verify.log` 和 `.cache/admin-layout-e2e.log`。
- 浏览器回归使用模拟 API；本轮没有后端改动，未运行后端集成测试或实体手机测试。无提交、推送或生产部署。
- Ruling: 手机保持紧凑风格列表直接可见，避免再次隐藏主要空间展示入口；配置预览高度调整为 440px，防止 220px 画面中的控件重叠。
- Ruling: 按仓库指令直接保留 main 工作区改动，不创建开发分支或执行合并流程。
