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
   * @param params.words - Array of vocabulary words with native, target, and _id
   * @param params.difficulty - CEFR difficulty level (A1-C1)
   * @param params.direction - Translation direction (en-to-native or native-to-en)
   * @param params.wordsPerSentence - Number of vocabulary words per sentence (1-3)
   * @param params.sentencesCount - Fixed number of sentences to generate
   * @param params.nativeLanguage - User's native language code
   * @param params.targetLanguage - Target language being learned
   * @returns Generated sentences with word mappings and positions
   * @throws InternalServerErrorException if AI model invocation fails or returns invalid data
   */
  async generateSentences(params: {
    words: Array<{ native: string; target: string; _id: string }>;
    difficulty: string;
    direction: string;
    wordsPerSentence: number;
    sentencesCount: number;
    nativeLanguage: string;
    targetLanguage: string;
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
      `Generating sentences: difficulty=${params.difficulty}, direction=${params.direction}, wordsPerSentence=${params.wordsPerSentence}, availableWords=${params.words.length}, targetSentences=${targetSentenceCount} (max: ${params.sentencesCount})`,
    );

    // Determine which language to generate sentences in based on direction
    const sentenceLanguage =
      params.direction === 'en-to-native'
        ? params.targetLanguage
        : params.nativeLanguage;

    // Determine which word field to use (native or target)
    const useNativeWords = params.direction === 'native-to-en';

    // Format vocabulary list for prompt
    const wordList = formatVocabularyList(params.words, useNativeWords);

    // Build the AI prompt using prompt builder
    const prompt = buildSentenceGenerationPrompt({
      difficulty: params.difficulty,
      sentenceLanguage,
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
   * Validates a user's translation and provides scoring with feedback.
   * Uses AI to evaluate translation semantically (not word-for-word), focusing on
   * meaning preservation, grammar, and natural language usage.
   *
   * The AI is lenient with minor grammatical errors and prioritizes whether
   * the core meaning is accurately conveyed.
   *
   * @param params - Parameters for translation validation
   * @param params.originalSentence - The original sentence in source language
   * @param params.userTranslation - The user's translation attempt
   * @param params.nativeLanguage - The user's native language code
   * @param params.targetLanguage - The target language being learned
   * @returns Score (0-100) and detailed constructive feedback
   * @throws InternalServerErrorException if AI model invocation fails or returns invalid data
   */
  async validateTranslation(params: {
    originalSentence: string;
    userTranslation: string;
    nativeLanguage: string;
    targetLanguage: string;
  }): Promise<{ score: number; feedback: string }> {
    this.logger.log(
      `Validating translation for sentence: "${params.originalSentence.substring(0, 50)}..."`,
    );

    // Build the AI prompt using prompt builder
    const prompt = buildTranslationValidationPrompt({
      originalSentence: params.originalSentence,
      userTranslation: params.userTranslation,
      sourceLanguage: params.nativeLanguage,
      targetLanguage: params.targetLanguage,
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

      // Validate response structure
      if (
        typeof parsedResponse.score !== 'number' ||
        typeof parsedResponse.feedback !== 'string'
      ) {
        this.logger.error(
          `Invalid response structure from AI model. Expected {score: number, feedback: string} but got: ${JSON.stringify(parsedResponse).substring(0, 500)}`,
        );
        throw new InternalServerErrorException(
          'AI returned an invalid response. Please try again.',
        );
      }

      // Ensure score is within valid range
      const validatedScore = Math.max(
        0,
        Math.min(100, Math.round(parsedResponse.score)),
      );

      const duration = Date.now() - startTime;
      this.logger.log(
        `Successfully validated translation with score: ${validatedScore} in ${duration}ms`,
      );

      return {
        score: validatedScore,
        feedback: parsedResponse.feedback,
      };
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
