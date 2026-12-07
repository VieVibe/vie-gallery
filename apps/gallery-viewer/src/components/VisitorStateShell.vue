<template>
  <main class="visitor-state">
    <header class="state-brand green-flow ripple-surface"><img src="/favicon.svg" width="28" height="28" alt="" /><span>阳光明媚</span></header>
    <section class="state-content ripple-surface"><slot /></section>
  </main>
</template>

<style scoped>
.visitor-state { display: grid; grid-template-rows: auto 1fr; align-items: center; min-height: 100svh; background: var(--editorial-paper); color: var(--editorial-ink); }
.state-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 64px;
  padding: max(10px, env(safe-area-inset-top)) var(--editorial-gutter) 10px;
  border-bottom: 1px solid var(--editorial-line);
  position: relative;
  background-color: var(--green-surface);
  font: 700 1.1rem/1.4 var(--font-sans);
}
.state-brand img { flex: 0 0 auto; }
.state-content {
  position: relative;
  width: min(480px, calc(100% - 2 * var(--editorial-gutter)));
  margin: 36px auto max(36px, env(safe-area-inset-bottom));
  padding: clamp(22px, 4vw, 42px);
  border: 1px solid var(--editorial-line);
  border-top: 4px solid var(--editorial-accent);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 16px 36px -26px #242a3b5c;
}
.state-content :deep(.state-icon) { display: inline-grid; place-items: center; width: 46px; height: 46px; margin-bottom: 18px; border-radius: 8px; background: var(--editorial-selected); color: var(--editorial-accent); }
.state-content :deep(h1) { margin-bottom: 12px; font: 500 clamp(27px, 4vw, 36px)/1.28 var(--editorial-display); overflow-wrap: anywhere; text-wrap: balance; }
.state-content :deep(.state-description) { color: var(--editorial-muted); font-size: 14px; line-height: 1.8; }
.state-content :deep(.state-action) { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 48px; margin-top: 22px; padding: 12px 22px; border-radius: 8px; background: var(--editorial-accent); color: #fff; font-size: 14px; font-weight: 600; transition: background .18s; }
.state-content :deep(.state-action:hover:not(:disabled)) { background: var(--editorial-accent-hover); }
.state-content :deep(.state-action:disabled) { opacity: .5; }
@media (prefers-reduced-motion: reduce) { .state-content :deep(.state-action) { transition: none; } }
</style>
