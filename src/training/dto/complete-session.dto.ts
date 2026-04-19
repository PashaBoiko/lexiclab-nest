import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for individual sentence result within a session.
 *
 * Validation rules:
 * - sentenceId: Required string (UUID of the sentence)
 * - score: Required number between 0 and 100 (inclusive)
 * - isSkipped: Required boolean (true if sentence was skipped, false otherwise)
 *
 * Each result represents one sentence in the translation challenge session.
 * Scores are calculated by AI validation or set to 0 for skipped sentences.
 */
const SentenceResultSchema = z.object({
  sentenceId: z.string().min(1, 'Sentence ID is required'),
  score: z
    .number()
    .int('Score must be an integer')
    .min(0, 'Score must be at least 0')
    .max(100, 'Score must be at most 100'),
  isSkipped: z.boolean(),
});

/**
 * Zod schema for training settings used in the session.
 *
 * Validation rules:
 * - difficulty: Required CEFR level (A1, A2, B1, B2, C1)
 * - direction: Required translation direction (en-to-native or native-to-en)
 * - wordsPerSentence: Required number of vocabulary words per sentence (1, 2, or 3)
 *
 * These settings determine the characteristics of the completed session
 * and are stored for historical tracking and analytics.
 */
const SessionSettingsSchema = z.object({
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
});

/**
 * Zod schema for completing a training session.
 *
 * Validation rules:
 * - results: Required array of sentence results, must contain at least 1 result
 * - settings: Required object containing difficulty, direction, and wordsPerSentence
 *
 * When users complete a translation challenge session,
 * they submit all sentence results along with the settings used. The system
 * calculates an overall score as the average of all sentence scores and saves
 * the session to the database for historical tracking.
 */
const CompleteSessionSchema = z.object({
  results: z
    .array(SentenceResultSchema)
    .min(1, 'At least one sentence result is required'),
  settings: SessionSettingsSchema,
});

/**
 * DTO for completing a training session.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - results: Array of sentence results with sentenceId, score, and isSkipped flag
 * - settings: Session settings including difficulty, direction, and wordsPerSentence
 *
 * The system calculates the overall score as the average of all sentence scores
 * (rounded to the nearest integer) and saves the session to MongoDB.
 *
 * Response includes:
 * - sessionId: MongoDB ObjectId of the saved session
 * - overallScore: Calculated average score across all sentences
 * - message: Confirmation that the session was saved successfully
 */
export class CompleteSessionDto extends createZodDto(CompleteSessionSchema) {}
