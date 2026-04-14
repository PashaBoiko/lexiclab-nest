import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/**
 * Nested schema for individual words in a collection.
 * Each word contains translations in native and target languages,
 * along with iteration count for spaced repetition.
 */
@Schema({ _id: true })
export class CollectionWord {
  @Prop({ required: true, maxlength: 255 })
  native: string;

  @Prop({ required: true, maxlength: 255 })
  target: string;

  @Prop({ required: false, maxlength: 500 })
  description?: string;

  @Prop({ default: 0 })
  iteration: number;
}

/**
 * Collection schema for multi-language vocabulary collections.
 * Replaces the single-language Dictionary with support for any language pair.
 * Each user can have multiple Collections with different language combinations.
 */
@Schema({ timestamps: true })
export class Collection {
  @Prop({
    type: SchemaTypes.ObjectId,
    ref: 'User',
    required: true,
  })
  userId: Types.ObjectId;

  @Prop({ required: true, maxlength: 100 })
  name: string;

  @Prop({ required: true, maxlength: 10 })
  nativeLanguage: string;

  @Prop({ required: true, maxlength: 10 })
  targetLanguage: string;

  @Prop({ default: false })
  isDefault: boolean;

  @Prop({
    type: [
      {
        native: { type: String, required: true, maxlength: 255 },
        target: { type: String, required: true, maxlength: 255 },
        description: { type: String, maxlength: 500 },
        iteration: { type: Number, default: 0 },
      },
    ],
    default: [],
  })
  words: Types.DocumentArray<{
    _id: Types.ObjectId;
    native: string;
    target: string;
    description?: string;
    iteration: number;
  }>;

  createdAt?: Date;
  updatedAt?: Date;
}

export type CollectionDocument = HydratedDocument<Collection>;
export const CollectionSchema = SchemaFactory.createForClass(Collection);

// Add compound indexes for efficient querying
CollectionSchema.index({ userId: 1, nativeLanguage: 1, targetLanguage: 1 });
CollectionSchema.index({ userId: 1, isDefault: 1 });