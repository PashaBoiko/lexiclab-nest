import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { parse } from 'csv-parse/sync';
import { Collection, CollectionDocument } from './schemas/collection.schema';
import { StatisticsService } from '../statistics/statistics.service';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';
import { CreateWordDto } from './dto/create-word.dto';
import { UpdateWordDto } from './dto/update-word.dto';

/**
 * Service for managing user collections.
 * Handles CRUD operations for multi-language vocabulary collections.
 */
@Injectable()
export class CollectionsService {
  private readonly logger = new Logger(CollectionsService.name);
  private readonly MAX_COLLECTIONS_PER_USER = 10;

  constructor(
    @InjectModel(Collection.name)
    private readonly collectionModel: Model<CollectionDocument>,
    private readonly statisticsService: StatisticsService,
  ) {}

  /**
   * Create a new collection for a user.
   * Enforces a limit of 10 collections per user.
   * Automatically sets isDefault: true for the user's first collection.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param createDto - The collection data (name, nativeLanguage, targetLanguage)
   * @returns The created collection document
   * @throws BadRequestException if user has reached the collection limit (10)
   */
  async createCollection(
    userId: string,
    createDto: CreateCollectionDto,
  ): Promise<CollectionDocument> {
    this.logger.debug(`Creating collection for user ID: ${userId}`);

    // 1. Count existing collections for this user
    const collectionCount = await this.collectionModel
      .countDocuments({ userId })
      .exec();

    // 2. Throw BadRequestException if count >= 10
    if (collectionCount >= this.MAX_COLLECTIONS_PER_USER) {
      this.logger.warn(
        `User ${userId} has reached maximum collection limit (${this.MAX_COLLECTIONS_PER_USER})`,
      );
      throw new BadRequestException(
        `Maximum collection limit reached. You can have up to ${this.MAX_COLLECTIONS_PER_USER} collections.`,
      );
    }

    // 3. Check if user has any collections (to determine if this should be default)
    const isFirstCollection = collectionCount === 0;

    // 4. Create new collection with isDefault: true if it's the first one
    const collection = new this.collectionModel({
      userId,
      name: createDto.name,
      nativeLanguage: createDto.nativeLanguage,
      targetLanguage: createDto.targetLanguage,
      isDefault: isFirstCollection,
      words: [],
    });

    // 5. Save and return
    await collection.save();

    this.logger.log(
      `Collection created for user ${userId}. Name: "${createDto.name}", Languages: ${createDto.nativeLanguage} -> ${createDto.targetLanguage}, isDefault: ${isFirstCollection}`,
    );

    return collection;
  }

  /**
   * Get all collections for a user.
   * Returns collections sorted by:
   * 1. Default collection first (isDefault: true)
   * 2. Most recently updated collections first (updatedAt descending)
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns Array of collection documents (empty array if user has no collections)
   */
  async getUserCollections(userId: string): Promise<CollectionDocument[]> {
    this.logger.debug(`Fetching collections for user ID: ${userId}`);

    const collections = await this.collectionModel
      .find({ userId })
      .sort({ isDefault: -1, updatedAt: -1 })
      .exec();

    this.logger.log(
      `Found ${collections.length} collection(s) for user ${userId}`,
    );

    return collections;
  }

  /**
   * Get a single collection by ID for a specific user.
   * Ensures proper authorization by querying both collection ID and user ID.
   * This prevents users from accessing collections they don't own.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns The collection document
   * @throws NotFoundException if collection not found or user doesn't own it
   */
  async getCollection(
    collectionId: string,
    userId: string,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Fetching collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // Query for collection with BOTH _id AND userId (authorization check)
    // This ensures users can only access their own collections
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    // If not found, throw NotFoundException
    // This prevents leaking information about whether a collection exists
    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    this.logger.log(
      `Collection ${collectionId} retrieved for user ${userId}. Name: "${collection.name}", Words count: ${collection.words.length}`,
    );

    return collection;
  }

  /**
   * Update a collection's name.
   * Only the name field can be updated; languages are immutable after creation.
   * Ensures proper authorization by querying both collection ID and user ID.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param updateDto - The update data (only name field)
   * @returns The updated collection document
   * @throws NotFoundException if collection not found or user doesn't own it
   */
  async updateCollection(
    collectionId: string,
    userId: string,
    updateDto: UpdateCollectionDto,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Updating collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // Query for collection with BOTH _id AND userId (authorization check)
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    // If not found, throw NotFoundException
    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // Update only the name field (languages are immutable)
    if (updateDto.name !== undefined) {
      collection.name = updateDto.name;
    }

    // Save and return
    await collection.save();

    this.logger.log(
      `Collection ${collectionId} updated for user ${userId}. New name: "${collection.name}"`,
    );

    return collection;
  }

  /**
   * Set a collection as the default collection for a user.
   * This operation ensures only ONE collection is marked as default per user.
   * Previous default collection(s) will be automatically unset.
   * This operation is idempotent - calling it multiple times on the same collection is safe.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns The updated collection document with isDefault: true
   * @throws NotFoundException if collection not found or user doesn't own it
   */
  async setDefaultCollection(
    collectionId: string,
    userId: string,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Setting collection ID: ${collectionId} as default for user ID: ${userId}`,
    );

    // 1. Verify the target collection exists and the user owns it
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // 2. Unset all user's collections as default
    const updateResult = await this.collectionModel
      .updateMany({ userId, isDefault: true }, { isDefault: false })
      .exec();

    this.logger.debug(
      `Unset ${updateResult.modifiedCount} collection(s) as default for user ${userId}`,
    );

    // 3. Set the target collection as default
    const updatedCollection = await this.collectionModel
      .findByIdAndUpdate(collectionId, { isDefault: true }, { new: true })
      .exec();

    // This should never be null since we already verified the collection exists
    // But TypeScript requires us to handle the null case
    if (!updatedCollection) {
      this.logger.error(
        `Failed to update collection ${collectionId} - collection was deleted during operation`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    this.logger.log(
      `Collection ${collectionId} set as default for user ${userId}. Name: "${updatedCollection.name}"`,
    );

    return updatedCollection;
  }

  /**
   * Delete a collection for a user.
   * Enforces business rules:
   * - Cannot delete the only collection (users must have at least one)
   * - If deleted collection was default, automatically assigns default to another collection
   * Ensures proper authorization by querying both collection ID and user ID.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns void (Promise<void>)
   * @throws NotFoundException if collection not found or user doesn't own it
   * @throws BadRequestException if trying to delete the only collection
   */
  async deleteCollection(
    collectionId: string,
    userId: string,
  ): Promise<void> {
    this.logger.debug(
      `Deleting collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // 1. Find the collection with authorization check
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // 2. Check if this is the user's only collection
    const collectionCount = await this.collectionModel
      .countDocuments({ userId })
      .exec();

    if (collectionCount === 1) {
      this.logger.warn(
        `User ${userId} attempted to delete their only collection ${collectionId}`,
      );
      throw new BadRequestException('Cannot delete your only collection');
    }

    // 3. Remember if the collection being deleted was default
    const wasDefault = collection.isDefault;

    this.logger.debug(
      `Collection ${collectionId} is being deleted. Was default: ${wasDefault}, User has ${collectionCount} collections`,
    );

    // 4. Delete the collection
    await this.collectionModel.findByIdAndDelete(collectionId).exec();

    this.logger.log(
      `Collection ${collectionId} deleted for user ${userId}. Name: "${collection.name}"`,
    );

    // 5. If deleted collection was default, set another as default
    if (wasDefault) {
      this.logger.debug(
        `Deleted collection was default. Assigning default to another collection for user ${userId}`,
      );

      const remainingCollection = await this.collectionModel
        .findOne({ userId })
        .exec();

      if (remainingCollection) {
        await this.collectionModel
          .findByIdAndUpdate(remainingCollection._id, { isDefault: true })
          .exec();

        this.logger.log(
          `Collection ${remainingCollection._id} set as new default for user ${userId}. Name: "${remainingCollection.name}"`,
        );
      } else {
        // This should never happen since we already checked collection count
        this.logger.error(
          `No remaining collection found for user ${userId} after deletion`,
        );
      }
    }
  }

  /**
   * Add a word to a collection.
   * Words are stored as subdocuments in the collection's words array.
   * Each word is initialized with iteration: 0 for spaced repetition tracking.
   * MongoDB automatically generates a unique _id for each word subdocument.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param wordDto - The word data (native, target, optional description)
   * @returns The updated collection document with the new word added
   * @throws NotFoundException if collection not found or user doesn't own it
   */
  async addWord(
    collectionId: string,
    userId: string,
    wordDto: CreateWordDto,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Adding word to collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // 1. Find the collection with authorization check
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // 2. Create the new word object with iteration: 0
    const newWord = {
      native: wordDto.native,
      target: wordDto.target,
      description: wordDto.description,
      iteration: 0,
    };

    // 3. Add word to the words array
    collection.words.push(newWord);

    // 4. Save the collection
    await collection.save();

    this.logger.log(
      `Word added to collection ${collectionId}. Native: "${wordDto.native}", Target: "${wordDto.target}", Total words: ${collection.words.length}`,
    );

    return collection;
  }

  /**
   * Update a word in a collection.
   * Supports partial updates - only provided fields will be updated.
   * Words are subdocuments, accessed via collection.words.id(wordId).
   * Ensures proper authorization by querying both collection ID and user ID.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param wordId - The MongoDB ObjectId of the word subdocument as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param updateDto - The update data (all fields optional)
   * @returns The updated collection document with the modified word
   * @throws NotFoundException if collection not found, word not found, or user doesn't own the collection
   */
  async updateWord(
    collectionId: string,
    wordId: string,
    userId: string,
    updateDto: UpdateWordDto,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Updating word ${wordId} in collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // 1. Find the collection with authorization check
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // 2. Find the word subdocument by ID
    const word = collection.words.id(wordId);

    if (!word) {
      this.logger.warn(
        `Word ${wordId} not found in collection ${collectionId}`,
      );
      throw new NotFoundException('Word not found');
    }

    // 3. Update only the provided fields (partial update support)
    if (updateDto.native !== undefined) {
      word.native = updateDto.native;
    }
    if (updateDto.target !== undefined) {
      word.target = updateDto.target;
    }
    if (updateDto.description !== undefined) {
      word.description = updateDto.description;
    }
    if (updateDto.iteration !== undefined) {
      word.iteration = updateDto.iteration;
    }

    // 4. Save the collection (Mongoose will handle subdocument update)
    await collection.save();

    this.logger.log(
      `Word ${wordId} updated in collection ${collectionId}. Fields updated: ${Object.keys(updateDto).join(', ')}`,
    );

    return collection;
  }

  /**
   * Delete a word from a collection.
   * Removes a word subdocument from the collection's words array.
   * Ensures proper authorization by querying both collection ID and user ID.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param wordId - The MongoDB ObjectId of the word subdocument as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns The updated collection document with the word removed
   * @throws NotFoundException if collection not found, word not found, or user doesn't own the collection
   */
  async deleteWord(
    collectionId: string,
    wordId: string,
    userId: string,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Deleting word ${wordId} from collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // 1. Find the collection with authorization check
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // 2. Find the word subdocument by ID
    const word = collection.words.id(wordId);

    if (!word) {
      this.logger.warn(
        `Word ${wordId} not found in collection ${collectionId}`,
      );
      throw new NotFoundException('Word not found');
    }

    // 3. Remove the word subdocument
    word.deleteOne();

    // 4. Save the collection (Mongoose will handle subdocument removal)
    await collection.save();

    this.logger.log(
      `Word ${wordId} deleted from collection ${collectionId}. Remaining words: ${collection.words.length}`,
    );

    return collection;
  }

  /**
   * Refresh a word's iteration counter (reset to 0).
   * This brings the word back to the beginning of the spaced repetition cycle.
   * Used when users want to restart learning a word from scratch.
   * Ensures proper authorization by querying both collection ID and user ID.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param wordId - The MongoDB ObjectId of the word subdocument as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns The updated collection document with the word's iteration reset to 0
   * @throws NotFoundException if collection not found, word not found, or user doesn't own the collection
   */
  async refreshWord(
    collectionId: string,
    wordId: string,
    userId: string,
  ): Promise<CollectionDocument> {
    this.logger.debug(
      `Refreshing word ${wordId} in collection ID: ${collectionId} for user ID: ${userId}`,
    );

    // 1. Find the collection with authorization check
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    // 2. Find the word subdocument by ID
    const word = collection.words.id(wordId);

    if (!word) {
      this.logger.warn(
        `Word ${wordId} not found in collection ${collectionId}`,
      );
      throw new NotFoundException('Word not found');
    }

    // 3. Reset the iteration counter to 0
    const previousIteration = word.iteration;
    word.iteration = 0;

    // 4. Save the collection (Mongoose will handle subdocument update)
    await collection.save();

    this.logger.log(
      `Word ${wordId} iteration refreshed in collection ${collectionId}. Previous iteration: ${previousIteration}, New iteration: 0`,
    );

    return collection;
  }

  /**
   * Import words from a CSV file into a collection.
   * Supports both new format (native,target,description) and legacy format (en,ua,description).
   * Legacy format columns are mapped based on the collection's language settings.
   * Invalid rows (missing native or target) are filtered out.
   * All imported words are initialized with iteration: 0.
   * Updates statistics to track the number of words imported.
   * Ensures proper authorization by querying both collection ID and user ID.
   *
   * @param collectionId - The MongoDB ObjectId of the collection as a string
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param file - The uploaded CSV file from Express.Multer
   * @returns Object containing the count of successfully imported words
   * @throws NotFoundException if collection not found or user doesn't own it
   * @throws BadRequestException if CSV parsing fails or format is invalid
   */
  async importCsv(
    collectionId: string,
    userId: string,
    file: Express.Multer.File,
  ): Promise<{ count: number }> {
    this.logger.debug(
      `Importing CSV to collection ID: ${collectionId} for user ID: ${userId}. File size: ${file.size} bytes`,
    );

    // 1. Find the collection with authorization check
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, userId })
      .exec();

    if (!collection) {
      this.logger.warn(
        `Collection ${collectionId} not found or user ${userId} doesn't have access`,
      );
      throw new NotFoundException('Collection not found or access denied');
    }

    try {
      // 2. Parse CSV from buffer
      const records = parse(file.buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Array<Record<string, string>>;

      this.logger.debug(
        `CSV parsed successfully. Total rows: ${records.length}`,
      );

      // If no records, return early with count 0
      if (records.length === 0) {
        this.logger.log(
          `CSV file is empty for collection ${collectionId}. No words imported.`,
        );
        return { count: 0 };
      }

      // 3. Validate header and determine format
      const headers = Object.keys(records[0]);
      let isNewFormat = false;
      let isLegacyFormat = false;
      let nativeColumn = 'native';
      let targetColumn = 'target';

      // Check for new format (native, target, description)
      if (headers.includes('native') && headers.includes('target')) {
        isNewFormat = true;
        this.logger.debug('Detected new CSV format: native, target, description');
      }
      // Check for legacy format (en, ua, description)
      else if (headers.includes('en') && headers.includes('ua')) {
        isLegacyFormat = true;

        // Map columns based on collection's language pair
        if (collection.nativeLanguage === 'ua' && collection.targetLanguage === 'en') {
          nativeColumn = 'ua';
          targetColumn = 'en';
        } else if (collection.nativeLanguage === 'en' && collection.targetLanguage === 'ua') {
          nativeColumn = 'en';
          targetColumn = 'ua';
        } else {
          // Collection has different language pair than en/ua
          this.logger.warn(
            `Collection ${collectionId} has language pair ${collection.nativeLanguage}->${collection.targetLanguage} but CSV has en/ua columns. Mapping may be incorrect.`,
          );
          // Default mapping: assume first column (en) is native, second (ua) is target
          nativeColumn = 'en';
          targetColumn = 'ua';
        }

        this.logger.debug(
          `Detected legacy CSV format: en, ua, description. Mapping: native=${nativeColumn}, target=${targetColumn}`,
        );
      } else {
        throw new BadRequestException(
          'Invalid CSV format. Expected columns: "native,target,description" or legacy "en,ua,description"',
        );
      }

      // 4. Check if iteration column exists
      const hasIterationColumn = headers.includes('iteration');
      if (hasIterationColumn) {
        this.logger.debug('CSV contains iteration column - will preserve iteration values');
      }

      // 5. Filter and transform rows
      const validWords = records
        .filter((row: Record<string, string>) => {
          const hasNative = row[nativeColumn] && row[nativeColumn].trim();
          const hasTarget = row[targetColumn] && row[targetColumn].trim();
          return hasNative && hasTarget;
        })
        .map((row: Record<string, string>) => {
          // Parse iteration value if column exists, default to 0
          let iteration = 0;
          if (hasIterationColumn && row.iteration) {
            const parsed = parseInt(row.iteration.trim(), 10);
            iteration = isNaN(parsed) || parsed < 0 ? 0 : parsed;
          }

          return {
            native: row[nativeColumn].trim(),
            target: row[targetColumn].trim(),
            description: row.description ? row.description.trim() : '',
            iteration,
          };
        });

      const invalidCount = records.length - validWords.length;
      if (invalidCount > 0) {
        this.logger.debug(
          `Filtered out ${invalidCount} invalid row(s) (missing native or target)`,
        );
      }

      // If all rows were invalid, return early with count 0
      if (validWords.length === 0) {
        this.logger.log(
          `All rows in CSV were invalid for collection ${collectionId}. No words imported.`,
        );
        return { count: 0 };
      }

      // 5. Add words to collection
      collection.words.push(...validWords);
      await collection.save();

      this.logger.log(
        `${validWords.length} word(s) imported to collection ${collectionId}. Total words in collection: ${collection.words.length}`,
      );

      // 6. Update statistics
      await this.statisticsService.pushStatistic(userId, {
        word: validWords.length,
      });

      this.logger.debug(
        `Statistics updated for user ${userId}: ${validWords.length} words added`,
      );

      // 7. Return count
      return { count: validWords.length };
    } catch (error) {
      // Handle CSV parsing errors
      if (error.name === 'CsvError' || error.code === 'CSV_INVALID_OPTION_COLUMNS') {
        this.logger.error(
          `CSV parsing error for collection ${collectionId}: ${error.message}`,
          error.stack,
        );
        throw new BadRequestException(`Invalid CSV file: ${error.message}`);
      }

      // Re-throw BadRequestException (validation errors)
      if (error instanceof BadRequestException) {
        throw error;
      }

      // Re-throw NotFoundException (should not happen here, but handle it anyway)
      if (error instanceof NotFoundException) {
        throw error;
      }

      // Log and re-throw unexpected errors
      this.logger.error(
        `Unexpected error importing CSV to collection ${collectionId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
