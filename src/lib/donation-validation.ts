import { z } from "zod";

export const MIN_DONATION_AMOUNT = 1;
export const MAX_DONATION_AMOUNT = 50_000;
export const DONATION_AMOUNT_ERROR = "Donation amount must be between $1 and $50,000.";

export const donationAmountSchema = z.number().finite()
  .min(MIN_DONATION_AMOUNT, DONATION_AMOUNT_ERROR)
  .max(MAX_DONATION_AMOUNT, DONATION_AMOUNT_ERROR);

export const checkoutInput = z.object({
  return_origin: z.string().url().max(255),
  campaign_id: z.string().uuid(),
  amount: donationAmountSchema,
  tip_amount: z.number().min(0).max(1000000),
  donor_name: z.string().min(1).max(100),
  donor_email: z.string().email().max(255),
  message: z.string().max(500).optional(),
  is_anonymous: z.boolean().optional(),
  show_amount: z.boolean().optional(),
  team_member_id: z.string().uuid().optional(),
  ref_code: z.string().min(3).max(32).optional(),
});

export const platformInput = z.object({
  return_origin: z.string().url().max(255),
  amount: donationAmountSchema,
  donor_name: z.string().min(1).max(100),
  donor_email: z.string().email().max(255),
});