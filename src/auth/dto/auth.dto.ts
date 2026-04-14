import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/**
 * DTO for Google OAuth login via Cognito.
 * Accepts authorization code from the frontend after Google OAuth flow.
 */
const AuthSchema = z.object({
  code: z.string().min(1, 'Authorization code is required'),
});

export class AuthDto extends createZodDto(AuthSchema) {}
