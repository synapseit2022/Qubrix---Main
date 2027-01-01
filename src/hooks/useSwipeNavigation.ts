import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface SwipeNavItem<T extends string = string> {
  id: T;
  label: string;
}

export interface SwipePreviewState {
  direction: 'prev' | 'next';
  targetLabel: string;
  offsetX: number;
  progress: number;
  committedReady: boolean;
}

const DEFAULT_MIN_DISTANCE_PX = 72;
const DEFAULT_FLICK_MIN_DISTANCE_PX = 38;
const DEFAULT_FLICK_VELOCITY_PX_PER_MS = 0.45;
const AXIS_LOCK_MOVE_PX = 14;
const HORIZONTAL_DOMINANCE_RATIO = 1.35;

export function resolveAdjacentNavItem<T extends string>(
  items: readonly SwipeNavItem<T>[],
  currentId: T,
  direction: 'prev' | 'next'
): SwipeNavItem<T> | null {
  const idx = items.findIndex((item) => item.id === currentId);
  if (idx === -1) return null;
  const targetIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= items.length) return null;
  return items[targetIdx];
}

export function evaluateSwipeCommit(params: {
  dx: number;
  dy: number;
  elapsedMs: number;
  minDistancePx?: number;
  flickMinDistancePx?: number;
  flickVelocityPxPerMs?: number;
}): 'prev' | 'next' | null {
  const {
    dx,
    dy,
    elapsedMs,
    minDistancePx = DEFAULT_MIN_DISTANCE_PX,
    flickMinDistancePx = DEFAULT_FLICK_MIN_DISTANCE_PX,
    flickVelocityPxPerMs = DEFAULT_FLICK_VELOCITY_PX_PER_MS,
  } = params;

  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < flickMinDistancePx) return null;
  if (absX <= absY * HORIZONTAL_DOMINANCE_RATIO) return null;

  const safeElapsed = Math.max(1, elapsedMs);
  const velocity = absX / safeElapsed;
  const passedDistance = absX >= minDistancePx;
  const passedFlick = absX >= flickMinDistancePx && velocity >= flickVelocityPxPerMs;

  if (!passedDistance && !passedFlick) return null;
  return dx < 0 ? 'next' : 'prev';
}

export function shouldIgnoreSwipeTarget(
  target: EventTarget | null,
  boundary: HTMLElement | null
): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return true;
  }

  if (
    target.closest(
      'canvas, input, textarea, select, option, [role="slider"], [contenteditable="true"], [data-no-swipe="true"], .recharts-wrapper'
    )
  ) {
    return true;
  }

  let current: HTMLElement | null = target;
  while (current && current !== boundary) {
    if (current.scrollWidth > current.clientWidth + 6) {
      const style = window.getComputedStyle(current);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    current = current.parentElement;
  }

  return false;
}

interface ActiveGestureRef {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  axis: 'pending' | 'horizontal' | 'vertical';
  ignored: boolean;
}

export function useSwipeNavigation<T extends string>(options: {
  items: readonly SwipeNavItem<T>[];
  activeId: T;
  enabled: boolean;
  boundaryRef: React.RefObject<HTMLElement | null>;
  onNavigate: (tabId: T) => void;
}) {
  const { items, activeId, enabled, boundaryRef, onNavigate } = options;

  const [swipePreview, setSwipePreview] = useState<SwipePreviewState | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const gestureRef = useRef<ActiveGestureRef | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const adjacentTabs = useMemo(
    () => ({
      prev: resolveAdjacentNavItem(items, activeId, 'prev'),
      next: resolveAdjacentNavItem(items, activeId, 'next'),
    }),
    [items, activeId]
  );

  const resetGesture = useCallback(() => {
    gestureRef.current = null;
    setSwipePreview(null);
  }, []);

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (!enabled || e.touches.length !== 1) {
        gestureRef.current = null;
        return;
      }

      const touch = e.touches[0];
      const ignored = shouldIgnoreSwipeTarget(e.target, boundaryRef.current);
      gestureRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        startTime: Date.now(),
        axis: 'pending',
        ignored,
      };
    },
    [enabled, boundaryRef]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const g = gestureRef.current;
      if (!g || g.ignored) return;
      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }

      const touch = e.touches[0];
      g.lastX = touch.clientX;
      g.lastY = touch.clientY;
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (g.axis === 'pending') {
        if (absX < AXIS_LOCK_MOVE_PX && absY < AXIS_LOCK_MOVE_PX) return;
        if (absY >= absX * 0.85) {
          g.axis = 'vertical';
          return;
        }
        if (absX > absY * HORIZONTAL_DOMINANCE_RATIO) {
          g.axis = 'horizontal';
        } else {
          return;
        }
      }

      if (g.axis !== 'horizontal') return;

      const direction: 'prev' | 'next' = dx < 0 ? 'next' : 'prev';
      const target = direction === 'next' ? adjacentTabs.next : adjacentTabs.prev;
      if (!target) {
        setSwipePreview(null);
        return;
      }

      const progress = Math.min(1, absX / DEFAULT_MIN_DISTANCE_PX);
      const clampedOffset = Math.sign(dx) * Math.min(34, absX * 0.28);
      setSwipePreview({
        direction,
        targetLabel: target.label,
        offsetX: clampedOffset,
        progress,
        committedReady: absX >= DEFAULT_MIN_DISTANCE_PX,
      });
    },
    [adjacentTabs, resetGesture]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const g = gestureRef.current;
      if (!g || g.ignored || g.axis === 'vertical') {
        resetGesture();
        return;
      }

      const changed = e.changedTouches[0];
      const endX = changed ? changed.clientX : g.lastX;
      const endY = changed ? changed.clientY : g.lastY;
      const dx = endX - g.startX;
      const dy = endY - g.startY;
      const elapsedMs = Date.now() - g.startTime;

      const direction = evaluateSwipeCommit({ dx, dy, elapsedMs });
      resetGesture();

      if (!direction) return;
      const target = direction === 'next' ? adjacentTabs.next : adjacentTabs.prev;
      if (target) {
        onNavigate(target.id);
      }
    },
    [adjacentTabs, onNavigate, resetGesture]
  );

  const onTouchCancel = useCallback(() => {
    resetGesture();
  }, [resetGesture]);

  return {
    touchHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
    swipePreview,
    adjacentTabs,
    prefersReducedMotion,
  };
}
