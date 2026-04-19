import { Controller, Get } from '@nestjs/common';
import {
  SUPPORTED_LANGUAGES,
  QUIZ_CONFIG,
  QUESTION_TYPES,
  TRAINING_CONFIG,
} from '../common/constants';

/**
 * Public configuration endpoint.
 * Provides client-side configuration without requiring authentication.
 */
@Controller('config')
export class ConfigController {
  /**
   * Get public configuration.
   * Returns supported languages, quiz settings, question types, and training settings.
   *
   * This is a PUBLIC endpoint - no authentication required.
   * Used by frontend to get available languages and configuration.
   *
   * @returns Public configuration object
   */
  @Get('public')
  getPublicConfig() {
    return {
      languages: SUPPORTED_LANGUAGES,
      limitOfCorrectAnswers: QUIZ_CONFIG.limitOfCorrectAnswers,
      quizAmountOfQuestions: QUIZ_CONFIG.quizAmountOfQuestions,
      questionTypes: QUESTION_TYPES,
      trainingSentencesPerSession: TRAINING_CONFIG.sentencesPerSession,
    };
  }
}
