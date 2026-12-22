"""Live database regression test: the admin check and the comment-pinning helper cannot be misused through the API.

Run: python3 src/lib/function-access.integration.test.py
Requires SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY.
The temporary users, campaign and comments are removed even when an assertion fails.
"""
import os
import secrets
import unittest
import uuid

import requests


class FunctionAccessTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.url = os.environ['SUPABASE_URL']
        cls.anon_key = os.environ['SUPABASE_PUBLISHABLE_KEY']
        key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        cls.service = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Prefer': 'return=representation'}
        cls.visitor = {'apikey': cls.anon_key, 'Authorization': 'Bearer ' + cls.anon_key}
        cls.user_ids = []
        cls.profile = None
        cls.addClassCleanup(cls.cleanup)
        cls.member_id, cls.member = cls.make_user()
        cls.admin_id, cls.admin = cls.make_user()
        r = cls.rest('POST', 'user_roles', cls.service, {'user_id': cls.admin_id, 'role': 'admin'})
        assert r.status_code == 201, r.text
        cls.profile = cls.rest('GET', 'profiles?user_id=eq.' + cls.member_id + '&select=id', cls.service).json()[0]['id']
        made = cls.rest('POST', 'campaigns?select=id', cls.service, {
            'title': 'Function Access Regression ' + str(uuid.uuid4()),
            'description': 'Temporary function access regression campaign.',
            'goal_amount': 1000, 'category': 'Community', 'creator_id': cls.profile,
            'moderation_status': 'approved'})
        assert made.status_code == 201, made.text
        cls.campaign = made.json()[0]['id']
        cls.visible = cls.comment('Visible regression comment')
        cls.hidden = cls.comment('Hidden regression comment', is_hidden=True)

    @classmethod
    def make_user(cls):
        email, password = 'fn-access-' + str(uuid.uuid4()) + '@example.com', secrets.token_urlsafe(32)
        user_id = requests.post(cls.url + '/auth/v1/admin/users', headers=cls.service, timeout=30,
                                json={'email': email, 'password': password, 'email_confirm': True}).json()['id']
        cls.user_ids.append(user_id)
        token = requests.post(cls.url + '/auth/v1/token?grant_type=password', headers={'apikey': cls.anon_key},
                              timeout=30, json={'email': email, 'password': password}).json()['access_token']
        return user_id, {'apikey': cls.anon_key, 'Authorization': 'Bearer ' + token}

    @classmethod
    def comment(cls, body, **extra):
        r = cls.rest('POST', 'campaign_comments?select=id', cls.service,
                     {'campaign_id': cls.campaign, 'author_name': 'Regression', 'body': body, **extra})
        assert r.status_code == 201, r.text
        return r.json()[0]['id']

    @classmethod
    def rest(cls, method, path, headers, body=None):
        return requests.request(method, cls.url + '/rest/v1/' + path, headers=headers, json=body, timeout=30)

    @classmethod
    def cleanup(cls):
        if cls.profile:
            cls.rest('DELETE', 'campaigns?creator_id=eq.' + cls.profile, cls.service)
        for user_id in cls.user_ids:
            requests.delete(cls.url + '/auth/v1/admin/users/' + user_id, headers=cls.service, timeout=30)

    def has_role(self, headers, user_id):
        return self.rest('POST', 'rpc/has_role', headers, {'_user_id': user_id, '_role': 'admin'})

    def comment_ids(self, headers):
        r = self.rest('GET', 'campaign_comments?campaign_id=eq.' + self.campaign + '&select=id', headers)
        self.assertEqual(r.status_code, 200, r.text)
        return {row['id'] for row in r.json()}

    def test_01_signed_out_visitor_cannot_call_the_admin_check(self):
        r = self.has_role(self.visitor, self.admin_id)
        self.assertIn(r.status_code, (401, 403), r.text)
        self.assertEqual(r.json()['code'], '42501')

    def test_02_signed_in_user_cannot_learn_who_else_is_an_admin(self):
        r = self.has_role(self.member, self.admin_id)
        self.assertEqual((r.status_code, r.json()), (200, False), r.text)

    def test_03_admin_check_still_answers_about_the_callers_own_account(self):
        self.assertEqual(self.has_role(self.admin, self.admin_id).json(), True)
        self.assertEqual(self.has_role(self.member, self.member_id).json(), False)

    def test_04_server_can_still_check_any_account(self):
        self.assertEqual(self.has_role(self.service, self.admin_id).json(), True)
        self.assertEqual(self.has_role(self.service, self.member_id).json(), False)

    def test_05_visitors_and_members_see_only_visible_comments(self):
        self.assertEqual(self.comment_ids(self.visitor), {self.visible})
        self.assertEqual(self.comment_ids(self.member), {self.visible})

    def test_06_admins_also_see_hidden_comments(self):
        self.assertEqual(self.comment_ids(self.admin), {self.visible, self.hidden})

    def test_07_pinning_helper_cannot_be_called_directly(self):
        for headers in (self.visitor, self.member):
            r = self.rest('POST', 'rpc/unpin_previous_comment', headers, {})
            self.assertIn(r.status_code, (401, 403, 404), r.text)

    def test_08_pinning_a_comment_still_unpins_the_previous_one(self):
        first = self.comment('First pinned', is_pinned=True)
        second = self.comment('Second pinned', is_pinned=True)
        rows = self.rest('GET', 'campaign_comments?id=in.(' + first + ',' + second + ')&select=id,is_pinned', self.service).json()
        self.assertEqual({row['id']: row['is_pinned'] for row in rows}, {first: False, second: True})


if __name__ == '__main__':
    unittest.main(verbosity=2)
