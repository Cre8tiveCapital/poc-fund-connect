"""Live database regression test: donation label columns are writable by server code only.

Run: python3 src/lib/label-lock.integration.test.py
Requires SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY.
The temporary user and campaigns are removed even when an assertion fails.
"""
import os
import secrets
import unittest
import uuid

import requests

AI = ['Just Because', 'Showing Up', 'Proud Of You', 'Right Behind You', 'All The Way', 'Big Love', 'Family Business']
REFUSAL = 'donation labels can only be written by the server'


class LabelLockTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.url = os.environ['SUPABASE_URL']
        cls.anon = os.environ['SUPABASE_PUBLISHABLE_KEY']
        key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        cls.admin = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Prefer': 'return=representation'}
        cls.title = 'Label Lock Regression ' + str(uuid.uuid4())
        cls.user_id = None
        cls.addClassCleanup(cls.cleanup)
        email, password = 'label-lock-' + str(uuid.uuid4()) + '@example.com', secrets.token_urlsafe(32)
        cls.user_id = requests.post(cls.url + '/auth/v1/admin/users', headers=cls.admin, timeout=30,
                                    json={'email': email, 'password': password, 'email_confirm': True}).json()['id']
        token = requests.post(cls.url + '/auth/v1/token?grant_type=password', headers={'apikey': cls.anon},
                              timeout=30, json={'email': email, 'password': password}).json()['access_token']
        cls.user = {'apikey': cls.anon, 'Authorization': 'Bearer ' + token, 'Prefer': 'return=representation'}
        cls.profile = cls.rest('GET', 'profiles?user_id=eq.' + cls.user_id + '&select=id', cls.admin).json()[0]['id']
        cls.pending = [{'position': 2, 'text': 'Custom Two', 'status': 'pending', 'moderation_log_id': None,
                        'created_at': '2026-01-01T00:00:00Z'}]
        cls.base = {'title': cls.title, 'description': 'Temporary label lock regression campaign.',
                    'goal_amount': 1000, 'category': 'Community', 'creator_id': cls.profile}
        made = cls.rest('POST', 'campaigns', cls.admin, {**cls.base, 'donation_labels': AI, 'pending_labels': cls.pending})
        assert made.status_code == 201, made.text
        cls.campaign = made.json()[0]['id']

    @classmethod
    def rest(cls, method, path, headers, body=None):
        return requests.request(method, cls.url + '/rest/v1/' + path, headers=headers, json=body, timeout=30)

    @classmethod
    def cleanup(cls):
        cls.rest('DELETE', 'campaigns?title=eq.' + requests.utils.quote(cls.title), cls.admin)
        if cls.user_id:
            requests.delete(cls.url + '/auth/v1/admin/users/' + cls.user_id, headers=cls.admin, timeout=30)

    def labels(self):
        row = self.rest('GET', 'campaigns?id=eq.' + self.campaign + '&select=donation_labels,pending_labels', self.admin).json()[0]
        return row['donation_labels'], row['pending_labels']

    def assert_refused(self, response):
        self.assertEqual(response.status_code, 403, response.text)
        self.assertEqual(response.json()['message'], REFUSAL)

    def test_creator_cannot_update_label_columns(self):
        approved = [{**self.pending[0], 'status': 'approved'}]
        for body in ({'donation_labels': ['x'] * 7}, {'donation_labels': []}, {'pending_labels': approved},
                     {'pending_labels': None}, {'title': self.title, 'pending_labels': approved}):
            self.assert_refused(self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, body))
            self.assertEqual(self.labels(), (AI, self.pending))

    def test_creator_cannot_insert_label_columns(self):
        self.assert_refused(self.rest('POST', 'campaigns', self.user, {**self.base, 'pending_labels': self.pending}))
        self.assert_refused(self.rest('POST', 'campaigns', self.user, {**self.base, 'donation_labels': AI}))

    def test_creator_can_still_insert_and_edit_other_fields(self):
        plain = self.rest('POST', 'campaigns', self.user, self.base)
        self.assertEqual(plain.status_code, 201, plain.text)
        self.assertEqual((plain.json()[0]['donation_labels'], plain.json()[0]['pending_labels']), ([], None))
        edit = self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.user, {'description': 'Edited by the creator.'})
        self.assertEqual(edit.status_code, 200, edit.text)
        self.assertEqual(edit.json()[0]['description'], 'Edited by the creator.')
        self.assertEqual(self.labels(), (AI, self.pending))

    def test_service_role_can_write_label_columns(self):
        done = self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.admin, {'donation_labels': AI[::-1]})
        self.assertEqual(done.status_code, 200, done.text)
        self.assertEqual(done.json()[0]['donation_labels'], AI[::-1])
        self.rest('PATCH', 'campaigns?id=eq.' + self.campaign, self.admin, {'donation_labels': AI})


if __name__ == '__main__':
    unittest.main()
