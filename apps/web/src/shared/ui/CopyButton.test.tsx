/**
 * CopyButton tests — fw3-08 clipboard copy for addresses, duel IDs, tx hashes.
 *
 * fw3-08: A reusable copy-to-clipboard button with visual feedback.
 * Uses navigator.clipboard.writeText() with fallback for insecure contexts.
 */

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { CopyButton } from '@/shared/ui/CopyButton';

describe('CopyButton — fw3-08 clipboard copy', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('CB.1 — renders with copy icon and accessible label', () => {
    render(<CopyButton value="0xabc123" />);
    const btn = screen.getByRole('button', { name: /copiar/i });
    expect(btn).toBeInTheDocument();
  });

  it('CB.2 — calls navigator.clipboard.writeText on click', async () => {
    render(<CopyButton value="0xabc123" />);
    const btn = screen.getByRole('button', { name: /copiar/i });
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(writeTextMock).toHaveBeenCalledWith('0xabc123');
  });

  it('CB.3 — shows "¡Copiado!" feedback after successful copy', async () => {
    render(<CopyButton value="0xabc123" />);
    const btn = screen.getByRole('button', { name: /copiar/i });
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(screen.getByText('¡Copiado!')).toBeInTheDocument();
  });

  it('CB.4 — reverts to copy label after feedback timeout', async () => {
    vi.useFakeTimers();
    render(<CopyButton value="0xabc123" />);
    const btn = screen.getByRole('button', { name: /copiar/i });
    await act(async () => {
      fireEvent.click(btn);
      // Flush the clipboard promise
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('¡Copiado!')).toBeInTheDocument();
    // Advance past the 2s feedback timeout
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.getByRole('button', { name: /copiar/i })).toBeInTheDocument();
    vi.useRealTimers();
  });
});
