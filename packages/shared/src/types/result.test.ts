import { describe, expect, expectTypeOf, it } from 'vitest';
import { err, isErr, isOk, ok, type Result, unwrap } from './result.js';

describe('Result type', () => {
  describe('ok()', () => {
    it('creates success result', () => {
      const r = ok(42);
      expect(r.status).toBe('success');
      // @ts-expect-error — Result<number, never> is a union; data only exists on success branch
      expect(r.data).toBe(42);
    });

    it('type is Result<number, never>', () => {
      const r = ok('hello');
      expectTypeOf(r).toEqualTypeOf<Result<string, never>>();
    });
  });

  describe('err()', () => {
    it('creates failure result', () => {
      const r = err('boom', 'E_BOOM');
      expect(r.status).toBe('error');
      // @ts-expect-error — Result<never, string> is a union; error/code exist on error branch
      expect(r.error).toBe('boom');
      // @ts-expect-error — Same union narrowing rationale
      expect(r.code).toBe('E_BOOM');
    });

    it('type is Result<never, string>', () => {
      const r = err('fail');
      expectTypeOf(r).toEqualTypeOf<Result<never, string>>();
    });
  });

  describe('isOk() / isErr()', () => {
    it('narrows success', () => {
      const r = ok(10);
      if (isOk(r)) {
        expectTypeOf(r.data).toEqualTypeOf<number>();
        expect(r.data).toBe(10);
      } else {
        throw new Error('should be ok');
      }
    });

    it('narrows failure', () => {
      const r = err('fail', 'E_CODE');
      if (isErr(r)) {
        expectTypeOf(r.error).toEqualTypeOf<string>();
        expect(r.error).toBe('fail');
        expect(r.code).toBe('E_CODE');
      } else {
        throw new Error('should be err');
      }
    });
  });

  describe('unwrap()', () => {
    it('returns data on success', () => {
      expect(unwrap(ok(42))).toBe(42);
    });

    it('throws on failure', () => {
      expect(() => unwrap(err('boom'))).toThrow('boom');
    });
  });

  describe('Discriminated union', () => {
    it('switch exhaustiveness', () => {
      const r: Result<number, string> = ok(1);
      switch (r.status) {
        case 'success':
          expect(r.data).toBe(1);
          break;
        case 'error':
          // never reached
          break;
      }
    });
  });
});
