"""Live database regression test: admin-only profile and campaign fields are writable by server code only.

Run: python3 src/lib/admin-field-lock.integration.test.py
Requires SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY.
The temporary user and campaigns are removed even when an assertion fails.
"""
import os
import secrets
import unittest
import uuid

import requests

PROFILE_REFUSAL = 'this profile field can only be changed by an admin or the server'
CAMPAIGN_REFUSAL = 'this campaign field can only be changed by an admin or the server'
BADGE_REFUSAL = 'a badge removed by the safety team cannot be restored by the creator'
PROFILE_FLAGS = 'is_nominator,founding_cosigner,founding_cosigner_rate,is_poc_verified,stripe_account_id'
CAMPAIGN_FIELDS = 'id,title,moderation_status,amount_raised,donor_count,badge_report_count,milestone_reached,is_poc_verified,community_campaign'


class AdminFieldLockTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.url = os.environ['SUPABASE_URL']
        cls.anon = os.environ['SUPABASE_PUBLISHABLE_KEY']
        key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        cls.admin = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Prefer': 'return=representation'}
        cls.title = 'Admin Field Lock Regression ' + str(uuid.uuid4())
        cls.user_id = None
        cls.addClassCleanup(cls.cleanup)
        email, password = 'field-lock-' + str(uuid.uuid4()) + '@example.com', secrets.token_urlsafe(32)
        cls.user_id = requests.post(cls.url + '/auth/v1/admin/users', headers=cls.admin, timeout=30,
                                    json={'email': email, 'password': password, 'email_confirm': True}).json()['id']
        token = requests.post(cls.url + '/auth/v1/token?grant_type=password', headers={'apikey': cls.anon},
                              timeout=30, json={'email': email, 'password': password}).json()['access_token']
        cls.user = {'apikey': cls.anon, 'Authorization': 'Bearer ' + token, 'Prefer': 'return=minimal'}
        cls.user_rep = {**cls.user, 'Prefer': 'return=representation'}
        cls.profile = cls.rest('GET', 'profiles?user_id=eq.' + cls.user_id + '&select=id', cls.admin).json()[0]['id']
        cls.base = {'description': 'Temporary admin field lock regression campaign.',
                    'goal_amount': 1000, 'category': 'Community', 'creator_id': cls.profile}
        made = cls.rest('POST', 'campaigns?select=id', cls.admin,
                        {**cls.base, 'title': cls.title, 'moderation_status': 'approved'})
        assert made.status_code == 201, made.text
        cls.campaign = made.json()[0]['id']

    @classmethod
    def rest(cls, method, path, headers, body=None):
        return requests.request(method, cls.url + '/rest/v1/' + path, headers=headers, json=body, timeout=30)

    @classmethod
    def cleanup(cls):
        cls.rest('DELETE', 'campaigns?creator_id=eq.' + getattr(cls, 'profile', str(uuid.uuid4())), cls.admin)
        if cls.user_id:
            requests.delete(cls.url + '/auth/v1/admin/users/' + cls.user_id, headers=cls.admin, timeout=30)

    def profile_row(self):
        return self.rest('GET', 'profiles?user_id=eq.' + self.user_id + '&select=name,bio,' + PROFILE_FLAGS, self.admin).json()[0]

    def campaign_row(self):
        return self.rest('GET', 'campaigns?id=eq.' + self.campaign + '&select=' + CAMPAIGN_FIELDS, self.admin).json()[0]

    def assert_refused(self, response, message):
        self.assertEqual(response.status_code, 403, response.text)
        self.assertEqual(response.json()['message'], message)

    def test_01_owner_cannot_change_admin_only_profile_fields(self):
        before = self.profile_row()
        for change in ({'is_nominator': True}, {'founding_cosigner': True}, {'founding_cosigner_rate': 0.99},
                       {'is_poc_verified': True}, {'stripe_account_id': 'acct_fake'}):
            with self.subTest(change=change):
                self.assert_refused(self.rest('PATCH', 'profiles?user_id=eq.' + self.user_id, self.user, change), PROFILE_REFUSAL)
        self.assertEqual(self.profile_row(), before)

    def test_02_owner_can_still_edit_name_and_bio(self):
        r = self.rest('PATCH', 'profiles?user_id=eq.' + self.user_id, self.user, {'name': 'Lock Tester', 'bio': 'Still editable'})
        self.assertEqual(r.status_code, 204, r.text)
        row = self.profile_row()
        self.assertEqual((row['name'], row['bio']), ('Lock Tester', 'Still editable'))

    def test_03_server_can_set_profile_flags(self):
        r = self.rest('PATCH', 'profiles?user_id=eq.' + self.user_id, self.admin, {'is_nominator': True})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(self.profile_row()['is_nominator'])
        self.rest('PATCH', 'profiles?user_id=eq.' + self.user_id, self.admin, {'is_nominator': False})

    def test_04_direct_campaign_insert_starts_pending_with_zero_totals(self):
        r = self.rest('POST', 'campaigns?select=' + CAMPAIGN_FIELDS, self.user_rep,
                      {**self.base, 'title': self.title + ' direct', 'moderation_status': 'approved',
                       'amount_raised': 99999, 'donor_count': 500, 'milestone_reached': 100})
        self.assertEqual(r.status_code, 201, r.text)
        row = r.json()[0]
        self.assertEqual(row['moderation_status'], 'pending')
        self.assertEqual((float(row['amount_raised']), row['donor_count'], row['milestone_reached']), (0.0, 0, 0))

    def test_05_creator_cannot_change_review_status_or_totals(self):
        before = self.campaign_row()
        for change in ({'moderation_status': 'pending'}, {'amount_raised': 99999}, {'donor_count': 500},
                       {'badge_report_count': 7}, {'milestone_reached': 100}):
            with self.subTest(change=change):
                self.assert_refused(self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, change), CAMPAIGN_REFUSAL)
        self.assertEqual(self.campaign_row(), before)

    def test_06_creator_can_still_edit_content_and_choose_a_badge(self):
        r = self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, {'title': self.title + ' edited', 'is_poc_verified': True})
        self.assertEqual(r.status_code, 204, r.text)
        row = self.campaign_row()
        self.assertTrue(row['title'].endswith(' edited'))
        self.assertTrue(row['is_poc_verified'])

    def test_07_creator_cannot_restore_a_badge_removed_by_admin(self):
        r = self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.admin,
                      {'is_poc_verified': False, 'community_campaign': False, 'moderation_status': 'badge_removed'})
        self.assertEqual(r.status_code, 200, r.text)
        for change in ({'is_poc_verified': True}, {'community_campaign': True}):
            with self.subTest(change=change):
                self.assert_refused(self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, change), BADGE_REFUSAL)
        row = self.campaign_row()
        self.assertEqual((row['is_poc_verified'], row['community_campaign'], row['moderation_status']), (False, False, 'badge_removed'))

    def test_08_admin_can_suspend_and_creator_cannot_undo_it(self):
        status = lambda: self.rest('GET', 'campaigns?id=eq.' + self.campaign + '&select=status', self.admin).json()[0]['status']
        self.assert_refused(self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, {'status': 'suspended'}), CAMPAIGN_REFUSAL)
        for value in ('suspended', 'removed'):
            with self.subTest(value=value):
                r = self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.admin, {'status': value})
                self.assertEqual(r.status_code, 200, r.text)
                self.assert_refused(self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, {'status': 'active'}), CAMPAIGN_REFUSAL)
                self.assertEqual(status(), value)
        public = self.rest('GET', 'campaigns?id=eq.' + self.campaign + '&select=id', {'apikey': self.anon})
        self.assertEqual(public.json(), [])
        r = self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.admin, {'status': 'active'})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(status(), 'active')


if __name__ == '__main__':
    unittest.main(verbosity=2)
