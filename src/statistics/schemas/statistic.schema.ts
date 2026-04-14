import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/**
 * Statistic schema that stores a user's learning statistics.
 * Each user has at most one Statistic document.
 * The statistics array contains daily statistics entries.
 */
@Schema({ timestamps: true })
export class Statistic {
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
        word: { type: Number, default: 0 },
        quiz_completed: { type: Number, default: 0 },
        repeat_completed: { type: Number, default: 0 },
        date: { type: Date, required: true },
      },
    ],
    default: [],
  })
  statistics: Array<{
    word: number;
    quiz_completed: number;
    repeat_completed: number;
    date: Date;
  }>;

  createdAt?: Date;
  updatedAt?: Date;
}

export type StatisticDocument = HydratedDocument<Statistic>;
export const StatisticSchema = SchemaFactory.createForClass(Statistic);
