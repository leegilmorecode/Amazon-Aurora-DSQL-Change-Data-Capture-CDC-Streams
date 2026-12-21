import { z } from 'zod';

// api gateway gives us the request body as a json string
const parseJsonString = (value: unknown, ctx: z.RefinementCtx): unknown => {
  try {
    return JSON.parse(String(value ?? ''));
  } catch {
    ctx.addIssue({
      code: 'custom',
      message: 'Request body must be valid JSON',
    });
    return z.NEVER;
  }
};

/**
 * The api gateway proxy event, with the json body parsed and validated against a schema
 */
export const apiEventSchema = <T extends z.ZodType>(bodySchema: T) =>
  z.object({
    body: z.preprocess(parseJsonString, bodySchema),
  });
