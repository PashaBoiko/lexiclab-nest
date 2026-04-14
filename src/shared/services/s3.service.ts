import {
  Injectable,
  Logger,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { Readable } from 'stream';

@Injectable()
export class S3Service {
  private readonly logger = new Logger(S3Service.name);
  private readonly bucketName: string;

  constructor(
    private readonly s3Client: S3Client,
    private readonly configService: ConfigService,
  ) {
    const bucketName = this.configService.get<string>('S3_BUCKET_NAME');
    if (!bucketName) {
      this.logger.warn(
        'S3_BUCKET_NAME not configured in environment variables',
      );
      this.bucketName = '';
    } else {
      this.bucketName = bucketName;
    }
  }

  /**
   * Upload a file to S3
   * @param file - File buffer to upload
   * @param key - S3 key (filename/path) for the uploaded file
   * @param contentType - Optional MIME type of the file
   * @returns The S3 key of the uploaded file
   */
  async uploadFile(
    file: Buffer,
    key: string,
    contentType?: string,
  ): Promise<string> {
    try {
      this.logger.log(`Uploading file to S3: ${key}`);

      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: file,
        ContentType: contentType,
      });

      await this.s3Client.send(command);

      this.logger.log(`Successfully uploaded file to S3: ${key}`);
      return key;
    } catch (error) {
      this.logger.error(`Failed to upload file to S3: ${key}`, error.stack);
      throw new InternalServerErrorException(
        `Failed to upload file: ${error.message}`,
      );
    }
  }

  /**
   * Get a file from S3
   * @param key - S3 key (filename/path) of the file to retrieve
   * @returns File contents as Buffer
   */
  async getFile(key: string): Promise<Buffer> {
    try {
      this.logger.log(`Retrieving file from S3: ${key}`);

      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      const response = await this.s3Client.send(command);

      // Convert the readable stream to buffer
      const buffer = await this.streamToBuffer(response.Body as Readable);

      this.logger.log(`Successfully retrieved file from S3: ${key}`);
      return buffer;
    } catch (error) {
      this.logger.error(`Failed to retrieve file from S3: ${key}`, error.stack);

      // Handle specific S3 errors
      if (error.name === 'NoSuchKey') {
        throw new NotFoundException(`File not found: ${key}`);
      }

      if (error.name === 'AccessDenied') {
        throw new InternalServerErrorException(`Access denied to file: ${key}`);
      }

      throw new InternalServerErrorException(
        `Failed to retrieve file: ${error.message}`,
      );
    }
  }

  /**
   * Delete a file from S3
   * @param key - S3 key (filename/path) of the file to delete
   */
  async deleteFile(key: string): Promise<void> {
    try {
      this.logger.log(`Deleting file from S3: ${key}`);

      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      await this.s3Client.send(command);

      this.logger.log(`Successfully deleted file from S3: ${key}`);
    } catch (error) {
      this.logger.error(`Failed to delete file from S3: ${key}`, error.stack);

      // Don't throw error if file doesn't exist (idempotent operation)
      if (error.name === 'NoSuchKey') {
        this.logger.warn(`File not found during deletion: ${key}`);
        return;
      }

      throw new InternalServerErrorException(
        `Failed to delete file: ${error.message}`,
      );
    }
  }

  /**
   * Convert a readable stream to buffer
   * @param stream - Readable stream to convert
   * @returns Buffer containing the stream data
   */
  private async streamToBuffer(stream: Readable): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }
}
