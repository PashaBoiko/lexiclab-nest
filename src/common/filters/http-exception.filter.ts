import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

interface ErrorResponse {
  success: false;
  message: string;
  errors?: string[];
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    const errorResponse: ErrorResponse = {
      success: false,
      message: 'Internal server error',
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        errorResponse.message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object') {
        const responseObj = exceptionResponse as any;

        // Handle validation errors from class-validator
        if (Array.isArray(responseObj.message)) {
          errorResponse.message = 'Validation failed';
          errorResponse.errors = responseObj.message;
        } else if (responseObj.message) {
          errorResponse.message = responseObj.message;
        }

        // Handle Zod validation errors (from nestjs-zod)
        if (responseObj.errors && Array.isArray(responseObj.errors)) {
          errorResponse.errors = responseObj.errors.map((err: any) => {
            // If error is already a string, use it directly
            if (typeof err === 'string') {
              return err;
            }
            // If error is an object with a message, extract it
            if (err.message) {
              return err.message;
            }
            // Fallback to JSON stringification
            return JSON.stringify(err);
          });
        }
      }
    } else if (exception instanceof Error) {
      errorResponse.message = exception.message;

      // Log the full error with stack trace for debugging
      this.logger.error(`Error: ${exception.message}`, exception.stack);
    }

    // Log all errors server-side (but don't expose stack traces to client)
    if (!(exception instanceof HttpException)) {
      this.logger.error(
        `Unhandled exception: ${exception}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json(errorResponse);
  }
}
