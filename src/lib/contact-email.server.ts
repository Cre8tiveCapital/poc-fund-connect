import { contactEmailRequest, type ContactSubmission } from "./contact-email";
import { sendTemplateEmail } from "./email-templates/send-email";

export async function deliverContactMessage(data: ContactSubmission, send = sendTemplateEmail) {
  if (data.hp) return { sent: false, error: "Could not send your message. Please try again." };
  try {
    const result = await send(...contactEmailRequest(data));
    if (!result.sent) return { sent: false, error: "This inbox is currently unavailable. Please try again later." };
    return { sent: true, error: null };
  } catch (error) {
    console.error("[contact] Email send failed", error instanceof Error ? error.message : "Unknown failure");
    return { sent: false, error: "Could not send your message. Please try again later." };
  }
}