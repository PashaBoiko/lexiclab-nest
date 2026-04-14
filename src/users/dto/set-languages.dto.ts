import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for setting user languages during onboarding.
 * This is a one-time operation - once languages are set, they cannot be changed via this endpoint.
 *
 * Validation rules:
 * - nativeLanguage: Required string, trimmed, 2-10 characters
 * - foreignLanguage: Required string, trimmed, 2-10 characters
 * - Languages must be different
 */
const SetLanguagesSchema = z
  .object({
    nativeLanguage: z.string().trim().min(2).max(10),
    foreignLanguage: z.string().trim().min(2).max(10),
  })
  .refine((data) => data.nativeLanguage !== data.foreignLanguage, {
    message: 'Native and foreign languages must be different',
  });

/**
 * DTO for setting user languages during onboarding.
 * This is a one-time operation that cannot be repeated.
 *
 * Usage: POST /profile/languages
 * Restriction: Can only be used if both nativeLanguage and foreignLanguage are currently null/undefined
 */
export class SetLanguagesDto extends createZodDto(SetLanguagesSchema) {}
