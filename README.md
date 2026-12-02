# 阳光明媚

阳光明媚面向个人和摄影创作者。上传、整理照片后即可发布相册，通过链接分享给访客。相册以封面和连续阅读为主，并提供空间漫游。仓库与内部包名为 `vie-gallery`。

## 当前阶段

**个人相册 V1 Ready 已于 2026-09-12 签字验收通过**，验收报告见 [`docs/v1-ready-signoff.md`](docs/v1-ready-signoff.md)。

**当前产品方案**见[相册改造设计](docs/superpowers/specs/2026-11-23-album-experience-design.md)，涵盖创建、发布、分享和访客阅读。

历史规划文档：
- [`docs/personal-album-v1-plan.md`](docs/personal-album-v1-plan.md)：个人相册 V1 总规划（已完成）
- [`docs/v1-closeout-execution-tasks.md`](docs/v1-closeout-execution-tasks.md)：V1 收口执行清单（已完成）
- [`docs/personal-album-v1-next-tasks.md`](docs/personal-album-v1-next-tasks.md)：V1 后长期任务清单（参考）

### 阶段状态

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

## 当前用户路径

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

未发布相册对无预览令牌的访客仍返回 404。当前 PRIVATE 语义是“仅持有有效分享 Token 的访客可访问”；登录用户直接访问 PRIVATE 属于上线后的后期能力。

## 主要目录

```text
apps/
├── gallery-api/       # Spring Boot 多模块 API
├── gallery-admin/     # Vue 3 + TypeScript 创作者工作台
└── gallery-viewer/    # Vue 3 + Three.js 公开展示端
packages/
└── gallery-contracts/ # 前后端共享 TypeScript 契约
infra/                 # Docker Compose、Nginx 和本地依赖
docs/                  # 当前规划、测试证据和历史归档
```

## 当前 API 概览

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

## 本地启动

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

唯一的当前测试入口是 [`docs/testing-guide.md`](docs/testing-guide.md)。常用命令：

```bash
# 后端测试
cd apps/gallery-api && mvn test

# 前端构建
cd ../gallery-admin && npm install && npm run build
cd ../gallery-viewer && npm install && npm run build

# 服务启动后运行当前 API CLI 流程
cd ../..
bash test-mcp-flow.sh
```

V1 Ready 与 M7.5 综合回归已完成；M7.3 性能与兼容仍有后续工作，M7.4 CDN 与社交预览尚未完成。阶段证据与剩余事项见 [`docs/v1-ready-signoff.md`](docs/v1-ready-signoff.md) 和 [`docs/personal-album-v1-next-tasks.md`](docs/personal-album-v1-next-tasks.md)。

## 文档入口

- [临时私人空间：原件无损保存、专用账号、启用与导出核验](docs/private-space.md)

### 当前开发
- **[V1 后一个月任务路线图](docs/v1-post-one-month-roadmap.md)**：当前执行规划（2026-09-17 至 2026-10-17）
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
