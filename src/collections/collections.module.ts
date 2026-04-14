import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Collection, CollectionSchema } from './schemas/collection.schema';
import { CollectionsService } from './collections.service';
import { CollectionsController } from './collections.controller';
import { UsersModule } from '../users/users.module';
import { StatisticsModule } from '../statistics/statistics.module';

/**
 * CollectionsModule manages multi-language vocabulary collections.
 * Provides endpoints for creating and managing collections for different language pairs.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Collection.name, schema: CollectionSchema },
    ]),
    forwardRef(() => UsersModule),
    forwardRef(() => StatisticsModule),
  ],
  controllers: [CollectionsController],
  providers: [CollectionsService],
  exports: [MongooseModule, CollectionsService],
})
export class CollectionsModule {}
