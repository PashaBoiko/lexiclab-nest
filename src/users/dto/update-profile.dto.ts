import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Zod schema for updating user profile.
 * All fields are optional to allow partial updates.
 *
 * Validation rules:
 * - name: String, trimmed, minimum 1 character
 * - nativeLanguage: String, trimmed (user's native language)
 * - foreignLanguage: String, trimmed (user's target learning language)
 * - appLanguage: String, trimmed (web application UI language for localization)
 * - questionsInQuiz: Integer between 8 and 20 (number of questions in quiz)
 * - questionsInQuizRepeat: Integer between 8 and 20 (number of questions in repeat quiz)
 */
const UpdateProfileSchema = z.object({
  name: z.string().trim().min(1).optional(),
  nativeLanguage: z.string().trim().optional(),
  foreignLanguage: z.string().trim().optional(),
  appLanguage: z.string().trim().optional(),
  questionsInQuiz: z.number().int().min(8).max(20).optional(),
  questionsInQuizRepeat: z.number().int().min(8).max(20).optional(),
});

/**
 * DTO for updating user profile.
 * Created from Zod schema using nestjs-zod for automatic validation.
 *
 * Only safe profile fields can be updated:
 * - Personal preferences (name, languages)
 * - Quiz settings
 *
 * Sensitive fields cannot be updated via this DTO:
 * - email (requires verification)
 * - oauthId (managed by OAuth provider)
 * - authProvider (managed by OAuth provider)
 * - activated (managed by system)
 * - oauthTokens (managed by auth flow)
 * - token (managed by auth flow)
 */
export class UpdateProfileDto extends createZodDto(UpdateProfileSchema) {}
