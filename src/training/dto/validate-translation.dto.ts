import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for translation validation request.
 *
 * Validation rules:
 * - sentenceId: Required string, UUID identifier of the sentence being translated
 * - userTranslation: Required string, non-empty, the user's translation attempt
 * - originalSentence: Required string, non-empty, the original sentence to translate
 * - fromLanguage: Required language code the original is written in (2-10 chars, e.g. "en")
 * - toLanguage: Required language code the user must translate into (2-10 chars, e.g. "ua");
 *   must differ from fromLanguage. Used by the AI to verify the submission is in the right language.
 * - feedbackLanguage: Required language code the AI writes its feedback in (2-10 chars).
 *   Typically the user's native language so the learner can read the advice fluently.
 *
 * When users submit their translation of a practice sentence, this DTO validates
 * the request. The AI will evaluate the translation semantically (not word-for-word),
 * providing a score from 0-100 based on accuracy, grammar, and meaning preservation.
 * A submission that is not written in toLanguage (e.g. a verbatim copy of the original)
 * will be rejected with a near-zero score.
 */
const ValidateTranslationSchema = z
  .object({
    sentenceId: z.string().min(1, 'Sentence ID is required'),
    userTranslation: z.string().min(1, 'User translation is required'),
    originalSentence: z.string().min(1, 'Original sentence is required'),
    fromLanguage: z
      .string()
      .trim()
      .min(2)
      .max(10)
      .describe('Language the original sentence is written in (e.g. "en")'),
    toLanguage: z
      .string()
      .trim()
      .min(2)
      .max(10)
      .describe('Language the user is expected to translate into (e.g. "ua")'),
    feedbackLanguage: z
      .string()
      .trim()
      .min(2)
      .max(10)
      .describe(
        'Language the AI should write its feedback in (usually the user native language)',
      ),
  })
  .refine((data) => data.fromLanguage !== data.toLanguage, {
    message: 'fromLanguage and toLanguage must be different',
    path: ['toLanguage'],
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
