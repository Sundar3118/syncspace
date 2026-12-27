import mongoose, { Schema } from 'mongoose';

export type ConversationType = 'direct' | 'group';

export interface ILastMessage {
  id: mongoose.Types.ObjectId;
  senderId: mongoose.Types.ObjectId;
  senderName: string;
  content: string;
  createdAt: Date;
  isDeleted: boolean;
}

export interface IConversation {
  _id: mongoose.Types.ObjectId;
  type: ConversationType;
  name: string;
  description: string;
  participants: mongoose.Types.ObjectId[];
  admins: mongoose.Types.ObjectId[];
  createdBy: mongoose.Types.ObjectId;
  directKey?: string;
  lastMessage?: ILastMessage | null;
  unreadCounts: Map<string, number>;
  createdAt: Date;
  updatedAt: Date;
}

const lastMessageSchema = new Schema<ILastMessage>(
  {
    id: { type: Schema.Types.ObjectId, required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true },
    content: { type: String, default: '' },
    createdAt: { type: Date, required: true },
    isDeleted: { type: Boolean, default: false },
  },
  { _id: false }
);

const conversationSchema = new Schema<IConversation>(
  {
    type: {
      type: String,
      enum: ['direct', 'group'],
      required: true,
    },
    name: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 240,
    },
    participants: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    ],
    admins: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    directKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    lastMessage: {
      type: lastMessageSchema,
      default: null,
    },
    unreadCounts: {
      type: Map,
      of: Number,
      default: () => new Map<string, number>(),
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

conversationSchema.index({ participants: 1, updatedAt: -1 });

export function buildDirectKey(userA: string, userB: string): string {
  return [userA, userB].sort().join(':');
}

export const Conversation =
  mongoose.models.Conversation || mongoose.model<IConversation>('Conversation', conversationSchema);
