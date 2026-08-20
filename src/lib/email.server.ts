// Resend email helper with a branded template wrapper.
// No-ops if RESEND_API_KEY isn't set so dev builds don't break.

const FROM_DEFAULT = "Cosign <hello@thecosign.app>";

function wrapHtml(inner: string, opts?: { transactional?: boolean }): string {
  const transactional = opts?.transactional ?? true;
  return `<!doctype html><html><body style="margin:0;background:#f7f7f5;font-family:Inter,-apple-system,Segoe UI,sans-serif;color:#1a1a1a;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f5;padding:24px 0;">
      <tr><td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #eaeaea;">
          <tr><td style="padding:24px 32px;border-bottom:1px solid #eaeaea;">
            <div style="font-size:20px;font-weight:800;letter-spacing:-.02em;color:#111;">Cosign <span style="color:#e2a72b;">♛</span></div>
          </td></tr>
          <tr><td style="padding:28px 32px;font-size:15px;line-height:1.55;color:#1a1a1a;">${inner}</td></tr>
          <tr><td style="padding:20px 32px;border-top:1px solid #eaeaea;font-size:12px;color:#777;">
            <a href="https://thecosign.app" style="color:#777;text-decoration:none;">thecosign.app</a>
            &middot; ${transactional
              ? "You're receiving this as a transactional message about your Cosign account and it cannot be unsubscribed from."
              : `<a href="https://thecosign.app/unsubscribe" style="color:#777;">Unsubscribe</a>`}
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body></html>`;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  from?: string;
  transactional?: boolean;
  reply_to?: string;
}): Promise<{ sent: boolean; reason?: string; id?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("[email] RESEND_API_KEY missing, skipping send to", opts.to);
    return { sent: false, reason: "missing_api_key" };
  }
  const body: Record<string, unknown> = {
    from: opts.from ?? FROM_DEFAULT,
    to: [opts.to],
    subject: opts.subject,
    html: wrapHtml(opts.html, { transactional: opts.transactional ?? true }),
  };
  if (opts.reply_to) body.reply_to = opts.reply_to;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    console.warn("[email] resend failed", res.status, text);
    return { sent: false, reason: `http_${res.status}` };
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string };
  return { sent: true, id: json.id };
}
