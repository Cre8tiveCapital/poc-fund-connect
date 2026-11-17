import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  donorName?: string
  campaignTitle?: string
  campaignId?: string
  donationAmount?: number
  tipAmount?: number
  test?: boolean
}

const money = (amount: number) => `$${amount.toFixed(2)}`
const DonationReceipt = ({ donorName, campaignTitle = 'Cosign', campaignId, donationAmount = 0, tipAmount = 0, test = false }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{test ? 'Test receipt — no payment was made.' : `Your donation to ${campaignTitle} is confirmed.`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Cosign <span style={{ color: '#39c6b0' }}>♛</span></Text>
        <Heading>{test ? 'Test donation receipt' : 'Thank you for your cosign'}</Heading>
        <Text>Hi {donorName || 'friend'},</Text>
        <Text>{test ? 'This is an email delivery test. No donation or payment was created.' : `Your donation to ${campaignTitle} has been processed successfully.`}</Text>
        <Text>Donation: <strong>{money(donationAmount)}</strong></Text>
        <Text>Platform tip: <strong>{money(tipAmount)}</strong></Text>
        <Text>Total charged: <strong>{money(donationAmount + tipAmount)}</strong></Text>
        {campaignId && <Button href={`https://thecosign.app/campaigns/${campaignId}`} style={button}>View campaign</Button>}
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: DonationReceipt,
  subject: (data: Record<string, any>) => data.test ? 'TEST — Cosign donation receipt (no payment made)' : `Thank you for your donation to ${data.campaignTitle || 'Cosign'}`,
  displayName: 'Donation receipt',
  previewData: { donorName: 'Jordan', campaignTitle: 'Community Garden Fund', donationAmount: 50, tipAmount: 2.5 },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', color: '#111111', fontFamily: 'Arial, sans-serif' }
const container = { maxWidth: '600px', padding: '28px 25px' }
const brand = { fontSize: '22px', fontWeight: 800 }
const button = { backgroundColor: '#39c6b0', color: '#111111', padding: '12px 20px', borderRadius: '8px' }