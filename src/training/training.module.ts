import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TrainingController } from './training.controller';
import { TrainingService } from './training.service';
import { TrainingAiService } from './services/training-ai.service';
import { CollectionsModule } from '../collections/collections.module';
import { SharedModule } from '../shared/shared.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import {
  TrainingSession,
  TrainingSessionSchema,
} from './schemas/training-session.schema';

/**
 * TrainingModule manages AI-powered training functionality.
 *
 * This module provides sentence generation, validation, and session tracking
 * for translation challenges.
 *
 * Dependencies:
 * - MongooseModule: Provides TrainingSession model for session storage
 * - SharedModule: Provides BedrockService for AI model interactions
 * - CollectionsModule: Provides access to Collection model and CollectionsService
 * - AuthModule: Provides CognitoAuthGuard for authentication
 * - UsersModule: Provides User model required by CognitoAuthGuard
 *
 * Endpoints:
 * - POST /training/generate - Generate practice sentences (requires authentication)
 * - POST /training/validate - Validate user translation with AI feedback (requires authentication)
 * - POST /training/skip - Skip a sentence without translation (requires authentication)
 * - POST /training/complete - Complete session and save to history (requires authentication)
 *
 * Exports:
 * - TrainingService: Exported for potential future use by other modules
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TrainingSession.name, schema: TrainingSessionSchema },
    ]),
    SharedModule,
    CollectionsModule,
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
  ],
  controllers: [TrainingController],
  providers: [TrainingService, TrainingAiService],
  exports: [TrainingService],
})
export class TrainingModule {}
