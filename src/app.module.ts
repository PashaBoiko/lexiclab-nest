import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { SharedModule } from './shared/shared.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { DictionaryModule } from './dictionary/dictionary.module';
import { CollectionsModule } from './collections/collections.module';
import { StatisticsModule } from './statistics/statistics.module';
import { QuizModule } from './quiz/quiz.module';
import { ConfigModule } from './config/config.module';
import { TrainingModule } from './training/training.module';

@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    DatabaseModule,
    SharedModule,
    UsersModule,
    AuthModule,
    DictionaryModule,
    CollectionsModule,
    StatisticsModule,
    QuizModule,
    ConfigModule,
    TrainingModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
