import { z } from 'zod';

export const ZSesRegionSchema = z
  .string()
  .trim()
  .regex(/^[a-z]{2}(?:-[a-z]+)+-[0-9]+$/);
