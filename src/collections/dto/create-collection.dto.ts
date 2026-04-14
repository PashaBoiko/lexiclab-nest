import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for creating a new collection.
 *
 * Validation rules:
 * - name: Required string, trimmed, 1-100 characters (collection name)
 * - nativeLanguage: Required string, trimmed, 2-10 characters (e.g., "ua")
 * - targetLanguage: Required string, trimmed, 2-10 characters (e.g., "es")
 * - Refinement: nativeLanguage and targetLanguage must be different
 */
const CreateCollectionSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    nativeLanguage: z.string().trim().min(2).max(10),
    targetLanguage: z.string().trim().min(2).max(10),
  })
  .refine((data) => data.nativeLanguage !== data.targetLanguage, {
    message: 'Native language and target language must be different',
    path: ['targetLanguage'],
  });

/**
 * DTO for creating a new collection.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - name: Collection name (e.g., "Spanish Vocabulary")
 * - nativeLanguage: Native language code (e.g., "ua")
 * - targetLanguage: Target language code (e.g., "es")
 *
 * The isDefault field is automatically set based on whether this is the user's first collection.
 * The words array starts empty.
 */
export class CreateCollectionDto extends createZodDto(CreateCollectionSchema) {}
