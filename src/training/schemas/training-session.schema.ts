import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

/**
 * TrainingSession schema stores completed translation challenge sessions.
 * Each session captures the user's performance across multiple sentences including
 * individual sentence results, overall score, and training settings used.
 *
 * Key fields:
 * - userId: Reference to the User who completed the session
 * - completedAt: Timestamp when the session was completed
 * - overallScore: Average score across all sentences (0-100)
 * - sentencesCompleted: Number of sentences in the session (fixed at 3)
 * - difficulty: CEFR level used for the session (A1-C1)
 * - direction: Translation direction used (en-to-native or native-to-en)
 * - wordsPerSentence: Number of vocabulary words per sentence (1-3)
 * - results: Array of individual sentence results with scores and skip status
 *
 * The schema includes an index on userId for efficient querying of user's
 * training history.
 */
@Schema({ timestamps: true })
export class TrainingSession {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  completedAt: Date;

  @Prop({ required: true, min: 0, max: 100 })
  overallScore: number;

  @Prop({ required: true })
  sentencesCompleted: number;

  @Prop({ required: true, enum: ['A1', 'A2', 'B1', 'B2', 'C1'] })
  difficulty: string;

  @Prop({ required: true, enum: ['en-to-native', 'native-to-en'] })
  direction: string;

  @Prop({ required: true, enum: [1, 2, 3] })
  wordsPerSentence: number;

  @Prop({
    type: [
      {
        sentenceId: { type: String, required: true },
        score: { type: Number, required: true, min: 0, max: 100 },
        isSkipped: { type: Boolean, required: true },
      },
    ],
    required: true,
  })
  results: Array<{
    sentenceId: string;
    score: number;
    isSkipped: boolean;
  }>;

  // Timestamps (handled by { timestamps: true } option)
  createdAt?: Date;
  updatedAt?: Date;
}

export type TrainingSessionDocument = TrainingSession & Document;
export const TrainingSessionSchema =
  SchemaFactory.createForClass(TrainingSession);
