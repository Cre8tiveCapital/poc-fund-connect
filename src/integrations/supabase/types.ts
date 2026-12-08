export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          subject_id: string | null
          subject_type: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          subject_id?: string | null
          subject_type?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          subject_id?: string | null
          subject_type?: string | null
        }
        Relationships: []
      }
      badge_reports: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          note: string | null
          reason: string
          reporter_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          note?: string | null
          reason: string
          reporter_id: string
          status?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          note?: string | null
          reason?: string
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "badge_reports_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_comments: {
        Row: {
          author_id: string | null
          author_name: string
          body: string
          campaign_id: string
          cosign_count: number
          created_at: string
          donation_id: string | null
          id: string
          is_hidden: boolean
          is_pinned: boolean
          is_visible: boolean
          kind: string
          parent_comment_id: string | null
          updated_at: string
          verified_viral_at: string | null
          viral_review_status: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name: string
          body: string
          campaign_id: string
          cosign_count?: number
          created_at?: string
          donation_id?: string | null
          id?: string
          is_hidden?: boolean
          is_pinned?: boolean
          is_visible?: boolean
          kind?: string
          parent_comment_id?: string | null
          updated_at?: string
          verified_viral_at?: string | null
          viral_review_status?: string
        }
        Update: {
          author_id?: string | null
          author_name?: string
          body?: string
          campaign_id?: string
          cosign_count?: number
          created_at?: string
          donation_id?: string | null
          id?: string
          is_hidden?: boolean
          is_pinned?: boolean
          is_visible?: boolean
          kind?: string
          parent_comment_id?: string | null
          updated_at?: string
          verified_viral_at?: string | null
          viral_review_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_comments_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_comments_donation_id_fkey"
            columns: ["donation_id"]
            isOneToOne: false
            referencedRelation: "donations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "campaign_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_referrals: {
        Row: {
          amount_raised: number
          campaign_id: string
          click_count: number
          code: string
          created_at: string
          donation_count: number
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_raised?: number
          campaign_id: string
          click_count?: number
          code: string
          created_at?: string
          donation_count?: number
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_raised?: number
          campaign_id?: string
          click_count?: number
          code?: string
          created_at?: string
          donation_count?: number
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_referrals_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_updates: {
        Row: {
          author_user_id: string
          body: string
          campaign_id: string
          cosign_count: number
          created_at: string
          id: string
          image_url: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_user_id: string
          body: string
          campaign_id: string
          cosign_count?: number
          created_at?: string
          id?: string
          image_url?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          author_user_id?: string
          body?: string
          campaign_id?: string
          cosign_count?: number
          created_at?: string
          id?: string
          image_url?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_updates_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          allow_team: boolean
          amount_raised: number
          badge_report_count: number
          category: string
          community_campaign: boolean
          created_at: string
          creator_id: string
          description: string
          donation_labels: NonNullable<Json>
          donor_count: number
          gallery: NonNullable<Json>
          goal_amount: number
          id: string
          is_poc_verified: boolean
          links: NonNullable<Json>
          milestone_reached: number
          moderation_status: string
          pending_labels: Json | null
          photo: string | null
          status: string
          tagline: string | null
          team_invite_code: string | null
          title: string
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          allow_team?: boolean
          amount_raised?: number
          badge_report_count?: number
          category: string
          community_campaign?: boolean
          created_at?: string
          creator_id: string
          description: string
          donation_labels?: NonNullable<Json>
          donor_count?: number
          gallery?: NonNullable<Json>
          goal_amount: number
          id?: string
          is_poc_verified?: boolean
          links?: NonNullable<Json>
          milestone_reached?: number
          moderation_status?: string
          pending_labels?: Json | null
          photo?: string | null
          status?: string
          tagline?: string | null
          team_invite_code?: string | null
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          allow_team?: boolean
          amount_raised?: number
          badge_report_count?: number
          category?: string
          community_campaign?: boolean
          created_at?: string
          creator_id?: string
          description?: string
          donation_labels?: NonNullable<Json>
          donor_count?: number
          gallery?: NonNullable<Json>
          goal_amount?: number
          id?: string
          is_poc_verified?: boolean
          links?: NonNullable<Json>
          milestone_reached?: number
          moderation_status?: string
          pending_labels?: Json | null
          photo?: string | null
          status?: string
          tagline?: string | null
          team_invite_code?: string | null
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_cosigns: {
        Row: {
          comment_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_cosigns_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "campaign_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_reports: {
        Row: {
          comment_id: string
          created_at: string
          id: string
          note: string | null
          reason: string
          reporter_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          id?: string
          note?: string | null
          reason: string
          reporter_id: string
          status?: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          id?: string
          note?: string | null
          reason?: string
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_reports_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "campaign_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      content_appeals: {
        Row: {
          admin_decision: string | null
          admin_user_id: string | null
          appeal_reason: string
          content_description: string
          content_type: string
          created_at: string
          decided_at: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_decision?: string | null
          admin_user_id?: string | null
          appeal_reason: string
          content_description: string
          content_type: string
          created_at?: string
          decided_at?: string | null
          id?: string
          user_id: string
        }
        Update: {
          admin_decision?: string | null
          admin_user_id?: string | null
          appeal_reason?: string
          content_description?: string
          content_type?: string
          created_at?: string
          decided_at?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      cosign_events: {
        Row: {
          action: string
          comment_id: string | null
          created_at: string
          id: string
          ip_address: string | null
          update_id: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          comment_id?: string | null
          created_at?: string
          id?: string
          ip_address?: string | null
          update_id?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action?: string
          comment_id?: string | null
          created_at?: string
          id?: string
          ip_address?: string | null
          update_id?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cosign_events_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "campaign_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cosign_events_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "campaign_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      donations: {
        Row: {
          amount: number
          campaign_id: string
          campaign_referral_id: string | null
          created_at: string
          donor_email: string | null
          donor_id: string | null
          donor_name: string | null
          id: string
          is_anonymous: boolean
          message: string | null
          message_hidden: boolean
          show_amount: boolean
          status: string
          stripe_session_id: string | null
          team_member_id: string | null
          tip_amount: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          campaign_id: string
          campaign_referral_id?: string | null
          created_at?: string
          donor_email?: string | null
          donor_id?: string | null
          donor_name?: string | null
          id?: string
          is_anonymous?: boolean
          message?: string | null
          message_hidden?: boolean
          show_amount?: boolean
          status?: string
          stripe_session_id?: string | null
          team_member_id?: string | null
          tip_amount?: number
        }
        Update: {
          amount?: number
          campaign_id?: string
          campaign_referral_id?: string | null
          created_at?: string
          donor_email?: string | null
          donor_id?: string | null
          donor_name?: string | null
          id?: string
          is_anonymous?: boolean
          message?: string | null
          message_hidden?: boolean
          show_amount?: boolean
          status?: string
          stripe_session_id?: string | null
          team_member_id?: string | null
          tip_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "donations_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "donations_campaign_referral_id_fkey"
            columns: ["campaign_referral_id"]
            isOneToOne: false
            referencedRelation: "campaign_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "donations_team_member_id_fkey"
            columns: ["team_member_id"]
            isOneToOne: false
            referencedRelation: "team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      fund_contributions: {
        Row: {
          contribution_amount: number
          created_at: string
          donation_id: string | null
          id: string
          tip_amount: number
        }
        ComputedFields: never
        Insert: {
          contribution_amount: number
          created_at?: string
          donation_id?: string | null
          id?: string
          tip_amount: number
        }
        Update: {
          contribution_amount?: number
          created_at?: string
          donation_id?: string | null
          id?: string
          tip_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "fund_contributions_donation_id_fkey"
            columns: ["donation_id"]
            isOneToOne: false
            referencedRelation: "donations"
            referencedColumns: ["id"]
          },
        ]
      }
      grants: {
        Row: {
          amount: number
          approved_at: string
          campaign_id: string
          id: string
          nomination_id: string | null
          nominator_user_id: string | null
          paid_out: boolean
          statement: string | null
          stripe_transfer_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string
          campaign_id: string
          id?: string
          nomination_id?: string | null
          nominator_user_id?: string | null
          paid_out?: boolean
          statement?: string | null
          stripe_transfer_id?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string
          campaign_id?: string
          id?: string
          nomination_id?: string | null
          nominator_user_id?: string | null
          paid_out?: boolean
          statement?: string | null
          stripe_transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grants_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grants_nomination_id_fkey"
            columns: ["nomination_id"]
            isOneToOne: false
            referencedRelation: "nominations"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_log: {
        Row: {
          admin_decision: string | null
          admin_user_id: string | null
          ai_confidence: number
          ai_decision: string
          ai_reason: string | null
          author_user_id: string | null
          campaign_id: string | null
          content_id: string | null
          content_text: string | null
          content_type: string
          created_at: string
          decided_at: string | null
          id: string
          label_position: number | null
        }
        ComputedFields: never
        Insert: {
          admin_decision?: string | null
          admin_user_id?: string | null
          ai_confidence?: number
          ai_decision: string
          ai_reason?: string | null
          author_user_id?: string | null
          campaign_id?: string | null
          content_id?: string | null
          content_text?: string | null
          content_type: string
          created_at?: string
          decided_at?: string | null
          id?: string
          label_position?: number | null
        }
        Update: {
          admin_decision?: string | null
          admin_user_id?: string | null
          ai_confidence?: number
          ai_decision?: string
          ai_reason?: string | null
          author_user_id?: string | null
          campaign_id?: string | null
          content_id?: string | null
          content_text?: string | null
          content_type?: string
          created_at?: string
          decided_at?: string | null
          id?: string
          label_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "moderation_log_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      nominations: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          nominator_user_id: string
          reviewed_at: string | null
          statement: string
          status: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          nominator_user_id: string
          reviewed_at?: string | null
          statement: string
          status?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          nominator_user_id?: string
          reviewed_at?: string | null
          statement?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "nominations_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      payout_errors: {
        Row: {
          amount: number
          context: NonNullable<Json>
          created_at: string
          error_message: string
          id: string
          kind: string
          payout_batch_id: string | null
          resolved: boolean
          stripe_error_code: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          context?: NonNullable<Json>
          created_at?: string
          error_message: string
          id?: string
          kind: string
          payout_batch_id?: string | null
          resolved?: boolean
          stripe_error_code?: string | null
          user_id?: string | null
        }
        Update: {
          amount?: number
          context?: NonNullable<Json>
          created_at?: string
          error_message?: string
          id?: string
          kind?: string
          payout_batch_id?: string | null
          resolved?: boolean
          stripe_error_code?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      pending_comment_digests: {
        Row: {
          campaign_id: string
          first_pending_at: string | null
          last_notified_at: string | null
          pending_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          first_pending_at?: string | null
          last_notified_at?: string | null
          pending_count?: number
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          first_pending_at?: string | null
          last_notified_at?: string | null
          pending_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_comment_digests_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: true
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          cash_rewards_enabled: boolean
          fund_balance: number
          fund_total_contributed: number
          fund_total_granted: number
          id: number
          like_rate_limit_per_minute: number
          nominations_enabled: boolean
          put_it_on_me_page_enabled: boolean
          updated_at: string
          viral_like_threshold: number
          viral_velocity_likes: number
          viral_velocity_window_minutes: number
        }
        ComputedFields: never
        Insert: {
          cash_rewards_enabled?: boolean
          fund_balance?: number
          fund_total_contributed?: number
          fund_total_granted?: number
          id?: number
          like_rate_limit_per_minute?: number
          nominations_enabled?: boolean
          put_it_on_me_page_enabled?: boolean
          updated_at?: string
          viral_like_threshold?: number
          viral_velocity_likes?: number
          viral_velocity_window_minutes?: number
        }
        Update: {
          cash_rewards_enabled?: boolean
          fund_balance?: number
          fund_total_contributed?: number
          fund_total_granted?: number
          id?: number
          like_rate_limit_per_minute?: number
          nominations_enabled?: boolean
          put_it_on_me_page_enabled?: boolean
          updated_at?: string
          viral_like_threshold?: number
          viral_velocity_likes?: number
          viral_velocity_window_minutes?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          email: string | null
          founding_cosigner: boolean
          founding_cosigner_rate: number
          id: string
          is_nominator: boolean
          is_poc_verified: boolean
          name: string | null
          payout_email: string | null
          payout_method: string | null
          referral_code: string | null
          role: string
          stripe_account_id: string | null
          updated_at: string
          user_id: string
          viral_voice_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          email?: string | null
          founding_cosigner?: boolean
          founding_cosigner_rate?: number
          id?: string
          is_nominator?: boolean
          is_poc_verified?: boolean
          name?: string | null
          payout_email?: string | null
          payout_method?: string | null
          referral_code?: string | null
          role?: string
          stripe_account_id?: string | null
          updated_at?: string
          user_id: string
          viral_voice_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          email?: string | null
          founding_cosigner?: boolean
          founding_cosigner_rate?: number
          id?: string
          is_nominator?: boolean
          is_poc_verified?: boolean
          name?: string | null
          payout_email?: string | null
          payout_method?: string | null
          referral_code?: string | null
          role?: string
          stripe_account_id?: string | null
          updated_at?: string
          user_id?: string
          viral_voice_at?: string | null
        }
        Relationships: []
      }
      referral_codes: {
        Row: {
          code: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      referral_earnings: {
        Row: {
          created_at: string
          donation_amount: number
          donation_id: string | null
          earning_amount: number
          earning_percentage: number
          id: string
          is_test: boolean
          paid_out: boolean
          payout_batch_id: string | null
          payout_date: string | null
          referrer_user_id: string
          stripe_transfer_id: string | null
          tier: number
          tip_amount: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          donation_amount?: number
          donation_id?: string | null
          earning_amount: number
          earning_percentage: number
          id?: string
          is_test?: boolean
          paid_out?: boolean
          payout_batch_id?: string | null
          payout_date?: string | null
          referrer_user_id: string
          stripe_transfer_id?: string | null
          tier: number
          tip_amount?: number
        }
        Update: {
          created_at?: string
          donation_amount?: number
          donation_id?: string | null
          earning_amount?: number
          earning_percentage?: number
          id?: string
          is_test?: boolean
          paid_out?: boolean
          payout_batch_id?: string | null
          payout_date?: string | null
          referrer_user_id?: string
          stripe_transfer_id?: string | null
          tier?: number
          tip_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "referral_earnings_donation_id_fkey"
            columns: ["donation_id"]
            isOneToOne: false
            referencedRelation: "donations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referral_earnings_payout_batch_id_fkey"
            columns: ["payout_batch_id"]
            isOneToOne: false
            referencedRelation: "referral_payout_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_payout_batches: {
        Row: {
          amount_cents: number
          attempt: number
          completed_at: string | null
          created_at: string
          destination: string
          earning_ids: string[]
          id: string
          is_test: boolean
          last_error: string | null
          locked_until: string | null
          referrer_user_id: string
          row_count: number
          status: string
          stripe_transfer_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          attempt?: number
          completed_at?: string | null
          created_at?: string
          destination: string
          earning_ids: string[]
          id?: string
          is_test?: boolean
          last_error?: string | null
          locked_until?: string | null
          referrer_user_id: string
          row_count: number
          status?: string
          stripe_transfer_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_cents?: number
          attempt?: number
          completed_at?: string | null
          created_at?: string
          destination?: string
          earning_ids?: string[]
          id?: string
          is_test?: boolean
          last_error?: string | null
          locked_until?: string | null
          referrer_user_id?: string
          row_count?: number
          status?: string
          stripe_transfer_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          created_at: string
          id: string
          referral_code: string
          referred_user_id: string
          referrer_user_id: string
          tier: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          referral_code: string
          referred_user_id: string
          referrer_user_id: string
          tier?: number
        }
        Update: {
          created_at?: string
          id?: string
          referral_code?: string
          referred_user_id?: string
          referrer_user_id?: string
          tier?: number
        }
        Relationships: []
      }
      reward_payouts: {
        Row: {
          amount: number
          comment_id: string | null
          created_at: string
          id: string
          pool_id: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          comment_id?: string | null
          created_at?: string
          id?: string
          pool_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          comment_id?: string | null
          created_at?: string
          id?: string
          pool_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reward_payouts_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "campaign_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_payouts_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "reward_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_pools: {
        Row: {
          balance: number
          created_at: string
          id: string
          period_end: string | null
          period_start: string | null
          source_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          period_end?: string | null
          period_start?: string | null
          source_type: string
          updated_at?: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          period_end?: string | null
          period_start?: string | null
          source_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      sponsor_contests: {
        Row: {
          budget: number
          created_at: string
          id: string
          is_active: boolean
          official_rules_url: string | null
          period_end: string | null
          period_start: string | null
          sponsor_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget?: number
          created_at?: string
          id?: string
          is_active?: boolean
          official_rules_url?: string | null
          period_end?: string | null
          period_start?: string | null
          sponsor_name: string
          updated_at?: string
        }
        Update: {
          budget?: number
          created_at?: string
          id?: string
          is_active?: boolean
          official_rules_url?: string | null
          period_end?: string | null
          period_start?: string | null
          sponsor_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      team_members: {
        Row: {
          avatar_url: string | null
          campaign_id: string
          display_name: string | null
          id: string
          invite_code: string
          joined_at: string
          personal_goal: number | null
          personal_message: string | null
          personal_raised: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          campaign_id: string
          display_name?: string | null
          id?: string
          invite_code: string
          joined_at?: string
          personal_goal?: number | null
          personal_message?: string | null
          personal_raised?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          campaign_id?: string
          display_name?: string | null
          id?: string
          invite_code?: string
          joined_at?: string
          personal_goal?: number | null
          personal_message?: string | null
          personal_raised?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      update_cosigns: {
        Row: {
          created_at: string
          id: string
          update_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          update_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          update_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "update_cosigns_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "campaign_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          link: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          link?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_referral_payout_batches: {
        Args: { _include_test: boolean }
        Returns: number
      }
      decrement_fund_balance: { Args: { _amount: number }; Returns: boolean }
      finalize_stripe_donation: {
        Args: {
          _donation_id: string
          _email: string
          _name: string
          _session_id: string
        }
        Returns: boolean
      }
      finish_referral_payout_batch: {
        Args: { _batch_id: string; _transfer_id: string }
        Returns: number
      }
      generate_referral_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      increment_fund_balance: { Args: { _amount: number }; Returns: undefined }
      lease_referral_payout_batch: {
        Args: { _batch_id: string; _seconds: number }
        Returns: {
          amount_cents: number
          attempt: number
          completed_at: string | null
          created_at: string
          destination: string
          earning_ids: string[]
          id: string
          is_test: boolean
          last_error: string | null
          locked_until: string | null
          referrer_user_id: string
          row_count: number
          status: string
          stripe_transfer_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "referral_payout_batches"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reclaim_referral_payout_batch: {
        Args: { _batch_id: string }
        Returns: boolean
      }
      referral_payout_batch_totals: {
        Args: { _batch_id: string }
        Returns: {
          amount_cents: number
          row_count: number
        }[]
      }
      referral_payout_skipped_no_stripe: {
        Args: { _include_test: boolean }
        Returns: {
          amount_cents: number
          is_test: boolean
          referrer_user_id: string
          row_count: number
        }[]
      }
      release_referral_payout_batch: {
        Args: { _batch_id: string; _reason: string }
        Returns: number
      }
      user_id_by_email: { Args: { _email: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "moderator"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator"],
    },
  },
} as const
