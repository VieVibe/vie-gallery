# 3D 组合特效实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为三个现有世界加入有层次的光感、连续形变和短促爆发。

**Architecture:** 保留现有场景和章节调度。各场景负责自己的形变和事件时间；固定缓冲区承载光迹。通过 SceneContext 的动态质量读取让已创建场景跟随降级，不重建照片。

**Tech Stack:** Vue、TypeScript、Three.js、node:test、Playwright；不新增依赖。

**Spec:** [已确认设计](../specs/2026-12-08-spatial-effects-design.md)

## Global Constraints

- 在 main 直接工作；不推送生产，不修改 Flyway。
- 每组最多 24 张授权素材；每场景新增光迹端点不超过 192，低画质最多 64。
- 新增绘制调用不超过 3，总调用保持少于 40；固定资源、切换释放。
- 六章演化、暂停、减少动态、手机构图、分享和预览均保留。

## Review Focus

- 暂停正好发生在爆发峰值时，光效时间和几何须一起冻结。
- 持续或重复触发不能累积对象、放大亮度或越过缓冲区。
- 运行中画质降级须立即减少新增效果规模，不能仅在首次构造生效。
- 减少动态在播放中切换时，不能残留运动光迹；静态操作仍可用。
- 穿越跨页或重置时，新增光迹不能泄露上一幕状态。

### Task 1: 基线与有限光迹

**Files:** `apps/gallery-viewer/src/scenes/types.ts`、`apps/gallery-viewer/src/plugins/CollectionStagePlugin.ts`、`apps/gallery-viewer/src/scenes/EffectTrails.ts`、`apps/gallery-viewer/test/effectTrails.test.ts`。

**Interfaces:** `SceneContext.getQuality?(): 'low' | 'mid' | 'high'`；`createEffectTrails(parent, color, getQuality)` 返回固定容量的 `object`、`positions`、`commit(energy, reducedMotion)`、`dispose()`，最多 96 段光迹。只共享缓冲区和质量控制，不共享场景编排。

- [x] 运行现有 memoryScenes/collectionStage 单元与 memory-worlds 浏览器基线，保存截图与日志。
- [x] 新测试检查默认 192 / low 64 顶点上限、动态降级、能量钳制、减少动态隐藏、复用资源、释放事件；先运行确认失败。
- [x] 实现固定缓冲区、顶点渐隐颜色及质量读取，运行同一测试确认通过。

### Task 2: 三个场景的组合效果

**Files:** `MemoryLife.ts`、`PhotoSymphony.ts`、`MomentPortal.ts`、`test/memoryScenes.test.ts`。

**Interfaces:** 沿用 `MemoryScene`，消费 Task 1 的光迹与动态质量读取。场景内更新位置，时间仅来自非零播放 delta。

- [x] 添加统一场景测试：操作后光迹可见、两秒内收束（穿越按进度衰减）、零 delta 冻结、减少动态隐藏、重置清空、重复触发不增加场景对象、运行中低画质限制。先运行确认新增断言失败。
- [x] 生命体增加分层转场权重、释放传播、径向光迹及呼吸光晕；保留六章回环边界。
- [x] 交响增加沿队列传播的光脉冲、手势局部弯曲、和弦光迹与笔迹尾光；限制短促爆发时长。
- [x] 穿越增加入口光晕、通道纵深光迹及依进度展开；换幕前消退，重置和直接选择照片清理效果。
- [x] 运行 `node scripts/test-viewer-unit.mjs apps/gallery-viewer/test/effectTrails.test.ts apps/gallery-viewer/test/memoryScenes.test.ts apps/gallery-viewer/test/collectionStage.test.ts`，全部通过。

### Task 3: 视觉验收与回归

**Files:** `apps/gallery-viewer/e2e/spatial-effects.spec.ts`、本计划验收记录。

- [x] 使用同一真实照片 fixture，在桌面和 375/390px 保存初始、高潮、收束及转场截图；播放完整章节周期并记录帧耗时、绘制调用、纹理与几何数量。
- [x] 验证六次穿越、跨页、暂停、减少动态、运行时质量变化及重复切换资源稳定。
- [x] 运行 `npm run verify` 和全部 Viewer Playwright 测试，记录不能运行的检查。
- [x] 按 requesting-code-review 做一次独立最终审查，修复重要问题并运行针对性回归。
- [x] 更新验收记录，检查最终 diff，完成交付。保留本地改动供用户审阅，不推送。

## 执行记录

- 用户已明确要求按方案开始实现，直接在本会话执行，不再重复请求计划批准。
- 基线：`bb5ae05`；初始工作区仅有本次设计文档。
- 变更范围是已有三个场景的局部增强；共用光迹工具仅承载实际重复的固定缓冲区与质量控制。
- Task 1 complete：原有场景/插件 18 项单元测试通过；基线浏览器 2 项通过。光迹工具测试先因模块缺失失败，后 2 项通过。
- Task 2 complete：场景及插件新增 4 项断言先失败，接入效果后相关 24 项测试通过，Viewer 类型检查通过。
- 独立审查发现一项 Important：交响在拖动后暂停时，悬停坐标仍改变残余形变。新增失败测试确认后，用独立播放采样坐标冻结形变；保留减少动态模式的静态绘画输入。修复后场景 14 项通过，完整 verify 的 Admin 19 项及 Viewer/契约 139 项通过，类型检查、文档检查和前端构建均通过。无遗留 Minor。
- 视觉验收：实际 Viewer 已保存桌面、375/390px 的初始/爆发/收束截图。补充直接渲染生产场景模块的 36 张窄屏六章截图，确认主体与通道出口可见；这些图片用于构图，不作为引擎性能证据。
- 实际 Viewer 受控时钟验收通过：生命体与交响各播放 216 秒（两轮），每轮末几何体数量均为 4、纹理驻留均为 24；穿越完成七次，照片索引依次推进 1–7；三个世界反复切换三轮，几何体数量分别稳定在 4/5/4。爆发期间的额外几何体由单独浏览器回归检查。
- 本地原始证据位于 `.cache/spatial-effects/`：`baseline-measured` 为基于 `bb5ae05` 三个原始场景的同条件测试，`verified-browser` 为最终浏览器截图与逐帧样本，`cycles/cycles.json` 为受控时钟长循环记录，`narrow-chapters` 为逐章窄屏取景。临时基线服务通过 Vite 加载旧版本源文件，不回退或覆盖工作区代码。
- 受控时钟缩放窗口时部分截图发生画布清空的采集时序问题，不采用这些窄屏截图作为通过证据；使用正常时钟的完整 Viewer 爆发截图以及独立生产场景逐章取景补证。长循环数值断言不受该截图问题影响。
- 尚未执行：实体手机 GPU、发热/耗电及真实网络性能测试；此次使用 Windows 上的本地 Chromium 与模拟窄屏。未变更后端或迁移，因此未重复后端测试。本次不推送、不触发生产部署。
- 暂停截图测试曾在自动降画质时失败：trace 显示暂停后再次请求照片纹理，且该请求可能在就绪检查之后才开始。测试现独立断言播放时间冻结，仅在质级变化或纹理仍加载时重新取样；相同稳定质级的图像差异仍直接失败。补充 WebGL 初始化不可用时保留平面照片的回归。
- Task 3 complete：最终完整 Viewer Playwright **53/53 通过**（`e2e-verified.log`，2.6 分钟）；包括暂停后悬停、爆发后反复切换的 GPU 几何释放、WebGL 初始化失败回退。`npm run verify` **通过**：Admin 19 项 + Viewer/契约 139 项单元测试、文档链接、全部前端类型检查与构建。仅有 Three.js 既有的大包构建提示，无新增依赖。`git diff --check` 通过。

### 本机渲染样本

24 张相同照片、1440×960、请求 `mid`，记录真实时钟下从按钮操作到收束的帧样本。基线由 `bb5ae05` 的原始三个场景渲染；修改后取已通过的 `pause-diagnostic` 样本。`cpuRenderMs` 包含场景更新与提交绘制，不是 GPU 帧时间。

| 世界 | 峰值绘制调用：前 → 后 | CPU 中位 / P95：前 → 后（ms） | 样本末有效质级：前 → 后 |
| --- | --- | --- | --- |
| 生命体 | 27 → 28 | 0.7 / 1.1 → 0.9 / 1.5 | mid → mid |
| 穿越 | 4 → 6 | 1.0 / 1.4 → 0.5 / 1.8 | mid → low |
| 交响 | 27 → 28 | 0.8 / 1.1 → 1.0 / 1.6 | mid → low |

新增绘制调用为 1/2/1，均在设计上限内；新增特效不使用照片以外的纹理。自动降画质在后两个样本中触发，因此不能把 CPU 中位数变化解释为同画质性能改善，也不能据此推断实体手机帧率。动态低画质收缩到 64 个端点已有独立测试。
