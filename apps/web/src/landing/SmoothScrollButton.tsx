'use client';

interface SmoothScrollButtonProps {
  targetId: string;
}

export function SmoothScrollButton({ targetId }: SmoothScrollButtonProps) {
  return (
    <button
      type="button"
      className="press-feedback inline-flex h-14 items-center rounded-full border border-border-bright px-7 font-display text-lg font-medium text-foreground transition-colors duration-200 hover:border-border-bright hover:bg-background-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      onClick={() => {
        const target = document.getElementById(targetId);
        if (!target) return;
        const start = window.scrollY;
        const end = target.getBoundingClientRect().top + window.scrollY;
        const distance = end - start;
        const startTime = performance.now();
        const duration = 600;
        const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
        const step = (now: number) => {
          const progress = Math.min((now - startTime) / duration, 1);
          window.scrollTo(0, start + distance * ease(progress));
          if (progress < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }}
    >
      Cómo funciona
    </button>
  );
}
