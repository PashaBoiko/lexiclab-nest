import {
  Injectable,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'crypto';
import { TrainingAiService } from './services/training-ai.service';
import { CollectionsService } from '../collections/collections.service';
import { GenerateSentencesDto } from './dto/generate-sentences.dto';
import { ValidateTranslationDto } from './dto/validate-translation.dto';
import { SkipSentenceDto } from './dto/skip-sentence.dto';
import { CompleteSessionDto } from './dto/complete-session.dto';
import {
  TrainingSession,
  TrainingSessionDocument,
} from './schemas/training-session.schema';
import { TRAINING_CONFIG } from '../common/constants';

/**
 * Service for managing training functionality.
 * Handles AI-powered sentence generation, translation validation,
 * and session tracking for translation practice.
 */
@Injectable()
export class TrainingService {
  private readonly logger = new Logger(TrainingService.name);

  constructor(
    @InjectModel(TrainingSession.name)
    private readonly trainingSessionModel: Model<TrainingSessionDocument>,
    private readonly trainingAiService: TrainingAiService,
    private readonly collectionsService: CollectionsService,
  ) {}

  /**
   * Generate practice sentences using user's vocabulary words.
   * Fetches words from user's default collection, validates the count,
   * and uses AI to generate sentences at the specified difficulty level.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param dto - The sentence generation request parameters
   * @returns Object containing array of generated sentences with word positions
   * @throws BadRequestException if user has no collection, requested words are missing,
   *   or fromLanguage/toLanguage do not match the collection's language pair
   */
  async generateSentences(userId: string, dto: GenerateSentencesDto) {
    this.logger.debug(
      `Generating sentences for user ${userId} with difficulty: ${dto.difficulty}, fromLanguage: ${dto.fromLanguage}, toLanguage: ${dto.toLanguage}, wordsPerSentence: ${dto.wordsPerSentence}`,
    );

    // 1. Fetch user's collections to get the default collection
    const collections = await this.collectionsService.getUserCollections(userId);

    if (collections.length === 0) {
      this.logger.warn(
        `User ${userId} has no collections. Cannot generate sentences.`,
      );
      throw new BadRequestException(
        'You must have at least one collection with vocabulary words to generate sentences.',
      );
    }

    // Find the default collection (sorted by isDefault first, so first one is default)
    const defaultCollection = collections[0];

    this.logger.debug(
      `Using collection ${defaultCollection._id} (${defaultCollection.name}) for user ${userId}. Total words in collection: ${defaultCollection.words.length}`,
    );

    // 2. Validate fromLanguage/toLanguage match this collection's language pair, and
    //    determine which word field (native vs target) holds the from-language text.
    const collectionLanguages = [
      defaultCollection.nativeLanguage,
      defaultCollection.targetLanguage,
    ];
    if (
      !collectionLanguages.includes(dto.fromLanguage) ||
      !collectionLanguages.includes(dto.toLanguage)
    ) {
      this.logger.warn(
        `Requested language pair ${dto.fromLanguage}->${dto.toLanguage} does not match collection ${defaultCollection._id} pair ${defaultCollection.nativeLanguage}/${defaultCollection.targetLanguage}`,
      );
      throw new BadRequestException(
        `fromLanguage and toLanguage must match the collection's language pair (${defaultCollection.nativeLanguage}/${defaultCollection.targetLanguage}).`,
      );
    }
    const fromIsNative = dto.fromLanguage === defaultCollection.nativeLanguage;

    // 3. Find the words by IDs from the collection (already resolved to from-language)
    const requestedWords = dto.wordIds
      .map((wordId) => {
        const word = defaultCollection.words.id(wordId);
        if (!word) {
          this.logger.warn(
            `Word ${wordId} not found in collection ${defaultCollection._id}`,
          );
          return null;
        }
        return {
          _id: word._id.toString(),
          word: fromIsNative ? word.native : word.target,
        };
      })
      .filter((word) => word !== null);

    // 4. Validate we have the required number of words
    if (requestedWords.length < dto.wordIds.length) {
      const missingCount = dto.wordIds.length - requestedWords.length;
      this.logger.warn(
        `User ${userId} provided ${dto.wordIds.length} word IDs, but only ${requestedWords.length} were found in collection ${defaultCollection._id}. Missing: ${missingCount}`,
      );
      throw new BadRequestException(
        `Some word IDs were not found in your collection. Requested: ${dto.wordIds.length}, Found: ${requestedWords.length}`,
      );
    }

    this.logger.debug(
      `Successfully found all ${requestedWords.length} requested words for user ${userId}`,
    );

    // 5. Call trainingAiService.generateSentences() with the words and settings
    const aiResponse = await this.trainingAiService.generateSentences({
      words: requestedWords,
      difficulty: dto.difficulty,
      fromLanguage: dto.fromLanguage,
      toLanguage: dto.toLanguage,
      wordsPerSentence: dto.wordsPerSentence,
      sentencesCount: TRAINING_CONFIG.sentencesPerSession,
    });

    // 5. Generate UUIDs for each sentence and format response
    const sentences = aiResponse.sentences.map((sentence: any) => ({
      id: randomUUID(),
      originalSentence: sentence.sentence,
      targetWords: sentence.targetWords,
      wordIds: sentence.wordIds,
    }));

    this.logger.log(
      `Successfully generated ${sentences.length} sentences for user ${userId}`,
    );

    return { sentences };
  }

  /**
   * Validate a user's translation and produce structured AI feedback.
   * Returns score, reference translation, verdict summary, strengths,
   * per-issue corrections (grammar/vocabulary/spelling/word-order/style),
   * and alternative valid translations — see TranslationValidationResult.
   * The response also carries `isSkipped: false` so the client can use the
   * same component for validate and skip results.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param dto - The translation validation request parameters (includes fromLanguage/toLanguage)
   * @returns Structured validation result + isSkipped flag
   * @throws InternalServerErrorException if AI model invocation fails
   */
  async validateTranslation(userId: string, dto: ValidateTranslationDto) {
    this.logger.debug(
      `Validating translation for user ${userId}, sentenceId: ${dto.sentenceId}, ${dto.fromLanguage} -> ${dto.toLanguage}, feedback in ${dto.feedbackLanguage}`,
    );

    // Languages come from the request (the active training session state on the client).
    // No collection lookup is needed here.
    const validationResult = await this.trainingAiService.validateTranslation({
      originalSentence: dto.originalSentence,
      userTranslation: dto.userTranslation,
      fromLanguage: dto.fromLanguage,
      toLanguage: dto.toLanguage,
      feedbackLanguage: dto.feedbackLanguage,
    });

    this.logger.log(
      `Successfully validated translation for user ${userId} with score: ${validationResult.score}`,
    );

    return {
      ...validationResult,
      isSkipped: false,
    };
  }

  /**
   * Skip a sentence without submitting a translation.
   * Returns a fixed response with score 0 and isSkipped flag set to true.
   *
   * This is a simple endpoint that requires no database operations or AI calls.
   * The sentenceId is logged for potential future analytics but is not stored.
   * The response format matches validateTranslation() for consistency in the client.
   *
   * @param dto - The skip sentence request parameters
   * @returns Object containing score (0), feedback message, and isSkipped (true) flag
   */
  skipSentence(dto: SkipSentenceDto) {
    this.logger.debug(`Sentence ${dto.sentenceId} was skipped`);
    return {
      score: 0,
      isSkipped: true,
      correctTranslation: '',
      summary: 'Sentence was skipped',
      strengths: [],
      issues: [],
      alternatives: [],
    };
  }

  /**
   * Complete a training session and save it to the database.
   * Calculates the overall score as the average of all sentence scores
   * and stores the session with all results for historical tracking.
   *
   * The overall score is calculated by summing all individual sentence scores
   * and dividing by the total number of sentences, then rounding to the nearest
   * integer. This provides a single performance metric for the session.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param dto - The session completion data including results and settings
   * @returns Object containing sessionId, overallScore, and confirmation message
   */
  async completeSession(userId: string, dto: CompleteSessionDto) {
    this.logger.debug(
      `Completing training session for user ${userId} with ${dto.results.length} sentences`,
    );

    // Calculate overall score as average of all sentence scores
    const totalScore = dto.results.reduce((sum, result) => sum + result.score, 0);
    const overallScore = Math.round(totalScore / dto.results.length);

    this.logger.debug(
      `Calculated overall score: ${overallScore} (total: ${totalScore}, count: ${dto.results.length})`,
    );

    // Create and save session document
    const session = new this.trainingSessionModel({
      userId: new Types.ObjectId(userId),
      completedAt: new Date(),
      overallScore,
      sentencesCompleted: dto.results.length,
      difficulty: dto.settings.difficulty,
      direction: dto.settings.direction,
      wordsPerSentence: dto.settings.wordsPerSentence,
      results: dto.results,
    });

    const savedSession = await session.save();

    this.logger.log(
      `Successfully saved training session ${savedSession._id} for user ${userId} with overall score: ${overallScore}`,
    );

    return {
      sessionId: savedSession._id.toString(),
      overallScore,
      message: 'Session saved successfully',
    };
  }

  /**
   * Retrieve training session history for a user.
   * Returns all completed sessions sorted by completion date (newest first).
   * Each session includes summary information but excludes detailed results array
   * for performance and simplicity.
   *
   * The query uses lean() for better read performance and select() to fetch
   * only the necessary fields. Sessions are returned in reverse chronological
   * order to show most recent activity first.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns Object containing array of session summaries
   */
  async getHistory(userId: string) {
    this.logger.debug(`Fetching training history for user ${userId}`);

    const sessions = await this.trainingSessionModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ completedAt: -1 }) // Newest first
      .select('_id completedAt overallScore sentencesCompleted difficulty')
      .lean()
      .exec();

    this.logger.log(
      `Successfully fetched ${sessions.length} training sessions for user ${userId}`,
    );

    return {
      sessions: sessions.map((session) => ({
        id: session._id.toString(),
        completedAt: session.completedAt.toISOString(),
        overallScore: session.overallScore,
        sentencesCompleted: session.sentencesCompleted,
        difficulty: session.difficulty,
      })),
    };
  }
}
