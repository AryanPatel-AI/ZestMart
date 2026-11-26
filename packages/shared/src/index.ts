import { z } from 'zod';

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number')
  .transform((val) => (val.startsWith('+91') ? val : `+91${val}`));

export const sendOtpSchema = z.object({
  phone: phoneSchema,
});

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  name: z.string().trim().min(2).max(80).optional(),
});

export const addressSchema = z.object({
  label: z.enum(['Home', 'Work', 'Other']).default('Home'),
  recipientName: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  houseNo: z.string().trim().min(1).max(120),
  building: z.string().trim().max(120).optional().default(''),
  street: z.string().trim().min(2).max(200),
  landmark: z.string().trim().max(200).optional().default(''),
  locality: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isDefault: z.boolean().optional().default(false),
});

export const cartItemSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.number().int().min(1).max(50),
});

export const createOrderSchema = z.object({
  addressId: z.string().uuid(),
  paymentMethod: z.enum(['UPI_GATEWAY', 'COD']),
  couponCode: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().min(8).max(128),
});

export const shopOwnerRegisterSchema = z.object({
  phone: phoneSchema,
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  ownerName: z.string().trim().min(2).max(80),
  shopName: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  upiId: z.string().trim().min(5).max(100).default('7037458889@amazonpay'),
});

export * from './order';
