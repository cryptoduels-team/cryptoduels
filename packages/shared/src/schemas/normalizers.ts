import { z } from 'zod';

export const CompactString = z.string().overwrite((val) => val.replace(/\s+/g, ''));
