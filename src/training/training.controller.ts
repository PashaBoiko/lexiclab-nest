import { Controller, Post, Get, Body, UseGuards, Logger } from '@nestjs/common';
import { TrainingService } from './training.service';
import { CognitoAuthGuard } from '../auth/guards/cognito-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../users/schemas/user.schema';
import { GenerateSentencesDto } from './dto/generate-sentences.dto';
import { ValidateTranslationDto } from './dto/validate-translation.dto';
import { SkipSentenceDto } from './dto/skip-sentence.dto';
import { CompleteSessionDto } from './dto/complete-session.dto';

/**
 * Controller for training endpoints.
 * All routes require authentication via CognitoAuthGuard.
 *
 * Base path: /training
 *
 * Endpoints:
 * - POST /training/generate - Generate practice sentences using AI
 * - POST /training/validate - Validate user translation with AI feedback
 * - POST /training/skip - Skip a sentence without translation
 * - POST /training/complete - Complete session and save to history
 * - GET /training/history - Retrieve user's training session history
 */
@Controller('training')
@UseGuards(CognitoAuthGuard)
export class TrainingController {
  private readonly logger = new Logger(TrainingController.name);

  constructor(private readonly trainingService: TrainingService) {}

  /**
   * POST /training/generate
   * Generate practice sentences for translation challenge.
   *
   * Users provide word IDs from their vocabulary collection along with
   * desired difficulty level, the source/target languages, and words per sentence.
   * The system generates a fixed number of sentences (3), distributing the vocabulary
   * words according to wordsPerSentence setting.
   *
   * Request Body:
   * - difficulty: CEFR level (A1, A2, B1, B2, C1)
   * - fromLanguage: Language code the generated sentences will be written in (e.g. "en")
   * - toLanguage: Language code the user will translate into (e.g. "ua"); must differ from fromLanguage
   * - wordsPerSentence: Number of vocab words per sentence (1, 2, or 3)
   * - wordIds: Array of word IDs (count = wordsPerSentence × 3)
   *   Examples: 1 word/sentence = 3 IDs, 2 words/sentence = 6 IDs, 3 words/sentence = 9 IDs
   *
   * Response:
   * - sentences: Array of 3 generated sentences with:
   *   - id: Unique UUID for the sentence
   *   - originalSentence: The generated sentence text
   *   - targetWords: Array of vocabulary words with character positions
   *   - wordIds: Array of word IDs used in the sentence
   *
   * Character Positions:
   * - startIndex: 0-based position where the word starts
   * - endIndex: Position after the last character (exclusive)
   * - Used by frontend for highlighting vocabulary words
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param generateDto - The sentence generation parameters (validated by Zod)
   * @returns Object containing array of generated sentences with word positions
   * @throws BadRequestException if the user has no collection, word IDs are missing,
   *   or fromLanguage/toLanguage do not match the collection's language pair
   * @throws InternalServerErrorException if AI model fails
   */
  @Post('generate')
  async generateSentences(
    @CurrentUser() user: UserDocument,
    @Body() generateDto: GenerateSentencesDto,
  ) {
    this.logger.debug(
      `POST /training/generate request from user ${user.email} (${user._id}) with difficulty: ${generateDto.difficulty}, ${generateDto.fromLanguage}->${generateDto.toLanguage}, wordsPerSentence: ${generateDto.wordsPerSentence}`,
    );
    return this.trainingService.generateSentences(
      user._id.toString(),
      generateDto,
    );
  }

  /**
   * POST /training/validate
   * Validate user's translation and provide AI-powered feedback.
   *
   * Users submit their translation of a practice sentence. The AI evaluates
   * the translation semantically (not word-for-word), focusing on whether
   * the meaning is correctly conveyed. It provides a score from 0-100 and
   * constructive feedback.
   *
   * Request Body:
   * - sentenceId: UUID of the sentence being translated
   * - userTranslation: The user's translation attempt (non-empty)
   * - originalSentence: The original sentence to translate (non-empty)
   * - fromLanguage: Language the original sentence is written in (e.g. "en")
   * - toLanguage: Language the user is expected to translate into (e.g. "ua");
   *   must differ from fromLanguage. The AI rejects submissions not in toLanguage.
   *
   * Response:
   * - score: integer 0-100 (translation quality)
   * - isSkipped: boolean flag (always false for submitted translations)
   * - correctTranslation: reference translation in toLanguage
   * - summary: one short sentence verdict in feedbackLanguage
   * - strengths: 0-3 short bullets (in feedbackLanguage), what the user did well
   * - issues: 0-3 entries, each { type, original (verbatim substring of userTranslation),
   *   suggestion (corrected form, in toLanguage), explanation (in feedbackLanguage) }
   *   where type ∈ "grammar" | "vocabulary" | "spelling" | "word-order" | "style"
   * - alternatives: 0-2 alternative valid translations in toLanguage
   *
   * The AI is lenient with minor grammatical errors and prioritizes meaning
   * preservation over perfect grammar. Feedback is encouraging and educational.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param validateDto - The translation validation parameters (validated by Zod)
   * @returns Structured feedback (see fields above)
   * @throws InternalServerErrorException if AI model fails
   */
  @Post('validate')
  async validateTranslation(
    @CurrentUser() user: UserDocument,
    @Body() validateDto: ValidateTranslationDto,
  ) {
    this.logger.debug(
      `POST /training/validate request from user ${user.email} (${user._id}) for sentenceId: ${validateDto.sentenceId}`,
    );
    return this.trainingService.validateTranslation(
      user._id.toString(),
      validateDto,
    );
  }

  /**
   * POST /training/skip
   * Skip a sentence without submitting a translation.
   *
   * Users can skip any sentence in the practice session. Skipped sentences
   * receive a score of 0 and are marked as skipped in the results. This allows
   * users to move past difficult sentences without penalty beyond losing points.
   *
   * Request Body:
   * - sentenceId: UUID of the sentence being skipped
   *
   * Response: same shape as POST /training/validate so the client can render
   * a single result component without branching. For skipped sentences:
   * - score: 0
   * - isSkipped: true
   * - summary: "Sentence was skipped"
   * - correctTranslation: ""
   * - strengths, issues, alternatives: []
   *
   * No database operations or AI calls are performed.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param skipDto - The skip sentence parameters (validated by Zod)
   * @returns Skipped-sentence result with the same shape as validateTranslation()
   */
  @Post('skip')
  async skipSentence(
    @CurrentUser() user: UserDocument,
    @Body() skipDto: SkipSentenceDto,
  ) {
    this.logger.debug(
      `POST /training/skip request from user ${user.email} (${user._id}) for sentenceId: ${skipDto.sentenceId}`,
    );
    return this.trainingService.skipSentence(skipDto);
  }

  /**
   * POST /training/complete
   * Complete a training session and save it to the database.
   *
   * Users submit their complete session results after translating or skipping
   * all sentences in a practice session. The system
   * calculates an overall score as the average of all sentence scores and
   * saves the session to MongoDB for historical tracking.
   *
   * Request Body:
   * - results: Array of sentence results, each containing:
   *   - sentenceId: UUID of the sentence
   *   - score: Score from 0-100 (from AI validation or 0 for skipped)
   *   - isSkipped: Boolean flag indicating if sentence was skipped
   * - settings: Session settings including:
   *   - difficulty: CEFR level (A1, A2, B1, B2, C1)
   *   - direction: Translation direction (en-to-native or native-to-en)
   *   - wordsPerSentence: Number of vocab words per sentence (1, 2, or 3)
   *
   * Response:
   * - sessionId: MongoDB ObjectId of the saved session
   * - overallScore: Calculated average score (0-100, rounded to nearest integer)
   * - message: "Session saved successfully"
   *
   * The overall score is calculated by averaging all sentence scores, providing
   * a single performance metric. All individual sentence results are preserved
   * in the database for detailed analysis.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param completeDto - The session completion data (validated by Zod)
   * @returns Object containing sessionId, overallScore, and confirmation message
   */
  @Post('complete')
  async completeSession(
    @CurrentUser() user: UserDocument,
    @Body() completeDto: CompleteSessionDto,
  ) {
    this.logger.debug(
      `POST /training/complete request from user ${user.email} (${user._id}) with ${completeDto.results.length} sentence results`,
    );
    return this.trainingService.completeSession(
      user._id.toString(),
      completeDto,
    );
  }

  /**
   * GET /training/history
   * Retrieve the authenticated user's training session history.
   *
   * Returns all completed training sessions for the user, sorted by completion
   * date in descending order (newest first). Each session includes summary
   * information: completion timestamp, overall score, number of sentences
   * completed, and difficulty level. The detailed sentence results are excluded
   * for performance and simplicity.
   *
   * Response:
   * - sessions: Array of session summaries, each containing:
   *   - id: MongoDB ObjectId of the session
   *   - completedAt: ISO 8601 timestamp of when the session was completed
   *   - overallScore: Average score across all sentences (0-100)
   *   - sentencesCompleted: Number of sentences completed in the session
   *   - difficulty: CEFR level used for the session (A1, A2, B1, B2, C1)
   *
   * Sessions are sorted newest first to provide most recent activity at the top.
   * This endpoint is read-only and does not support deletion or export functionality.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns Object containing array of session summaries
   */
  @Get('history')
  async getHistory(@CurrentUser() user: UserDocument) {
    this.logger.debug(
      `GET /training/history request from user ${user.email} (${user._id})`,
    );
    return this.trainingService.getHistory(user._id.toString());
  }
}
