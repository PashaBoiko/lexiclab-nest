import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Dictionary, DictionarySchema } from './schemas/dictionary.schema';
import { DictionaryService } from './dictionary.service';
import { DictionaryController } from './dictionary.controller';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { StatisticsModule } from '../statistics/statistics.module';

/**
 * DictionaryModule manages user word dictionaries.
 * Provides endpoints for viewing and managing personal word collections.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Dictionary.name, schema: DictionarySchema },
    ]),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    forwardRef(() => StatisticsModule),
  ],
  controllers: [DictionaryController],
  providers: [DictionaryService],
  exports: [MongooseModule, DictionaryService],
})
export class DictionaryModule {}
