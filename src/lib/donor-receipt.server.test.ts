import { test } from 'node:test'
import assert from 'node:assert/strict'
import { donorReceiptRequest } from './donor-receipt.server'

test('uses managed receipt template and the individual donor, not the admin inbox', () => {
    const request = donorReceiptRequest({ donationId: 'payment-123', email: 'donor@example.com', campaignId: 'campaign-123', donationAmount: 50, tipAmount: 2.5 })
    assert.deepEqual(request, ['donation-receipt', 'donor@example.com', {
      idempotencyKey: 'donation-receipt-payment-123',
      templateData: { donorName: undefined, campaignTitle: undefined, campaignId: 'campaign-123', donationAmount: 50, tipAmount: 2.5 },
    }])
})