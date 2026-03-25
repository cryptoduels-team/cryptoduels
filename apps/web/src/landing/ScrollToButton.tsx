'use client';

function smoothScrollTo(targetId: string, duration = 600) {
  const target = document.getElementById(targetId);
  if (!target) return;

  const start = window.scrollY;
  const end = target.getBoundingClientRect().top + window.scrollY;
  const distance = end - start;
  let startTime: number | null = null;

  // Apple-style cubic ease-in-out
  function easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  }

  function step(timestamp: number) {
    if (!startTime) startTime = timestamp;
    const elapsed = timestamp - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = easeInOutCubic(progress);

    window.scrollTo(0, start + distance * eased);

    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }

  requestAnimationFrame(step);
}

interface ScrollToButtonProps {
  targetId: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function ScrollToButton({
  targetId,
  className,
  style,
  children,
}: ScrollToButtonProps) {
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => smoothScrollTo(targetId)}
    >
      {children}
    </button>
  );
}
