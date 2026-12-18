# 改一道翼缘 · 本地原型

依据[功能规格](../specs/2026-12-18-vie-lightwing-experiment-design.md)。用户已要求先体验本地原型，暂不组织纸卡研究。沿用 Vue、Three.js 与 Playwright，直接在 main 工作区执行，保留已有修改，不发布。

## 设计与约束

桌面左侧编辑，右侧完整双翼。竖屏上方看蝶，下方选点与试飞。沿用原作衬线标题和无衬线控件。深蓝 #04090f 衬底，暖白 #fffaf1 正文，金 #efce94 标记当前点，冰蓝 #92dcff 标记参考边。直接用锚点投影指示变化，避免侧栏堆叠参数。编辑器按需加载。默认发布构建不展示原型。

## 执行

- [x] 在 `apps/gallery-viewer/test/memoryScenes.test.ts` 先验证九种组合、#149 和 #179、鳞片、线框与原作恢复。运行 `node scripts/test-viewer-unit.mjs apps/gallery-viewer/test/memoryScenes.test.ts`，确认旧实现不改变锚点。
- [x] 在 `src/scenes/MemoryLife.ts`、`types.ts` 给固定实验增加可选轮廓输入，按两个点的三档更新网格和实例矩阵。通过 `src/art/LightwingStage.ts` 使用独立事件，不扩展 W1/W2。重复单测。
- [x] 在 `apps/gallery-viewer/e2e/wing-editor.spec.ts` 验证两条入口、取消、一步历史、姿态切换、减少动态、转屏、焦点与中断。确认入口测试先失败。
- [x] 在 `src/art/Artwork.vue`、`WingInspection.vue` 和 `artwork.css` 接入 `WingEditor.vue`。以固定帧折角 0° → −25° → 0° 试飞 1.2 秒，保留原时钟与对照分界。
- [x] 运行 `npm run test:viewer:unit`、Viewer 类型检查、默认构建和 Playwright 兼容回归。检查重复进出、窄屏遮挡、键盘串键、拖动中断和 WebGL 恢复。在 P1 单列本机证据和未验范围，交付可直接打开的本地地址。

首次单测得到 1 种轮廓，目标为 9 种。首次浏览器用例未找到入口。完成后两者均通过，详见 [P1 本地记录](../../vie-p1.md#改一道翼缘本地原型)。原作入口采用右上方文字按钮，避免占用竖屏下方手势区。离线原型单独生成，普通演示文件保持独立。
