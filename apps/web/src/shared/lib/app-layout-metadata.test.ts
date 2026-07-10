import { describe, expect, it } from 'vitest';
import { privateRouteMetadata } from './site-metadata';

describe('privateRouteMetadata', () => {
  it('exports robots with index:false', () => {
    expect(privateRouteMetadata.robots).toEqual(
      expect.objectContaining({ index: false }),
    );
  });

  it('exports robots with follow:false', () => {
    expect(privateRouteMetadata.robots).toEqual(
      expect.objectContaining({ follow: false }),
    );
  });
});
