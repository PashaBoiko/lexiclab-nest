import {
  Controller,
  Get,
  Put,
  Delete,
  Post,
  Body,
  UseGuards,
  HttpCode,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UsersService } from './users.service';
import { CognitoAuthGuard } from '../auth/guards/cognito-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from './schemas/user.schema';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SetLanguagesDto } from './dto/set-languages.dto';
import { TrainingSettingsDto } from './dto/training-settings.dto';

@Controller('profile')
@UseGuards(CognitoAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /**
   * GET /profile/me
   * Get the authenticated user's profile.
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * Returns the current user's profile data excluding sensitive fields.
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @returns User profile object
   */
  @Get('me')
  async getProfile(@CurrentUser() user: UserDocument) {
    return this.usersService.getProfile(user._id.toString());
  }

  /**
   * PUT /profile/me
   * Update the authenticated user's profile.
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * Allows partial updates - only the fields provided in the request body will be updated.
   * Sensitive fields (email, oauthId, authProvider, etc.) cannot be updated via this endpoint.
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @param updateData - Profile fields to update (validated by UpdateProfileDto)
   * @returns Updated user profile object excluding sensitive fields
   */
  @Put('me')
  async updateProfile(
    @CurrentUser() user: UserDocument,
    @Body() updateData: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(user._id.toString(), updateData);
  }

  /**
   * POST /profile/languages
   * Set user's native and foreign languages (one-time operation for onboarding).
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * This is a one-time operation designed for the onboarding flow.
   * Once languages are set, they cannot be changed via this endpoint.
   *
   * Use cases:
   * - New user completing onboarding
   * - User who signed up but hasn't set languages yet
   *
   * Restrictions:
   * - Can only be used if both nativeLanguage and foreignLanguage are currently null/undefined
   * - Returns 400 Bad Request if languages are already set
   * - To modify languages after initial setup, use PUT /profile/me
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @param setLanguagesDto - Languages to set (validated by SetLanguagesDto)
   * @returns Updated user profile object excluding sensitive fields
   * @throws BadRequestException if languages are already set
   */
  @Post('languages')
  async setLanguages(
    @CurrentUser() user: UserDocument,
    @Body() setLanguagesDto: SetLanguagesDto,
  ) {
    return this.usersService.setLanguages(
      user._id.toString(),
      setLanguagesDto,
    );
  }

  /**
   * DELETE /profile/me
   * Delete the authenticated user's account and all associated data.
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * This is a destructive operation that permanently removes the user from the system.
   * The user can only delete their own account (userId is extracted from the JWT token).
   *
   * Security considerations:
   * - Only authenticated users can delete accounts
   * - Users can only delete their own account (userId from JWT)
   * - Once deleted, the account cannot be recovered (unless soft delete is implemented)
   * - The user's JWT token will remain valid until it expires (this is acceptable)
   * - All deletions are logged for security auditing
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @returns Success message confirming account deletion
   */
  @Delete('me')
  @HttpCode(200)
  async deleteAccount(@CurrentUser() user: UserDocument) {
    await this.usersService.deleteAccount(user._id.toString());
    return { message: 'Account deleted successfully' };
  }

  /**
   * POST /profile/avatar
   * Upload avatar image to S3 and update user profile.
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * Accepts multipart/form-data with a file field named "file".
   * The file must be an image (jpg, jpeg, png, gif, webp) and no larger than 5MB.
   *
   * File validation:
   * - MIME type must be: image/jpeg, image/png, image/gif, image/webp
   * - Maximum file size: 5MB (5 * 1024 * 1024 bytes)
   * - File field name: "file"
   *
   * Upload flow:
   * 1. Validate file type and size (handled by FileInterceptor)
   * 2. Upload file to AWS S3 in 'avatars/' folder
   * 3. Update user's avatar field with file name and S3 path
   * 4. Return updated user profile
   *
   * TODO: Future enhancement - Add rate limiting to prevent abuse
   * TODO: Future enhancement - Return S3 URL in response for direct access
   * TODO: Future enhancement - Delete old avatar from S3 when uploading new one
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @param file - Uploaded file from multipart/form-data request
   * @returns Updated user profile with avatar information
   * @throws BadRequestException if file is missing or validation fails
   */
  @Post('avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024, // 5MB maximum file size
      },
      fileFilter: (req, file, callback) => {
        // Only allow image files with specific MIME types
        if (!file.mimetype.match(/\/(jpg|jpeg|png|gif|webp)$/)) {
          return callback(
            new BadRequestException(
              'Only image files are allowed (jpg, jpeg, png, gif, webp)',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async uploadAvatar(
    @CurrentUser() user: UserDocument,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }
    return this.usersService.uploadAvatar(user._id.toString(), file);
  }

  /**
   * GET /profile/training-settings
   * Get the authenticated user's training settings.
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * Returns the user's training settings with defaults applied if not previously set.
   *
   * Default values (per technical spec):
   * - difficulty: 'A2'
   * - direction: 'en-to-native'
   * - wordsPerSentence: 1
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @returns Training settings object with defaults applied
   */
  @Get('training-settings')
  async getTrainingSettings(@CurrentUser() user: UserDocument) {
    return this.usersService.getTrainingSettings(user._id.toString());
  }

  /**
   * PUT /profile/training-settings
   * Update the authenticated user's training settings.
   *
   * This endpoint requires authentication via CognitoAuthGuard.
   * Allows partial updates - only the fields provided will be updated.
   * Settings persist across sessions.
   *
   * @param user - Authenticated user from JWT token (injected by @CurrentUser decorator)
   * @param trainingSettingsDto - Training settings to update (validated by TrainingSettingsDto)
   * @returns Updated training settings object
   */
  @Put('training-settings')
  async updateTrainingSettings(
    @CurrentUser() user: UserDocument,
    @Body() trainingSettingsDto: TrainingSettingsDto,
  ) {
    return this.usersService.updateTrainingSettings(
      user._id.toString(),
      trainingSettingsDto,
    );
  }
}
