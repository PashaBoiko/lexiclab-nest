import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for updating an existing word in the dictionary.
 *
 * Validation rules:
 * - en: Optional string, trimmed, 1-255 characters (English translation)
 * - ua: Optional string, trimmed, 1-255 characters (Ukrainian translation)
 * - description: Optional string, trimmed, max 500 characters (additional notes)
 * - iteration: Optional integer, minimum 0 (for spaced repetition)
 *
 * All fields are optional to support partial updates.
 */
const UpdateWordSchema = z.object({
  en: z.string().trim().min(1).max(255).optional(),
  ua: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(500).optional(),
  iteration: z.number().int().min(0).optional(),
});

/**
 * DTO for updating an existing word in the user's dictionary.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields (all optional for partial updates):
 * - en: English translation
 * - ua: Ukrainian translation
 * - description: Optional description or usage notes
 * - iteration: Spaced repetition iteration count
 *
 * At least one field should be provided, though validation doesn't enforce this.
 * Only the provided fields will be updated in the database.
 */
export class UpdateWordDto extends createZodDto(UpdateWordSchema) {}
