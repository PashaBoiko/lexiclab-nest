import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Collection,
  CollectionDocument,
} from '../collections/schemas/collection.schema';
import { StatisticsService } from '../statistics/statistics.service';

/**
 * Service for managing quiz operations.
 * Handles quiz submission and updates word iteration counters for spaced repetition.
 */
@Injectable()
export class QuizService {
  private readonly logger = new Logger(QuizService.name);

  constructor(
    @InjectModel(Collection.name)
    private readonly collectionModel: Model<CollectionDocument>,
    private readonly statisticsService: StatisticsService,
  ) {}

  /**
   * Submit quiz results and update word iterations.
   *
   * This method implements the spaced repetition algorithm by incrementing
   * the iteration counter for words that were answered correctly in the quiz.
   *
   * Workflow:
   * 1. Find the specified collection (or user's default collection)
   * 2. Increment iteration counter for each word ID in the submission
   * 3. Save the updated collection
   * 4. Update statistics (quiz_completed count)
   * 5. Return the updated collection
   *
   * Iteration Counter Logic:
   * - iteration = 0: New word or needs practice
   * - iteration = 1-3: Learning
   * - iteration = 4+: Well-known
   * - Higher iteration = word appears less frequently in future quizzes
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param wordIds - Array of word subdocument IDs that were correctly answered
   * @returns Promise resolving to the updated collection document
   * @throws NotFoundException if the collection doesn't exist or user doesn't own it
   *
   * @example
   * const collection = await quizService.submitQuiz(userId, collectionId, ['wordId1', 'wordId2', 'wordId3']);
   */
  async submitQuiz(
    userId: string,
    collectionId: string,
    wordIds: string[],
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Submitting quiz for user ${userId}, collection ${collectionId} with ${wordIds.length} words`,
    );

    // Find the specified collection (with ownership check)
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found for user ${userId}`,
      );
      throw new NotFoundException('Collection not found');
    }

    // Update iteration for each submitted word ID
    let updatedCount = 0;
    for (const wordId of wordIds) {
      const word = collection.words.id(wordId);
      if (word) {
        word.iteration += 1;
        updatedCount++;
        this.logger.debug(
          `Updated word ${wordId}: iteration=${word.iteration}`,
        );
      } else {
        this.logger.debug(
          `Word ID ${wordId} not found in collection, skipping`,
        );
      }
    }

    // Save collection with updated iterations
    await collection.save();

    // Update statistics (track quiz completion)
    await this.statisticsService.pushStatistic(userId, { quiz_completed: 1 });

    this.logger.log(
      `Quiz submitted for user ${userId}: ${updatedCount} words updated out of ${wordIds.length}`,
    );

    return collection;
  }
}
