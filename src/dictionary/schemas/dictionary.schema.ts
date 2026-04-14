import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/**
 * Nested schema for individual words in the dictionary.
 * Each word contains translations and iteration count for spaced repetition.
 */
@Schema({ _id: true })
export class DictionaryWord {
  @Prop({ required: true, maxlength: 255 })
  en: string;

  @Prop({ required: true, maxlength: 255 })
  ua: string;

  @Prop({ required: false, maxlength: 500 })
  description?: string;

  @Prop({ default: 0 })
  iteration: number;
}

/**
 * Dictionary schema that stores a user's word collection.
 * Each user has at most one Dictionary document.
 * The dictionary array contains all words the user has added.
 */
@Schema({ timestamps: true })
export class Dictionary {
  @Prop({
    type: SchemaTypes.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: Types.ObjectId;

  @Prop({
    type: [
      {
        en: { type: String, required: true, maxlength: 255 },
        ua: { type: String, required: true, maxlength: 255 },
        description: { type: String, maxlength: 500 },
        iteration: { type: Number, default: 0 },
      },
    ],
    default: [],
  })
  dictionary: Types.DocumentArray<{
    _id: Types.ObjectId;
    en: string;
    ua: string;
    description?: string;
    iteration: number;
  }>;

  createdAt?: Date;
  updatedAt?: Date;
}

export type DictionaryDocument = HydratedDocument<Dictionary>;
export const DictionarySchema = SchemaFactory.createForClass(Dictionary);
