import {
  Controller,
  Logger,
  Post,
  Get,
  Put,
  Patch,
  Delete,
  Body,
  UseGuards,
  Param,
  HttpCode,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CollectionsService } from './collections.service';
import { CognitoAuthGuard } from '../auth/guards/cognito-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDocument } from '../users/schemas/user.schema';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';
import { CreateWordDto } from './dto/create-word.dto';
import { UpdateWordDto } from './dto/update-word.dto';

/**
 * Controller for collections endpoints.
 * All routes require authentication via CognitoAuthGuard.
 *
 * Base path: /collections
 */
@Controller('collections')
@UseGuards(CognitoAuthGuard)
export class CollectionsController {
  private readonly logger = new Logger(CollectionsController.name);

  constructor(private readonly collectionsService: CollectionsService) {}

  /**
   * GET /collections
   * Get all collections for the authenticated user.
   * Returns collections sorted by default status (default first) and updated date.
   * Returns empty array if user has no collections.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns Array of collection documents with 200 status
   */
  @Get()
  async getUserCollections(@CurrentUser() user: UserDocument) {
    this.logger.debug(
      `GET /collections request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.getUserCollections(user._id.toString());
  }

  /**
   * GET /collections/:id
   * Get a single collection by ID for the authenticated user.
   * Returns 404 if collection not found or user doesn't own it.
   * Includes all collection data including the words array.
   *
   * @param id - The collection ID from URL parameter
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The collection document with 200 status
   * @throws NotFoundException if collection not found or access denied
   */
  @Get(':id')
  async getCollection(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `GET /collections/${id} request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.getCollection(id, user._id.toString());
  }

  /**
   * POST /collections
   * Create a new collection for the authenticated user.
   * Maximum 10 collections per user.
   * First collection is automatically set as default.
   *
   * @param user - The authenticated user from CognitoAuthGuard
   * @param createCollectionDto - The collection data (validated by Zod)
   * @returns The created collection document with 201 status
   */
  @Post()
  async createCollection(
    @CurrentUser() user: UserDocument,
    @Body() createCollectionDto: CreateCollectionDto,
  ) {
    this.logger.debug(
      `POST /collections request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.createCollection(
      user._id.toString(),
      createCollectionDto,
    );
  }

  /**
   * PUT /collections/:id
   * Update a collection's name for the authenticated user.
   * Only the name field can be updated; languages are immutable.
   * Returns 404 if collection not found or user doesn't own it.
   *
   * @param id - The collection ID from URL parameter
   * @param user - The authenticated user from CognitoAuthGuard
   * @param updateCollectionDto - The update data (validated by Zod)
   * @returns The updated collection document with 200 status
   * @throws NotFoundException if collection not found or access denied
   */
  @Put(':id')
  async updateCollection(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
    @Body() updateCollectionDto: UpdateCollectionDto,
  ) {
    this.logger.debug(
      `PUT /collections/${id} request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.updateCollection(
      id,
      user._id.toString(),
      updateCollectionDto,
    );
  }

  /**
   * PATCH /collections/:id/set-default
   * Set a collection as the default collection for the authenticated user.
   * Automatically unsets any previously default collection.
   * This ensures only ONE collection is default per user.
   * Returns 404 if collection not found or user doesn't own it.
   * This operation is idempotent - calling it multiple times is safe.
   *
   * @param id - The collection ID from URL parameter
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated collection document with isDefault: true and 200 status
   * @throws NotFoundException if collection not found or access denied
   */
  @Patch(':id/set-default')
  async setDefaultCollection(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `PATCH /collections/${id}/set-default request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.setDefaultCollection(
      id,
      user._id.toString(),
    );
  }

  /**
   * DELETE /collections/:id
   * Delete a collection for the authenticated user.
   * Business rules enforced:
   * - Cannot delete the only collection (users must have at least one)
   * - If deleted collection was default, automatically assigns default to another collection
   * Returns 204 No Content on success.
   * Returns 404 if collection not found or user doesn't own it.
   * Returns 400 if trying to delete the only collection.
   *
   * @param id - The collection ID from URL parameter
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns void (no response body for 204 status)
   * @throws NotFoundException if collection not found or access denied
   * @throws BadRequestException if trying to delete the only collection
   */
  @Delete(':id')
  @HttpCode(204)
  async deleteCollection(
    @Param('id') id: string,
    @CurrentUser() user: UserDocument,
  ): Promise<void> {
    this.logger.debug(
      `DELETE /collections/${id} request from user ${user.email} (${user._id})`,
    );
    await this.collectionsService.deleteCollection(id, user._id.toString());
  }

  /**
   * POST /collections/:id/words
   * Add a word to a collection for the authenticated user.
   * Words are stored as subdocuments in the collection's words array.
   * Each word is initialized with iteration: 0 for spaced repetition.
   * Returns 201 Created with the updated collection (including all words).
   * Returns 404 if collection not found or user doesn't own it.
   *
   * @param id - The collection ID from URL parameter
   * @param dto - The word data (validated by Zod: native, target, optional description)
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated collection document with the new word added, with 201 status
   * @throws NotFoundException if collection not found or access denied
   */
  @Post(':id/words')
  async addWord(
    @Param('id') id: string,
    @Body() dto: CreateWordDto,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `POST /collections/${id}/words request from user ${user.email} (${user._id}). Word: "${dto.native}" -> "${dto.target}"`,
    );
    return this.collectionsService.addWord(id, user._id.toString(), dto);
  }

  /**
   * PUT /collections/:id/words/:wordId
   * Update a word in a collection for the authenticated user.
   * Supports partial updates - only fields provided in the request body will be updated.
   * Returns 200 OK with the updated collection (including all words).
   * Returns 404 if collection not found, word not found, or user doesn't own the collection.
   *
   * @param collectionId - The collection ID from URL parameter
   * @param wordId - The word ID from URL parameter
   * @param dto - The update data (validated by Zod: all fields optional)
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated collection document with the modified word, with 200 status
   * @throws NotFoundException if collection not found, word not found, or access denied
   */
  @Put(':id/words/:wordId')
  async updateWord(
    @Param('id') collectionId: string,
    @Param('wordId') wordId: string,
    @Body() dto: UpdateWordDto,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `PUT /collections/${collectionId}/words/${wordId} request from user ${user.email} (${user._id}). Fields: ${Object.keys(dto).join(', ')}`,
    );
    return this.collectionsService.updateWord(
      collectionId,
      wordId,
      user._id.toString(),
      dto,
    );
  }

  /**
   * DELETE /collections/:id/words/:wordId
   * Delete a word from a collection for the authenticated user.
   * Returns 200 OK with the updated collection (without the deleted word).
   * Returns 404 if collection not found, word not found, or user doesn't own the collection.
   *
   * @param collectionId - The collection ID from URL parameter
   * @param wordId - The word ID from URL parameter
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated collection document with the word removed, with 200 status
   * @throws NotFoundException if collection not found, word not found, or access denied
   */
  @Delete(':id/words/:wordId')
  async deleteWord(
    @Param('id') collectionId: string,
    @Param('wordId') wordId: string,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `DELETE /collections/${collectionId}/words/${wordId} request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.deleteWord(
      collectionId,
      wordId,
      user._id.toString(),
    );
  }

  /**
   * GET /collections/:id/words/refresh/:wordId
   * Refresh a word's iteration counter (reset to 0) for the authenticated user.
   * This brings the word back to the beginning of the spaced repetition cycle.
   * Used when users want to restart learning a word from scratch.
   * This is an action endpoint using GET method.
   * Returns 200 OK with the updated collection (with word's iteration set to 0).
   * Returns 404 if collection not found, word not found, or user doesn't own the collection.
   * This operation is idempotent - calling it multiple times on a word is safe.
   *
   * @param collectionId - The collection ID from URL parameter
   * @param wordId - The word ID from URL parameter
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns The updated collection document with the word's iteration reset to 0, with 200 status
   * @throws NotFoundException if collection not found, word not found, or access denied
   */
  @Get(':id/words/refresh/:wordId')
  async refreshWord(
    @Param('id') collectionId: string,
    @Param('wordId') wordId: string,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `GET /collections/${collectionId}/words/refresh/${wordId} request from user ${user.email} (${user._id})`,
    );
    return this.collectionsService.refreshWord(
      collectionId,
      wordId,
      user._id.toString(),
    );
  }

  /**
   * POST /collections/:id/import
   * Import words from a CSV file into a collection for the authenticated user.
   * Supports both new format (native,target,description) and legacy format (en,ua,description).
   * Legacy format columns are mapped based on the collection's language settings.
   * Invalid rows (missing native or target) are automatically filtered out.
   * All imported words are initialized with iteration: 0 for spaced repetition.
   * Updates user statistics to track the number of words imported.
   * Returns 200 OK with count of successfully imported words.
   * Returns 404 if collection not found or user doesn't own it.
   * Returns 400 if CSV file is invalid or has wrong format.
   *
   * @param collectionId - The collection ID from URL parameter
   * @param file - The uploaded CSV file (multipart/form-data with field name 'file')
   * @param user - The authenticated user from CognitoAuthGuard
   * @returns Object containing count of successfully imported words, with 200 status
   * @throws NotFoundException if collection not found or access denied
   * @throws BadRequestException if CSV parsing fails or format is invalid
   */
  @Post(':id/import')
  @UseInterceptors(FileInterceptor('file'))
  async importCsv(
    @Param('id') collectionId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: UserDocument,
  ) {
    this.logger.debug(
      `POST /collections/${collectionId}/import request from user ${user.email} (${user._id}). File: ${file?.originalname}, Size: ${file?.size} bytes`,
    );
    return this.collectionsService.importCsv(
      collectionId,
      user._id.toString(),
      file,
    );
  }
}
