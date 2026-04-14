import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import {
  ICognitoErrorResponse,
  ICognitoTokenResponse,
  ICognitoUserInfoResponse,
} from '../types';

/**
 * Service for AWS Cognito JWT token validation and verification.
 * Implements token verification using JWK public keys with caching.
 */
@Injectable()
export class CognitoService {
  private readonly logger = new Logger(CognitoService.name);
  private readonly accessTokenVerifier: ReturnType<
    typeof CognitoJwtVerifier.create
  >;
  private readonly cognitoClient: CognitoIdentityProviderClient;
  private readonly clientId: string;

  constructor(private readonly configService: ConfigService) {
    const userPoolId = this.configService.get<string>('COGNITO_USER_POOL_ID');
    const clientId = this.configService.get<string>('COGNITO_CLIENT_ID');
    const region = this.configService.get<string>('AWS_REGION');

    if (!userPoolId || !clientId) {
      this.logger.error(
        'COGNITO_USER_POOL_ID or COGNITO_CLIENT_ID not configured',
      );
      throw new Error('Cognito configuration missing');
    }

    this.clientId = clientId;

    // Create JWT verifier with automatic JWK caching
    // The aws-jwt-verify library handles JWK key caching internally with TTL
    this.accessTokenVerifier = CognitoJwtVerifier.create({
      userPoolId: userPoolId,
      tokenUse: 'access',
      clientId: clientId,
    });

    // Initialize Cognito Identity Provider client for token refresh
    this.cognitoClient = new CognitoIdentityProviderClient({
      region: region || 'us-east-1',
    });

    this.logger.log('CognitoService initialized with JWT verifier');
  }

  /**
   * Verify and decode a Cognito JWT access token.
   * Validates signature using JWK public keys (cached automatically).
   *
   * @param token - The JWT access token to verify
   * @returns Decoded token payload with user information
   * @throws UnauthorizedException if token is invalid, expired, or malformed
   */
  async verifyAccessToken(token: string): Promise<any> {
    try {
      // Verify token signature and claims
      // This will:
      // 1. Fetch JWK keys from Cognito (cached after first fetch)
      // 2. Verify token signature
      // 3. Verify token expiration
      // 4. Verify token audience (clientId)
      // 5. Verify token issuer (userPoolId)
      const payload = await this.accessTokenVerifier.verify(token);

      this.logger.debug(
        `Token verified successfully for user: ${payload.sub || payload.username}`,
      );

      return payload;
    } catch (error) {
      this.logger.warn(`Token verification failed: ${error.message}`);

      // Handle specific error types
      if (error.name === 'JwtExpiredError') {
        throw new UnauthorizedException('Token has expired');
      }

      if (error.name === 'JwtInvalidSignatureError') {
        throw new UnauthorizedException('Invalid token signature');
      }

      if (error.name === 'JwtInvalidClaimError') {
        throw new UnauthorizedException(
          `Invalid token claim: ${error.message}`,
        );
      }

      // Generic token validation error
      throw new UnauthorizedException('Invalid or malformed token');
    }
  }

  /**
   * Extract user ID from token payload.
   * Cognito tokens use 'sub' claim as the unique user identifier.
   *
   * @param tokenPayload - Decoded token payload
   * @returns User ID (sub claim)
   */
  extractUserId(tokenPayload: any): string {
    return tokenPayload.sub || tokenPayload.username;
  }

  /**
   * Extract user email from token payload.
   *
   * @param tokenPayload - Decoded token payload
   * @returns User email if available
   */
  extractUserEmail(tokenPayload: any): string | undefined {
    return tokenPayload.email;
  }

  /**
   * Extract all user attributes from token payload.
   *
   * @param tokenPayload - Decoded token payload
   * @returns Object with user attributes
   */
  extractUserAttributes(tokenPayload: any): {
    userId: string;
    email?: string;
    username?: string;
    [key: string]: any;
  } {
    return {
      userId: this.extractUserId(tokenPayload),
      email: this.extractUserEmail(tokenPayload),
      username: tokenPayload.username,
      ...tokenPayload,
    };
  }

  /**
   * Refresh access token using a refresh token.
   * Calls AWS Cognito InitiateAuth API to get new tokens.
   *
   * @param refreshToken - The refresh token to use
   * @returns Object containing new access token, ID token, and expiration details
   * @throws UnauthorizedException if refresh token is invalid or expired
   */
  async refreshAccessToken(refreshToken: string): Promise<{
    accessToken: string;
    idToken: string;
    expiresIn: number;
    expiresAt: Date;
    refreshToken?: string;
  }> {
    try {
      this.logger.debug('Initiating token refresh with Cognito');

      const command = new InitiateAuthCommand({
        ClientId: this.clientId,
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        AuthParameters: {
          REFRESH_TOKEN: refreshToken,
        },
      });

      const response = await this.cognitoClient.send(command);

      if (!response.AuthenticationResult) {
        this.logger.error('No authentication result returned from Cognito');
        throw new UnauthorizedException('Token refresh failed');
      }

      const { AccessToken, IdToken, ExpiresIn, RefreshToken } =
        response.AuthenticationResult;

      if (!AccessToken || !IdToken || !ExpiresIn) {
        this.logger.error('Missing required tokens in Cognito response');
        throw new UnauthorizedException('Invalid token refresh response');
      }

      const expiresAt = new Date(Date.now() + ExpiresIn * 1000);

      this.logger.log('Token refreshed successfully');

      // Return new tokens
      // Note: Cognito may or may not return a new refresh token
      return {
        accessToken: AccessToken,
        idToken: IdToken,
        expiresIn: ExpiresIn,
        expiresAt,
        ...(RefreshToken && { refreshToken: RefreshToken }),
      };
    } catch (error) {
      this.logger.error(`Token refresh failed: ${error.message}`, error.stack);

      // Handle specific Cognito errors
      if (error.name === 'NotAuthorizedException') {
        throw new UnauthorizedException('Refresh token is invalid or expired');
      }

      if (error.name === 'UserNotFoundException') {
        throw new UnauthorizedException('User not found');
      }

      if (error instanceof UnauthorizedException) {
        throw error;
      }

      // Generic error
      throw new UnauthorizedException('Token refresh failed');
    }
  }

  /**
   * Exchange authorization code for Cognito tokens.
   * Calls Cognito /oauth2/token endpoint.
   *
   * @param authCode - Authorization code from OAuth flow
   * @returns Token response with access_token, refresh_token, id_token, expires_in
   */
  async exchangeCodeForToken(authCode: string) {
    const cognitoUrl = this.configService.get<string>('COGNITO_URL');
    const redirectUri = this.configService.get<string>(
      'COGNITO_LOGIN_REDIRECT_URL',
    );

    if (!cognitoUrl || !redirectUri) {
      throw new Error(
        'COGNITO_URL or COGNITO_LOGIN_REDIRECT_URL not configured',
      );
    }

    const params = new URLSearchParams();

    params.append('grant_type', 'authorization_code');
    params.append('client_id', this.clientId);
    params.append('code', authCode);
    params.append('redirect_uri', redirectUri);

    try {
      const response = await fetch(`${cognitoUrl}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });

      if (!response.ok) {
        const error = (await response.json()) as ICognitoErrorResponse;
        this.logger.error(`Token exchange failed: ${error.error_description}`);
        throw new UnauthorizedException('Failed to exchange code for token');
      }

      const data = (await response.json()) as ICognitoTokenResponse;
      this.logger.log('Successfully exchanged code for tokens');
      return data;
    } catch (error: unknown) {
      if (error instanceof Error) {
        this.logger.error(`Code exchange error: ${error.message}`, error.stack);
      } else {
        this.logger.error(`Code exchange error: ${JSON.stringify(error)}`);
      }
      throw new UnauthorizedException(
        'Authorization code is invalid or expired',
      );
    }
  }

  /**
   * Get user info from Cognito using access token.
   * Calls Cognito /oauth2/userInfo endpoint.
   *
   * @param accessToken - Cognito access token
   * @returns User info object with email, sub, name, etc.
   */
  async getUserInfo(accessToken: string) {
    const cognitoUrl = this.configService.get<string>('COGNITO_URL');

    if (!cognitoUrl) {
      throw new Error('COGNITO_URL not configured');
    }

    try {
      const response = await fetch(`${cognitoUrl}/oauth2/userInfo`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (!response.ok) {
        const errorData = (await response.json()) as ICognitoErrorResponse;

        this.logger.error(`Get user info failed: ${JSON.stringify(errorData)}`);
        throw new UnauthorizedException('Failed to get user info from Cognito');
      }

      const userInfo = (await response.json()) as ICognitoUserInfoResponse;
      this.logger.log(`Retrieved user info for: ${userInfo.email}`);
      return userInfo;
    } catch (error: unknown) {
      if (error instanceof Error) {
        this.logger.error(`Get user info error: ${error.message}`);
      } else {
        this.logger.error(`Get user info error: ${JSON.stringify(error)}`);
      }
      throw new UnauthorizedException('Failed to get user information');
    }
  }
}
