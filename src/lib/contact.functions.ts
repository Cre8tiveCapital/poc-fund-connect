import { createServerFn } from "@tanstack/react-start";
import { contactSubmissionSchema } from "./contact-email";

export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => contactSubmissionSchema.parse(data))
  .handler(async ({ data }) => {
    const { deliverContactMessage } = await import("./contact-email.server");
    return deliverContactMessage(data);
  });