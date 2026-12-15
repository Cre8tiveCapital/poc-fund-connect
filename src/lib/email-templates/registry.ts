import type { ComponentType } from 'react'
import { template as badgeReportAlert } from './badge-report-alert'
import { template as commentDigest } from './comment-digest'
import { template as donationReceipt } from './donation-receipt'
import { template as contactMessage } from './contact-message'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'contact-message': contactMessage,
  'badge-report-alert': badgeReportAlert,
  'comment-digest': commentDigest,
  'donation-receipt': donationReceipt,
}
