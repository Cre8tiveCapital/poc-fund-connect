import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Item { authorName?: string | null; body?: string | null }
interface Props {
  creatorName?: string
  campaignId?: string
  campaignTitle?: string
  count?: number
  comments?: Item[]
}

const CommentDigest = ({ creatorName, campaignId, campaignTitle, count = 0, comments = [] }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`${count} new message${count === 1 ? '' : 's'} of support on ${campaignTitle ?? 'your campaign'}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>Cosign <span style={{ color: '#e2a72b' }}>♛</span></Text>
        <Heading style={h1}>You have new messages of support</Heading>
        <Text style={text}>Hi {creatorName || 'there'},</Text>
        <Text style={text}>
          <strong>{count}</strong> supporter{count === 1 ? ' has' : 's have'} posted on <strong>{campaignTitle ?? 'your campaign'}</strong>.
        </Text>
        {comments.map((c, i) => (
          <Section key={i} style={quote}>
            <Text style={author}>{c.authorName || 'Supporter'}</Text>
            <Text style={bodyText}>{c.body ?? ''}</Text>
          </Section>
        ))}
        <Button href={`https://thecosign.app/campaigns/${campaignId ?? ''}`} style={button}>View the full thread</Button>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: CommentDigest,
  subject: (d: Record<string, any>) =>
    `${d.count ?? 0} new message${d.count === 1 ? '' : 's'} on ${d.campaignTitle ?? 'your campaign'}`,
  displayName: 'New comments digest (creator)',
  previewData: {
    creatorName: 'Jordan',
    campaignId: '00000000-0000-0000-0000-000000000000',
    campaignTitle: 'Community Garden Fund',
    count: 2,
    comments: [
      { authorName: 'Ava', body: 'So proud to back this!' },
      { authorName: 'Marcus', body: 'Sharing with my whole block.' },
    ],
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', color: '#1a1a1a' }
const container = { padding: '24px 28px', maxWidth: '600px' }
const brand = { fontSize: '20px', fontWeight: 800, margin: '0 0 16px' }
const h1 = { fontSize: '22px', margin: '0 0 12px' }
const text = { fontSize: '15px', lineHeight: '1.55', margin: '0 0 12px' }
const quote = { borderLeft: '3px solid #e2a72b', background: '#faf7f2', borderRadius: '4px', padding: '6px 12px', margin: '8px 0' }
const author = { fontSize: '14px', fontWeight: 700, margin: '2px 0' }
const bodyText = { fontSize: '14px', margin: '2px 0', color: '#333333' }
const button = { backgroundColor: '#111111', color: '#ffffff', padding: '12px 20px', borderRadius: '8px', fontWeight: 700, marginTop: '16px' }
