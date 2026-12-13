import { $, icon, node } from './dom'

type Side = 'nw' | 'ne' | 'sw' | 'se' | 'center'
export class Panels {
  anchor?: HTMLElement
  private popup?: HTMLElement
  private lastFocused?: HTMLElement
  locked = false
  get active() {
    return !!this.popup
  }
  constructor(private wake: () => void) {
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.popup || this.locked) return
        const el = e.target as HTMLElement
        if (!this.popup.contains(el) && !this.anchor?.contains(el)) this.close()
      },
      true,
    )
    document.addEventListener('keydown', (e) => {
      if (!this.popup) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!this.locked) this.close(true)
      }
      if (e.key !== 'Tab') return
      const items = [
        ...this.popup.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])',
        ),
      ].filter((el) => el.offsetParent !== null)
      if (items.length === 0) return
      const first = items[0],
        last = items.at(-1)!
      if (
        (document.activeElement === last && !e.shiftKey) ||
        (document.activeElement === first && e.shiftKey) ||
        !this.popup.contains(document.activeElement)
      ) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    })
  }
  close(restore = false) {
    if (this.locked) return
    this.popup?.remove()
    this.popup = undefined
    this.anchor?.setAttribute('aria-expanded', 'false')
    this.anchor = undefined
    $('panels').className = ''
    if (restore) this.lastFocused?.focus({ preventScroll: true })
    this.wake()
  }
  open(anchor: string, side: Side, title: string, key: string, build: (body: HTMLElement) => void) {
    if (this.locked) return
    const toggle = this.popup?.id === key
    this.close()
    if (toggle) return
    this.anchor = $(anchor)
    this.lastFocused = this.anchor
    this.anchor.setAttribute('aria-expanded', 'true')
    const box = node('section', 'panel ' + side)
    this.popup = box
    box.id = key
    box.setAttribute('role', 'dialog')
    box.ariaLabel = title
    const frame = $('panels')
    frame.className = side === 'center' ? 'backdrop' : ''
    const head = node('div', 'panel-title')
    const x = node('button', 'close-panel')
    x.append(icon('close'))
    x.ariaLabel = 'Close'
    x.onclick = () => this.close(true)
    head.append(node('h2', '', title), x)
    const body = node('div', 'panel-body')
    box.append(head, body)
    build(body)
    frame.replaceChildren(box)
    this.wake()
  }
}
