import { describe, expect, it } from 'vitest';
import { computePaginationDisplay } from './pagination-math';

describe('computePaginationDisplay', () => {
  describe('happy paths', () => {
    it('PAG-1: first page of multi-page result', () => {
      const r = computePaginationDisplay({ currentPage: 1, pageSize: 8, totalItems: 15 });
      expect(r).toEqual({
        start: 1,
        end: 8,
        totalPages: 2,
        canGoPrev: false,
        canGoNext: true,
      });
    });

    it('PAG-2: last partial page (15 items, size 8 → second page has 7)', () => {
      const r = computePaginationDisplay({ currentPage: 2, pageSize: 8, totalItems: 15 });
      expect(r).toEqual({
        start: 9,
        end: 15,
        totalPages: 2,
        canGoPrev: true,
        canGoNext: false,
      });
    });

    it('PAG-3: exact multiple of pageSize → last page is full', () => {
      const r = computePaginationDisplay({ currentPage: 2, pageSize: 8, totalItems: 16 });
      expect(r).toEqual({
        start: 9,
        end: 16,
        totalPages: 2,
        canGoPrev: true,
        canGoNext: false,
      });
    });

    it('PAG-4: single page (totalItems < pageSize)', () => {
      const r = computePaginationDisplay({ currentPage: 1, pageSize: 8, totalItems: 5 });
      expect(r).toEqual({
        start: 1,
        end: 5,
        totalPages: 1,
        canGoPrev: false,
        canGoNext: false,
      });
    });
  });

  describe('edge cases', () => {
    it('PAG-5: zero items → start=0, end=0, totalPages=1, both buttons disabled', () => {
      // Bug fix target: previously rendered "Mostrando 1–0 de 0".
      // Now: start MUST be 0 when there is nothing to show.
      const r = computePaginationDisplay({ currentPage: 1, pageSize: 8, totalItems: 0 });
      expect(r).toEqual({
        start: 0,
        end: 0,
        totalPages: 1,
        canGoPrev: false,
        canGoNext: false,
      });
    });

    it('PAG-6: exactly one item → start=1, end=1, totalPages=1', () => {
      const r = computePaginationDisplay({ currentPage: 1, pageSize: 8, totalItems: 1 });
      expect(r).toEqual({
        start: 1,
        end: 1,
        totalPages: 1,
        canGoPrev: false,
        canGoNext: false,
      });
    });

    it('PAG-7: pageSize equals totalItems → single page, no next', () => {
      const r = computePaginationDisplay({ currentPage: 1, pageSize: 8, totalItems: 8 });
      expect(r).toEqual({
        start: 1,
        end: 8,
        totalPages: 1,
        canGoPrev: false,
        canGoNext: false,
      });
    });
  });

  describe('invalid input clamping', () => {
    it('PAG-8: currentPage above totalPages clamps to last page', () => {
      // If a stale page index survives a filter change, the math should still
      // produce a sensible window instead of NaN/negative offsets.
      const r = computePaginationDisplay({ currentPage: 99, pageSize: 8, totalItems: 15 });
      expect(r.start).toBe(9);
      expect(r.end).toBe(15);
      expect(r.canGoNext).toBe(false);
      expect(r.totalPages).toBe(2);
    });

    it('PAG-9: currentPage below 1 clamps to 1', () => {
      const r = computePaginationDisplay({ currentPage: 0, pageSize: 8, totalItems: 15 });
      expect(r.start).toBe(1);
      expect(r.end).toBe(8);
      expect(r.canGoPrev).toBe(false);
    });

    it('PAG-10: negative currentPage clamps to 1', () => {
      const r = computePaginationDisplay({ currentPage: -5, pageSize: 8, totalItems: 15 });
      expect(r.start).toBe(1);
      expect(r.canGoPrev).toBe(false);
    });
  });
});
