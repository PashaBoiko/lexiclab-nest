import {
  Injectable,
  Logger,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CognitoService } from './cognito.service';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { AuthDto } from '../dto/auth.dto';

/**
 * Service handling authentication business logic.
 * Manages user login, token validation, and user creation/updates.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly cognitoService: CognitoService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  /**
   * Handle Google OAuth login via Cognito.
   * Exchanges authorization code for tokens, creates or updates user, and generates backend JWT.
   *
   * @param dto - Google login DTO with authorization code
   * @returns User document and backend JWT token
   */
  async auth(dto: AuthDto) {
    const tokenResponse = await this.cognitoService.exchangeCodeForToken(
      dto.code,
    );

    if (!tokenResponse.access_token) {
      this.logger.error('No access token received from Cognito');
      throw new UnauthorizedException('Failed to authenticate with Cognito');
    }

    // Get user info from Cognito
    const userInfo = await this.cognitoService.getUserInfo(
      tokenResponse.access_token,
    );

    if (!userInfo.email || !userInfo.sub) {
      this.logger.error('User info missing required fields');
      throw new UnauthorizedException('Invalid user information from Cognito');
    }

    // Calculate token expiration time
    const expiresAt = new Date(Date.now() + tokenResponse.expires_in * 1000);

    // Find existing user by email or create new one
    let user = await this.userModel.findOne({ email: userInfo.email }).exec();

    if (user) {
      // Update existing user with new OAuth tokens
      user.oauthTokens = {
        accessToken: tokenResponse.access_token,
        refreshToken: tokenResponse.refresh_token,
        idToken: tokenResponse.id_token,
        expiresAt,
      };

      // Update OAuth ID if not set
      if (!user.oauthId && userInfo.sub) {
        user.oauthId = userInfo.sub;
      }

      await user.save();

      this.logger.log(
        `Existing user logged in: ${user.email} (${user._id.toString()})`,
      );
    } else {
      // Create new user with Cognito data
      user = new this.userModel({
        name: userInfo.email.split('@')[0],
        email: userInfo.email,
        authProvider: 'google',
        oauthId: userInfo.sub,
        oauthTokens: {
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token,
          idToken: tokenResponse.id_token,
          expiresAt,
        },
        activated: true, // Auto-activate OAuth users
        questionsInQuiz: 8,
        questionsInQuizRepeat: 8,
      });

      await user.save();

      this.logger.log(
        `New user created: ${user.email} (${user._id.toString()})`,
      );
    }

    // Generate backend JWT token
    const token = await user.generateAuthToken();

    // Return user data and backend token
    return {
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        authProvider: user.authProvider,
        nativeLanguage: user.nativeLanguage,
        foreignLanguage: user.foreignLanguage,
        questionsInQuiz: user.questionsInQuiz,
        questionsInQuizRepeat: user.questionsInQuizRepeat,
        avatar: user.avatar,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      token,
      expires_in: expiresAt,
    };
  }

  /**
   * Handle user logout.
   * Clears the session token from the user document.
   *
   * @param userId - MongoDB user ID (_id)
   * @returns Success message
   */
  async logout(userId: string) {
    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      this.logger.error(`User not found for logout: ${userId}`);
      throw new NotFoundException('User not found');
    }

    // Clear session token
    user.token = undefined;
    await user.save();

    this.logger.log(`User logged out: ${user.email} (${userId})`);

    return {
      message: 'Logged out successfully',
    };
  }

  /**
   * Refresh access token using refresh token.
   * Calls Cognito to get new tokens and updates user document.
   *
   * @param refreshToken - The refresh token to use
   * @returns New tokens
   */
  async refresh(refreshToken: string) {
    // Call Cognito to refresh the token
    const tokenData =
      await this.cognitoService.refreshAccessToken(refreshToken);

    // Find user by refresh token to update their stored tokens
    const user = await this.userModel
      .findOne({ 'oauthTokens.refreshToken': refreshToken })
      .exec();

    if (user) {
      // Update user's OAuth tokens with new values
      user.oauthTokens = {
        accessToken: tokenData.accessToken,
        idToken: tokenData.idToken,
        refreshToken: tokenData.refreshToken || refreshToken, // Use new refresh token if provided, otherwise keep the old one
        expiresAt: tokenData.expiresAt,
      };

      await user.save();

      this.logger.log(
        `Tokens refreshed and updated for user: ${user.email} (${user._id.toString()})`,
      );
    } else {
      // User not found by refresh token - this is okay, just refresh the tokens without updating DB
      // This can happen if the user is using a valid refresh token but we don't have their data
      this.logger.debug(
        'Refresh token valid but user not found in database - returning new tokens without DB update',
      );
    }

    // Return new tokens
    return {
      accessToken: tokenData.accessToken,
      idToken: tokenData.idToken,
      refreshToken: tokenData.refreshToken || refreshToken,
      expiresIn: tokenData.expiresIn,
    };
  }

  /**
   * Validate token and check if OAuth tokens need refresh.
   * If OAuth tokens are expired, attempts to refresh them automatically.
   *
   * @param user - The authenticated user document
   * @returns Validation status, user data, and token information
   */
  async validateToken(user: UserDocument) {
    try {
      // Check if OAuth token is expired or needs refresh
      if (user.isOAuthTokenExpired()) {
        try {
          // Attempt to refresh the OAuth token
          await user.refreshOAuthToken();

          // Token refreshed successfully
          this.logger.log(
            `OAuth token refreshed during validation for user: ${user.email} (${user._id})`,
          );

          return {
            valid: true,
            message: 'Token validated and refreshed',
            user: {
              id: user._id,
              email: user.email,
              name: user.name,
              authProvider: user.authProvider,
              nativeLanguage: user.nativeLanguage,
              foreignLanguage: user.foreignLanguage,
              questionsInQuiz: user.questionsInQuiz,
              questionsInQuizRepeat: user.questionsInQuizRepeat,
              avatar: user.avatar,
              createdAt: user.createdAt,
              updatedAt: user.updatedAt,
            },
            tokenRefreshed: true,
          };
        } catch (error) {
          // Refresh failed - user needs to log in again
          this.logger.warn(
            `OAuth token refresh failed during validation for user: ${user.email} (${user._id.toString()})`,
          );

          throw new UnauthorizedException(
            'Token refresh failed. Please log in again.',
          );
        }
      }

      // Token is still valid
      this.logger.debug(
        `Token validated for user: ${user.email} (${user._id})`,
      );

      return {
        token: user.token,
        user: {
          id: user._id,
          email: user.email,
          name: user.name,
          authProvider: user.authProvider,
          nativeLanguage: user.nativeLanguage,
          foreignLanguage: user.foreignLanguage,
          questionsInQuiz: user.questionsInQuiz,
          questionsInQuizRepeat: user.questionsInQuizRepeat,
          avatar: user.avatar,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      this.logger.error(
        `Token validation failed for user: ${user.email} (${user._id})`,
        error,
      );

      throw new UnauthorizedException(
        'Invalid token. Please log in again.',
      );
    }
  }
}
