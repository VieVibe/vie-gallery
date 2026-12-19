# VIE 作品与相册测试指南

作品定位见[长期方向](vie-vision.md)，开发进度见 [P0 执行与验收](vie-p0.md)。本页统一记录作品与既有相册的运行和回归步骤。V1 历史证据见 [M7 验收](m7-testing-results.md)。

## VIE 作品与共享渲染引擎

默认构建仅含公开作品和独立私人档案。发布前按[旧相册下线验收](product-cutover.md)验证入口、权限和回滚。下面的旧相册用例只在隔离兼容模式执行。

首次在仓库根目录运行 `npm ci`。仅预览作品用 `npm run dev:viewer`，打开 [本地作品](http://localhost:5174/g/art/memory)。无需相册服务。检查刷新和直接深链，博客采用普通链接。

```bash
npm run check:docs
npm run verify:full
npm --workspace apps/gallery-viewer run test:e2e
```

Viewer Playwright 自动在 15174 端口启动兼容测试服务。公开实验需另跑 `npm --workspace apps/gallery-viewer run test:e2e:production`，在 15176 使用默认生产构建验证访客入口、延迟加载与 W2 回归。涉及共享场景或嵌入预览时还需执行[管理端兼容回归](#管理端兼容回归)。分别记录自动化、本地实机与线上结果，跳过的检查要说明原因。

| 路径 | 复验重点 |
| --- | --- |
| 作品入口 | 直接打开并刷新。网络无 API、相册壳、相册客户端或历史场景模块。解构时中断 WebGL，检查静帧和重试，恢复后应回到最终画面 |
| 启动失败 | 分别阻塞入口脚本、样式、引擎分包，8 秒内应能看到静帧与重试。恢复网络后点重试，确认重新请求文档并进入作品。单独模拟 WebGL 丢失时，应能原地重试 |
| 光翼入口与动作 | 长按、键盘唤醒或随时跳过。不操作时前台 8 秒内交接。阻塞样图后提前跳过仍要按时显示静帧，恢复请求后可重试。减少动态直接进入作品 |
| 蝴蝶与解构 | 320 像素宽、平板、横屏和桌面检查构图、暂停、沉浸退出与六层解构。在线框开启同帧对照，拖动或用 Home / End 检查两端，转屏仍对齐。进入实验再返回应恢复原层。双指缩放取消后恢复构图 |
| 主场景互动 | 原作和保存的长尾蝶都试一次。按住不缩小，点左右翼只在对应一侧泛光，点蝶身看两次双翼光波。点空白引蝶、拖动跟随，松手不追加光波。确认暂停、减少动态、双指缩放和「轻振光翼」次序独立 |
| 程序光翼 | 检查 320 像素与桌面的成片、同帧对照、W2 载入和原层返回。网络不请求旧封面、相册加载模块或 API；解构不再显示相册照片追踪。 |
| 自绘蝴蝶 | 先保存一版轮廓，再染色放飞。测试标题下切换两版和原作、刷新、接着改、点翼泛光、拖动跟随与三次轻振。坐标层放飞须关闭解构。减少动态保留静态设计，写入失败可仅本次放飞 |
| 离线演示 | 运行 `node scripts/build-artwork-offline.mjs`，断网打开 `.cache/artwork/VIE-Lightwing-Procedural.html`。确认无外部请求、序幕和解构可用，并能复现实验码 `VIE-W1:30:60` |
| 原有相册 | 检查 2D 首屏路由和网络请求，分享、密码、草稿预览、200/500 张分页和重试保持原行为 |
| 资源 | 检查纹理上限、反复切换的几何数量、静止休眠、后台恢复和性能回退。标明设备及画质，区分模拟视口和真实手机 |

### 管理端兼容回归

在仓库根目录执行。下列 Bash 子进程只为本轮测试开启兼容入口和诊断。PowerShell 下可在独立的子进程中设置相同的环境变量。测试使用同源静态服务器和合成数据。不要把临时的 `dist` 交给发布脚本。

```bash
npx playwright install chromium
(
  export VITE_LEGACY_GALLERY_TEST_BUILD=true
  npm --workspace apps/gallery-admin run build &&
  VITE_VIEWER_DIAGNOSTICS=true npm --workspace apps/gallery-viewer run build &&
  CI=true ADMIN_URL=http://127.0.0.1:4173 npm --workspace apps/gallery-admin run test:e2e
)
```

无论兼容测试结果如何，退出临时环境后重新执行默认构建。私人档案用例中的 `@legacy-test-build` 需要旧工作台，只在上面的兼容套件运行。默认包只测直接进入档案的流程。发布前在可运行 Docker 的 Linux 环境验证 [Nginx 路由](../scripts/test-product-edge.sh)。确认旧页面返回 410，私人空间的权限与原图校验另按[发布边界](product-cutover.md)验收。

```bash
npm run build
CI=true npm --workspace apps/gallery-admin run test:e2e -- private-space.spec.ts --grep-invert '@legacy-test-build'
bash scripts/test-product-edge.sh
```

## 相册 V1 验收快照

> 快照日期：2026-09-12。V1 Ready 签字见 [`v1-ready-signoff.md`](v1-ready-signoff.md)。

### 已完成并有验收证据

- M3.5 公开访问稳定化核心链路。
- M4 发布状态、公开隔离、分享撤销和 SEO 基础。
- M5 OWNER/EDITOR/VIEWER 核心授权和成员管理。
- M6 上传任务列表、详情、部分成功、重试、取消和刷新恢复。
- M6.5 登录/密码解锁限流、413 语义、PRIVATE 语义和分享访问记录。
- M7.1 Viewer 配置草稿、发布、版本历史、schema 校验和回滚。
- M7.2 3D Gallery 生成 WebP TEXTURE，2D Gallery 跳过 TEXTURE。
- 创作者内部草稿预览：`POST /api/galleries/{id}/preview-token`，公开端接受 `X-Preview-Token` 或 `?preview=`；无令牌时未发布相册仍 404。
- **P0-01 基础质量与集成测试门禁**：文档链接、前端类型检查/构建、后端单元测试；Playwright smoke 套件存在（本轮 API 真机回归补偿）。
- **P0-03 账户密码恢复与 Gallery 密码设置**：忘记/重置密码与 Gallery PASSWORD 设置/清除已完成。
- **P0-04 生产安全与部署基线**：`application-prod.yml`、弱口令校验、依赖健康检查、Nginx 安全头与 Dockerfile。
- **P0-05 可观测性**：`GalleryMetrics`（含 queue.depth）、`requestId`、[`operations-recovery.md`](operations-recovery.md) + **DR-05 本机 Docker 演练**。
- **P1-01～05 / WP-6/7**：任务中心、总览、发布中心、照片策展、分享交付（含 PASSWORD）。
- **M7.5 / V1 Ready**：`npm run verify`、`mvn test`、`scripts/m75-regression.ps1`、`scripts/dr05-upload-recovery.ps1` 通过。

### V1 后演进（不阻断 V1 Ready）

- M7.3：LOD、持续低 FPS 阶梯降级、WebGL 初始化失败自动回退 2D。
- M7.4：媒体 CDN、缓存策略、社交爬虫 Meta。
- 生产 SMTP 实装联调（代码已具备 `SmtpEmailAdapter` + prod 校验）。

## 环境要求

- Docker Compose
- Java 17+
- Node.js 18+
- npm、curl
- ImageMagick（可选，仅 CLI 流程用于生成测试图片）

## 服务地址

启动 `infra/docker-compose.yml` 后，宿主端口由 `infra/.env` 控制，当前默认值为：

| 服务 | 地址 |
| --- | --- |
| API | <http://localhost:8088> |
| API 健康检查 | <http://localhost:8088/actuator/health> |
| Admin | <http://localhost:5173> |
| Viewer | <http://localhost:5174> |
| MySQL | `localhost:3307` |
| Redis | `localhost:6379` |
| MinIO API | <http://localhost:9000> |
| MinIO Console | <http://localhost:9001> |

API 容器内部仍监听 8080；8088 是当前 Compose 的宿主映射，不要把两者混用。

## 启动和停止

```bash
# 构建后端 jar
cd apps/gallery-api
mvn -DskipTests package

# 启动后端依赖和 API
cd ../../infra
docker compose up -d

# 启动两个前端（另开终端）
cd ..
bash start-frontend.sh

# 停止服务；不要默认删除数据卷
docker compose -f infra/docker-compose.yml down
```

## 自动化检查

### CI 质量门禁

GitHub Actions workflow（`.github/workflows/quality.yml`）目前仅支持手动触发，不会自动阻断推送或生产部署。需要时在仓库 **Actions → Quality → Run workflow** 手动执行，并在推送生产相关更改前运行相应本地检查。

日常开发在本地跑：

```bash
# 全仓全量验证（文档链接 + 前端类型检查 + 前端构建 + 后端单元/集成测试）
npm run verify:full
```

### 本地全量验证与测试

```bash
# 本地快速前端与文档验证
npm run verify

# 本地完整验证（检查 Maven 报告中的跳过项）
npm run verify:full

# 运行后端单元测试与集成测试
mvn test

# 本机 Docker 真机回归（API 需已 compose up，默认 :8088）
powershell -File scripts/m75-regression.ps1
powershell -File scripts/dr05-upload-recovery.ps1

# 清理演练产生的测试账号与临时文件
powershell -File scripts/cleanup-test-artifacts.ps1
```

重点测试公开访问、分享 Token、创作者预览令牌、密码 Session、发布就绪检查、任务状态和配置版本：

- `GalleryLifecycleIntegrationTest`（集成测试：注册、登录 Session、创建相册、发布就绪阻断、预览令牌公开隔离与鉴权）
- `GalleryControllerTest`（相册摘要、多状态任务统计与待发布配置、发布就绪检查）
- `ProductionConfigValidatorTest`（生产环境弱口令拦截校验）
- `PublicAccessFacadeTest`（含未发布相册 + 有效预览令牌可见、无令牌仍 404）
- `PublicGalleryControllerTest`
- `ShareLinkFacadeTest`
- `PhotoProcessingTaskStateMachineTest`
- `GalleryViewerConfigVersioningTest`
- `RedisRateLimiterTest`

### 本地前端检查与 E2E Smoke

```bash
# 安装依赖（首次或依赖更新后）
npm ci

# 类型检查
npm run typecheck

# 构建
npm run build

# 统一验证（文档链接 + 类型检查 + 构建）
npm run verify

# Viewer 自行启动隔离测试服务，管理端按本页上方的兼容回归单独执行
npm --workspace apps/gallery-viewer run test:e2e
```

### 历史相册 CLI 流程（仅隔离兼容环境）

服务健康后，从仓库根目录运行：

```bash
bash test-mcp-flow.sh
```

可通过环境变量覆盖地址：

```bash
API_BASE=http://localhost:8088 \
ADMIN_UI=http://localhost:5173 \
VIEWER_UI=http://localhost:5174 \
bash test-mcp-flow.sh
```

脚本应只调用当前 Gallery 接口，不使用旧的 spaces/albums API、数字 ID 或只通过 grep 响应字符串判断成功。失败时应输出 HTTP status、endpoint、业务 code 和 requestId。

当前 CLI 已验证注册、登录、Gallery 创建、上传 READY、发布、PRIVATE Token、PASSWORD 前置状态、分享列表和登出。创作者草稿预览令牌由单元测试和浏览器手工流程覆盖，尚未纳入 CLI。撤回后重新发布、撤销 Token、PASSWORD 成功解锁等场景在补齐能力后执行。

## 个人相册 V1 验收矩阵

### 备份与任务恢复

- 原始照片成功进入私有对象存储，数据库对象记录和任务记录可追踪。
- 3D 相册生成 HIGH/TEXTURE 变体，2D 相册不生成 TEXTURE。
- 单批次部分成功不会阻断有效照片；失败文件有明确错误和重试入口。
- QUEUED/PROCESSING 任务可取消；失败任务按策略可重试。
- Worker 租约丢失、服务重启后任务可恢复或进入可修复状态。
- 删除、对象清理和配额释放具备幂等语义；取消与完成竞态不重复释放。
- 备份、恢复、孤儿对象扫描和配额对账有可执行记录。

### 记录与策展（WP-6 验收路径）

1. **状态筛选与角标**：上传多张照片，切换「全部 / 已就绪 / 处理中 / 失败」筛选标签，照片数量与状态统计一致，状态角标全中文无英文泄漏。
2. **多选与批量删除**：多选若干照片（或点击「全选当前」），底部浮出批量操作栏；点击「批量删除」弹出 ConfirmModal 二次确认（文案「从展厅移除，不可撤销」），确认后调用 `DELETE /api/photos/{id}` 并自动刷新照片列表与总数。
3. **标题编辑**：点击照片打开 Lightbox，在底部点击标题进入即席编辑，输入新标题后按 Enter 键保存，成功持久化到后端并刷新。
4. **排序调整**：在照片卡片操作菜单或 Lightbox 顶部操作区点击「前移」或「后移」，照片在列表中位置更新，后端保存递增 `sortOrder`。
5. **失败重试**：当有处理失败任务时，在「失败」分类或浮动栏点击「重试失败项」，重新发起重试排队。
6. **相册封面设置**：在卡片菜单或 Lightbox 点击「设为封面」，封面徽章即时呈现，且返回相册总览后展示对应的封面缩略图。

### 账户密码与找回入口

1. **注册与登录**：密码接受 6–128 个字符，5 位密码应被拒绝；已有更长密码仍可正常使用。
2. **暂不开放找回密码**：登录页面不展示找回入口；原重置页面链接不再进入密码重置表单。
3. **后端入口关闭**：直接请求 `POST /api/auth/forgot-password` 或 `POST /api/auth/reset-password`（携带有效 CSRF）均返回 HTTP 503 和 `AUTH_PASSWORD_RECOVERY_UNAVAILABLE`，不发送邮件、不生成或消耗令牌、不更新密码。内部密码重置实现暂时保留，不对外开放。

### 创作与发布

- 2D 和 3D Viewer 均可用；配置草稿不会直接改变访客公开版本。
- 保存草稿、发布、版本历史和回滚行为有真实 API 与浏览器证据。
- 创作者可以预览草稿：工作台签发 15 分钟预览令牌，Viewer 以 `?preview=` 打开草稿馆和配置草稿；令牌不写入公开 URL、canonical 或分享链接。
- 无预览令牌时 DRAFT/ARCHIVED 对访客 404；发布前至少有一张 READY 照片才对外展示。
- 配置 JSON 有 schema、大小和数值范围校验。

### 分享与交付体验（WP-7 验收路径）

1. **分享交付面板与访问模式**：展厅发布后点击「分享」打开 `ShareDeliveryPanel`，正确显示相册访问模式（PUBLIC / PRIVATE / PASSWORD）。
2. **相册密码设置与清除**：PASSWORD 模式下，OWNER 可在面板中设置或清除访问密码（校验至少 6 位）；访客进入时输入正确密码解锁 30 分钟临时会话。
3. **访客下载权限联动**：面板中只读展示「访客下载照片」权限状态（默认关闭），点击直达展厅配置修改；开启后访客端 Lightbox 展示下载按钮（下载 medium 画质），关闭后隐藏。
4. **分享链接生成与交付确认态**：选择有效期（7/30/90/永久），点击「生成交付链接」，成功进入交付确认态，展示完整链接、剩余时间、一键复制与交付说明。
5. **已有链接管理与访问记录**：列表呈现所有有效、已过期与已撤销的分享链接，包含创建时间、剩余有效时间、最近访问时间（未访问显示「尚未访问」）；点击「撤销链接」弹出 ConfirmModal 二次确认，撤销后该链接立即失效拒绝访问。

### Viewer 兼容与性能

- WebGL 初始化失败自动切换 2D 并显示可理解提示。
- 远景使用 medium，近景使用 texture；资源按视野加载，切换无明显闪烁。
- 低 FPS 持续后按阶梯关闭粒子、Bloom、Fog 和高 DPR，并具备防抖。
- 3D/2D 多次切换后无监听器、动画帧、纹理和旧 Mesh 泄漏。
- 390px 移动端无横向溢出，单指旋转、双指缩放和触屏标签可用。
- 采集首屏、首张照片、100 张照片、FPS、峰值内存和 2D fallback 指标。

## 历史相册 V1 发布验收门槛

个人相册 V1 只有在以下条件全部满足后才可上线：

1. 注册→创建→上传→处理→整理→配置→预览→发布→分享→访客访问全链路通过。
2. PUBLIC/PRIVATE/PASSWORD 访问矩阵通过，且私密资源无泄露证据。
3. OWNER/EDITOR/VIEWER 不越权；历史权限补证不影响当前上线结论。
4. 任务失败、重试、取消、租约丢失和服务重启有可恢复路径。
5. 任意设备至少可以使用 2D 浏览；3D 失败不会白屏。
6. CI、集成测试、迁移、备份恢复、监控、告警和回滚说明齐备。
7. 生产环境没有默认账号、弱口令、非 Secure Session Cookie 或 demo 内容。
8. 上传失败、队列积压、存储异常和公开访问异常可被发现和定位。

## 历史相册浏览器手工流程（仅隔离兼容环境）

1. 打开 <http://localhost:5173>，注册并登录。
2. 创建相册，确认跳转到 `/app/galleries/{id}`。草稿状态下点「预览展厅」，应打开带 `?preview=` 的访客页而不是「相册空间未找到」。
3. 复制不含 `preview` 的 `/g/{slug}`，确认未发布相册对匿名访客仍 404。
4. 上传多张图片，确认投放后任务中心立即出现排队/完成行，不必刷新页面。
5. 设置封面、标题和顺序，刷新后确认工作区上下文仍存在。
6. 打开配置页：右侧嵌入内部预览或诚实空态（不要出现端口号）；保存草稿后预览更新，发布后再确认无令牌的公开端只显示已发布配置。
7. 用 Esc 关闭新建空间、添加成员和确认删除，焦点应回到触发按钮。
8. 发布相册，创建 7 天/30 天/永久分享链接，复制链接并验证访问。
9. 撤回发布，确认公开端 404/noindex；重新发布后按 visibility 恢复访问。
10. 验证 PRIVATE Token、PASSWORD 错误限流、过期 Session、空相册和不存在 slug。
11. 禁用/模拟不可用 WebGL，确认自动切换 2D；在 390px 宽度检查交互和错误恢复入口。

## M7 历史证据

详细证据见 [`m7-testing-results.md`](m7-testing-results.md)：

- M7.1 配置版本化真实 API、数据库迁移、发布和回滚已通过。
- M7.2 3D TEXTURE WebP 和 2D 跳过 TEXTURE 已通过真实 MinIO/HTTP 验收。
- M7.3 LOD、低 FPS 阶梯降级、WebGL 初始化失败回退尚未形成闭环。
- M7.4 CDN、Meta 社交预览和真实性能基准尚未验收。

## 故障排查

```bash
docker compose -f infra/docker-compose.yml ps
docker compose -f infra/docker-compose.yml logs -f gallery-api
curl -i http://localhost:8088/actuator/health
curl -i http://localhost:9000/minio/health/live
```

如果 API 无法访问，先检查 `infra/.env` 的宿主映射，再检查容器内 8080 监听；如果图片地址不可达，检查 `STORAGE_PUBLIC_ENDPOINT`、反向代理和对象存储签名策略。

## 历史相册补证

历史相册的浏览器、并发和升级证据见 [V1 里程碑](personal-album-v1-plan.md)。当前开发按[作品阶段验收](vie-p0.md)和[发布边界](product-cutover.md)执行。
