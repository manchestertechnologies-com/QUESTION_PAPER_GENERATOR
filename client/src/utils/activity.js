/**
 * Is somebody using this page? Background checks stop when nobody has touched it for a while, so a tab left open does not keep
 * the free server running (and using up its monthly hours) all day and night.
 */
export const IDLE_AFTER = 5 * 60 * 1000;
export const isIdle = (last, now = Date.now(), limit = IDLE_AFTER) => now - last >= limit;

let lastActive = Date.now();
const listeners = new Set();
const touch = () => {
    const wasIdle = isIdle(lastActive);
    lastActive = Date.now();
    if (wasIdle) listeners.forEach(fn => fn());
};
if (typeof window !== 'undefined') {
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focus'].forEach(e => window.addEventListener(e, touch, { passive: true, capture: true }));
}

export const inUse = () => document.visibilityState === 'visible' && !isIdle(lastActive);
/** Calls fn when somebody comes back after an idle spell; returns the function that stops it. */
export const onReturn = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
