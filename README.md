# VIE · 记忆的形状

**The Shape of Memory** 是为个人博客创作的交互式数字艺术作品。公开入口目前只展出光之生命的光翼蝴蝶。先以可跳过的黑场序幕进入作品，点一侧翅膀让光漾开，点蝶身看双翼一起亮两次，点空白或拖动引它飞近。点「解构作品」，从最终画面逐层回到曲线和原始坐标，查看该帧的 Shader、数学原理、渲染统计和工程取舍。

## 工作区边界

公开作品只有网页光翼蝴蝶（`/g/art/memory`），包括交互、解构和翼缘编辑器。抖音兴趣卡即使复用同一只蝴蝶，也属于独立产品：源码、平台工具、素材和验收记录请放在 Gallery 以外的专用工作区，不放进本仓库或本地缓存。

本仓库另保留线上私人存储区及其访问控制，以及发布流程所需的历史兼容代码；它们不是公开作品入口。

## 当前开发主线

先读[作品方向与取舍](docs/vie-vision.md)，再按 [P0 清单](docs/vie-p0.md)开发和验收。当前先打磨一只蝴蝶。时间之门、影像交响和光之生命的其他形态暂不展出，源码及素材保留。

[产品定位与创意实验室](docs/vie-product-direction-and-lab-spec.md)说明观众、技术读者与作者各自能从作品中得到什么。默认发布构建向访客提供[《改一道翼缘》](docs/vie-p1.md#改一道翼缘本地原型)：进入实时作品后自行选择，草稿不上传、不覆盖原作。

在仓库根目录运行以下命令即可单独体验作品。无需启动 API、管理端或数据库。

```bash
npm ci
npm run dev:viewer
```

打开 [VIE 本地作品](http://localhost:5174/g/art/memory)。博客用[实机封面](docs/screenshots/vie-lightwing.jpg)链接到作品站点的 `/g/art/memory`。接入示例与可复现的技术演示见[光翼开发手记](docs/vie-wing-study.md)。

[直接打开本地《改一道翼缘》](http://127.0.0.1:5174/g/art/memory?wing=edit)，也可以跳过序幕后点右上角入口。拖动任一侧的圆点，拉出长尾。切到「染色」在翅膀上画几笔，点「试飞」用指尖引路，或点「放飞」保存到此浏览器并回到原作场景。标题下的选择框可以切回原作或选取之前的蝴蝶。若要离线体验原型，运行 `node scripts/build-artwork-offline.mjs --wing-prototype`，打开 `.cache/artwork/VIE-WingEditor.html`。

![光之生命，一只由程序鳞片与光丝生成的蓝金色蝴蝶](docs/screenshots/vie-lightwing.jpg)

离线演示可运行 `node scripts/build-artwork-offline.mjs`。用浏览器打开生成的 `.cache/artwork/VIE-Lightwing-Procedural.html`，即可在没有网络时操作光翼、查看六层解构和重现实验。文件包含程序渲染代码和作品静帧，不含相册素材，独立于发布目录。

## 私人空间与历史相册归档

仓库和包名沿用 `vie-gallery`。新版只提供公开作品和独立的婚纱原片空间；作品免登录，主动进入 `/app/private-space` 才要求登录。旧在线相册不开放，源码与数据仅供兼容回归和回滚，详见[下线验收与回滚](docs/product-cutover.md)。

个人相册 V1 于 2026-09-12 完成[签字验收](docs/v1-ready-signoff.md)。[相册改造设计](docs/superpowers/specs/2026-11-23-album-experience-design.md)记录既有创建、发布、分享和阅读流程。

历史规划文档：
- [`docs/personal-album-v1-plan.md`](docs/personal-album-v1-plan.md)：个人相册 V1 总规划（已完成）
- [`docs/v1-closeout-execution-tasks.md`](docs/v1-closeout-execution-tasks.md)：V1 收口执行清单（已完成）
- [`docs/personal-album-v1-next-tasks.md`](docs/personal-album-v1-next-tasks.md)：V1 后长期任务清单（参考）

### V1 签字时的阶段状态

- M3.5 公开访问稳定化：核心完成。
- M4 发布与 SEO：核心完成。
- M5 成员与授权：核心完成。
- M6 上传任务中心：完成并通过真实环境验收。
- M6.5 发布前硬化：完成；账户密码恢复已闭环（WP-9）。
- M7.1 配置版本化：已完成真实环境验收。
- M7.2 TEXTURE 与资源变体：已完成真实环境验收。
- M7.3 Viewer 性能与兼容：部分完成（LOD / 低 FPS 阶梯降级 / WebGL 回退属 V1 后）。
- M7.4 CDN 与社交预览：未完成（V1 后）。
- **M7.5 综合回归：✅ 已完成（2026-09-12，本机 Docker + 自动化门禁）**。

M7 历史证据见 [`docs/m7-testing-results.md`](docs/m7-testing-results.md)。V1 Ready 以 `v1-ready-signoff.md` 为准。

## 历史兼容路径（非上线入口）

```text
注册或登录 → 我的相册 → 填写名称创建相册 → 添加照片 → 预览 → 发布并分享
                                                       └─ 空间展示 → 调整编排或管理配置版本
```

访客路径：

```text
/g/:slug                  公开相册，或凭密码进入的相册
/s/:code                  专属短链接
/g/:slug?t=<token>        凭现有专属分享链接进入
```

创作者内部预览：

```text
POST /api/galleries/{id}/preview-token
→ /g/:slug?preview=<token>     15 分钟内可看草稿馆和当前配置草稿
```

在隔离兼容环境中，未发布相册对无预览令牌的访客返回 404，PRIVATE 相册只向持有有效分享令牌的访客开放。这套历史访问规则和独立私人档案的授权相互分离。

## 主要目录

```text
apps/
├── gallery-api/       # Spring Boot 多模块 API
├── gallery-admin/     # 私人档案入口，保留旧工作台源码
└── gallery-viewer/    # 公开作品、Three.js 引擎与隔离相册源码
packages/
└── gallery-contracts/ # 前后端共享 TypeScript 契约
infra/                 # Docker Compose、Nginx 和本地依赖
docs/                  # 当前规划、测试证据和历史归档
```

## 历史相册 API 索引（仅隔离兼容环境）

分享海报的使用方式、访问规则和接口见 [海报创作说明](docs/share-poster-studio.md)。

管理端：

```text
POST /api/auth/register
POST /api/auth/login
POST /api/auth/logout
GET  /api/me
GET  /api/me/workspaces
GET  /api/galleries
GET  /api/galleries/{id}
POST /api/galleries
POST /api/galleries/{id}/photos
GET  /api/galleries/{id}/photos
PATCH /api/photos/{id}
DELETE /api/photos/{id}
POST /api/galleries/{id}/preview-token
POST /api/galleries/{id}/publish
POST /api/galleries/{id}/unpublish
POST /api/galleries/{id}/share-links
GET  /api/galleries/{id}/share-links
DELETE /api/share-links/{id}
GET  /api/galleries/{id}/viewer-config
PUT  /api/galleries/{id}/viewer-config
POST /api/galleries/{id}/viewer-config/publish
GET  /api/galleries/{id}/viewer-config/versions
POST /api/galleries/{id}/viewer-config/rollback
GET  /api/galleries/{id}/photo-tasks
```

管理端“我的空间”页可通过“当前工作区”选择器切换个人或受邀工作区。`GET /api/me/workspaces`
返回当前账户的有效工作区及对应角色；管理 API 使用 `X-Workspace-Id` 请求头选择工作区，
不传时仍使用默认工作区。服务端每次请求都会重新校验成员身份与角色。
选择保存在当前标签页的会话存储中，刷新后保留，各标签页独立；已移除的成员在刷新时回到默认工作区。

公开端：

```text
GET  /api/public/g/{slug}
POST /api/public/g/{slug}/unlock
GET  /api/public/g/{slug}/photos?page=0&pageSize=50
GET  /api/public/g/{slug}/viewer-config
```

公开端可通过 `X-Preview-Token` 或 `?preview=` 携带创作者预览令牌。有效令牌可读取对应草稿馆的照片和当前配置草稿；过期、错馆或缺失令牌时，未发布相册仍按不存在处理。公开照片和 `photoCount` 只包含 `READY` 且未软删除的照片。新分享链接统一使用 query Token；Viewer 暂时兼容旧的 `token` 参数和 `#s=` 格式。

## 历史相册服务（隔离兼容验证）

要求：Docker Compose、Java 17、Node.js 20+、npm、curl；ImageMagick 仅用于 CLI 测试生成测试图片。

```bash
# 构建后端（从仓库根目录）
cd apps/gallery-api
mvn -DskipTests package

# 启动 MySQL、Redis、MinIO 和 API
cd ../../infra
docker compose up -d

# 启动 Admin 与 Viewer（另开终端）
cd ..
bash start-frontend.sh
```

本地宿主端口由 `infra/.env` 控制，当前默认值如下：

| 服务 | 地址 | 说明 |
| --- | --- | --- |
| API | <http://localhost:8088> | 宿主端口；容器内部为 8080 |
| Admin | <http://localhost:5173> | 创作者工作台 |
| Viewer | <http://localhost:5174> | 公开展示端 |
| MySQL | `localhost:3307` | 宿主端口；容器内部为 3306 |
| Redis | `localhost:6379` | Session 和任务状态 |
| MinIO API | <http://localhost:9000> | 本地对象存储 |
| MinIO Console | <http://localhost:9001> | 对象存储控制台 |

如果修改 `infra/.env`，同步设置 `API_BASE`、`ADMIN_UI`、`VIEWER_UI` 或让脚本读取对应环境变量。

生产部署要求 Docker Engine 28 或更新版本，以确保仅绑定本机的服务端口不能被同网段主机访问。生产 Nginx 应直接面向访客；如需放在 CDN 或负载均衡器后，须先配置可信代理的真实客户端地址。数据库、Redis、API 和管理控制台仅监听本机，远程维护需通过安全隧道。

## 测试与验收

在仓库根目录按[测试指南](docs/testing-guide.md)验收。触及共享渲染或嵌入预览还需执行隔离环境下的管理端回归。

```bash
npm run verify:full
npm --workspace apps/gallery-viewer run test:e2e
```

应用或基础设施变更推到 `main` 会触发生产部署。Quality 工作流手动运行，发布前核对[路由边界和回滚条件](docs/product-cutover.md)。不要发布隔离兼容构建。

## 文档入口

- [临时私人空间：原件无损保存、专用账号、启用与导出核验](docs/private-space.md)

### 当前开发
- [作品定位与路线图](docs/vie-vision.md)
- [产品定位、功能取舍与案例研究](docs/vie-product-direction-and-lab-spec.md)
- [《改一道翼缘》候选规格、研究脚本与数值依据](docs/superpowers/specs/2026-12-18-vie-lightwing-experiment-design.md)
- [P0 执行与验收](docs/vie-p0.md)
- [P1 技术解构与参数实验](docs/vie-p1.md)
- [博客封面、接入示例与开发手记](docs/vie-wing-study.md)
- [`docs/testing-guide.md`](docs/testing-guide.md)：测试和验收指南
- [`docs/operations-recovery.md`](docs/operations-recovery.md)：运维恢复手册

### V1 验收与规划
- [`docs/v1-ready-signoff.md`](docs/v1-ready-signoff.md)：V1 Ready 验收报告（2026-09-12）
- [`docs/personal-album-v1-plan.md`](docs/personal-album-v1-plan.md)：个人相册 V1 总规划
- [`docs/personal-album-v1-next-tasks.md`](docs/personal-album-v1-next-tasks.md)：V1 后长期任务清单

### 技术与历史
- [`docs/m7-testing-results.md`](docs/m7-testing-results.md)：M7 测试证据
- [`docs/security-verification-v1.md`](docs/security-verification-v1.md)：安全验证记录
- [`docs/archive/README.md`](docs/archive/README.md)：历史资料归档
- [`CONTRIBUTING.md`](CONTRIBUTING.md)：提交与协作约定

历史阶段的设计和故障记录位于 `docs/archive/`，不作为当前 API、端口、产品状态或开发步骤依据。
