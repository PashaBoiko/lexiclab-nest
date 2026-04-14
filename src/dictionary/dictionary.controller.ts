import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Logger,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DictionaryService } from './dictionary.service';
import { CognitoAuthGuard } from '../auth/guards/cognito-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../users/schemas/user.schema';
import { CreateWordDto } from './dto/create-word.dto';
import { UpdateWordDto } from './dto/update-word.dto';

/**
 * Controller for dictionary endpoints.
 * All routes require authentication via CognitoAuthGuard.
 *
 * Base path: /dictionary
 */
@Controller('dictionary')
@UseGuards(CognitoAuthGuard)
export class DictionaryController {
  private readonly logger = new Logger(DictionaryController.name);

  constructor(private readonly dictionaryService: DictionaryService) {}

  /**
   * GET /dictionary
   * Get the authenticated user's complete dictionary.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The user's dictionary with all words
   */
  @Get()
  async getDictionary(@CurrentUser() user: UserDocument) {
    this.logger.debug(
      `GET /dictionary request from user ${user.email} (${user._id})`,
    );
    return this.dictionaryService.getDictionary(user._id.toString());
  }

  /**
   * POST /dictionary
   * Add a new word to the authenticated user's dictionary.
   * Creates a dictionary document if the user doesn't have one yet.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param createWordDto - The word data to add (validated by Zod)
   * @returns The updated dictionary document with the new word
   */
  @Post()
  async addWord(
    @CurrentUser() user: UserDocument,
    @Body() createWordDto: CreateWordDto,
  ) {
    this.logger.debug(
      `POST /dictionary request from user ${user.email} (${user._id})`,
    );
    return this.dictionaryService.addWord(user._id.toString(), createWordDto);
  }

  /**
   * POST /dictionary/import
   * Import words from a CSV file.
   * Accepts a CSV file with columns: en, ua, description.
   * Maximum file size: 5MB.
   *
   * IMPORTANT: This route must be defined BEFORE the generic GET refresh/:id/:itemid route
   * to ensure 'import' is not interpreted as a dictionary ID.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param file - The uploaded CSV file from multipart/form-data
   * @returns Object containing the count of imported words
   */
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
      fileFilter: (req, file, callback) => {
        const allowedMimeTypes = [
          'text/csv',
          'application/csv',
          'text/comma-separated-values',
        ];
        if (!allowedMimeTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException('Only CSV files are allowed'),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async importCsv(
    @CurrentUser() user: UserDocument,
    @UploadedFile() file: Express.Multer.File,
  ) {
    this.logger.debug(
      `POST /dictionary/import request from user ${user.email} (${user._id})`,
    );

    if (!file) {
      throw new BadRequestException('CSV file is required');
    }

    return this.dictionaryService.importCsv(user._id.toString(), file);
  }

  /**
   * GET /dictionary/refresh/:id/:itemid
   * Reset the iteration counter of a word back to 0.
   * Used for spaced repetition learning - allows users to manually reset a word's progress.
   *
   * IMPORTANT: This route must be defined BEFORE the generic PUT/DELETE :id/:itemid routes
   * to ensure 'refresh' is not interpreted as a dictionary ID.
   *
   * @param dictionaryId - The dictionary document ID (from route parameter :id)
   * @param wordId - The word subdocument ID (from route parameter :itemid)
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated dictionary document with the word's iteration reset to 0
   */
  @Get('refresh/:id/:itemid')
  async refreshWord(
    @Param('id') dictionaryId: string,
    @Param('itemid') wordId: string,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `GET /dictionary/refresh/${dictionaryId}/${wordId} request from user ${user.email} (${user._id})`,
    );
    return this.dictionaryService.refreshWord(
      dictionaryId,
      wordId,
      user._id.toString(),
    );
  }

  /**
   * PUT /dictionary/:id/:itemid
   * Update an existing word in the authenticated user's dictionary.
   * Supports partial updates - only provided fields will be updated.
   *
   * @param dictionaryId - The dictionary document ID (from route parameter :id)
   * @param wordId - The word subdocument ID (from route parameter :itemid)
   * @param user - The authenticated user from CognitoAuthGuard
   * @param updateWordDto - The fields to update (validated by Zod)
   * @returns The updated dictionary document
   */
  @Put(':id/:itemid')
  async updateWord(
    @Param('id') dictionaryId: string,
    @Param('itemid') wordId: string,
    @CurrentUser() user: UserDocument,
    @Body() updateWordDto: UpdateWordDto,
  ) {
    this.logger.debug(
      `PUT /dictionary/${dictionaryId}/${wordId} request from user ${user.email} (${user._id})`,
    );
    return this.dictionaryService.updateWord(
      dictionaryId,
      wordId,
      user._id.toString(),
      updateWordDto,
    );
  }

  /**
   * DELETE /dictionary/:id/:itemid
   * Delete a word from the authenticated user's dictionary.
   * Removes the word from the dictionary array and returns the updated dictionary.
   *
   * @param dictionaryId - The dictionary document ID (from route parameter :id)
   * @param wordId - The word subdocument ID (from route parameter :itemid)
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated dictionary document with the word removed
   */
  @Delete(':id/:itemid')
  async deleteWord(
    @Param('id') dictionaryId: string,
    @Param('itemid') wordId: string,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `DELETE /dictionary/${dictionaryId}/${wordId} request from user ${user.email} (${user._id})`,
    );
    return this.dictionaryService.deleteWord(
      dictionaryId,
      wordId,
      user._id.toString(),
    );
  }
}
