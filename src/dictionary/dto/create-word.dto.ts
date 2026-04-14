import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for creating a new word in the dictionary.
 *
 * Validation rules:
 * - en: Required string, trimmed, 1-255 characters (English translation)
 * - ua: Required string, trimmed, 1-255 characters (Ukrainian translation)
 * - description: Optional string, trimmed, max 500 characters (additional notes)
 */
const CreateWordSchema = z.object({
  en: z.string().trim().min(1).max(255),
  ua: z.string().trim().min(1).max(255),
  description: z.string().trim().max(500).optional(),
});

/**
 * DTO for creating a new word in the user's dictionary.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - en: English translation (required)
 * - ua: Ukrainian translation (required)
 * - description: Optional description or usage notes
 *
 * The iteration field is automatically set to 0 for new words.
 */
export class CreateWordDto extends createZodDto(CreateWordSchema) {}
