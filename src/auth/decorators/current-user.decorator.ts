import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserDocument } from '../../users/schemas/user.schema';

/**
 * Parameter decorator to extract the authenticated user from the request.
 *
 * This decorator should be used in conjunction with CognitoAuthGuard, which
 * attaches the authenticated user to the request object.
 *
 * @example
 * ```typescript
 * @UseGuards(CognitoAuthGuard)
 * @Get('profile/me')
 * async getProfile(@CurrentUser() user: UserDocument) {
 *   return user;
 * }
 * ```
 *
 * @returns The authenticated user document from MongoDB
 */
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): UserDocument => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
