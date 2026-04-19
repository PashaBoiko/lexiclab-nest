import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';

/**
 * Service for interacting with AWS Bedrock AI models.
 * Low-level wrapper for AWS Bedrock client with retry and timeout logic.
 */
@Injectable()
export class BedrockService {
  private readonly logger = new Logger(BedrockService.name);
  private readonly modelId: string;

  constructor(
    private readonly bedrockClient: BedrockRuntimeClient,
    private readonly configService: ConfigService,
  ) {
    // Get model ID from config with fallback to default Claude model
    this.modelId =
      this.configService.get<string>('BEDROCK_MODEL_ID') ||
      'anthropic.claude-3-haiku-20240307-v1:0';

    this.logger.log(`BedrockService initialized with model: ${this.modelId}`);
  }

  /**
   * Invokes the Bedrock AI model with the given prompt.
   * @param prompt - The prompt text to send to the AI model
   * @returns The AI-generated response text
   * @throws InternalServerErrorException if the model invocation fails
   */
  private async invokeModel(prompt: string): Promise<string> {
    const startTime = Date.now();

    try {
      this.logger.debug('Invoking Bedrock model');

      // Build request body for Claude model format
      const requestBody = JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 4096,
        messages: [{ role: 'user', content: prompt }],
      });

      // Create and send the InvokeModelCommand
      const command = new InvokeModelCommand({
        modelId: this.modelId,
        body: requestBody,
        contentType: 'application/json',
        accept: 'application/json',
      });

      const response = await this.bedrockClient.send(command);

      // Decode the response body from Uint8Array
      const responseBody = JSON.parse(
        new TextDecoder().decode(response.body),
      );

      // Extract text content from Claude's response format
      if (
        !responseBody.content ||
        !Array.isArray(responseBody.content) ||
        responseBody.content.length === 0
      ) {
        this.logger.error('Invalid response format from Bedrock model');
        throw new Error('Invalid response format from AI model');
      }

      const textContent = responseBody.content[0].text;
      const duration = Date.now() - startTime;

      this.logger.debug(`Successfully received response from Bedrock model in ${duration}ms`);
      return textContent;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger.error(
        `Failed to invoke Bedrock model after ${duration}ms: ${error.name || 'Unknown'} - ${error.message}`,
        error.stack,
      );

      // Provide more specific error messages
      if (error.name === 'ValidationException') {
        throw new InternalServerErrorException(
          `Invalid request to AI model: ${error.message}`,
        );
      }

      if (error.name === 'ResourceNotFoundException') {
        throw new InternalServerErrorException(
          `AI model not found: ${this.modelId}`,
        );
      }

      if (error.name === 'ThrottlingException') {
        throw new InternalServerErrorException(
          'AI model rate limit exceeded. Please try again later.',
        );
      }

      throw new InternalServerErrorException(
        `Failed to invoke AI model: ${error.message}`,
      );
    }
  }

  /**
   * Invokes the Bedrock AI model with retry logic for transient failures.
   * @param prompt - The prompt text to send to the AI model
   * @param maxRetries - Maximum number of retry attempts (default: 3)
   * @returns The AI-generated response text
   * @throws InternalServerErrorException if the model invocation fails after all retries
   */
  async invokeModelWithRetry(
    prompt: string,
    maxRetries = 3,
  ): Promise<string> {
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.invokeModel(prompt);
      } catch (error) {
        lastError = error;

        // Check if error is retryable
        const isRetryable = this.isRetryableError(error);

        if (!isRetryable || attempt === maxRetries) {
          throw error;
        }

        // Exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, attempt - 1) * 1000;
        this.logger.warn(
          `Bedrock call failed (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms... Error: ${error.name || 'Unknown'} - ${error.message}`,
        );
        await this.sleep(delay);
      }
    }

    // This should never be reached due to the throw in the loop, but TypeScript requires it
    throw lastError || new Error('Retry logic failed unexpectedly');
  }

  /**
   * Determines if an error is transient and should be retried.
   * @param error - The error to check
   * @returns True if the error is retryable, false otherwise
   */
  private isRetryableError(error: any): boolean {
    const retryableErrors = [
      'ThrottlingException',
      'ServiceUnavailableException',
      'InternalServerException',
    ];
    return retryableErrors.some(
      (e) => error?.name === e || error?.message?.includes(e),
    );
  }

  /**
   * Utility method to sleep for a specified duration.
   * @param ms - Milliseconds to sleep
   * @returns Promise that resolves after the specified duration
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Wraps a promise with a timeout.
   * @param promise - The promise to wrap
   * @param timeoutMs - Timeout in milliseconds
   * @returns The promise result or throws a timeout error
   */
  async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error(`Request timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
    });
    return Promise.race([promise, timeout]);
  }
}
