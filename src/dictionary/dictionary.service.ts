import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Dictionary, DictionaryDocument } from './schemas/dictionary.schema';
import { CreateWordDto } from './dto/create-word.dto';
import { UpdateWordDto } from './dto/update-word.dto';
import { StatisticsService } from '../statistics/statistics.service';
import { parse } from 'csv-parse/sync';

/**
 * Service for managing user dictionaries.
 * Handles CRUD operations for dictionary data.
 */
@Injectable()
export class DictionaryService {
  private readonly logger = new Logger(DictionaryService.name);

  constructor(
    @InjectModel(Dictionary.name)
    private readonly dictionaryModel: Model<DictionaryDocument>,
    private readonly statisticsService: StatisticsService,
  ) {}

  /**
   * Get a user's dictionary by userId.
   * Returns the dictionary if it exists, or an empty dictionary structure if not.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @returns The user's dictionary document or an empty dictionary structure
   */
  async getDictionary(userId: string): Promise<DictionaryDocument | any> {
    this.logger.debug(`Fetching dictionary for user ID: ${userId}`);

    const dictionary = await this.dictionaryModel.findOne({ userId }).exec();

    if (!dictionary) {
      this.logger.debug(
        `No dictionary found for user ${userId}, returning empty dictionary`,
      );
      // Return empty structure without creating a document
      // The document will be created when the user adds their first word
      return {
        userId,
        dictionary: [],
      };
    }

    this.logger.debug(
      `Dictionary retrieved for user ${userId} with ${dictionary.dictionary.length} words`,
    );
    return dictionary;
  }

  /**
   * Add a new word to a user's dictionary.
   * Creates a new dictionary document if the user doesn't have one yet.
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param wordData - The word data to add (en, ua, description)
   * @returns The updated dictionary document with the new word
   */
  async addWord(
    userId: string,
    wordData: CreateWordDto,
  ): Promise<DictionaryDocument> {
    this.logger.debug(`Adding word to dictionary for user ID: ${userId}`);

    // Find existing dictionary or create new one
    let dictionary = await this.dictionaryModel.findOne({ userId }).exec();

    if (!dictionary) {
      this.logger.debug(`Creating new dictionary for user ${userId}`);
      dictionary = new this.dictionaryModel({
        userId,
        dictionary: [],
      });
    }

    // Add word to dictionary array with default iteration of 0
    dictionary.dictionary.push({
      en: wordData.en,
      ua: wordData.ua,
      description: wordData.description,
      iteration: 0,
    } as any);

    // Save and return
    await dictionary.save();

    this.logger.log(
      `Word added to dictionary for user ${userId}. Total words: ${dictionary.dictionary.length}`,
    );
    return dictionary;
  }

  /**
   * Update an existing word in a user's dictionary.
   * Supports partial updates - only provided fields will be updated.
   *
   * @param dictionaryId - The MongoDB ObjectId of the dictionary document as a string
   * @param wordId - The MongoDB ObjectId of the word subdocument as a string
   * @param userId - The MongoDB ObjectId of the user as a string (for authorization)
   * @param updateData - The fields to update (en, ua, description, iteration)
   * @returns The updated dictionary document
   * @throws NotFoundException if dictionary or word is not found
   */
  async updateWord(
    dictionaryId: string,
    wordId: string,
    userId: string,
    updateData: UpdateWordDto,
  ): Promise<DictionaryDocument> {
    this.logger.debug(
      `Updating word ${wordId} in dictionary ${dictionaryId} for user ${userId}`,
    );

    // Find dictionary and verify ownership
    const dictionary = await this.dictionaryModel
      .findOne({
        _id: dictionaryId,
        userId,
      })
      .exec();

    if (!dictionary) {
      this.logger.warn(
        `Dictionary ${dictionaryId} not found or access denied for user ${userId}`,
      );
      throw new NotFoundException('Dictionary not found or access denied');
    }

    // Find word within dictionary using Mongoose subdocument ID helper
    const word = dictionary.dictionary.id(wordId);

    if (!word) {
      this.logger.warn(
        `Word ${wordId} not found in dictionary ${dictionaryId}`,
      );
      throw new NotFoundException('Word not found in dictionary');
    }

    // Update only the provided fields (partial update support)
    if (updateData.en !== undefined) {
      word.en = updateData.en;
    }
    if (updateData.ua !== undefined) {
      word.ua = updateData.ua;
    }
    if (updateData.description !== undefined) {
      word.description = updateData.description;
    }
    if (updateData.iteration !== undefined) {
      word.iteration = updateData.iteration;
    }

    // Save and return the updated dictionary
    await dictionary.save();

    this.logger.log(
      `Word ${wordId} updated in dictionary ${dictionaryId} for user ${userId}`,
    );
    return dictionary;
  }

  /**
   * Delete a word from a user's dictionary.
   * Removes the word from the dictionary array and saves the updated document.
   *
   * @param dictionaryId - The MongoDB ObjectId of the dictionary document as a string
   * @param wordId - The MongoDB ObjectId of the word subdocument as a string
   * @param userId - The MongoDB ObjectId of the user as a string (for authorization)
   * @returns The updated dictionary document with the word removed
   * @throws NotFoundException if dictionary or word is not found
   */
  async deleteWord(
    dictionaryId: string,
    wordId: string,
    userId: string,
  ): Promise<DictionaryDocument> {
    this.logger.debug(
      `Deleting word ${wordId} from dictionary ${dictionaryId} for user ${userId}`,
    );

    // Find dictionary and verify ownership
    const dictionary = await this.dictionaryModel
      .findOne({
        _id: dictionaryId,
        userId,
      })
      .exec();

    if (!dictionary) {
      this.logger.warn(
        `Dictionary ${dictionaryId} not found or access denied for user ${userId}`,
      );
      throw new NotFoundException('Dictionary not found or access denied');
    }

    // Find word within dictionary using Mongoose subdocument ID helper
    const word = dictionary.dictionary.id(wordId);

    if (!word) {
      this.logger.warn(
        `Word ${wordId} not found in dictionary ${dictionaryId}`,
      );
      throw new NotFoundException('Word not found in dictionary');
    }

    // Remove word from dictionary array
    word.deleteOne();

    // Save and return the updated dictionary
    await dictionary.save();

    this.logger.log(
      `Word ${wordId} deleted from dictionary for user ${userId}. Remaining words: ${dictionary.dictionary.length}`,
    );
    return dictionary;
  }

  /**
   * Reset the iteration counter of a word back to 0.
   * Used for spaced repetition learning - allows users to manually reset a word's progress
   * so it appears in future quizzes more frequently.
   *
   * @param dictionaryId - The MongoDB ObjectId of the dictionary document as a string
   * @param wordId - The MongoDB ObjectId of the word subdocument as a string
   * @param userId - The MongoDB ObjectId of the user as a string (for authorization)
   * @returns The updated dictionary document with the word's iteration reset to 0
   * @throws NotFoundException if dictionary or word is not found
   */
  async refreshWord(
    dictionaryId: string,
    wordId: string,
    userId: string,
  ): Promise<DictionaryDocument> {
    this.logger.debug(
      `Refreshing word ${wordId} in dictionary ${dictionaryId} for user ${userId}`,
    );

    // Find dictionary and verify ownership
    const dictionary = await this.dictionaryModel
      .findOne({
        _id: dictionaryId,
        userId,
      })
      .exec();

    if (!dictionary) {
      this.logger.warn(
        `Dictionary ${dictionaryId} not found or access denied for user ${userId}`,
      );
      throw new NotFoundException('Dictionary not found or access denied');
    }

    // Find word within dictionary using Mongoose subdocument ID helper
    const word = dictionary.dictionary.id(wordId);

    if (!word) {
      this.logger.warn(
        `Word ${wordId} not found in dictionary ${dictionaryId}`,
      );
      throw new NotFoundException('Word not found in dictionary');
    }

    // Reset iteration to 0
    word.iteration = 0;

    // Save and return the updated dictionary
    await dictionary.save();

    this.logger.log(
      `Word ${wordId} iteration reset to 0 in dictionary for user ${userId}`,
    );
    return dictionary;
  }

  /**
   * Import words from a CSV file.
   * Accepts a CSV file, parses it in memory, saves words to the database, and updates statistics.
   * No external storage is used - the file is processed directly from memory.
   *
   * CSV Format:
   * en,ua,description
   * hello,привіт,Common greeting
   * goodbye,до побачення,Farewell expression
   *
   * @param userId - The MongoDB ObjectId of the user as a string
   * @param file - The uploaded CSV file from multer
   * @returns Object containing the count of imported words
   * @throws BadRequestException if CSV format is invalid
   */
  async importCsv(
    userId: string,
    file: Express.Multer.File,
  ): Promise<{ count: number }> {
    this.logger.debug(`Importing CSV for user ID: ${userId}`);

    try {
      // 1. Parse CSV directly from memory buffer as array of arrays
      this.logger.debug(`Parsing CSV content from memory`);
      const records = parse(file.buffer, {
        delimiter: ',',
        skip_empty_lines: true,
        trim: true,
      }) as Array<string[]>;

      // 2. Validate CSV format
      if (records.length === 0) {
        throw new BadRequestException('CSV file is empty');
      }

      // Validate header row: first row should be ["en", "ua", "description"]
      const headerRow = records[0];
      if (
        headerRow[0]?.trim() !== 'en' ||
        headerRow[1]?.trim() !== 'ua' ||
        headerRow[2]?.trim() !== 'description'
      ) {
        throw new BadRequestException(
          'CSV file must have header row with columns: en, ua, description',
        );
      }

      this.logger.debug(
        `CSV parsed successfully, found ${records.length - 1} data records`,
      );

      // 3. Find or create user's dictionary
      let dictionary = await this.dictionaryModel.findOne({ userId }).exec();

      if (!dictionary) {
        this.logger.debug(`Creating new dictionary for user ${userId}`);
        dictionary = new this.dictionaryModel({
          userId,
          dictionary: [],
        });
      }

      // 4. Add all words to dictionary array (skip header row at index 0)
      const wordsToAdd = records
        .slice(1) // Skip header row
        .filter((row) => row[0]?.trim() && row[1]?.trim()) // Filter out invalid records
        .map((row) => ({
          en: row[0].trim(),
          ua: row[1].trim(),
          description: row[2]?.trim() || '',
          iteration: 0,
        }));

      dictionary.dictionary.push(...(wordsToAdd as any));

      // 5. Save dictionary
      await dictionary.save();

      this.logger.log(
        `Imported ${wordsToAdd.length} words to dictionary for user ${userId}`,
      );

      // 6. Update statistics with word count
      await this.statisticsService.pushStatistic(userId, {
        word: wordsToAdd.length,
      });

      // 7. Return count of imported words
      return { count: wordsToAdd.length };
    } catch (error) {
      this.logger.error(`CSV import failed: ${error.message}`, error.stack);
      throw error;
    }
  }
}
