import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for adding a word to a collection.
 *
 * Validation rules:
 * - native: Required string, trimmed, 1-255 characters (word in native language)
 * - target: Required string, trimmed, 1-255 characters (word in target language)
 * - description: Optional string, trimmed, max 500 characters (notes about the word)
 *
 * This is language-agnostic - it uses "native" and "target" instead of specific language codes.
 */
const CreateWordSchema = z.object({
  native: z.string().trim().min(1).max(255),
  target: z.string().trim().min(1).max(255),
  description: z.string().trim().max(500).optional(),
});

/**
 * DTO for adding a word to a collection.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - native: The word in the user's native language (e.g., "привіт" for Ukrainian)
 * - target: The word in the target language they're learning (e.g., "hola" for Spanish)
 * - description: Optional notes about the word (e.g., "greeting", "informal")
 *
 * The iteration field (for spaced repetition) is automatically set to 0 when the word is created.
 * MongoDB will auto-generate a unique _id for the word subdocument.
 */
export class CreateWordDto extends createZodDto(CreateWordSchema) {}
