// Laboratory tools for the move classifier: evidence, raw data and the manual archive.
// Only the browser tests turn them on, with VITE_DIAGNOSTICS=1. The published site never shows them.
export const DIAGNOSTICS = import.meta.env?.VITE_DIAGNOSTICS === '1'
