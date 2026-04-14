import { Module, forwardRef } from '@nestjs/common';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';
import { CollectionsModule } from '../collections/collections.module';
import { StatisticsModule } from '../statistics/statistics.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';

/**
 * QuizModule manages quiz functionality.
 *
 * This module provides the quiz submission endpoint that implements
 * spaced repetition learning by updating word iteration counters.
 *
 * Dependencies:
 * - CollectionsModule: Provides access to Collection model and CollectionsService
 * - StatisticsModule: Provides StatisticsService for tracking quiz completions
 * - AuthModule: Provides CognitoAuthGuard for authentication
 * - UsersModule: Provides User model required by CognitoAuthGuard
 *
 * Endpoints:
 * - POST /quiz - Submit quiz results (requires authentication)
 *
 * Exports:
 * - QuizService: Exported for potential future use by other modules
 */
@Module({
  imports: [
    CollectionsModule,
    forwardRef(() => StatisticsModule),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
  ],
  controllers: [QuizController],
  providers: [QuizService],
  exports: [QuizService],
})
export class QuizModule {}
