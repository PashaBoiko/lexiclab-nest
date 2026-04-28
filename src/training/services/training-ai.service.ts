import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { BedrockService } from '../../shared/services/bedrock.service';
import {
  buildSentenceGenerationPrompt,
  buildTranslationValidationPrompt,
  formatVocabularyList,
} from '../prompts/training-prompts';

export type TranslationIssueType =
  | 'grammar'
  | 'vocabulary'
  | 'spelling'
  | 'word-order'
  | 'style';

export interface TranslationIssue {
  type: TranslationIssueType;
  original: string;
  suggestion: string;
  explanation: string;
}

export interface TranslationValidationResult {
  score: number;
  correctTranslation: string;
  summary: string;
  strengths: string[];
  issues: TranslationIssue[];
  alternatives: string[];
}

const VALID_ISSUE_TYPES: ReadonlySet<TranslationIssueType> = new Set([
  'grammar',
  'vocabulary',
  'spelling',
  'word-order',
  'style',
]);

/**
 * Service for training-specific AI operations.
 * Handles prompt building, response parsing, and validation for training features.
 * Uses BedrockService as a low-level AWS client wrapper.
 */
@Injectable()
export class TrainingAiService {
  private readonly logger = new Logger(TrainingAiService.name);

  constructor(private readonly bedrockService: BedrockService) {}

  /**
   * Generates practice sentences using vocabulary words.
   * Uses AI to create sentences at the specified CEFR difficulty level,
   * incorporating vocabulary words naturally and providing exact character positions.
   *
   * @param params - Parameters for sentence generation
   * @param params.words - Array of vocabulary words already resolved to fromLanguage ({ word, _id })
   * @param params.difficulty - CEFR difficulty level (A1-C1)
   * @param params.fromLanguage - Language code the generated sentences will be written in
   * @param params.toLanguage - Language code the user will translate into
   * @param params.wordsPerSentence - Number of vocabulary words per sentence (1-3)
   * @param params.sentencesCount - Fixed number of sentences to generate
   * @returns Generated sentences with word mappings and positions
   * @throws InternalServerErrorException if AI model invocation fails or returns invalid data
   */
  async generateSentences(params: {
    words: Array<{ word: string; _id: string }>;
    difficulty: string;
    fromLanguage: string;
    toLanguage: string;
    wordsPerSentence: number;
    sentencesCount: number;
  }): Promise<any> {
    // Calculate optimal number of sentences based on available words
    const maxPossibleSentences = Math.floor(
      params.words.length / params.wordsPerSentence,
    );
    const targetSentenceCount = Math.min(
      params.sentencesCount,
      maxPossibleSentences,
    );

    this.logger.log(
      `Generating sentences: difficulty=${params.difficulty}, ${params.fromLanguage}->${params.toLanguage}, wordsPerSentence=${params.wordsPerSentence}, availableWords=${params.words.length}, targetSentences=${targetSentenceCount} (max: ${params.sentencesCount})`,
    );

    // Format vocabulary list for prompt (words are already in fromLanguage)
    const wordList = formatVocabularyList(params.words);

    // Build the AI prompt using prompt builder
    const prompt = buildSentenceGenerationPrompt({
      difficulty: params.difficulty,
      sentenceLanguage: params.fromLanguage,
      wordsPerSentence: params.wordsPerSentence,
      targetSentenceCount,
      maxSentenceCount: params.sentencesCount,
      totalWordsCount: params.words.length,
      wordList,
    });

    const startTime = Date.now();

    try {
      // Call the AI model with retry logic and timeout (30 seconds)
      this.logger.log('Starting AI sentence generation');
      const responseText = await this.withTimeout(
        this.bedrockService.invokeModelWithRetry(prompt),
        30000,
      );

      // Parse the JSON response
      let parsedResponse: any;
      try {
        // Try to extract JSON if the response contains extra text
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsedResponse = JSON.parse(jsonMatch[0]);
        } else {
          parsedResponse = JSON.parse(responseText);
        }
      } catch (parseError) {
        this.logger.error(
          `Failed to parse AI response as JSON. Parse error: ${parseError.message}. Raw response (first 500 chars): ${responseText.substring(0, 500)}`,
        );
        throw new InternalServerErrorException(
          'AI returned an invalid response. Please try again.',
        );
      }

      // Validate response structure
      if (
        !parsedResponse.sentences ||
        !Array.isArray(parsedResponse.sentences) ||
        parsedResponse.sentences.length === 0
      ) {
        this.logger.error(
          `Invalid response structure from AI model. Expected 'sentences' array but got: ${JSON.stringify(parsedResponse).substring(0, 500)}`,
        );
        throw new InternalServerErrorException(
          'AI returned an invalid response. Please try again.',
        );
      }

      // Validate each sentence has required fields and correct word positions
      for (const sentence of parsedResponse.sentences) {
        if (
          !sentence.sentence ||
          !Array.isArray(sentence.targetWords) ||
          !Array.isArray(sentence.wordIds)
        ) {
          this.logger.error(
            `Invalid sentence format in AI response. Missing required fields in: ${JSON.stringify(sentence).substring(0, 200)}`,
          );
          throw new InternalServerErrorException(
            'AI returned incomplete sentence data. Please try again.',
          );
        }

        // Validate and auto-correct word positions
        sentence.targetWords = this.validateAndCorrectWordPositions(
          sentence.sentence,
          sentence.targetWords,
        );
      }

      const duration = Date.now() - startTime;
      this.logger.log(
        `Successfully generated ${parsedResponse.sentences.length} sentences in ${duration}ms`,
      );

      return parsedResponse;
    } catch (error) {
      const duration = Date.now() - startTime;

      // Re-throw InternalServerErrorException as-is
      if (error instanceof InternalServerErrorException) {
        this.logger.error(
          `Sentence generation failed after ${duration}ms: ${error.message}`,
        );
        throw error;
      }

      // Handle timeout errors
      if (error.message?.includes('timed out')) {
        this.logger.error(
          `Sentence generation timed out after ${duration}ms`,
          error.stack,
        );
        throw new InternalServerErrorException(
          'Request timed out. Please try again.',
        );
      }

      // Log and wrap unexpected errors
      this.logger.error(
        `Unexpected error in generateSentences after ${duration}ms: ${error.name || 'Unknown'} - ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        `Failed to generate sentences: ${error.message}`,
      );
    }
  }

  /**
   * Validates a user's translation and produces structured feedback.
   * Uses AI to evaluate the translation semantically (not word-for-word), focusing on
   * meaning preservation, grammar, and natural language usage, then returns a rich
   * payload the UI can render: score, reference translation, verdict, strengths,
   * per-issue corrections, and alternative translations.
   *
   * The AI is lenient with minor grammatical errors and prioritizes whether the core
   * meaning is conveyed.
   *
   * @param params - Parameters for translation validation
   * @param params.originalSentence - The original sentence (written in fromLanguage)
   * @param params.userTranslation - The user's translation attempt (expected in toLanguage)
   * @param params.fromLanguage - Language code the original sentence is written in
   * @param params.toLanguage - Language code the user is expected to translate into
   * @param params.feedbackLanguage - Language code the feedback prose must be written in
   * @returns Structured validation result (see TranslationValidationResult)
   * @throws InternalServerErrorException if AI model invocation fails or returns unparseable data
   */
  async validateTranslation(params: {
    originalSentence: string;
    userTranslation: string;
    fromLanguage: string;
    toLanguage: string;
    feedbackLanguage: string;
  }): Promise<TranslationValidationResult> {
    this.logger.log(
      `Validating translation ${params.fromLanguage}->${params.toLanguage} (feedback in ${params.feedbackLanguage}) for sentence: "${params.originalSentence.substring(0, 50)}..."`,
    );

    // Build the AI prompt using prompt builder
    const prompt = buildTranslationValidationPrompt({
      originalSentence: params.originalSentence,
      userTranslation: params.userTranslation,
      sourceLanguage: params.fromLanguage,
      targetLanguage: params.toLanguage,
      feedbackLanguage: params.feedbackLanguage,
    });

    const startTime = Date.now();

    try {
      // Call the AI model with retry logic and timeout (30 seconds)
      this.logger.log('Starting AI translation validation');
      const responseText = await this.withTimeout(
        this.bedrockService.invokeModelWithRetry(prompt),
        30000,
      );

      // Parse the JSON response
      let parsedResponse: any;
      try {
        // Try to extract JSON if the response contains extra text
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsedResponse = JSON.parse(jsonMatch[0]);
        } else {
          parsedResponse = JSON.parse(responseText);
        }
      } catch (parseError) {
        this.logger.error(
          `Failed to parse AI response as JSON. Parse error: ${parseError.message}. Raw response (first 500 chars): ${responseText.substring(0, 500)}`,
        );
        throw new InternalServerErrorException(
          'AI returned an invalid response. Please try again.',
        );
      }

      // Validate top-level shape; the score and summary are non-negotiable.
      if (
        typeof parsedResponse.score !== 'number' ||
        typeof parsedResponse.summary !== 'string'
      ) {
        this.logger.error(
          `Invalid response structure from AI model. Expected {score: number, summary: string, ...} but got: ${JSON.stringify(parsedResponse).substring(0, 500)}`,
        );
        throw new InternalServerErrorException(
          'AI returned an invalid response. Please try again.',
        );
      }

      const result = this.normalizeValidationResponse(
        parsedResponse,
        params.userTranslation,
      );

      const duration = Date.now() - startTime;
      this.logger.log(
        `Successfully validated translation with score: ${result.score} ` +
          `(strengths=${result.strengths.length}, issues=${result.issues.length}, alternatives=${result.alternatives.length}) in ${duration}ms`,
      );

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;

      // Re-throw InternalServerErrorException as-is
      if (error instanceof InternalServerErrorException) {
        this.logger.error(
          `Translation validation failed after ${duration}ms: ${error.message}`,
        );
        throw error;
      }

      // Handle timeout errors
      if (error.message?.includes('timed out')) {
        this.logger.error(
          `Translation validation timed out after ${duration}ms`,
          error.stack,
        );
        throw new InternalServerErrorException(
          'Request timed out. Please try again.',
        );
      }

      // Log and wrap unexpected errors
      this.logger.error(
        `Unexpected error in validateTranslation after ${duration}ms: ${error.name || 'Unknown'} - ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        `Failed to validate translation: ${error.message}`,
      );
    }
  }

  /**
   * Coerces the raw AI JSON into a well-typed TranslationValidationResult.
   * The prompt is the primary contract; this only repairs shape drift so the UI
   * never has to branch on missing keys or malformed entries:
   * - clamps score to [0, 100] and rounds to integer
   * - defaults missing string fields to ""
   * - drops malformed strengths / alternatives (non-strings, blanks)
   * - drops issues with an unknown type or whose "original" is not actually
   *   present in the user's translation (no fuzzy match — UI should be able to
   *   trust the substring is real)
   */
  private normalizeValidationResponse(
    raw: any,
    userTranslation: string,
  ): TranslationValidationResult {
    const score = Math.max(0, Math.min(100, Math.round(Number(raw.score) || 0)));

    const correctTranslation =
      typeof raw.correctTranslation === 'string' ? raw.correctTranslation : '';

    const summary = typeof raw.summary === 'string' ? raw.summary : '';

    const cleanStringArray = (value: unknown): string[] =>
      Array.isArray(value)
        ? value
            .filter((entry): entry is string => typeof entry === 'string')
            .map((entry) => entry.trim())
            .filter((entry) => entry.length > 0)
        : [];

    const strengths = cleanStringArray(raw.strengths);
    const alternatives = cleanStringArray(raw.alternatives).filter(
      (alt) => alt !== correctTranslation,
    );

    const issues: TranslationIssue[] = Array.isArray(raw.issues)
      ? raw.issues
          .filter(
            (entry: any) =>
              entry &&
              typeof entry === 'object' &&
              VALID_ISSUE_TYPES.has(entry.type) &&
              typeof entry.original === 'string' &&
              typeof entry.suggestion === 'string' &&
              typeof entry.explanation === 'string',
          )
          .filter((entry: any) => {
            const present = userTranslation.includes(entry.original);
            if (!present) {
              this.logger.warn(
                `Dropping issue: "original" substring "${entry.original}" not present in user's translation "${userTranslation}"`,
              );
            }
            return present;
          })
          .map((entry: any) => ({
            type: entry.type as TranslationIssueType,
            original: entry.original,
            suggestion: entry.suggestion,
            explanation: entry.explanation,
          }))
      : [];

    return {
      score,
      correctTranslation,
      summary,
      strengths,
      issues,
      alternatives,
    };
  }

  /**
   * Validates and auto-corrects word positions in generated sentences.
   * Ensures that each targetWord's startIndex/endIndex actually matches the word in the sentence.
   * @param sentence - The sentence text
   * @param targetWords - Array of target words with positions
   * @returns Validated and corrected target words array
   */
  private validateAndCorrectWordPositions(
    sentence: string,
    targetWords: Array<{ word: string; startIndex: number; endIndex: number }>,
  ): Array<{ word: string; startIndex: number; endIndex: number }> {
    return targetWords.map((tw) => {
      const extractedWord = sentence.substring(tw.startIndex, tw.endIndex);

      if (extractedWord.toLowerCase() === tw.word.toLowerCase()) {
        return tw; // Position is correct
      }

      // Try to find the word in the sentence
      const index = sentence.toLowerCase().indexOf(tw.word.toLowerCase());
      if (index !== -1) {
        this.logger.warn(
          `Auto-corrected word position for "${tw.word}" in sentence "${sentence}": ${tw.startIndex}-${tw.endIndex} -> ${index}-${index + tw.word.length}`,
        );
        return {
          word: tw.word,
          startIndex: index,
          endIndex: index + tw.word.length,
        };
      }

      // Word not found - return original (frontend will handle gracefully)
      this.logger.error(
        `Could not find word "${tw.word}" in sentence: "${sentence}"`,
      );
      return tw;
    });
  }

  /**
   * Wraps a promise with a timeout.
   * @param promise - The promise to wrap
   * @param timeoutMs - Timeout in milliseconds
   * @returns The promise result or throws a timeout error
   */
  private async withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error(`Request timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
    });
    return Promise.race([promise, timeout]);
  }
}
