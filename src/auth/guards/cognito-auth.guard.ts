import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Request } from 'express';
import { User, UserDocument } from '../../users/schemas/user.schema';
import jwt, { JwtPayload } from 'jsonwebtoken';

/**
 * Guard that validates backend JWT tokens and attaches the authenticated user to the request.
 *
 * Flow:
 * 1. Extract Bearer token from Authorization header
 * 2. Validate token using JWT_AUTH_SECRET (verifies signature, expiration, etc.)
 * 3. Extract user ID from validated token payload
 * 4. Fetch user document from MongoDB using both _id and token
 * 5. Attach user to request object as req.user
 *
 * Usage: Apply to controllers or routes that require authentication
 * @UseGuards(CognitoAuthGuard)
 */
@Injectable()
export class CognitoAuthGuard implements CanActivate {
  private readonly logger = new Logger(CognitoAuthGuard.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    // Extract token from Authorization header
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      this.logger.warn('No authorization token provided');
      throw new UnauthorizedException('Authorization token is required');
    }

    try {
      // Import jwt dynamically
      const jwtSecret = process.env.JWT_AUTH_SECRET;

      if (!jwtSecret) {
        this.logger.error('JWT_AUTH_SECRET not configured');
        throw new UnauthorizedException('Authentication configuration error');
      }

      // Verify backend JWT token
      const decoded = jwt.verify(token, jwtSecret) as JwtPayload;

      if (!decoded._id) {
        this.logger.error('Token payload missing user ID');
        throw new UnauthorizedException(
          'Invalid token: missing user identifier',
        );
      }

      // Find user by _id AND token (token must match what's stored in DB)
      const user = await this.userModel
        .findOne({ _id: decoded._id, token: token })
        .exec();

      if (!user) {
        this.logger.warn(
          `User not found or token mismatch for ID: ${decoded._id}`,
        );
        throw new UnauthorizedException('Invalid token or user not found');
      }

      // Attach user to request for use in route handlers
      request['user'] = user;

      this.logger.debug(
        `User authenticated: ${user.email} (${user._id.toString()})`,
      );
      return true;
    } catch (error) {
      // Handle JWT verification errors
      if (error.name === 'JsonWebTokenError') {
        this.logger.warn('Invalid JWT token');
        throw new UnauthorizedException('Invalid token');
      }

      if (error.name === 'TokenExpiredError') {
        this.logger.warn('JWT token expired');
        throw new UnauthorizedException('Token has expired');
      }

      if (error instanceof UnauthorizedException) {
        throw error;
      }

      // Handle unexpected errors
      this.logger.error(`Authentication error: ${error.message}`, error.stack);
      throw new UnauthorizedException('Authentication failed');
    }
  }

  /**
   * Extract Bearer token from Authorization header.
   * Expected format: "Bearer <token>"
   *
   * @param request - Express request object
   * @returns JWT token string or undefined if not found
   */
  private extractTokenFromHeader(request: Request): string | undefined {
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      return undefined;
    }

    const [type, token] = authHeader.split(' ');

    if (type !== 'Bearer' || !token) {
      this.logger.warn(
        'Invalid Authorization header format. Expected: Bearer <token>',
      );
      return undefined;
    }

    return token;
  }
}
