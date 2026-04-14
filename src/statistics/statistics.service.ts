import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Statistic, StatisticDocument } from './schemas/statistic.schema';

/**
 * Interface for statistic updates passed to pushStatistic method.
 * All fields are optional - only provided fields will be incremented.
 */
export interface StatisticUpdate {
  word?: number;
  quiz_completed?: number;
  repeat_completed?: number;
}

/**
 * Service for managing user statistics.
 * Handles retrieval and updates of learning statistics.
 */
@Injectable()
export class StatisticsService {
  private readonly logger = new Logger(StatisticsService.name);

  constructor(
    @InjectModel(Statistic.name)
    private readonly statisticModel: Model<StatisticDocument>,
  ) {}

  /**
   * Get a user's statistics by userId.
   * Returns the statistics if they exist, or an empty statistics structure if not.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns The user's statistic document or an empty statistics structure
   */
  async getStatistics(userId: string): Promise<StatisticDocument | any> {
    this.logger.debug(`Fetching statistics for user ID: ${userId}`);

    const statistics = await this.statisticModel.findOne({ userId }).exec();

    if (!statistics) {
      this.logger.debug(
        `No statistics found for user ${userId}, returning empty structure`,
      );
      // Return empty structure without creating a document
      // The document will be created when the first statistic is pushed
      return {
        userId,
        statistics: [],
      };
    }

    this.logger.debug(
      `Statistics retrieved for user ${userId} with ${statistics.statistics.length} entries`,
    );
    return statistics;
  }

  /**
   * Push statistic updates for a user.
   * This method is called by other modules to track user activity:
   * - DictionaryModule calls when users add words
   * - QuizModule calls when users complete quizzes
   *
   * The method finds or creates a statistics document for the user,
   * finds or creates today's statistics entry, and increments the provided counters.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param updates - Object containing counters to increment (word, quiz_completed, repeat_completed)
   * @returns Promise that resolves when statistics are updated
   *
   * @example
   * // Track when user adds a word
   * await statisticsService.pushStatistic(userId, { word: 1 });
   *
   * @example
   * // Track when user completes a quiz
   * await statisticsService.pushStatistic(userId, { quiz_completed: 1 });
   */
  async pushStatistic(userId: string, updates: StatisticUpdate): Promise<void> {
    this.logger.debug(
      `Pushing statistics for user ${userId}: ${JSON.stringify(updates)}`,
    );

    try {
      // Find or create statistics document
      let statistic = await this.statisticModel.findOne({ userId }).exec();

      if (!statistic) {
        this.logger.debug(
          `Creating new statistics document for user ${userId}`,
        );
        statistic = new this.statisticModel({
          userId,
          statistics: [],
        });
      }

      // Get today's date (start of day for comparison)
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Find today's statistics entry
      let todayStats = statistic.statistics.find((stat) => {
        const statDate = new Date(stat.date);
        statDate.setHours(0, 0, 0, 0);
        return statDate.getTime() === today.getTime();
      });

      // Create new entry for today if it doesn't exist
      if (!todayStats) {
        this.logger.debug(
          `Creating new statistics entry for today for user ${userId}`,
        );
        const newStats = {
          word: 0,
          quiz_completed: 0,
          repeat_completed: 0,
          date: today,
        };
        statistic.statistics.push(newStats as any);
        todayStats = newStats;
      }

      // Update counters (increment, don't replace)
      if (updates.word !== undefined) {
        todayStats.word += updates.word;
      }
      if (updates.quiz_completed !== undefined) {
        todayStats.quiz_completed += updates.quiz_completed;
      }
      if (updates.repeat_completed !== undefined) {
        todayStats.repeat_completed += updates.repeat_completed;
      }

      // Save the updated document
      await statistic.save();

      this.logger.log(
        `Statistics updated for user ${userId}: word=${todayStats.word}, quiz_completed=${todayStats.quiz_completed}, repeat_completed=${todayStats.repeat_completed}`,
      );
    } catch (error) {
      // Log the error but don't throw - statistics tracking should not break main functionality
      this.logger.warn(
        `Failed to update statistics for user ${userId}: ${error.message}`,
        error.stack,
      );
    }
  }
}
