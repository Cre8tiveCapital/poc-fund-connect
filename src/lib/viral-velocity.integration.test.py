"""Live isolated database regression test. Requires server credentials in the environment.

Run: python3 src/lib/viral-velocity.integration.test.py
Temporary users and campaign are removed even when an assertion fails.
"""
import asyncio
import json
import os
import secrets
import time
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from playwright.async_api import async_playwright


class VelocityReviewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.url = os.environ['SUPABASE_URL']
        key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        cls.headers = {'apikey': key, 'Authorization': 'Bearer ' + key}
        cls.users = []
        cls.campaign = str(uuid.uuid4())
        cls.comment = str(uuid.uuid4())
        cls.old_comment = str(uuid.uuid4())
        cls.password = secrets.token_urlsafe(32)
        cls.email = 'velocity-admin-' + str(uuid.uuid4()) + '@example.com'
        cls.addClassCleanup(cls.cleanup)
        asyncio.run(cls.create_users())
        profile = cls.call('GET', '/rest/v1/profiles?user_id=eq.' + cls.users[0] + '&select=id')[0]
        cls.call('POST', '/rest/v1/user_roles', {'user_id': cls.users[0], 'role': 'admin'})
        cls.call('POST', '/rest/v1/campaigns', {
            'id': cls.campaign, 'title': 'Isolated Velocity Regression Test',
            'description': 'Temporary isolated rapid cosign regression campaign.',
            'goal_amount': 1000, 'category': 'Community', 'creator_id': profile['id'],
            'status': 'active', 'moderation_status': 'approved',
        })
        for comment in [cls.comment, cls.old_comment]:
            cls.call('POST', '/rest/v1/campaign_comments', {
                'id': comment, 'campaign_id': cls.campaign, 'author_id': cls.users[0],
                'author_name': 'Velocity Regression Test', 'kind': 'supporter_message',
                'body': 'Isolated velocity regression ' + comment,
            })

    @classmethod
    def call(cls, method, path, data=None):
        response = requests.request(method, cls.url + path, headers=cls.headers, json=data, timeout=60)
        if response.status_code >= 300:
            raise RuntimeError('Test request failed with status ' + str(response.status_code))
        return response.json() if response.text else None

    @classmethod
    async def create_users(cls):
        semaphore = asyncio.Semaphore(12)
        async def create(i):
            async with semaphore:
                user = await asyncio.to_thread(cls.call, 'POST', '/auth/v1/admin/users', {
                    'email': cls.email if i == 0 else 'velocity-' + str(uuid.uuid4()) + '@example.com',
                    'password': cls.password if i == 0 else secrets.token_urlsafe(32),
                    'email_confirm': True, 'user_metadata': {'display_name': 'Velocity Regression Test'},
                })
                return user['id']
        cls.users = await asyncio.gather(*(create(i) for i in range(501)))

    @classmethod
    def cleanup(cls):
        for comment in [cls.comment, cls.old_comment]:
            cls.call('DELETE', '/rest/v1/comment_cosigns?comment_id=eq.' + comment)
            cls.call('DELETE', '/rest/v1/audit_log?subject_id=eq.' + comment)
            cls.call('DELETE', '/rest/v1/campaign_comments?id=eq.' + comment)
        cls.call('DELETE', '/rest/v1/pending_comment_digests?campaign_id=eq.' + cls.campaign)
        cls.call('DELETE', '/rest/v1/campaigns?id=eq.' + cls.campaign)
        async def remove_users():
            semaphore = asyncio.Semaphore(12)
            async def remove(user):
                async with semaphore:
                    await asyncio.to_thread(cls.call, 'DELETE', '/auth/v1/admin/users/' + user)
            await asyncio.gather(*(remove(user) for user in cls.users))
        asyncio.run(remove_users())

    def row(self, comment):
        return self.call('GET', '/rest/v1/campaign_comments?id=eq.' + comment +
                         '&select=cosign_count,viral_review_status,verified_viral_at,is_pinned')[0]

    def test_01_less_than_500_does_not_enter_review(self):
        self.call('POST', '/rest/v1/comment_cosigns', [
            {'comment_id': self.comment, 'user_id': user} for user in self.users[:499]
        ])
        row = self.row(self.comment)
        self.assertEqual(row['cosign_count'], 499)
        self.assertEqual(row['viral_review_status'], 'none')

    def test_02_500_outside_five_minutes_does_not_enter_review(self):
        old = (datetime.now(timezone.utc) - timedelta(minutes=5, seconds=1)).isoformat()
        self.call('POST', '/rest/v1/comment_cosigns', [
            {'comment_id': self.old_comment, 'user_id': user, 'created_at': old}
            for user in self.users[:500]
        ])
        row = self.row(self.old_comment)
        self.assertEqual(row['cosign_count'], 500)
        self.assertEqual(row['viral_review_status'], 'none')

    def test_03_500_recent_cosigns_enter_review_without_featuring(self):
        start = time.monotonic()
        self.call('POST', '/rest/v1/comment_cosigns', {
            'comment_id': self.comment, 'user_id': self.users[499],
        })
        row = self.row(self.comment)
        self.assertEqual(row['cosign_count'], 500)
        self.assertEqual(row['viral_review_status'], 'pending_review')
        self.assertIsNone(row['verified_viral_at'])
        self.assertFalse(row['is_pinned'])
        recent = self.call('GET', '/rest/v1/comment_cosigns?comment_id=eq.' + self.comment +
                           '&select=created_at&order=created_at.asc')
        timestamps = [datetime.fromisoformat(r['created_at']) for r in recent]
        self.assertLess((max(timestamps) - min(timestamps)).total_seconds(), 300)
        asyncio.run(self.verify_admin_queue())
        print('500 recent cosigns: review queue verified; not featured. Check took',
              round(time.monotonic() - start, 2), 'seconds.')

    def test_04_more_cosigns_do_not_duplicate_review_or_feature(self):
        self.call('POST', '/rest/v1/comment_cosigns', {
            'comment_id': self.comment, 'user_id': self.users[500],
        })
        row = self.row(self.comment)
        self.assertEqual(row['cosign_count'], 501)
        self.assertEqual(row['viral_review_status'], 'pending_review')
        self.assertIsNone(row['verified_viral_at'])
        self.assertFalse(row['is_pinned'])
        audits = self.call('GET', '/rest/v1/audit_log?subject_id=eq.' + self.comment +
                           '&event_type=eq.viral_comment_velocity_review&select=id')
        self.assertEqual(len(audits), 1)

    async def verify_admin_queue(self):
        session = await asyncio.to_thread(self.call, 'POST', '/auth/v1/token?grant_type=password',
                                         {'email': self.email, 'password': self.password})
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=True)
            try:
                context = await browser.new_context(viewport={'width': 1280, 'height': 1800})
                page = await context.new_page()
                await page.goto('http://localhost:8080')
                keys = await page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'))")
                # The generated browser client uses this standard origin-scoped storage key.
                project_ref = self.url.split('//')[1].split('.')[0]
                storage_key = keys[0] if keys else 'sb-' + project_ref + '-auth-token'
                await page.evaluate('([k,v]) => localStorage.setItem(k,v)', [storage_key, json.dumps(session)])
                await page.goto('http://localhost:8080/admin')
                body = 'Isolated velocity regression ' + self.comment
                for width in [1280, 390]:
                    await page.set_viewport_size({'width': width, 'height': 1800 if width == 1280 else 844})
                    for theme in ['light', 'dark']:
                        await page.goto('http://localhost:8080/admin')
                        await page.get_by_role('tab', name='Viral', exact=True).click(timeout=30000)
                        await page.evaluate("theme => document.documentElement.classList.toggle('dark', theme === 'dark')", theme)
                        panel = page.get_by_role('tabpanel')
                        await panel.get_by_text(body, exact=True).wait_for()
                        self.assertEqual(await panel.get_by_text(body, exact=True).count(), 1)
                        self.assertEqual(await panel.get_by_text('Isolated velocity regression ' + self.old_comment, exact=True).count(), 0)
                        screenshot = Path(f'/tmp/browser/velocity-review-fixed/queue-{width}-{theme}.png')
                        screenshot.parent.mkdir(parents=True, exist_ok=True)
                        await panel.screenshot(path=str(screenshot))
                # Go one step past review: rejection removes this isolated comment from the queue
                # without featuring it. Restore pending state for the next duplicate-review test.
                item = panel.get_by_text(body, exact=True).locator('..')
                await item.get_by_role('button', name='Reject', exact=True).click()
                await panel.get_by_text(body, exact=True).wait_for(state='detached')
                row = await asyncio.to_thread(self.row, self.comment)
                self.assertEqual(row['viral_review_status'], 'rejected')
                self.assertIsNone(row['verified_viral_at'])
                self.assertFalse(row['is_pinned'])
                await panel.screenshot(path='/tmp/browser/velocity-review-fixed/after-reject.png')
                await asyncio.to_thread(self.call, 'PATCH', '/rest/v1/campaign_comments?id=eq.' + self.comment,
                                        {'viral_review_status': 'pending_review'})
            finally:
                await browser.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)