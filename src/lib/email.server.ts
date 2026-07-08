// Thin Resend wrapper — no-ops if RESEND_API_KEY isn't set so builds don't break.
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  from?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("[email] RESEND_API_KEY missing, skipping send to", opts.to);
    return { sent: false, reason: "missing_api_key" };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: opts.from ?? "Cosign <noreply@cosign.me>",
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    console.warn("[email] resend failed", res.status, text);
    return { sent: false, reason: `http_${res.status}` };
  }
  return { sent: true };
}
