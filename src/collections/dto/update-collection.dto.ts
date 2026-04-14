import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for updating an existing collection.
 *
 * Validation rules:
 * - name: Optional string, trimmed, 1-100 characters (collection name)
 *
 * Note: Language fields (nativeLanguage, targetLanguage) are immutable
 * and cannot be updated after collection creation.
 */
const UpdateCollectionSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
});

/**
 * DTO for updating a collection.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - name: Optional collection name (e.g., "Updated Spanish Vocabulary")
 *
 * Only the name field can be updated. Languages (nativeLanguage, targetLanguage)
 * are immutable after creation.
 */
export class UpdateCollectionDto extends createZodDto(UpdateCollectionSchema) {}
