import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for quiz submission.
 *
 * Validation rules:
 * - ids: Required array of strings (word IDs), at least one required
 * - collectionId: Required string (collection ID to update)
 *
 * When users complete a quiz, they submit an array of word IDs that
 * were answered correctly along with the collection ID. The system will
 * increment the iteration counter for those words (spaced repetition algorithm).
 */
const QuizSubmissionSchema = z.object({
  ids: z.array(z.string()).min(1, 'At least one word ID is required'),
  collectionId: z.string().min(1, 'Collection ID is required'),
});

/**
 * DTO for submitting quiz results.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - ids: Array of word IDs that were correctly answered (required, minimum 1)
 * - collectionId: ID of the collection to update (required)
 *
 * The iteration counter for each word will be incremented by 1,
 * and the quiz_completed statistic will be updated.
 */
export class QuizSubmissionDto extends createZodDto(QuizSubmissionSchema) {}
