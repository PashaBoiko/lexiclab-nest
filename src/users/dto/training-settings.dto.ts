import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for updating training settings.
 * All fields are optional to allow partial updates.
 *
 * Validation rules:
 * - difficulty: Must be one of the CEFR levels (A1, A2, B1, B2, C1)
 * - direction: Must be either 'en-to-native' or 'native-to-en'
 * - wordsPerSentence: Must be 1, 2, or 3
 */
const TrainingSettingsSchema = z.object({
  difficulty: z.enum(['A1', 'A2', 'B1', 'B2', 'C1']).optional(),
  direction: z.enum(['en-to-native', 'native-to-en']).optional(),
  wordsPerSentence: z.number().int().min(1).max(3).optional(),
});

/**
 * DTO for updating training settings.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * These settings control the Translation Challenge feature:
 * - difficulty: CEFR language level (default: A2)
 * - direction: Translation direction (default: en-to-native)
 * - wordsPerSentence: Number of words per training sentence (default: 1)
 *
 * All fields are optional to allow partial updates.
 * Defaults are applied at the schema level when settings are not set.
 */
export class TrainingSettingsDto extends createZodDto(TrainingSettingsSchema) {}
