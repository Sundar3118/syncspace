import mongoose, { Schema } from 'mongoose';

export interface IUser {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  title: string;
  bio: string;
  avatarColor: string;
  isOnline: boolean;
  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AVATAR_PALETTE = [
  '#1D4ED8',
  '#0F766E',
  '#334155',
  '#4338CA',
  '#B45309',
  '#0369A1',
  '#475569',
  '#15803D',
] as const;

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 120,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    title: {
      type: String,
      default: 'Team Member',
      trim: true,
      maxlength: 60,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: 240,
    },
    avatarColor: {
      type: String,
      default: '#1D4ED8',
      trim: true,
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    lastSeen: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

userSchema.index({ name: 'text', email: 'text' });

export const User = mongoose.models.User || mongoose.model<IUser>('User', userSchema);
