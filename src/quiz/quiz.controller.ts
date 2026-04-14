import { Controller, Post, Body, UseGuards, Logger } from '@nestjs/common';
import { QuizService } from './quiz.service';
import { CognitoAuthGuard } from '../auth/guards/cognito-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../users/schemas/user.schema';
import { QuizSubmissionDto } from './dto/quiz-submission.dto';

/**
 * Controller for quiz endpoints.
 * All routes require authentication via CognitoAuthGuard.
 *
 * Base path: /quiz
 *
 * Endpoints:
 * - POST /quiz - Submit quiz results and update word iterations
 */
@Controller('quiz')
@UseGuards(CognitoAuthGuard)
export class QuizController {
  private readonly logger = new Logger(QuizController.name);

  constructor(private readonly quizService: QuizService) {}

  /**
   * POST /quiz
   * Submit quiz results and update word iteration counters.
   *
   * When users complete a quiz, they submit an array of word IDs that were
   * correctly answered along with the collection ID. The system increments
   * the iteration counter for those words (implementing spaced repetition)
   * and tracks the quiz completion in statistics.
   *
   * Request Body:
   * - ids: Array of word IDs (MongoDB ObjectIds) that were correctly answered
   * - collectionId: The collection ID to update
   *
   * Response:
   * - Returns the complete updated collection document with new iteration values
   *
   * Spaced Repetition:
   * - Each correct answer increments the word's iteration counter by 1
   * - Higher iteration = word is well-known, appears less frequently in future quizzes
   * - This enables adaptive learning based on user performance
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param quizSubmissionDto - The quiz submission data with word IDs and collection ID (validated by Zod)
   * @returns The updated collection document with incremented iterations
   * @throws NotFoundException if the collection doesn't exist or user doesn't own it
   * @throws BadRequestException if validation fails (empty array, invalid format)
   */
  @Post()
  async submitQuiz(
    @CurrentUser() user: UserDocument,
    @Body() quizSubmissionDto: QuizSubmissionDto,
  ) {
    this.logger.debug(
      `POST /quiz request from user ${user.email} (${user._id}) with ${quizSubmissionDto.ids.length} word IDs for collection ${quizSubmissionDto.collectionId}`,
    );
    return this.quizService.submitQuiz(
      user._id.toString(),
      quizSubmissionDto.collectionId,
      quizSubmissionDto.ids,
    );
  }
}
