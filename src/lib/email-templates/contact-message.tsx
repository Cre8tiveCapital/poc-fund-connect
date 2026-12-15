import * as React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props { name?: string; email?: string; subject?: string; message?: string }
const ContactMessage = ({ name = 'Visitor', email = '', subject = 'General questions', message = '' }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Cosign contact form: ${subject}`}</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', color: '#1a1a1a' }}>
      <Container style={{ padding: '24px 28px', maxWidth: '600px' }}>
        <Text style={{ fontSize: '20px', fontWeight: 800 }}>Cosign</Text>
        <Heading style={{ fontSize: '22px' }}>Contact form message</Heading>
        <Text><strong>Subject:</strong> {subject}</Text>
        <Text><strong>Name:</strong> {name}</Text>
        <Text><strong>Email:</strong> {email}</Text>
        <Text style={{ whiteSpace: 'pre-wrap', lineHeight: '1.6', borderTop: '1px solid #eaeaea', paddingTop: '16px' }}>{message}</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: ContactMessage,
  subject: (data: Record<string, any>) => `Cosign contact: ${data.subject ?? 'General questions'}`,
  displayName: 'Contact form message',
  previewData: { name: 'Sam', email: 'sam@example.com', subject: 'General questions', message: 'I have a question about Cosign.' },
} satisfies TemplateEntry