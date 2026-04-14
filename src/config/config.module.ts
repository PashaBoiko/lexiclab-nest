import { Module } from '@nestjs/common';
import { ConfigController } from './config.controller';

/**
 * Config module providing public configuration endpoints.
 * No authentication required for these endpoints.
 */
@Module({
  controllers: [ConfigController],
})
export class ConfigModule {}
