import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CognitoService } from './services/cognito.service';
import { AuthService } from './services/auth.service';
import { CognitoAuthGuard } from './guards/cognito-auth.guard';
import { AuthController } from './controllers/auth.controller';
import { UsersModule } from '../users/users.module';

/**
 * AuthModule handles authentication and authorization.
 * Provides AWS Cognito JWT token validation and user authentication.
 */
@Module({
  imports: [ConfigModule, forwardRef(() => UsersModule)],
  controllers: [AuthController],
  providers: [CognitoService, AuthService, CognitoAuthGuard],
  exports: [CognitoService, CognitoAuthGuard],
})
export class AuthModule {}
