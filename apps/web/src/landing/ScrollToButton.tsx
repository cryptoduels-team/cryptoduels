'use client';

import { smoothScrollToElement } from '@/shared/motion/smooth-scroll';

interface ScrollToButtonProps {
  targetId: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function ScrollToButton({ targetId, className, style, children }: ScrollToButtonProps) {
  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => smoothScrollToElement(targetId)}
    >
      {children}
    </button>
  );
}
