import { Controller, Get, UseGuards } from '@nestjs/common';
import { StatisticsService } from './statistics.service';
import { CognitoAuthGuard } from '../auth/guards/cognito-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../users/schemas/user.schema';

/**
 * StatisticsController handles statistics-related endpoints.
 * All routes require authentication via CognitoAuthGuard.
 * Routes are prefixed with /statistic
 */
@Controller('statistic')
@UseGuards(CognitoAuthGuard)
export class StatisticsController {
  constructor(private readonly statisticsService: StatisticsService) {}

  /**
   * GET /statistic
   * Get the authenticated user's learning statistics.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The user's statistics document or empty statistics structure
   */
  @Get()
  async getStatistics(@CurrentUser() user: UserDocument) {
    return this.statisticsService.getStatistics(user._id.toString());
  }
}
