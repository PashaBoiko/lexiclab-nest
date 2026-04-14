import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AuthService } from '../services/auth.service';
import { AuthDto } from '../dto/auth.dto';
import { RefreshTokenDto } from '../dto/refresh-token.dto';
import { CognitoAuthGuard } from '../guards/cognito-auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';
import type { UserDocument } from '../../users/schemas/user.schema';

/**
 * Controller handling authentication endpoints.
 * Manages user login, logout, and token refresh.
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Google OAuth login endpoint.
   * Accepts Cognito tokens from frontend after Google OAuth flow,
   * validates them, and creates or updates user in database.
   *
   * @param dto - Google login DTO with Cognito tokens
   * @returns User data and tokens
   */
  @Post('')
  async auth(@Body() dto: AuthDto) {
    return this.authService.auth(dto);
  }

  /**
   * Validate token endpoint.
   * Validates the current authentication token and checks if OAuth tokens need refresh.
   * If OAuth tokens are expired, attempts to refresh them automatically.
   * Requires authentication via CognitoAuthGuard.
   *
   * @param user - Current authenticated user from JWT token
   * @returns Validation status, user data, and token information
   */
  @UseGuards(CognitoAuthGuard)
  @Post('validate')
  async validate(@CurrentUser() user: UserDocument) {
    return this.authService.validateToken(user);
  }

  /**
   * Logout endpoint.
   * Clears the session token for the authenticated user.
   * Requires authentication via CognitoAuthGuard.
   *
   * @param user - Current authenticated user from JWT token
   * @returns Success message
   */
  @UseGuards(CognitoAuthGuard)
  @Post('logout')
  async logout(@CurrentUser() user: UserDocument) {
    return this.authService.logout(user._id.toString());
  }

  /**
   * Token refresh endpoint.
   * Accepts a refresh token and returns new access and ID tokens.
   * Public endpoint - no authentication required (user may have expired access token).
   *
   * @param dto - Refresh token DTO
   * @returns New access token, ID token, and refresh token
   */
  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }
}
