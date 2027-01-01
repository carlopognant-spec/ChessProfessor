import { useEffect } from 'react'

export function useBoardNavigation({ active, current, last, onNavigate }) {
  useEffect(() => {
    if (!active) return
    const keydown = event => {
      const target = event.target
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], [data-dragging="true"]')) return
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest(
        'input,textarea,select,[role="slider"],[role="spinbutton"],[role="listbox"],[role="combobox"],[role="menu"],[role="tablist"],[role="radiogroup"]'))) return
      const next = { ArrowLeft: Math.max(0, current - 1), ArrowRight: Math.min(last, current + 1), Home: 0, End: last }[event.key]
      if (next === undefined) return
      event.preventDefault(); onNavigate(next)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [active, current, last, onNavigate])
}
