import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for translation validation request.
 *
 * Validation rules:
 * - sentenceId: Required string, UUID identifier of the sentence being translated
 * - userTranslation: Required string, non-empty, the user's translation attempt
 * - originalSentence: Required string, non-empty, the original sentence to translate
 *
 * When users submit their translation of a practice sentence, this DTO validates
 * the request. The AI will evaluate the translation semantically (not word-for-word),
 * providing a score from 0-100 based on accuracy, grammar, and meaning preservation.
 */
const ValidateTranslationSchema = z.object({
  sentenceId: z.string().min(1, 'Sentence ID is required'),
  userTranslation: z.string().min(1, 'User translation is required'),
  originalSentence: z.string().min(1, 'Original sentence is required'),
});

/**
 * DTO for validating user translations.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - sentenceId: UUID of the sentence being translated
 * - userTranslation: The user's translation attempt (non-empty)
 * - originalSentence: The original sentence to translate (non-empty)
 *
 * The AI evaluates the translation semantically, focusing on meaning preservation
 * rather than word-for-word accuracy. It provides a score (0-100) and constructive
 * feedback explaining what was good and what could be improved.
 */
export class ValidateTranslationDto extends createZodDto(
  ValidateTranslationSchema,
) {}
