import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for skip sentence request.
 *
 * Validation rules:
 * - sentenceId: Required string, UUID identifier of the sentence being skipped
 *
 * When users choose to skip a sentence without submitting a translation,
 * this DTO validates the request. The response will always have a score of 0,
 * feedback indicating the sentence was skipped, and the isSkipped flag set to true.
 */
const SkipSentenceSchema = z.object({
  sentenceId: z.string().min(1, 'Sentence ID is required'),
});

/**
 * DTO for skipping sentences without translation.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Fields:
 * - sentenceId: UUID of the sentence being skipped
 *
 * Skipped sentences receive a score of 0 and are marked as skipped in the
 * session results. This allows users to move past difficult sentences without
 * penalty beyond losing the points for that sentence.
 */
export class SkipSentenceDto extends createZodDto(SkipSentenceSchema) {}
