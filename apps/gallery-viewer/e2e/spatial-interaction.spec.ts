import { expect, test } from '@playwright/test'
import { mockGallery } from './helpers/mockGallery'

test('spatial hover picks once per animation frame and drops work when the pointer leaves', async ({ page }) => {
  await mockGallery(page, { count: 50 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/g/effects-fixture')
  const canvas = page.locator('.webgl-canvas')
  await expect(canvas).toBeVisible()
  await expect(page.locator('.scene-loading')).toBeHidden()
  const reads = await canvas.evaluate(async element => {
    const measure = element.getBoundingClientRect.bind(element)
    const bounds = measure()
    let rectReads = 0
    element.getBoundingClientRect = () => { rectReads++; return measure() }
    const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    const burst = (pointerType: 'mouse' | 'touch') => {
      for (let offset = 0; offset < 60; offset++) {
        element.dispatchEvent(new PointerEvent('pointermove', {
          pointerType, clientX: bounds.left + 20 + offset, clientY: bounds.top + 20
        }))
      }
    }
    try {
      // Touch also feeds atmosphere motion, but it never triggers hover picking.
      burst('touch')
      const touchBeforeFrame = rectReads
      await nextFrame()
      const touchAfterFrame = rectReads
      rectReads = 0
      burst('mouse')
      const beforeFrame = rectReads - touchBeforeFrame
      await nextFrame()
      const afterFrame = rectReads - touchAfterFrame
      rectReads = 0
      burst('mouse')
      element.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
      await nextFrame()
      return { beforeFrame, afterFrame, afterLeave: rectReads - touchAfterFrame }
    } finally {
      element.getBoundingClientRect = measure
    }
  })
  expect(reads).toEqual({ beforeFrame: 0, afterFrame: 1, afterLeave: 0 })
})
