# VIE · 记忆的形状 | 文档导航

**The Shape of Memory** 是为个人博客创作的交互式数字艺术作品。访客能用手势让影像变形、穿越画面、奏出和弦。后续的技术解构将展示这些交互背后的图形算法和工程取舍。

## 从这里开始

| 要回答的问题 | 去哪里找 |
| --- | --- |
| 为什么做这件作品？哪些需求适合进入主线？ | [作品方向与路线图](vie-vision.md) |
| 这一阶段做什么？怎样判断体验达标？ | [P0 执行与验收](vie-p0.md) |
| 这次改动要跑哪些检查？ | [测试与验收指南](testing-guide.md) |
| 如何本地运行、提交和发布？ | [项目入口](../README.md) · [贡献指南](../CONTRIBUTING.md) · [仓库工作约定](../AGENTS.md) |
| 如何处理故障和恢复数据？ | [运维恢复手册](operations-recovery.md) |

### 作品与相册的边界

- 个人博客指向独立作品入口 `/g/art/memory`。P0 聚焦入口、序幕和现有三个世界的精修。
- 原有相册沿用 `/g/:slug`，保留平面阅读、按需进入 3D、分享权限和创作者预览。相册维护可查[相册体验设计](superpowers/specs/2026-11-23-album-experience-design.md)。
- 涉及公共渲染器时，两条路径都需要验证。P1 的技术解构与实验室、P2 的新世界与导出留在[作品路线图](vie-vision.md)，按阶段推进。

## 技术背景

下列资料记录各次设计和当时的测试结果。核对现状时，请结合当前代码和[测试指南](testing-guide.md)复测。

| 主题 | 资料 |
| --- | --- |
| 影像形态、空间穿越、手势与声音 | [三个影像世界](superpowers/specs/2026-12-03-memory-worlds-design.md) · [实现与验收记录](memory-worlds-validation.md) |
| 各世界的章节、节奏和视觉处理 | [多章节演化](superpowers/specs/2026-12-07-memory-world-chapters-design.md) · [光感、形变与爆发](superpowers/specs/2026-12-08-spatial-effects-design.md) |
| 创作者工作台及历史配置 | [实时预览](superpowers/specs/2026-09-09-config-live-preview-design.md) · [配置版本管理](superpowers/specs/2026-10-08-viewer-config-version-management-design.md) |
| 早期照片处理与性能验证 | [照片效果设计](photo-effects-redesign-2026-10-16.md) · [手动验收清单](viewer-effects-performance-acceptance.md) |

## 个人相册 V1 历史资料

以下优先级与勾选状态只适用于原相册计划。维护相册时可以追溯当时的需求与承诺。

- **验收依据**　[V1 签字报告](v1-ready-signoff.md) · [安全验证](security-verification-v1.md) · [M7 测试证据](m7-testing-results.md)
- **设计与实施**　[V1 总规划](personal-album-v1-plan.md) · [第三阶段实施](superpowers/plans/2026-09-10-personal-album-v1-phase-3-implementation.md) · [收口清单](v1-closeout-execution-tasks.md) · [管理端登录](superpowers/specs/2026-09-08-admin-login-immersive-design.md)
- **旧任务安排**　[2026 年 9 至 10 月路线图](v1-post-one-month-roadmap.md) · [第一周方案](week1-implementation-guide.md) · [V1 后续任务库](personal-album-v1-next-tasks.md)
- **更早阶段与故障分析**　[归档目录](archive/README.md) · [2026 年 9 月 API 健康检查处置记录](api-health-final-resolution.md)

## 维护约定

1. 修改作品定位、受众或阶段优先级时更新[作品方向](vie-vision.md)，在对应实施文档记录范围、验证方法和取舍。历史计划中的编号只在原文档内使用。
2. 修改入口、功能或降级策略时同步更新[测试指南](testing-guide.md)，在对应验收记录中写明日期、环境、复现步骤、证据与未覆盖项。
3. 保留里程碑验收结论。过期的规划在开头标注适用期和后续方向，归档时同步修复引用。提交前用 `npm run check:docs` 检查相对链接。

### 规划和验收记录模板

新提案可以直接在所属阶段文档中回答以下问题，方便后来者追溯决策。

```markdown
## 改动名称

- 所属阶段与目标
- 访客做了什么，画面或声音怎样回应
- 想展示的技术，以及选择这种实现的理由
- 影响的入口、需要保留的行为和本次不做的内容
- 验收条件

### 验收记录

- 日期、版本、设备与浏览器
- 操作步骤及预期结果
- 实际结果与证据（截图、帧率测量或测试日志）
- 结论、已知限制和待验证项
```
