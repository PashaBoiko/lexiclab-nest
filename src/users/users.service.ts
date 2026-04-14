import {
  Injectable,
  NotFoundException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SetLanguagesDto } from './dto/set-languages.dto';
import { TrainingSettingsDto } from './dto/training-settings.dto';
import { S3Service } from '../shared/services/s3.service';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly s3Service: S3Service,
  ) {}

  async findAll(): Promise<User[]> {
    return this.userModel.find().exec();
  }

  async count(): Promise<number> {
    return this.userModel.countDocuments().exec();
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  async findByOAuthId(oauthId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ oauthId }).exec();
  }

  async create(userData: Partial<User>): Promise<UserDocument> {
    const user = new this.userModel(userData);
    return user.save();
  }

  async update(
    id: string,
    userData: Partial<User>,
  ): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(id, userData, { new: true }).exec();
  }

  async delete(id: string): Promise<UserDocument | null> {
    return this.userModel.findByIdAndDelete(id).exec();
  }

  /**
   * Get user profile by user ID with sensitive fields excluded.
   * This method is used for returning user profile data to authenticated users.
   *
   * @param userId - MongoDB user document ID
   * @returns User profile without sensitive fields (oauthTokens, token, activationToken)
   * @throws NotFoundException if user is not found
   */
  async getProfile(userId: string): Promise<UserDocument> {
    this.logger.debug(`Fetching profile for user ID: ${userId}`);

    const user = await this.userModel
      .findById(userId)
      .select('-oauthTokens -token -activationToken')
      .exec();

    if (!user) {
      this.logger.warn(`User not found for ID: ${userId}`);
      throw new NotFoundException('User not found');
    }

    this.logger.debug(`Profile retrieved for user: ${user.email}`);
    return user;
  }

  /**
   * Update user profile with provided data.
   * Only updates the fields specified in updateData (partial update).
   * Sensitive fields are excluded from the response.
   *
   * @param userId - MongoDB user document ID
   * @param updateData - Partial user profile data to update
   * @returns Updated user profile without sensitive fields (oauthTokens, token, activationToken)
   * @throws NotFoundException if user is not found
   */
  async updateProfile(
    userId: string,
    updateData: UpdateProfileDto,
  ): Promise<UserDocument> {
    this.logger.debug(`Updating profile for user ID: ${userId}`);

    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $set: updateData },
        { new: true, runValidators: true },
      )
      .select('-oauthTokens -token -activationToken')
      .exec();

    if (!user) {
      this.logger.warn(`User not found for update: ${userId}`);
      throw new NotFoundException('User not found');
    }

    this.logger.debug(`Profile updated for user: ${user.email}`);
    return user;
  }

  /**
   * Delete user account and all associated data.
   * This is a destructive operation that permanently removes the user from the system.
   *
   * NOTE: Currently only deletes the user document. Associated data cleanup will be
   * implemented when the following modules are created:
   * - TODO: Delete user's dictionary when DictionaryModule is implemented (dictionaries collection)
   * - TODO: Delete user's statistics when StatisticsModule is implemented (statistics collection)
   * - TODO: Consider implementing soft delete instead of hard delete for data recovery
   * - TODO: Consider adding email confirmation before deletion
   * - TODO: Consider implementing a grace period for account recovery
   *
   * @param userId - MongoDB user document ID
   * @throws NotFoundException if user is not found
   */
  async deleteAccount(userId: string): Promise<void> {
    this.logger.debug(`Deleting account for user ID: ${userId}`);

    // Find and delete the user
    const user = await this.userModel.findByIdAndDelete(userId).exec();

    if (!user) {
      this.logger.warn(`User not found for deletion: ${userId}`);
      throw new NotFoundException('User not found');
    }

    // TODO: Delete associated dictionary when DictionaryModule is implemented
    // Example: await this.dictionaryService.deleteByUserId(userId);

    // TODO: Delete associated statistics when StatisticsModule is implemented
    // Example: await this.statisticsService.deleteByUserId(userId);

    // TODO: Consider using MongoDB transactions for atomicity:
    // const session = await this.connection.startSession();
    // session.startTransaction();
    // try {
    //   await this.userModel.findByIdAndDelete(userId).session(session);
    //   await this.dictionaryModel.deleteMany({ userId }).session(session);
    //   await this.statisticsModel.deleteMany({ userId }).session(session);
    //   await session.commitTransaction();
    // } catch (error) {
    //   await session.abortTransaction();
    //   throw error;
    // } finally {
    //   session.endSession();
    // }

    this.logger.log(
      `Account deleted successfully for user: ${user.email} (ID: ${userId})`,
    );
  }

  /**
   * Upload avatar image to S3 and update user profile.
   * This method handles the complete avatar upload flow:
   * 1. Generates unique filename using userId and timestamp
   * 2. Uploads file to S3 in the 'avatars/' folder
   * 3. Updates user's avatar field with file name and S3 path
   *
   * TODO: Future enhancement - Delete old avatar from S3 when uploading new one
   * TODO: Future enhancement - Generate thumbnail versions for performance
   * TODO: Future enhancement - Add image optimization/compression
   *
   * @param userId - MongoDB user document ID
   * @param file - Uploaded file from multer (contains buffer, mimetype, originalname)
   * @returns Updated user profile without sensitive fields (oauthTokens, token, activationToken)
   * @throws NotFoundException if user is not found
   */
  async uploadAvatar(
    userId: string,
    file: Express.Multer.File,
  ): Promise<UserDocument> {
    this.logger.debug(`Uploading avatar for user ID: ${userId}`);

    // Generate unique filename with timestamp to prevent conflicts
    const timestamp = Date.now();
    const fileName = `avatars/${userId}-${timestamp}-${file.originalname}`;

    // Upload to S3
    await this.s3Service.uploadFile(file.buffer, fileName, file.mimetype);

    // Update user document with avatar information
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        {
          $set: {
            avatar: {
              name: file.originalname,
              path: fileName, // S3 key/path
            },
          },
        },
        { new: true },
      )
      .select('-oauthTokens -token -activationToken')
      .exec();

    if (!user) {
      this.logger.warn(`User not found for avatar upload: ${userId}`);
      throw new NotFoundException('User not found');
    }

    this.logger.log(`Avatar uploaded for user: ${user.email}`);
    return user;
  }

  /**
   * Set user languages during onboarding (one-time operation).
   * This method can only be used once - if languages are already set, it will throw an error.
   *
   * This is designed for the onboarding flow where users set their languages for the first time.
   * Once set, languages cannot be changed via this endpoint (use updateProfile for modifications).
   *
   * @param userId - MongoDB user document ID
   * @param setLanguagesDto - Languages to set (nativeLanguage, foreignLanguage)
   * @returns Updated user profile without sensitive fields
   * @throws NotFoundException if user is not found
   * @throws BadRequestException if languages are already set
   */
  async setLanguages(
    userId: string,
    setLanguagesDto: SetLanguagesDto,
  ): Promise<UserDocument> {
    this.logger.debug(`Setting languages for user ID: ${userId}`);

    // Find user first to check if languages are already set
    const existingUser = await this.userModel.findById(userId).exec();

    if (!existingUser) {
      this.logger.warn(`User not found: ${userId}`);
      throw new NotFoundException('User not found');
    }

    // Check if languages are already set
    if (existingUser.nativeLanguage || existingUser.foreignLanguage) {
      this.logger.warn(
        `Attempted to set languages for user ${existingUser.email} but languages are already set`,
      );
      throw new BadRequestException(
        'Languages are already set and cannot be modified via this endpoint',
      );
    }

    // Update languages
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        {
          nativeLanguage: setLanguagesDto.nativeLanguage,
          foreignLanguage: setLanguagesDto.foreignLanguage,
        },
        { new: true },
      )
      .select('-oauthTokens -token -activationToken')
      .exec();

    if (!user) {
      this.logger.warn(`User not found for language update: ${userId}`);
      throw new NotFoundException('User not found');
    }

    this.logger.log(
      `Languages set for user: ${user.email} (${setLanguagesDto.nativeLanguage} -> ${setLanguagesDto.foreignLanguage})`,
    );
    return user;
  }

  /**
   * Get user's training settings with defaults applied.
   * Returns the user's saved training settings or default values if not set.
   *
   * Default values (per technical spec):
   * - difficulty: 'A2'
   * - direction: 'en-to-native'
   * - wordsPerSentence: 1
   *
   * The defaults are applied at the schema level, so this method simply retrieves
   * the settings which will automatically have defaults if not previously set.
   *
   * @param userId - MongoDB user document ID
   * @returns Training settings object with defaults applied
   * @throws NotFoundException if user is not found
   */
  async getTrainingSettings(userId: string): Promise<{
    difficulty: string;
    direction: string;
    wordsPerSentence: number;
  }> {
    this.logger.debug(`Fetching training settings for user ID: ${userId}`);

    const user = await this.userModel.findById(userId).exec();

    if (!user) {
      this.logger.warn(`User not found for ID: ${userId}`);
      throw new NotFoundException('User not found');
    }

    // The trainingSettings field has defaults at the schema level
    // If the user has never set them, MongoDB will return the defaults
    const trainingSettings = user.trainingSettings || {
      difficulty: 'A2',
      direction: 'en-to-native',
      wordsPerSentence: 1,
    };

    this.logger.debug(
      `Training settings retrieved for user: ${user.email} - ${JSON.stringify(trainingSettings)}`,
    );

    return trainingSettings;
  }

  /**
   * Update user's training settings.
   * Allows partial updates - only the fields provided will be updated.
   * Settings persist across sessions.
   *
   * @param userId - MongoDB user document ID
   * @param trainingSettingsDto - Training settings to update (partial)
   * @returns Updated training settings object
   * @throws NotFoundException if user is not found
   */
  async updateTrainingSettings(
    userId: string,
    trainingSettingsDto: TrainingSettingsDto,
  ): Promise<{
    difficulty: string;
    direction: string;
    wordsPerSentence: number;
  }> {
    this.logger.debug(
      `Updating training settings for user ID: ${userId} with data: ${JSON.stringify(trainingSettingsDto)}`,
    );

    // Build the update object using dot notation for nested fields
    // This allows partial updates while preserving other settings
    const updateObject: Record<string, unknown> = {};

    if (trainingSettingsDto.difficulty !== undefined) {
      updateObject['trainingSettings.difficulty'] =
        trainingSettingsDto.difficulty;
    }

    if (trainingSettingsDto.direction !== undefined) {
      updateObject['trainingSettings.direction'] =
        trainingSettingsDto.direction;
    }

    if (trainingSettingsDto.wordsPerSentence !== undefined) {
      updateObject['trainingSettings.wordsPerSentence'] =
        trainingSettingsDto.wordsPerSentence;
    }

    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $set: updateObject },
        { new: true, runValidators: true },
      )
      .exec();

    if (!user) {
      this.logger.warn(`User not found for update: ${userId}`);
      throw new NotFoundException('User not found');
    }

    this.logger.log(
      `Training settings updated for user: ${user.email} - ${JSON.stringify(user.trainingSettings)}`,
    );

    return user.trainingSettings;
  }
}
