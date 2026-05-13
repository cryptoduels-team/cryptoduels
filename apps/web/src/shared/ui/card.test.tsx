/**
 * Card family tests — 7 components (Card/Header/Title/Description/Action/Content/Footer).
 * Each is a thin <div> with a data-slot attribute. Covers:
 *   - data-slot wiring per component
 *   - className passthrough
 *   - Card merges its own transitionTimingFunction style with caller style
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/shared/ui/card';

describe('Card family — data-slot wiring', () => {
  it.each([
    ['card', Card, 'card-body'],
    ['card-header', CardHeader, 'card-header-body'],
    ['card-title', CardTitle, 'card-title-body'],
    ['card-description', CardDescription, 'card-description-body'],
    ['card-action', CardAction, 'card-action-body'],
    ['card-content', CardContent, 'card-content-body'],
    ['card-footer', CardFooter, 'card-footer-body'],
  ])('C.1 — %s component renders data-slot="%s"', (slot, Comp, body) => {
    render(<Comp>{body}</Comp>);
    const el = screen.getByText(body);
    expect(el).toHaveAttribute('data-slot', slot);
  });

  it('C.2 — className prop is appended on Card', () => {
    render(<Card className="extra">body</Card>);
    expect(screen.getByText('body')).toHaveClass('extra');
  });
});

describe('Card — style merging', () => {
  it('C.3 — caller style is merged after the default transitionTimingFunction', () => {
    render(<Card style={{ backgroundColor: 'red' }}>body</Card>);
    const el = screen.getByText('body');
    // Caller style wins for backgroundColor; default transitionTimingFunction
    // still present (string equality on the inline style declaration).
    expect(el.style.backgroundColor).toBe('red');
    expect(el.style.transitionTimingFunction).toBe('var(--ease-apple)');
  });

  it('C.4 — without caller style, only the default transitionTimingFunction is present', () => {
    render(<Card>body</Card>);
    const el = screen.getByText('body');
    expect(el.style.transitionTimingFunction).toBe('var(--ease-apple)');
  });
});
