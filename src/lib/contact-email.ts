import { z } from "zod";

export const CONTACT_RECIPIENTS = {
  "General questions": "hello@thecosign.app",
  "Trust & Safety": "safety@thecosign.app",
  "Creator Support": "creators@thecosign.app",
  Media: "press@thecosign.app",
} as const;

export const contactSubmissionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  subject: z.enum(["General questions", "Trust & Safety", "Creator Support", "Media"]),
  message: z.string().trim().min(1).max(10000),
  hp: z.string().max(200).default(""),
  submissionId: z.string().uuid(),
});

export type ContactSubmission = z.infer<typeof contactSubmissionSchema>;

export function contactEmailRequest(data: ContactSubmission) {
  return ["contact-message", CONTACT_RECIPIENTS[data.subject], {
    templateData: { name: data.name, email: data.email, subject: data.subject, message: data.message },
    replyTo: data.email,
    idempotencyKey: `contact-message-${data.submissionId}`,
  }] as const;
}