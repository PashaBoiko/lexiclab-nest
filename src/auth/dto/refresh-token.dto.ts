import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/**
 * DTO for refreshing access tokens.
 * Accepts a refresh token and returns new access and ID tokens.
 */
const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export class RefreshTokenDto extends createZodDto(RefreshTokenSchema) {}
