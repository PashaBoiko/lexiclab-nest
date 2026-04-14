import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { TRAINING_CONFIG } from '../../common/constants';

/**
 * Zod schema for sentence generation request.
 *
 * Validation rules:
 * - difficulty: Required string, one of A1, A2, B1, B2, C1 (CEFR levels)
 * - direction: Required string, either "en-to-native" or "native-to-en"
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
    direction: z.enum(['en-to-native', 'native-to-en'], {
      message: 'Direction must be either "en-to-native" or "native-to-en"',
    }),
    wordsPerSentence: z
      .number()
      .int()
      .refine((val) => val === 1 || val === 2 || val === 3, {
        message: 'Words per sentence must be 1, 2, or 3',
      }),
    wordIds: z.array(z.string()).min(1, 'At least one word ID is required'),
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
 * - direction: Translation direction (en-to-native or native-to-en)
 * - wordsPerSentence: Number of vocabulary words to include in each sentence (1-3)
 * - wordIds: Array of word IDs (count = wordsPerSentence × 3 sentences)
 *
 * The system generates a fixed number of sentences (3), distributing the vocabulary words
 * according to wordsPerSentence. Each sentence contains exactly wordsPerSentence vocabulary words
 * at the selected difficulty level. Response includes exact character positions for vocabulary
 * words to enable frontend highlighting.
 */
export class GenerateSentencesDto extends createZodDto(GenerateSentencesSchema) {}
