import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface ReportRow { reason: string; note?: string | null }
interface Props {
  campaignId?: string
  campaignTitle?: string
  creatorId?: string
  openReports?: number
  reports?: ReportRow[]
}

const BadgeReportAlert = ({ campaignId, campaignTitle, creatorId, openReports, reports = [] }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`${campaignTitle ?? 'A campaign'} has ${openReports ?? 3} open badge reports`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Cosign <span style={{ color: '#e2a72b' }}>♛</span></Text>
        <Heading style={h1}>Badge report threshold reached</Heading>
        <Text style={text}>A campaign badge has received three or more open reports and needs review.</Text>
        <Section style={card}>
          <Text style={meta}><strong>Title:</strong> {campaignTitle ?? 'Unknown'}</Text>
          <Text style={meta}><strong>Campaign ID:</strong> {campaignId ?? 'Unknown'}</Text>
          <Text style={meta}><strong>Creator ID:</strong> {creatorId ?? 'Unknown'}</Text>
          <Text style={meta}><strong>Open reports:</strong> {openReports ?? 0}</Text>
        </Section>
        <Text style={{ ...text, fontWeight: 700 }}>Reasons and notes</Text>
        {reports.map((r, i) => (
          <Text key={i} style={item}>• <strong>{r.reason}</strong>{r.note ? ` — ${String(r.note).slice(0, 500)}` : ''}</Text>
        ))}
        <Button href="https://thecosign.app/admin" style={button}>Open the admin panel</Button>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: BadgeReportAlert,
  subject: (d: Record<string, any>) =>
    `Badge Report Alert: Campaign ${d.campaignTitle ?? ''} has received 3 or more reports`,
  displayName: 'Badge report safety alert',
  to: 'samantha2@cre8tivecapital.com', // temporary until safety@thecosign.app inbox exists
  previewData: {
    campaignId: '00000000-0000-0000-0000-000000000000',
    campaignTitle: 'Community Garden Fund',
    creatorId: '11111111-1111-1111-1111-111111111111',
    openReports: 3,
    reports: [
      { reason: 'Misrepresentation', note: 'Badge does not match the organizer.' },
      { reason: 'Spam' },
      { reason: 'Other', note: 'Looks duplicated.' },
    ],
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', color: '#1a1a1a' }
const container = { padding: '24px 28px', maxWidth: '600px' }
const brand = { fontSize: '20px', fontWeight: 800, margin: '0 0 16px' }
const h1 = { fontSize: '22px', margin: '0 0 12px' }
const text = { fontSize: '15px', lineHeight: '1.55', margin: '0 0 12px' }
const card = { border: '1px solid #eaeaea', borderRadius: '10px', padding: '12px 16px', margin: '0 0 16px' }
const meta = { fontSize: '14px', margin: '4px 0' }
const item = { fontSize: '14px', margin: '4px 0' }
const button = { backgroundColor: '#111111', color: '#ffffff', padding: '12px 20px', borderRadius: '8px', fontWeight: 700, marginTop: '16px' }
