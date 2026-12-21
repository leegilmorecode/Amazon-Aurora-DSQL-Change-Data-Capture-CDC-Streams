import { ValidationError } from '@errors/index';
import { z } from 'zod';

/**
 * Validates data against a zod schema, returning the parsed (typed) data
 * or throwing a ValidationError with a readable message.
 */
export function validate<T extends z.ZodType>(
  schema: T,
  data: unknown,
): z.output<T> {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw new ValidationError(z.prettifyError(result.error));
  }

  return result.data;
}
