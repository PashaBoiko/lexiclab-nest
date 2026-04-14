import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import jwt from 'jsonwebtoken';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';

// Nested schema for OAuth tokens
@Schema({ _id: false })
export class OAuthTokens {
  @Prop({ required: false })
  accessToken?: string;

  @Prop({ required: false })
  refreshToken?: string;

  @Prop({ required: false })
  idToken?: string;

  @Prop({ required: false })
  expiresAt?: Date;
}

// Nested schema for avatar
@Schema({ _id: false })
export class Avatar {
  @Prop({ required: false, maxlength: 255 })
  name?: string;

  @Prop({ required: false, maxlength: 255 })
  path?: string;
}

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, trim: true, lowercase: true })
  email: string;

  @Prop({ default: false })
  activated: boolean;

  @Prop({ required: false })
  activationToken?: string;

  @Prop({
    type: String,
    enum: ['google'],
    default: 'google',
    required: true,
  })
  authProvider: string;

  @Prop({ required: false })
  oauthId?: string;

  @Prop({ type: OAuthTokens, required: false })
  oauthTokens?: OAuthTokens;

  @Prop({ required: false, trim: true })
  nativeLanguage?: string;

  @Prop({ required: false, trim: true })
  foreignLanguage?: string;

  @Prop({ required: false, trim: true, default: 'en' })
  appLanguage?: string;

  @Prop({ required: false, min: 8, max: 20, default: 8 })
  questionsInQuiz: number;

  @Prop({ required: false, min: 8, max: 20, default: 8 })
  questionsInQuizRepeat: number;

  @Prop({ required: false })
  token?: string;

  @Prop({ type: Avatar, required: false })
  avatar?: Avatar;

  @Prop({
    type: {
      difficulty: {
        type: String,
        enum: ['A1', 'A2', 'B1', 'B2', 'C1'],
        default: 'A2',
      },
      direction: {
        type: String,
        enum: ['en-to-native', 'native-to-en'],
        default: 'en-to-native',
      },
      wordsPerSentence: { type: Number, enum: [1, 2, 3], default: 1 },
    },
    default: { difficulty: 'A2', direction: 'en-to-native', wordsPerSentence: 1 },
  })
  trainingSettings: {
    difficulty: string;
    direction: string;
    wordsPerSentence: number;
  };

  // Timestamps (handled by { timestamps: true } option)
  createdAt?: Date;
  updatedAt?: Date;
}

// Extend the UserDocument type to include instance methods
export interface UserDocument extends User, Document {
  isOAuthTokenExpired(): boolean;
  refreshOAuthToken(): Promise<{
    accessToken: string;
    idToken: string;
    expiresIn: number;
    expiresAt: Date;
  }>;
  generateAuthToken(): Promise<string>;
}

export const UserSchema = SchemaFactory.createForClass(User);

// Instance methods
UserSchema.methods.isOAuthTokenExpired = function (): boolean {
  const user = this as UserDocument;
  if (!user.oauthTokens || !user.oauthTokens.expiresAt) {
    return true;
  }
  // Consider token expired if it expires in less than 5 minutes
  const fiveMinutesFromNow = new Date(Date.now() + 5 * 60 * 1000);
  return user.oauthTokens.expiresAt < fiveMinutesFromNow;
};

UserSchema.methods.refreshOAuthToken = async function (): Promise<{
  accessToken: string;
  idToken: string;
  expiresIn: number;
  expiresAt: Date;
}> {
  const user = this as UserDocument;

  if (!user.oauthTokens || !user.oauthTokens.refreshToken) {
    throw new Error('No refresh token available');
  }

  // Use AWS SDK directly to refresh token (avoiding circular dependency with CognitoService)
  const clientId = process.env.COGNITO_CLIENT_ID;
  const region = process.env.COGNITO_REGION;

  if (!clientId) {
    throw new Error('COGNITO_CLIENT_ID not configured');
  }

  const cognitoClient = new CognitoIdentityProviderClient({ region });

  try {
    const command = new InitiateAuthCommand({
      ClientId: clientId,
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: {
        REFRESH_TOKEN: user.oauthTokens.refreshToken,
      },
    });

    const response = await cognitoClient.send(command);

    if (!response.AuthenticationResult) {
      throw new Error('No authentication result returned from Cognito');
    }

    const { AccessToken, IdToken, ExpiresIn, RefreshToken } =
      response.AuthenticationResult;

    if (!AccessToken || !IdToken || !ExpiresIn) {
      throw new Error('Missing required tokens in Cognito response');
    }

    // Update tokens
    const expiresAt = new Date(Date.now() + ExpiresIn * 1000);
    user.oauthTokens.accessToken = AccessToken;
    user.oauthTokens.idToken = IdToken;
    user.oauthTokens.expiresAt = expiresAt;

    // Note: Cognito doesn't always return a new refresh token
    if (RefreshToken) {
      user.oauthTokens.refreshToken = RefreshToken;
    }

    await user.save();

    return {
      accessToken: AccessToken,
      idToken: IdToken,
      expiresIn: ExpiresIn,
      expiresAt: expiresAt,
    };
  } catch (error) {
    throw new Error(`Failed to refresh OAuth token: ${error.message}`);
  }
};

UserSchema.methods.generateAuthToken = async function (): Promise<string> {
  const user = this as UserDocument;

  const jwtSecret = process.env.JWT_AUTH_SECRET;

  if (!jwtSecret) {
    throw new Error('JWT_AUTH_SECRET not configured');
  }

  // Generate JWT token with user ID
  const token = jwt.sign({ _id: user._id.toString() }, jwtSecret);

  // Store token in user document
  user.token = token;
  await user.save();

  return token;
};
