import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { S3Service } from './services/s3.service';
import { BedrockService } from './services/bedrock.service';

@Global()
@Module({
  providers: [
    {
      provide: S3Client,
      useFactory: (configService: ConfigService) => {
        const accessKeyId = configService.get<string>('AWS_ACCESS_KEY_ID');
        const secretAccessKey = configService.get<string>(
          'AWS_SECRET_ACCESS_KEY',
        );
        const region =
          configService.get<string>('S3_REGION') ||
          configService.get<string>('AWS_REGION');

        return new S3Client({
          region,
          credentials:
            accessKeyId && secretAccessKey
              ? {
                  accessKeyId,
                  secretAccessKey,
                }
              : undefined,
        });
      },
      inject: [ConfigService],
    },
    {
      provide: CognitoIdentityProviderClient,
      useFactory: (configService: ConfigService) => {
        const accessKeyId = configService.get<string>('AWS_ACCESS_KEY_ID');
        const secretAccessKey = configService.get<string>(
          'AWS_SECRET_ACCESS_KEY',
        );
        const region =
          configService.get<string>('COGNITO_REGION') ||
          configService.get<string>('AWS_REGION');

        return new CognitoIdentityProviderClient({
          region,
          credentials:
            accessKeyId && secretAccessKey
              ? {
                  accessKeyId,
                  secretAccessKey,
                }
              : undefined,
        });
      },
      inject: [ConfigService],
    },
    {
      provide: BedrockRuntimeClient,
      useFactory: (configService: ConfigService) => {
        const accessKeyId = configService.get<string>('AWS_ACCESS_KEY_ID');
        const secretAccessKey = configService.get<string>(
          'AWS_SECRET_ACCESS_KEY',
        );
        const region =
          configService.get<string>('BEDROCK_REGION') ||
          configService.get<string>('AWS_REGION');

        return new BedrockRuntimeClient({
          region,
          credentials:
            accessKeyId && secretAccessKey
              ? {
                  accessKeyId,
                  secretAccessKey,
                }
              : undefined,
        });
      },
      inject: [ConfigService],
    },
    S3Service,
    BedrockService,
  ],
  exports: [
    S3Client,
    CognitoIdentityProviderClient,
    BedrockRuntimeClient,
    S3Service,
    BedrockService,
  ],
})
export class SharedModule {}
