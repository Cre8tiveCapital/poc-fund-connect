export function contactEmailLink(subject: string, name: string, email: string, message: string) {
  const recipient = subject === "Trust & Safety" ? "safety@thecosign.app" : "hello@thecosign.app";
  const body = `From: ${name} <${email}>\n\n${message}`;
  return `mailto:${recipient}?subject=${encodeURIComponent(subject + " — Contact from " + name)}&body=${encodeURIComponent(body)}`;
}