# 个人相册 V1 后长期任务清单

> **文档定位**：本文件是 V1 Ready 验收通过后的长期任务参考清单，记录了 P1-06/P1-07/P1-08（Viewer 性能）和 P2（分发与 SEO）等后期任务。
>
> **历史参考**　V1 Ready 已于 2026-09-12 签字验收通过。本页 P0、P1、P2 编号只适用于个人相册 V1。当前主线见 [VIE · 记忆的形状](vie-vision.md) 和 [P0 执行与验收](vie-p0.md)。
>
> **原规划日期**：2026-09-08
>
> **原基线**：`feat/gallery-workspace-slice` / `2358489`
>
> **用途**：本文件作为长期待办事项库，供产品规划和技术演进参考，不作为当前阶段的执行文档。

---

## 📌 文档状态说明

- ✅ **P0 任务（上线阻断）**：已全部完成（WP-6 至 WP-9、SC、M7.5）
- ✅ **P1 核心体验任务（P1-01 至 P1-05）**：已全部完成
- 🔄 **P1 Viewer 性能任务（P1-06/07/08）**：部分实现，纳入月度路线图持续优化
- ⏳ **P2 分享分发任务（P2-01/02/03）**：待评估优先级，按用户反馈排期

当时的排期见 [V1 后一个月路线图](v1-post-one-month-roadmap.md)（2026-09-17 至 2026-10-17）。

---

## 原文档内容（保留作为参考）

---

## 1. 执行原则

1. **先阻断风险，再做体验增强**：数据丢失、权限越界、私密泄露、白屏和不可恢复任务优先于新功能。
2. **以真实状态为准**：M7.1 配置版本化和 M7.2 TEXTURE 已完成真实验收；**M7.5 / V1 Ready 已于 2026-09-12 签字**（见 [`v1-ready-signoff.md`](v1-ready-signoff.md)）。M7.3/M7.4 属 V1 后演进。
3. **垂直切片交付**：每个工作包都要从 API、前端、测试、观测和文档形成闭环。
4. **个人用户优先**：现有成员权限只作为安全基础，不把协作模型扩展成团队产品。
5. **2D 永远可用**：3D 失败必须回退到 2D，不能因为视觉能力导致相册不可访问。
6. **不上线无证据**：代码完成不等于阶段完成；每个任务必须有可重复的验收证据。

---

## 2. 任务优先级和状态

### 当前已完成、不要重复开发

- M4 发布状态、公开隔离、分享撤销和 SEO 基础。
- M5 OWNER/EDITOR/VIEWER 核心授权和成员管理。
- M6 上传任务列表、详情、部分成功、重试、取消和刷新恢复。
- M6.5 登录/解锁限流、413 语义、PRIVATE 语义和分享访问记录。
- M7.1 配置草稿、发布、版本历史、schema 校验和回滚。
- M7.2 3D TEXTURE WebP 变体和 2D 跳过 TEXTURE。
- 创作者内部草稿预览：15 分钟内存令牌，公开 URL 不带 token 时草稿馆仍 404。
- 文档入口收敛和旧路线材料清理。

### 状态约定

- **未开始**：尚未进入代码实现。
- **进行中**：已有部分代码或设计，但未达到完成标准。
- **待验收**：实现基本存在，需要真实环境、浏览器或故障证据。
- **完成**：代码、测试和验收证据齐全。

---

## 3. P0 上线阻断任务

这些任务完成前，不进行正式公开上线。

### P0-01 建立持续集成和真实依赖测试

**目标**：每次合并都能验证个人相册核心链路，而不是只依赖本地手工测试。

**当前状态**：✅ 已完成

**已完成**

- ✅ GitHub Actions workflow：后端单元与集成测试、前端类型检查、Admin/Viewer build、文档链接检查。
- ✅ 引入 Testcontainers (MySQL 8.4 + Redis 7)，支持 CI 容器化隔离与本地优雅降级。
- ✅ 统一根级质量命令：`npm run check:docs`、`npm run typecheck`、`npm run build`、`npm run verify`、`npm run verify:full`。
- ✅ 核心集成测试：`GalleryLifecycleIntegrationTest` 覆盖注册、登录 Session、创建相册、发布就绪阻断、预览令牌公开隔离与鉴权。
- ✅ 前端 Playwright smoke 自动化测试配置与测试用例（`apps/gallery-admin/playwright.config.ts`, `apps/gallery-admin/e2e/smoke.spec.ts`）。
- ✅ CI workflow 已就绪（`quality` + Playwright smoke）；**暂不自动触发**，待服务器/域名就绪后在 workflow 中恢复 `push`/`pull_request`。

**完成标准**

- 干净环境可以自动执行全量基础测试。
- 任一核心测试失败都会阻止合并。
- 测试不依赖开发者本地已有数据库、对象或账号。
- CI 中可追踪失败 endpoint、业务 code 和 requestId。

**建议涉及位置**

- `.github/workflows/`
- `apps/gallery-api/*/src/test/`
- `apps/gallery-admin/package.json`
- `apps/gallery-viewer/package.json`
- `packages/gallery-contracts/`

---

### P0-02 修复上传、对象、任务和配额一致性

**目标**：任何单点失败后，照片和配额都能恢复到可解释状态。

**当前状态**：✅ 已完成

**已完成**

- ✅ V12 数据库迁移：`quota_operation` 审计表，提供实体操作级别唯一键约束 `(entity_type, entity_id, operation_type)`。
- ✅ `QuotaOperation` 与 `QuotaOperationRepository`：通过幂等插入拦截重复释放调用。
- ✅ `TenantQuotaRepository.releaseOnce()`：保证即使 Photo 删除、任务取消、Worker 异常和控制器并发触发，同一个实体的配额也绝不会被二次释放。
- ✅ `OrphanResourceReconciler`：定时扫描与清理超时 `UPLOADING` 状态对象及无关联 Photo 的孤儿存储对象，物理清理 MinIO 并幂等释放对应配额。
- ✅ 任务原子 claim 与心跳机制：Worker 领取任务具备版本/状态前置条件，Lease 丢失主动抛出 `LeaseLostException` 中断覆盖。
- ✅ 取消与完成并发竞态安全：在状态转换关键节点校验取消请求，避免竞态覆盖。
- ✅ 单元测试与一致性测试：`QuotaConsistencyTest`（幂等释放验证）、`OrphanResourceReconcilerTest`（孤儿扫描与清理验证）。
- ✅ 全量验证通过：后端 51 个核心测试全绿，全仓 `npm run verify`（Markdown 链接、Admin/Viewer 类型检查与构建）全绿。

**涉及文件**

- `V12__p0_02_quota_operations.sql`
- `QuotaOperation.java`, `QuotaOperationType.java`, `QuotaOperationRepository.java`
- `MyBatisQuotaOperationRepository.java`, `QuotaOperationMapper.java`
- `TenantQuotaRepository.java`, `MyBatisTaskQuotaRepositories.java`
- `PhotoFacade.java`, `PhotoProcessingWorker.java`, `PhotoTaskController.java`
- `OrphanResourceReconciler.java`
- `QuotaConsistencyTest.java`, `OrphanResourceReconcilerTest.java`

---

### P0-03 完成账户恢复和相册密码设置

**目标**：真实用户不会因忘记密码无法使用账号，PASSWORD 相册能够完整交付。

**当前状态**：✅ 已完成

**已完成**

- ✅ V11 数据库迁移：`password_reset_token` 表
- ✅ `PasswordResetToken` Domain 和 Repository
- ✅ `EmailPort` 接口和 `LoggingEmailAdapter`（本地开发）
- ✅ `AuthFacade.requestPasswordReset()` 和 `resetPassword()`
- ✅ `AuthController` 新端点：`/api/auth/forgot-password`、`/api/auth/reset-password`
- ✅ `GalleryFacade.setPassword()` 和 `clearPassword()`
- ✅ `GalleryController` 新端点：`PUT /api/galleries/{id}/password`、`DELETE /api/galleries/{id}/password`
- ✅ SecurityConfig 允许密码恢复端点
- ✅ 所有后端测试通过（64 tests）

**后续工作**

- ✅ Admin UI 密码恢复表单（`OverviewView.vue` 忘记密码 + `ResetPasswordView.vue` 重置密码）与 Gallery 密码设置 UI（`ShareDeliveryPanel.vue`）已交付
- 生产 SMTP 邮件适配器（当前本地/测试环境通过日志输出安全重置令牌）

**依赖**：P0-01（已完成）

**完成标准**（已达到）

- ✅ Token 只存储 SHA-256 hash，15 分钟 TTL，单次使用
- ✅ 不泄露邮箱是否注册
- ✅ Gallery 密码使用 BCrypt hash，只有 OWNER 可设置
- ✅ 密码不出现在日志、响应或数据库明文字段

**涉及文件**

- `V11__password_reset_token.sql`
- `PasswordResetToken.java`, `PasswordResetTokenRepository.java`, `EmailPort.java`
- `AuthFacade.java`, `GalleryFacade.java`
- `AuthController.java`, `GalleryController.java`
- `MyBatisPasswordResetTokenRepository.java`, `PasswordResetTokenMapper.java`
- `LoggingEmailAdapter.java`

---

### P0-04 锁定生产安全和部署基线

**目标**：开发默认配置不会被误带入生产环境。

**当前状态**：✅ 已完成

**已完成**

- ✅ 生产配置环境分离：新建 `application-prod.yml`，设置 `SESSION_COOKIE_SECURE=true`，凭证全部由外部环境变量注入。
- ✅ 生产配置启动校验器 `ProductionConfigValidator`：生产 profile 下强校验弱口令与默认凭据。
- ✅ 依赖就绪健康检查 `DependencyHealthIndicator`：检查数据库与底层依赖连接。
- ✅ Nginx 生产代理安全加固：设置 `client_max_body_size 500M`、超时设置、HSTS、X-Content-Type-Options、X-Frame-Options、Referrer-Policy 安全响应头。
- ✅ Multi-stage 生产 Dockerfile：`infra/Dockerfile.api`（Temurin 17 JRE 最小化运行环境）与 `infra/Dockerfile.admin`（Node 20 构建 + Nginx 1.27 Alpine 托管）。
- ✅ 生产 Compose 部署基线：`infra/docker-compose.prod.yml`。
- ✅ Viewer `postMessage` 双向通信安全加固：严格校验 `event.origin` 与 `event.source` 窗口来源，并校验消息 Schema。

**完成标准**

- 从生产配置清单中看不到可用默认弱口令。
- HTTPS 下 Session Cookie 带 Secure。
- 外部伪造 `X-Forwarded-For` 不能绕过限流。
- API readiness 在依赖不可用时为非就绪。
- 安全配置和镜像版本可复现。

**建议涉及位置**

- `infra/docker-compose.yml`
- `infra/nginx.conf`
- `apps/gallery-api/gallery-api-boot/src/main/resources/application.yml`
- `apps/gallery-api/gallery-api-boot/.../SecurityConfig.java`
- `apps/gallery-viewer/src/App.vue`

---

### P0-05 建立上线可观测性和恢复手册

**当前状态**：✅ 已完成（WP-8 交付）

**已完成**

- ✅ 建立 `GalleryMetrics`，使用 Micrometer 暴露 `gallery.upload.accepted/rejected`、`gallery.task.failed`、`gallery.storage.put.error` 与 `gallery.public.access` 等业务指标。
- ✅ 完善结构化日志与全链路 `requestId` 追踪（`RequestIdFilter`、MDC 绑定、响应头 `X-Request-Id` 回传）。
- ✅ 建立故障排障与灾难恢复手册：[`docs/operations-recovery.md`](operations-recovery.md)，覆盖上传排障、队列积压、孤儿对象清理、数据库/对象存储备份还原与部署回滚。
- ✅ 记录灾难恢复与排障实战演练（含 requestId 定位、链接撤销、配额回滚与密码重置 4 项演练）。

**完成标准**

- ✅ 一个失败上传可以通过 requestId 找到请求、任务和对象处理日志。
- ✅ 业务指标端点与结构化日志可用。
- ✅ 恢复演练有时间、结果和执行记录。
- ✅ 操作手册不依赖个人记忆或历史归档文档。

---

## 4. P1 个人相册核心体验任务

P0 基础完成后，按以下顺序提升个人用户的完成率和回访率。

### P1-01 统一上传状态与任务中心

**当前状态**：✅ 已完成

**已完成**

- ✅ 将 `UploadTask` / `UploadTaskSummary` / `UploadTaskPage` / `TaskFilter` 迁入 `gallery-contracts`，Admin 全量统一引用。
- ✅ 去掉工作区独立短轮询，任务中心成为上传和处理状态唯一事实来源，不再出现轮询超时误报失败。
- ✅ 任务中心由 `ACTIVE` 状态变为空闲时触发 `onIdle` 回调，自动刷新照片列表与相册信息。
- ✅ 本地占位任务与远端任务去重合并，远端返回后自动清理本地占位。
- ✅ 任务中心顶部渲染汇总统计条（排队/处理中/已完成/失败/已取消），支持状态筛选（全部/进行中/失败/已完成）。
- ✅ 失败任务展示错误信息与请求 ID（支持一键复制），提供重试按钮；取消状态展示过度与取消终态。
- ✅ Dropzone 仅展示进入队列简要提示，移除第二套独立进度条。

**依赖**：P0-02。

**完成标准**：刷新、重新登录和长时间处理后，上传区域、任务中心和照片列表状态一致。

### P1-02 完善相册总览和管理摘要

**当前状态**：✅ 已完成

**已完成**

- ✅ 服务端 DTO `GalleryResponse` 与 Contracts `GallerySummary` 扩展：返回 `photoCount`、`failedPhotoCount`、`processingCount`、`hasUnpublishedConfig`、`updatedAt` 事实字段。
- ✅ 空间总览页支持状态筛选（全部 / 草稿 / 已发布 / 已归档），附带数量徽章。
- ✅ 空间总览页支持多维度排序（最近更新 / 最近创建 / 名称排序）。
- ✅ 卡片直观展示照片总数、处理中任务、失败任务数量，以及「待发布配置」高亮提醒。
- ✅ 空状态清晰提供「创建第一组照片」快捷引导入口。
- ✅ 单元测试 `GalleryControllerTest` 覆盖空馆、有失败任务、有处理中任务与未发布配置的多场景断言。

**依赖**：P0-02；API contract 同步。

**完成标准**：相册数量增长后，用户可以在一次列表请求中找到目标相册并理解其状态。

### P1-03 增强照片记录与策展

**当前状态**：✅ 已完成（WP-6 交付）

**已完成**

- ✅ `GalleryPhotoGrid.vue` 完整接入工作区，保留 Dropzone 拖拽上传。
- ✅ 状态筛选：全部、已就绪、处理中、失败，状态角标全中文无英文泄漏。
- ✅ 多选与批量删除：浮动底栏、`ConfirmModal` 二次确认（「从展厅移除，不可撤销」），`Promise.allSettled` 并行软删除，汇总反馈并自动刷新。
- ✅ 标题编辑：Lightbox 内点击标题即席编辑，按 Enter 保存，调用 `PATCH /api/photos/{id}`。
- ✅ 照片排序：卡片下拉菜单与 Lightbox 内支持前移/后移，重新赋递增 sortOrder 并持久化更新。
- ✅ 失败项重试：筛选「失败」或浮动栏一键重试失败项，调用 `/api/photos/tasks/{taskId}/retry`。
- ✅ 设封面：卡片操作菜单与 Lightbox 内支持一键设为相册封面，封面徽章明确提示。
- ✅ 共享契约：`packages/gallery-contracts` 补齐 `UpdatePhotoRequest`。

**完成标准**：用户能将一批上传照片整理成可发布的基本顺序和封面，不必逐张重复操作。

### P1-04 建立统一发布中心和草稿预览

**当前状态**：✅ 已完成

**已完成**

- ✅ `POST /api/galleries/{id}/preview-token` 签发 15 分钟内存令牌（进程重启后失效）。
- ✅ 公开端接受 `X-Preview-Token` 或 `?preview=`；有效令牌可看 DRAFT 馆和配置草稿，ARCHIVED 仍 404。
- ✅ 工作台、总览和配置页走内部预览；无令牌的 `/g/:slug` 仍对未发布相册返回 404，不污染公开 URL。
- ✅ 配置页嵌入带 `?preview=` 的访客端；空态区分权限失败、未响应和当前窗口无法嵌入，文案不出现端口号。
- ✅ 新增 `GET /api/galleries/{id}/publish-readiness` 发布就绪检查 API，服务端统一聚合照片就绪数、配置草稿版本与阻断项（`NO_READY_PHOTOS`、`GALLERY_ARCHIVED` 等）。
- ✅ 新建 `PublishCenterPanel.vue` 与 `usePublishCenter.ts`：同一面板清晰呈现「访客当前看到」、「待发布变更与就绪检查」、「一键发布 / 撤回发布」三个阶段。
- ✅ 创作者支持一键发布展厅及配置变更；OWNER 支持带二次确认的撤回发布。
- ✅ 单元测试覆盖发布就绪检查（阻断项、版本比对、草稿状态）。

**依赖**：M7.1 已有能力；P1-02。

**完成标准**：用户不需要理解两个独立发布动作，也不会误以为保存草稿已经公开。

### P1-05 完成分享交付体验

**当前状态**：✅ 已完成（WP-7 交付）

**已完成**

- ✅ 新建 `ShareDeliveryPanel.vue` 与 `useShareDelivery.ts`，统一呈现访问模式、相册密码、访客下载权限、分享链接与已有链接管理。
- ✅ 访问模式清晰区分：公开（PUBLIC）、私密（PRIVATE）、密码（PASSWORD）。
- ✅ 相册密码管理：OWNER 可直接在分享面板设置、修改或清除访问密码，说明访客输入密码解锁 30 分钟临时会话。
- ✅ 访客下载权限：配置 schema 增加 `visitorAllowDownload: boolean`（默认 `false`），分享面板只读展示并引导修改；Viewer 端 Lightbox 根据配置安全显隐中等画质下载入口。
- ✅ 分享链接有效期：支持 7天/30天/90天/永久；交付确认态清晰展示生成结果、剩余时间、一键复制与使用说明。
- ✅ 已有链接列表与可观测：展示有效状态、创建时间、剩余有效时间、最近访问时间（未访问显示「尚未访问」）与二次确认撤销。

**完成标准**：个人用户能把相册交付给访客，知道谁可以访问、访问多久以及如何撤销。

---

## 5. P1 Viewer 兼容与性能任务

### P1-06 完成 WebGL 保底和设备策略

**工作内容**

- WebGL 初始化失败自动切换 2D，并显示可理解提示。
- 低端设备启动时关闭高成本粒子、Bloom、Fog 和高 DPR。
- 2D 模式保留照片浏览、Lightbox、分页和分享能力。
- 移动端单指旋转、双指缩放和触屏标签行为统一。

**依赖**：M7.2 资源变体已完成；P0-01。

**完成标准**：WebGL 禁用、初始化异常或低端设备下，访客仍能完整浏览相册。

### P1-07 完成资源 LOD 和生命周期管理

**工作内容**

- 远景使用 medium，近景使用 texture，不重建 Mesh。
- 按视野/优先级异步加载，限制并发和内存。
- 纹理切换无明显闪烁，失败时回退到可用资源。
- 销毁场景时移除 pointer/click/message listener、动画帧、Mesh、材质和纹理。
- 100 张照片场景执行真实性能基准。

**依赖**：P1-06。

**完成标准**：多次切换 2D/3D 和重新加载照片不会积累监听器或旧资源；大相册不一次性加载全部高质量纹理。

### P1-08 完成持续低 FPS 阶梯降级

**工作内容**

- 监控 FPS 并使用防抖/恢复窗口。
- 低于阈值持续一段时间后依次关闭粒子、Bloom、Fog、DPR。
- 性能恢复时逐级恢复，不瞬间拉满。
- 提供“已切换流畅模式”提示和手动恢复入口。
- 采集初始化成功率、fallback 率、FPS 和内存指标。

**依赖**：P1-06、P1-07、P0-05。

**完成标准**：低 FPS 不导致白屏或卡死；降级后仍可操作，策略有运行态证据。

---

## 6. P2 分享分发和公开预览任务

P2 不得反过来阻塞本地个人相册核心交付；先做最小可用方案。

### P2-01 版本化媒体 URL 和缓存

- 衍生资源 key 使用不可变版本指纹或时间戳。
- 设置正确的 Cache-Control、Content-Type 和 CORS。
- 媒体域名与 API 域名分离，保留对象存储直连 fallback。
- 记录缓存命中率和过期/撤销行为。

**完成标准**：更新照片后旧资源不会长期覆盖新资源，公开媒体请求可缓存且私密资源不被公开缓存。

### P2-02 社交 Meta 静态预览

- PUBLIC `/g/:slug` 对常见爬虫返回标题、描述、封面和 canonical。
- PRIVATE/PASSWORD 返回 noindex/nofollow，不泄露 Token、封面签名 URL 或内部字段。
- 普通浏览器继续走现有 SPA。
- 用至少三类爬虫 User-Agent 做真实请求验收。

**完成标准**：社交平台能得到可用卡片；私密相册没有可索引或可复用的内容泄露。

### P2-03 基础访问摘要

- 相册总览显示最近访问时间和基础访问次数（若数据模型已具备）。
- 不在本期建设完整分析平台、用户画像或社交关系。
- 明确统计口径和隐私边界。

**完成标准**：用户能判断分享链接是否被打开过，但不会引入难以维护的分析系统。

---

## 7. 推荐执行批次

> **V1 Ready 当前路径（2026-09-10 固定）：** 不再扩展功能面，只闭环交付。详细任务见 [`superpowers/plans/2026-09-10-personal-album-v1-phase-3-implementation.md`](superpowers/plans/2026-09-10-personal-album-v1-phase-3-implementation.md)。
>
> ```text
> WP-6 整理照片 → WP-7 分享交付 → WP-9 用户自助 → Security Check → WP-8 可观测 → M7.5 回归
> ```
>
> **V1 Ready 标准：** 真实用户无需内部文档即可完成上传、整理、发布、分享、访问/下载；出问题可凭 requestId/指标/手册定位恢复。

### 批次 F：V1 Ready 闭环（✅ 已完成 2026-09-12）

```text
WP-6  P1-03  照片策展（筛选/批量删/标题/排序/重试/封面）  ✅
WP-7  P1-05  分享交付（链接/密码/下载权限；二维码可降级） ✅
WP-9  P0-03  忘记/重置密码 Admin UI                     ✅
SC    安全检查  IDOR、租户隔离、分享 Token、密码、上传边界 ✅
WP-8  P0-05  指标、结构化日志、恢复手册 + DR-05           ✅
M7.5  综合回归  仅回归，不新增功能                        ✅
```

出口：达到 V1 Ready 签字验收 — **已达成**（[`v1-ready-signoff.md`](v1-ready-signoff.md)）。

### 批次 A：上线基础（已完成）

```text
P0-01 CI 与真实依赖测试
P0-03 账户恢复与 Gallery 密码设置
P0-04 生产安全和部署基线
```

出口：核心测试可持续运行，真实用户能注册/恢复账号，生产环境无开发默认风险。

### 批次 B：数据可靠性（部分已完成）

```text
P0-02 上传/对象/任务/配额一致性  ✅
P1-01 统一上传状态与任务中心    ✅
P0-05 可观测性、告警和恢复手册  → 批次 F / WP-8
```

### 批次 C：个人相册主流程（部分已完成）

```text
P1-02 相册总览和管理摘要        ✅
P1-04 发布中心和草稿预览        ✅
P1-03 照片记录与策展            → 批次 F / WP-6
P1-05 分享交付体验              → 批次 F / WP-7
```

### 批次 D：访客体验（移出 V1 Ready，V1 后执行）

```text
P1-06 WebGL 保底和设备策略
P1-07 LOD 和资源生命周期
P1-08 FPS 阶梯降级
P2-01 媒体缓存
P2-02 社交 Meta
```

出口：访客在不同设备上都能看到相册，公开链接可传播，私密内容不泄露。

### 批次 E：上线验收（并入批次 F）

```text
M7.5 综合回归              → 批次 F 最后一步（仅回归）
安全检查（IDOR/租户/Token）  → 批次 F / SC（独立轮次）
备份恢复演练               → 批次 F / WP-8 手册 + 演练记录
生产部署演练与回滚         → V1 Ready 签字后
移动端与低端设备测试       → V1 后 / P1-06 里程碑
```

---

## 8. 任务依赖图

```text
P0-01 CI/集成测试
  ├─ P0-02 数据一致性
  │    ├─ P0-05 可观测性/恢复
  │    └─ P1-01 任务中心统一
  ├─ P0-03 密码恢复/PASSWORD 设置
  └─ P0-04 生产安全部署

M7.1/M7.2 已完成
  └─ P1-06 WebGL 保底
       └─ P1-07 LOD/生命周期
            └─ P1-08 FPS 阶梯降级

P1-02 总览摘要
  └─ P1-03 策展
       └─ P1-04 发布中心
            └─ P1-05 分享交付

P1-05 + P0-04
  └─ P2-01 媒体缓存
       └─ P2-02 社交 Meta

以上工作包完成
  └─ M7.5 / V1 上线验收
```

---

## 9. 每个任务的交付格式

每个工作包合并时必须同时提供：

1. 代码和共享契约变更；
2. 数据库迁移或明确说明无需迁移；
3. 单元测试和真实依赖/浏览器测试；
4. 用户可见状态、错误和恢复路径；
5. 指标、日志或 requestId 关联；
6. 文档更新和验收证据；
7. 回滚或降级方案。

禁止只提交“按钮完成”“接口完成”或“代码可以编译”作为阶段完成依据。

---

## 10. 上线前最终检查表

### 数据与备份

- [ ] 原始照片、衍生资源和任务记录可追踪。
- [ ] 删除、取消、重试、租约丢失和服务重启可恢复。
- [ ] 孤儿对象扫描和配额对账可执行。
- [ ] MySQL、Redis、MinIO 备份恢复演练完成。

### 个人相册体验

- [ ] 注册、密码恢复、创建相册和深链刷新通过。
- [ ] 上传部分成功、任务中心和失败重试通过。
- [ ] 标题、顺序、封面、批量操作和空状态可用。
- [x] 创作者草稿预览不污染公开 URL；无令牌时未发布相册 404。
- [ ] 草稿预览、发布、回滚和访客版本状态清晰。
- [ ] 分享链接、PASSWORD、有效期、撤销和二维码通过。

### 访客与安全

- [ ] PUBLIC/PRIVATE/PASSWORD 真实 HTTP 和浏览器矩阵通过。
- [ ] WebGL 失败自动回退 2D。
- [ ] 低端设备、移动端和 100 张照片场景通过。
- [ ] Token、密码、对象 key、内部错误和私密 Meta 无泄露。
- [ ] 生产配置无默认凭据、demo 内容和非 Secure Cookie。

### 发布与运营

- [ ] CI 全绿并阻止回归。
- [ ] readiness、指标、日志和告警可用。
- [ ] 部署、回滚和恢复手册经过演练。
- [ ] 首次发布耗时、任务成功率、Viewer fallback 和访问行为可统计。
- [ ] 已知限制和后期领域已从本期 Definition of Done 中隔离。

---

## 11. 明确暂缓

在个人相册 V1 上线之前，不启动：

- 多工作区切换和组织管理；
- 邮箱邀请、团队审批、评论和客户门户；
- 登录用户直接访问 PRIVATE 的完整方案；
- 订阅、支付和复杂套餐计费；
- AI 选片、视频/音频和原生 App；
- 完整 SSR/SSG 和多地域 CDN；
- 社交关系、点赞、关注和公开社区。

上线后是否进入这些领域，依据真实用户行为、故障数据和付费意愿重新排序。
