export function installSurfaceRipples(allowedSurfaces: string) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let active: HTMLElement | undefined

  document.addEventListener('click', event => {
    if (motion.matches || !event.detail || event.button !== 0 ||
      !(event.target instanceof Element) ||
      event.target.closest('[data-no-ripple], :disabled, [aria-disabled="true"], input, textarea, select, [contenteditable="true"]')) return

    const surface = event.target.closest<HTMLElement>(allowedSurfaces)
    if (!surface) return

    active?.remove()
    const clip = document.createElement('div')
    clip.className = 'surface-ripple'
    clip.setAttribute('aria-hidden', 'true')
    const ring = document.createElement('span')
    const bounds = surface.getBoundingClientRect()
    ring.style.left = `${event.clientX - bounds.left - surface.clientLeft + surface.scrollLeft}px`
    ring.style.top = `${event.clientY - bounds.top - surface.clientTop + surface.scrollTop}px`
    clip.append(ring)
    surface.prepend(clip)
    active = clip

    const animation = ring.animate([
      { transform: 'translate(-50%, -50%) scale(.07)', opacity: .85 },
      { transform: 'translate(-50%, -50%) scale(.65)', opacity: .45, offset: .45 },
      { transform: 'translate(-50%, -50%) scale(1.25)', opacity: 0 },
    ], { duration: 630, easing: 'ease-out' })
    animation.onfinish = () => {
      clip.remove()
      if (active === clip) active = undefined
    }
  }, { capture: true, passive: true })

  motion.addEventListener('change', () => {
    active?.remove()
    active = undefined
  })
}
