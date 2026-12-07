# 三种空间动效实施计划

> 使用 test-driven-development 和 executing-plans。直接在 main 开发。

**目标** 交付三种各有六章的 3D 动效，保留现有浏览和互动。

**设计** [多章节演化设计](../specs/2026-12-07-memory-world-chapters-design.md)

- [x] 在 `memoryScenes.test.ts` 用真实 Three.js 场景采样生命体和交响的照片变换，验证六个章节、108 秒回环、过渡接缝、窄屏和减少动态。新测试在旧造型上失败。
- [x] 在 `scenes/chapterTiming.ts` 提供 `chapterAt(seconds: number)`，返回六章的起止索引和从第 12 秒开始的平滑插值。`MemoryLife.ts` 补三种目标造型并复用实例缓冲，接入长按、松手和重置。`PhotoSymphony.ts` 让照片和引导线共用六种曲线，保留独立笔迹缓冲。
- [x] 在 `memoryScenes.test.ts` 验证单图穿越可遍历六种走廊，`collectionStage.test.ts` 验证跨页与请求失败时造型和实际照片顺序。旧通道和旧的跨页行为未通过新测试。
- [x] 在 `MomentPortal.ts` 用章节调整通道横截面、路径和光线。在 `scenes/types.ts` 和 `CollectionStagePlugin.ts` 承接章节状态，维持最多 24 张照片窗口及两张完整纹理预算。跨页失败时保留原照片，成功后推进章节。
- [x] 运行 `npm run verify` 和 Viewer Playwright。对比桌面和窄屏的章节及过渡，完成独立代码审阅。
- [x] 核对 Admin Playwright 全套结果并在本地 main 提交实现。

## 验收记录

- `npm run verify` 通过，Admin 19 项和 Viewer/契约 132 项单测通过，文档链接、类型检查及生产构建通过。
- Viewer Playwright 50 项通过，覆盖普通相册按需启动 3D、分享和创作者预览、减少动态、500 张分页与纹理预算、穿越跨页失败重试。另用禁用 WebGL 的 Chromium 在 390px 验证平面回退和首张照片浏览。
- Admin Playwright 132 项通过，包含真实嵌入预览在三个世界间切换并复用照片。
- 使用 24 张照片位与 7 个图片样本在 Chromium SwiftShader 采样 1440×960、390×844 的六章及过渡，生命体与交响各模拟两个完整轮回，穿越采样两轮共 12 次。场景独立绘制分别维持 27、4、27 次调用及各 4 个几何体。桌面 CPU 更新均值按生命体、穿越、交响的顺序约为 0.21 → 0.21、1.35 → 0.95、0.50 → 0.37 ms。该测量不含真实设备的 GPU、纹理上传或最终帧率。
- 移动端构图已通过浏览器截图和场景投影检查。尚无手机实机帧率、生产真实账号链路和持续真实 GPU 性能数据。
