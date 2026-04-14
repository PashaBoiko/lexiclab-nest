import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for updating a word in a collection.
 *
 * Validation rules (all optional for partial updates):
 * - native: Optional string, trimmed, 1-255 characters (word in native language)
 * - target: Optional string, trimmed, 1-255 characters (word in target language)
 * - description: Optional string, trimmed, max 500 characters (notes about the word)
 * - iteration: Optional number, integer, minimum 0 (spaced repetition counter)
 *
 * All fields are optional to support partial updates. If a field is provided,
 * it must meet the validation rules. Fields not provided will remain unchanged.
 */
const UpdateWordSchema = z.object({
  native: z.string().trim().min(1).max(255).optional(),
  target: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(500).optional(),
  iteration: z.number().int().min(0).optional(),
});

/**
 * DTO for updating a word in a collection.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields (all optional):
 * - native: Update the word in the user's native language
 * - target: Update the word in the target language they're learning
 * - description: Update or add notes about the word
 * - iteration: Manually adjust the spaced repetition counter (typically updated by learning algorithm)
 *
 * This DTO supports partial updates - you can update just one field or multiple fields.
 * Fields not provided in the request body will remain unchanged.
 *
 * Example: { "native": "привіт" } - only updates the native field
 * Example: { "native": "привіт", "target": "hello" } - updates both native and target
 */
export class UpdateWordDto extends createZodDto(UpdateWordSchema) {}
