import { z } from 'zod';
import mongoose from 'mongoose';

export function isValidObjectId(value: unknown): value is string {
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
}

const objectIdSchema = z.string().refine((val) => isValidObjectId(val), {
  message: 'Invalid identifier',
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name is too long'),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
  title: z.string().trim().max(60, 'Role title is too long').optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required').max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60).optional(),
  title: z.string().trim().max(60).optional(),
  bio: z.string().trim().max(240, 'Bio must be 240 characters or fewer').optional(),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Avatar color must be a valid hex color')
    .optional(),
});

export const createDirectSchema = z.object({
  userId: objectIdSchema,
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(80),
  description: z.string().trim().max(240).optional().default(''),
  memberIds: z.array(objectIdSchema).max(100).optional().default([]),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name must be at least 2 characters').max(80).optional(),
  description: z.string().trim().max(240).optional(),
});

export const addMembersSchema = z.object({
  memberIds: z.array(objectIdSchema).min(1, 'Select at least one team member').max(50),
});

export const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message must be 4,000 characters or fewer'),
  clientTempId: z.string().trim().max(100).optional(),
});

export const editMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message must be 4,000 characters or fewer'),
});

export const socketMessageSendSchema = z.object({
  conversationId: objectIdSchema,
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message must be 4,000 characters or fewer'),
  clientTempId: z.string().trim().max(100).optional(),
});

export const socketMessageEditSchema = z.object({
  conversationId: objectIdSchema,
  messageId: objectIdSchema,
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message must be 4,000 characters or fewer'),
});

export const socketMessageDeleteSchema = z.object({
  conversationId: objectIdSchema,
  messageId: objectIdSchema,
});

export const socketConversationIdSchema = z.object({
  conversationId: objectIdSchema,
});
