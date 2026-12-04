# Memory Worlds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Replace the existing 3D designs with the approved living memory, photographic portal and gesture instrument.

**Architecture:** Keep the lazy viewer entry, access state and resource pool. Replace spatial configuration choices and scene rendering with three bounded, independently disposable scene factories; simplify the controls around their gestures.

**Tech Stack:** Vue 3, TypeScript, Three.js, Node test runner, Playwright, existing Java config validator.

**Spec:** [memory-worlds-design](../specs/2026-12-03-memory-worlds-design.md)

## Global Constraints

- Work directly on main; no branches, worktrees or production push.
- Applied Flyway migrations are immutable.
- Ordinary album startup is independent of the spatial engine.
- Only real photos authorized by the current gallery are materials; preserve share/preview access and download permission.
- Only memory-life, moment-portal and photo-symphony are selectable. Read legacy IDs through a deterministic mapping.
- At most 24 source photos per scene group; finite instanced geometry and pooled textures.

## Review Focus

- Loading a saved legacy configuration must open one of the three new scenes rather than fail validation.
- Append pagination must preserve the current scene until the user advances and expose later photos.
- Fast scene changes or exiting 3D while textures load must not restore a disposed scene.
- Reduced motion and a 320px viewport must keep all core actions operable.
- Shared/private/preview photos must keep their existing authorized media URLs and request credentials.

### Task 1: Shared configuration and compatibility

Files: packages/gallery-contracts/src/{curatedStyles,photoEffects,viewerPresets}.ts; packages/gallery-contracts/test/spatialPresets.test.ts; Java ViewerConfigValidator and its test.

Interfaces: SPATIAL_PRESETS exposes exactly three entries; SpatialPreset is their ID union; resolveSpatialPreset maps legacy configurations to those IDs; applySpatialPreset preserves nonvisual permissions.

- [x] Add tests for exactly three choices, new IDs, legacy mapping, round-trip and permission preservation; run them and observe failure.
- [x] Implement the definitions/default/mapping and allow the three IDs in backend config validation.
- [x] Run focused contract and Java validation tests; expected PASS.

### Task 2: Three scene implementations and resource adapter

Files: apps/gallery-viewer/src/scenes/*; spatial scene plugin/ViewerEngine integration; tests for scene state, resource lifetime and pagination.

Interfaces: factory context supplies Three scene/camera, current texture slots, instanced-photo helper and status/index callbacks; factory exposes update, resize, action, refreshTextures and dispose. Plugin routes stage actions and pointer gestures, maintains a bounded source-photo group and owns optional audio.

- [x] Add behavioral checks for transformations, portal advancement, persistent strokes, reset/disposal and group bounds; observe failure.
- [x] Port the approved procedural scenes to typed modules with real texture refresh and no embedded sample assets.
- [x] Replace the old spatial renderer and its exclusive helpers; preserve shared texture loading, fallback and lifecycle behavior.
- [x] Run focused tests and browser checks; expected no stale resources, valid scene changes and finite transforms.

### Task 3: Viewer and creator controls

Files: apps/gallery-viewer/src/App.vue and stage styles/components; apps/gallery-admin/src/views/GalleryConfigPanel.vue and obsolete design controls; relevant E2E specs.

Interfaces: only the three approved IDs cross scene selection; viewer sends play/pause/reset/primary/sound actions and receives status. Existing preview messages and pagination requests remain the access boundary.

- [x] Add E2E coverage for the three choices and gestures, creator default preview, legacy links and ordinary album startup.
- [x] Replace old design menus and individual-photo stage controls with the approved artwork interface; remove obsolete renderer/UI files once no callers remain.
- [x] Verify desktop, mobile, reduced motion, pagination, share and preview behavior.

### Task 4: Review and delivery

- [x] Run npm run verify and applicable Java tests; run relevant viewer/admin E2E checks.
- [x] Visually inspect each scene before and after its primary gesture and narrow-screen layout.
- [x] Review the complete diff and resolve material findings; record unavailable checks and any remaining limits.
- [x] Leave the implementation on main for review, without a deployment push.
