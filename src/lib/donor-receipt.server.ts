import { sendTemplateEmail } from './email-templates/send-email'

/** One confirmed payment sends one receipt to that payment's donor. */
export function donorReceiptRequest(data: {
  donationId: string
  email: string
  donorName?: string
  campaignTitle?: string
  campaignId: string
  donationAmount: number
  tipAmount: number
}) {
  return ['donation-receipt', data.email, {
    idempotencyKey: `donation-receipt-${data.donationId}`,
    templateData: {
      donorName: data.donorName,
      campaignTitle: data.campaignTitle,
      campaignId: data.campaignId,
      donationAmount: data.donationAmount,
      tipAmount: data.tipAmount,
    },
  }] as const
}

export function sendDonorReceipt(data: Parameters<typeof donorReceiptRequest>[0]) {
  const [template, recipient, options] = donorReceiptRequest(data)
  return sendTemplateEmail(template, recipient, options)
}