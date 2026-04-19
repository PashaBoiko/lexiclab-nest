import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { TRAINING_CONFIG } from '../../common/constants';

/**
 * Zod schema for sentence generation request.
 *
 * Validation rules:
 * - difficulty: Required string, one of A1, A2, B1, B2, C1 (CEFR levels)
 * - fromLanguage: Required language code of the generated sentence (2-10 chars, e.g. "en")
 * - toLanguage: Required language code the user translates into (2-10 chars, e.g. "ua"); must differ from fromLanguage
 * - wordsPerSentence: Required number, must be 1, 2, or 3
 * - wordIds: Required array of strings, length must equal wordsPerSentence × TRAINING_CONFIG.sentencesPerSession
 *
 * The number of word IDs required depends on wordsPerSentence:
 * - wordsPerSentence: 1 → 3 word IDs required (1 × 3 sentences)
 * - wordsPerSentence: 2 → 6 word IDs required (2 × 3 sentences)
 * - wordsPerSentence: 3 → 9 word IDs required (3 × 3 sentences)
 *
 * The system generates a fixed number of sentences (3), each containing
 * the specified number of vocabulary words at the selected difficulty level.
 */
const GenerateSentencesSchema = z
  .object({
    difficulty: z.enum(['A1', 'A2', 'B1', 'B2', 'C1'], {
      message: 'Difficulty must be one of: A1, A2, B1, B2, C1',
    }),
    fromLanguage: z
      .string()
      .trim()
      .min(2)
      .max(10)
      .describe('Language code of the generated sentence (e.g., "en", "ua")'),
    toLanguage: z
      .string()
      .trim()
      .min(2)
      .max(10)
      .describe('Language code the user will translate into (e.g., "ua", "es")'),
    wordsPerSentence: z
      .number()
      .int()
      .refine((val) => val === 1 || val === 2 || val === 3, {
        message: 'Words per sentence must be 1, 2, or 3',
      }),
    wordIds: z.array(z.string()).min(1, 'At least one word ID is required'),
  })
  .refine((data) => data.fromLanguage !== data.toLanguage, {
    message: 'fromLanguage and toLanguage must be different',
    path: ['toLanguage'],
  })
  .refine(
    (data) => {
      const requiredCount =
        data.wordsPerSentence * TRAINING_CONFIG.sentencesPerSession;
      return data.wordIds.length === requiredCount;
    },
    {
      message: 'Invalid number of word IDs',
      path: ['wordIds'],
    },
  );

/**
 * DTO for generating practice sentences.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - difficulty: CEFR difficulty level (A1=very simple, C1=advanced)
 * - fromLanguage: Language code the generated sentence is written in (e.g. "en")
 * - toLanguage: Language code the user will translate into (e.g. "ua")
 * - wordsPerSentence: Number of vocabulary words to include in each sentence (1-3)
 * - wordIds: Array of word IDs (count = wordsPerSentence × 3 sentences)
 *
 * The system generates a fixed number of sentences (3), distributing the vocabulary words
 * according to wordsPerSentence. Each sentence targets wordsPerSentence vocabulary words
 * at the selected difficulty level; naturalness may reduce this. Response includes exact
 * character positions for vocabulary words to enable frontend highlighting.
 */
export class GenerateSentencesDto extends createZodDto(GenerateSentencesSchema) {}
