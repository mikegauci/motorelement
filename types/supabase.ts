export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      blog_jobs: {
        Row: { id: string; topic: string; cost_ref: string; slug: string | null; step: string; status: string; problem: string | null; created_at: string; updated_at: string; recovered: boolean }
        Insert: { topic: string }
        Update: { slug?: string | null; step?: string; status?: string; problem?: string | null; updated_at?: string; recovered?: boolean }
        Relationships: [{ foreignKeyName: "blog_jobs_slug_fkey"; columns: ["slug"]; isOneToOne: false; referencedRelation: "blog_posts"; referencedColumns: ["slug"] }]
      }
      blog_posts: {
        Row: { cost_ref: string; figures_pending: number; slug: string; content: Json; weekly_slot: string | null; publish_at: string | null; updated_at: string }
        Insert: { cost_ref?: string; figures_pending?: number; slug: string; content: Json; weekly_slot?: string | null; publish_at?: string | null; updated_at?: string }
        Update: { figures_pending?: number; content?: Json; publish_at?: string | null; updated_at?: string }
        Relationships: []
      }
      car_pages: {
        Row: {
          id: string
          slug: string
          name: string
          short_name: string
          intro: string
          seo_title: string
          seo_description: string
          gift_copy: string
          generations: Json
          images: Json
          sort_order: number
          published_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: { slug: string; name: string; short_name: string }
        Update: { published_at?: string | null }
        Relationships: []
      }
      artwork: {
        Row: {
          bytes: number
          content_type: string
          created_at: string
          id: string
          metadata: Json | null
          storage_path: string
        }
        Insert: {
          bytes?: number
          content_type?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          storage_path: string
        }
        Update: {
          bytes?: number
          content_type?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          storage_path?: string
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          email_status: string
          id: string
          ip_hash: string | null
          message: string
          name: string
          order_number: string | null
          status: string
          status_changed_at: string | null
          status_changed_by: string | null
          subject: string | null
          user_agent: string | null
        }
        Insert: {
          created_at?: string
          email: string
          email_status?: string
          id?: string
          ip_hash?: string | null
          message: string
          name: string
          order_number?: string | null
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          subject?: string | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          email_status?: string
          id?: string
          ip_hash?: string | null
          message?: string
          name?: string
          order_number?: string | null
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          subject?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      contact_replies: {
        Row: {
          body: string
          created_at: string
          error: string | null
          id: string
          message_id: string
          sent_by: string
          status: string
        }
        Insert: {
          body: string
          created_at?: string
          error?: string | null
          id?: string
          message_id: string
          sent_by: string
          status?: string
        }
        Update: {
          body?: string
          created_at?: string
          error?: string | null
          id?: string
          message_id?: string
          sent_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_replies_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "contact_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_events: {
        Row: {
          created_at: string
          customer_id: string
          data: Json
          id: string
          message: string | null
          type: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          data?: Json
          id?: string
          message?: string | null
          type: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          data?: Json
          id?: string
          message?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_events_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers_corner_settings: {
        Row: { enabled: boolean; id: number; payout_list_sent_on: string | null; updated_at: string; updated_by: string | null }
        Insert: { id?: number }
        Update: { enabled?: boolean; payout_list_sent_on?: string | null; updated_at?: string; updated_by?: string | null }
        Relationships: []
      }
      customers_corner_listings: {
        Row: {
          id: string
          slug: string
          order_item_id: string
          customer_id: string | null
          brand: string
          model: string
          year: number | null
          first_name: string
          instagram: string | null
          product_types: string[]
          color: string | null
          main_side: string
          two_sided: boolean
          landscape: boolean
          artwork: Json | null
          google_shopping: boolean
          listed_by: string
          owner_agreed_at: string
          status: string
          taken_down_at: string | null
          taken_down_reason: string | null
          created_at: string
          link_code: string
          updated_at: string
        }
        Insert: {
          slug: string
          order_item_id: string
          customer_id?: string | null
          brand: string
          model: string
          year?: number | null
          first_name: string
          instagram?: string | null
          product_types: string[]
          color?: string | null
          main_side: string
          two_sided: boolean
          landscape: boolean
          artwork: Json
          listed_by: string
          owner_agreed_at: string
        }
        Update: {
          brand?: string
          model?: string
          year?: number | null
          first_name?: string
          instagram?: string | null
          product_types?: string[]
          main_side?: string
          two_sided?: boolean
          landscape?: boolean
          artwork?: Json | null
          google_shopping?: boolean
          status?: string
          taken_down_at?: string | null
          taken_down_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      customers_corner_fees: {
        Row: {
          id: string
          order_item_id: string
          customer_id: string | null
          paid_with: string
          product_types: string[]
          amount: number
          amount_refunded: number
          brand: string | null
          model: string | null
          year: number | null
          first_name: string | null
          instagram: string | null
          owner_agreed_at: string
          status: string
          reason: string | null
          attempts: number
          refund_due: boolean
          test_mode: boolean
          stripe_session_id: string | null
          stripe_payment_id: string | null
          paid_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          order_item_id: string
          customer_id?: string | null
          paid_with: string
          product_types: string[]
          amount: number
          brand: string
          model: string
          year?: number | null
          first_name: string
          instagram?: string | null
          test_mode: boolean
          status?: string
          reason?: string | null
          attempts?: number
          refund_due?: boolean
          paid_at?: string | null
        }
        Update: {
          customer_id?: string | null
          amount_refunded?: number
          brand?: string
          model?: string
          year?: number | null
          first_name?: string
          instagram?: string | null
          product_types?: string[]
          status?: string
          reason?: string | null
          attempts?: number
          refund_due?: boolean
          stripe_session_id?: string | null
          stripe_payment_id?: string | null
          paid_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      customers_corner_owners: {
        Row: {
          id: string
          customer_id: string
          test_mode: boolean
          payout_method: string | null
          paypal_email: string | null
          new_paypal_email: string | null
          new_paypal_token_hash: string | null
          new_paypal_expires_at: string | null
          gift_card_id: string | null
          erased_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "customers_corner_owners_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers_corner_commissions: {
        Row: {
          id: string
          owner_id: string
          listing_id: string | null
          order_id: string | null
          order_item_id: string | null
          test_mode: boolean
          quantity: number
          rate: number
          earned: number
          amount: number
          paid_out: number
          status: string
          on_hold: boolean
          delivered_at: string | null
          payable_at: string | null
          cancel_reason: string | null
          decided_by: string | null
          decided_at: string | null
          sale_email_sent_at: string | null
          ready_email_sent_at: string | null
          review_alert_sent_at: string | null
          email_error: string | null
          created_at: string
          updated_at: string
        }
        Insert: never
        Update: {
          sale_email_sent_at?: string | null
          ready_email_sent_at?: string | null
          review_alert_sent_at?: string | null
          email_error?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_corner_commissions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "customers_corner_owners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_corner_commissions_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "customers_corner_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_corner_commissions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      customers_corner_payouts: {
        Row: {
          id: string
          owner_id: string
          test_mode: boolean
          method: string
          status: string
          amount: number
          paypal_email: string | null
          paypal_reference: string | null
          opened_by: string | null
          paid_by: string | null
          paid_at: string | null
          email_sent_at: string | null
          email_error: string | null
          created_at: string
        }
        Insert: never
        Update: { email_sent_at?: string | null; email_error?: string | null }
        Relationships: []
      }
      customers_corner_payout_items: {
        Row: { payout_id: string; commission_id: string; amount: number }
        Insert: never
        Update: never
        Relationships: []
      }
      customers_corner_builds: {
        Row: {
          car_label: string | null
          created_at: string
          featured: boolean
          first_name: string | null
          id: string
          mockup_url: string | null
          order_item_id: string
          photo_url: string | null
          reviewed_at: string
          reviewed_by: string | null
          status: string
        }
        Insert: {
          car_label?: string | null
          created_at?: string
          featured?: boolean
          first_name?: string | null
          id?: string
          mockup_url?: string | null
          order_item_id: string
          photo_url?: string | null
          reviewed_at?: string
          reviewed_by?: string | null
          status: string
        }
        Update: {
          car_label?: string | null
          created_at?: string
          featured?: boolean
          first_name?: string | null
          id?: string
          mockup_url?: string | null
          order_item_id?: string
          photo_url?: string | null
          reviewed_at?: string
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_corner_builds_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          anonymised_at: string | null
          created_at: string
          email: string
          id: string
          marketing_consent: boolean
          marketing_consent_at: string | null
          marketing_consent_source: string | null
          name: string
          tags: string[]
        }
        Insert: {
          anonymised_at?: string | null
          created_at?: string
          email: string
          id?: string
          marketing_consent?: boolean
          marketing_consent_at?: string | null
          marketing_consent_source?: string | null
          name: string
          tags?: string[]
        }
        Update: {
          anonymised_at?: string | null
          created_at?: string
          email?: string
          id?: string
          marketing_consent?: boolean
          marketing_consent_at?: string | null
          marketing_consent_source?: string | null
          name?: string
          tags?: string[]
        }
        Relationships: []
      }
      etsy_listing_ratings: {
        Row: {
          listing_id: string
          rating_count: number
          rating_sum: number
          refreshed_at: string
        }
        Insert: {
          listing_id: string
          rating_count: number
          rating_sum: number
          refreshed_at?: string
        }
        Update: {
          listing_id?: string
          rating_count?: number
          rating_sum?: number
          refreshed_at?: string
        }
        Relationships: []
      }
      first_order_signups: {
        Row: {
          attempts: number
          created_at: string
          customer_id: string | null
          email: string
          error: string | null
          expires_at: string | null
          id: string
          ip_hash: string | null
          promotion_code: string | null
          promotion_code_id: string | null
          resend_contact_id: string | null
          resend_email_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          customer_id?: string | null
          email: string
          error?: string | null
          expires_at?: string | null
          id?: string
          ip_hash?: string | null
          promotion_code?: string | null
          promotion_code_id?: string | null
          resend_contact_id?: string | null
          resend_email_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          customer_id?: string | null
          email?: string
          error?: string | null
          expires_at?: string | null
          id?: string
          ip_hash?: string | null
          promotion_code?: string | null
          promotion_code_id?: string | null
          resend_contact_id?: string | null
          resend_email_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "first_order_signups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customer_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "first_order_signups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      generated_backgrounds: {
        Row: {
          bytes: number
          content_type: string
          created_at: string
          id: string
          metadata: Json
          storage_path: string
        }
        Insert: {
          bytes?: number
          content_type?: string
          created_at?: string
          id?: string
          metadata?: Json
          storage_path: string
        }
        Update: {
          bytes?: number
          content_type?: string
          created_at?: string
          id?: string
          metadata?: Json
          storage_path?: string
        }
        Relationships: []
      }
      generated_car_images: {
        Row: {
          bytes: number
          content_type: string
          created_at: string
          cutout_storage_path: string | null
          id: string
          metadata: Json
          original_storage_path: string | null
          storage_path: string
          tagged_at: string | null
          tags: Json | null
        }
        Insert: {
          bytes?: number
          content_type?: string
          created_at?: string
          cutout_storage_path?: string | null
          id?: string
          metadata?: Json
          original_storage_path?: string | null
          storage_path: string
          tagged_at?: string | null
          tags?: Json | null
        }
        Update: {
          bytes?: number
          content_type?: string
          created_at?: string
          cutout_storage_path?: string | null
          id?: string
          metadata?: Json
          original_storage_path?: string | null
          storage_path?: string
          tagged_at?: string | null
          tags?: Json | null
        }
        Relationships: []
      }
      generation_jobs: {
        Row: {
          admin: boolean
          created_at: string
          endpoint_id: string
          est_cost_usd: number
          fal_request_id: string
          finished_at: string | null
          id: string
          kind: string
          status: string
        }
        Insert: {
          admin?: boolean
          created_at?: string
          endpoint_id: string
          est_cost_usd?: number
          fal_request_id: string
          finished_at?: string | null
          id?: string
          kind: string
          status?: string
        }
        Update: {
          admin?: boolean
          created_at?: string
          endpoint_id?: string
          est_cost_usd?: number
          fal_request_id?: string
          finished_at?: string | null
          id?: string
          kind?: string
          status?: string
        }
        Relationships: []
      }
      gift_card_entries: {
        Row: {
          actor: string | null
          balance_after: number
          balance_change: number
          created_at: string
          gift_card_id: string
          held_after: number
          held_change: number
          hold_id: string | null
          id: number
          idempotency_key: string
          reason: string | null
          type: string
        }
        Insert: {
          actor?: string | null
          balance_after: number
          balance_change?: number
          created_at?: string
          gift_card_id: string
          held_after: number
          held_change?: number
          hold_id?: string | null
          id?: never
          idempotency_key: string
          reason?: string | null
          type: string
        }
        Update: {
          actor?: string | null
          balance_after?: number
          balance_change?: number
          created_at?: string
          gift_card_id?: string
          held_after?: number
          held_change?: number
          hold_id?: string | null
          id?: never
          idempotency_key?: string
          reason?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_entries_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_entries_hold_id_fkey"
            columns: ["hold_id"]
            isOneToOne: false
            referencedRelation: "gift_card_holds"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_holds: {
        Row: {
          amount: number
          created_at: string
          gift_card_id: string
          id: string
          order_id: string | null
          refunded: number
          status: string
        }
        Insert: {
          amount: number
          created_at?: string
          gift_card_id: string
          id?: string
          order_id?: string | null
          refunded?: number
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          gift_card_id?: string
          id?: string
          order_id?: string | null
          refunded?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_holds_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_holds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_emails: {
        Row: {
          actor: string | null
          attempts: number
          created_at: string
          error: string | null
          id: string
          kind: string
          purchase_id: string
          recipient: string
          resend_id: string | null
          send_after: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          actor?: string | null
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          purchase_id: string
          recipient: string
          resend_id?: string | null
          send_after?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          actor?: string | null
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          purchase_id?: string
          recipient?: string
          resend_id?: string | null
          send_after?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_emails_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "gift_card_purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_purchases: {
        Row: {
          amount: number
          amount_refunded: number
          buyer_email: string | null
          created_at: string
          customer_id: string | null
          deliver_at: string | null
          deliver_on: string | null
          deliver_timezone: string | null
          dispute_status: string | null
          gift_card_id: string | null
          id: string
          message: string | null
          paid_at: string | null
          purchase_number: number
          recipient_email: string
          recipient_name: string
          refund_removed: number
          sender_name: string
          status: string
          stripe_payment_id: string | null
          stripe_session_id: string | null
          test_mode: boolean
        }
        Insert: {
          amount: number
          amount_refunded?: number
          buyer_email?: string | null
          created_at?: string
          customer_id?: string | null
          deliver_at?: string | null
          deliver_on?: string | null
          deliver_timezone?: string | null
          dispute_status?: string | null
          gift_card_id?: string | null
          id?: string
          message?: string | null
          paid_at?: string | null
          purchase_number?: never
          recipient_email: string
          recipient_name: string
          refund_removed?: number
          sender_name: string
          status?: string
          stripe_payment_id?: string | null
          stripe_session_id?: string | null
          test_mode?: boolean
        }
        Update: {
          amount?: number
          amount_refunded?: number
          buyer_email?: string | null
          created_at?: string
          customer_id?: string | null
          deliver_at?: string | null
          deliver_on?: string | null
          deliver_timezone?: string | null
          dispute_status?: string | null
          gift_card_id?: string | null
          id?: string
          message?: string | null
          paid_at?: string | null
          purchase_number?: never
          recipient_email?: string
          recipient_name?: string
          refund_removed?: number
          sender_name?: string
          status?: string
          stripe_payment_id?: string | null
          stripe_session_id?: string | null
          test_mode?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_purchases_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_card_purchases_gift_card_id_fkey"
            columns: ["gift_card_id"]
            isOneToOne: true
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_settings: {
        Row: {
          id: number
          sales_enabled: boolean
          spending_enabled: boolean
          spending_updated_at: string
          spending_updated_by: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          sales_enabled?: boolean
          spending_enabled?: boolean
          spending_updated_at?: string
          spending_updated_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          sales_enabled?: boolean
          spending_enabled?: boolean
          spending_updated_at?: string
          spending_updated_by?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gift_reminder_dates: {
        Row: {
          confirmed_at: string | null
          created_at: string
          day: number | null
          id: string
          label: string | null
          month: number | null
          occasion: string
          subscriber_id: string
        }
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          day?: number | null
          id?: string
          label?: string | null
          month?: number | null
          occasion: string
          subscriber_id: string
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          day?: number | null
          id?: string
          label?: string | null
          month?: number | null
          occasion?: string
          subscriber_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_reminder_dates_subscriber_id_fkey"
            columns: ["subscriber_id"]
            isOneToOne: false
            referencedRelation: "gift_reminder_subscribers"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_reminder_emails: {
        Row: {
          attempts: number
          created_at: string
          date_id: string
          days_before: number
          error: string | null
          id: string
          occurs_on: string
          resend_id: string | null
          send_after: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          date_id: string
          days_before: number
          error?: string | null
          id?: string
          occurs_on: string
          resend_id?: string | null
          send_after?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          date_id?: string
          days_before?: number
          error?: string | null
          id?: string
          occurs_on?: string
          resend_id?: string | null
          send_after?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_reminder_emails_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "gift_reminder_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_reminder_settings: {
        Row: {
          enabled: boolean
          id: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gift_reminder_subscribers: {
        Row: {
          created_at: string
          email: string
          id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      gift_cards: {
        Row: {
          balance: number
          code_encrypted: string
          code_hash: string
          code_last4: string
          created_at: string
          customer_id: string | null
          expires_at: string | null
          held: number
          id: string
          initial_amount: number
          kind: string
          order_id: string | null
          source: string
          status: string
        }
        Insert: {
          balance: number
          code_encrypted: string
          code_hash: string
          code_last4: string
          created_at?: string
          customer_id?: string | null
          expires_at?: string | null
          held?: number
          id?: string
          initial_amount: number
          kind: string
          order_id?: string | null
          source: string
          status?: string
        }
        Update: {
          balance?: number
          code_encrypted?: string
          code_hash?: string
          code_last4?: string
          created_at?: string
          customer_id?: string | null
          expires_at?: string | null
          held?: number
          id?: string
          initial_amount?: number
          kind?: string
          order_id?: string | null
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_cards_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_cards_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_clicks: {
        Row: { clicks: number; creator_id: string; day: string }
        Insert: { clicks: number; creator_id: string; day: string }
        Update: { clicks?: number; creator_id?: string; day?: string }
        Relationships: [
          {
            foreignKeyName: "creator_clicks_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_commissions: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          creator_id: string
          delivered_at: string | null
          earned: number
          email_error: string | null
          email_sent_at: string | null
          id: string
          order_id: string | null
          paid_out: number
          payable_at: string | null
          rate: number
          test_mode: boolean
          updated_at: string
        }
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          creator_id: string
          delivered_at?: string | null
          earned: number
          email_error?: string | null
          email_sent_at?: string | null
          id?: string
          order_id?: string | null
          paid_out?: number
          payable_at?: string | null
          rate: number
          test_mode: boolean
          updated_at?: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          creator_id?: string
          delivered_at?: string | null
          earned?: number
          email_error?: string | null
          email_sent_at?: string | null
          id?: string
          order_id?: string | null
          paid_out?: number
          payable_at?: string | null
          rate?: number
          test_mode?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_commissions_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_commissions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_payout_items: {
        Row: {
          amount: number
          commission_id: string
          payout_id: string
        }
        Insert: {
          amount: number
          commission_id: string
          payout_id: string
        }
        Update: {
          amount?: number
          commission_id?: string
          payout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_payout_items_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "creator_commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_payout_items_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "creator_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_payouts: {
        Row: {
          amount: number
          created_at: string
          creator_id: string
          email_error: string | null
          email_sent_at: string | null
          id: string
          opened_by: string
          paid_at: string | null
          paid_by: string | null
          paypal_email: string | null
          paypal_reference: string | null
          status: string
          test_mode: boolean
        }
        Insert: {
          amount: number
          created_at?: string
          creator_id: string
          email_error?: string | null
          email_sent_at?: string | null
          id?: string
          opened_by: string
          paid_at?: string | null
          paid_by?: string | null
          paypal_email?: string | null
          paypal_reference?: string | null
          status?: string
          test_mode: boolean
        }
        Update: {
          amount?: number
          created_at?: string
          creator_id?: string
          email_error?: string | null
          email_sent_at?: string | null
          id?: string
          opened_by?: string
          paid_at?: string | null
          paid_by?: string | null
          paypal_email?: string | null
          paypal_reference?: string | null
          status?: string
          test_mode?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "creator_payouts_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_settings: {
        Row: {
          clicks_since: string
          enabled: boolean
          id: number
          payout_list_sent_on: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          clicks_since?: string
          enabled?: boolean
          id?: number
          payout_list_sent_on?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          clicks_since?: string
          enabled?: boolean
          id?: number
          payout_list_sent_on?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      creators: {
        Row: {
          code: string
          country: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          email: string | null
          email_error: string | null
          email_sent_at: string | null
          erased_at: string | null
          id: string
          new_paypal_email: string | null
          new_paypal_expires_at: string | null
          new_paypal_token_hash: string | null
          instagram: string | null
          name: string
          paypal_email: string | null
          promotion_code_id: string | null
          status: string
          terms_accepted_at: string
          test_mode: boolean
          tiktok: string | null
          updated_at: string
        }
        Insert: {
          code: string
          country: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          email: string | null
          email_error?: string | null
          email_sent_at?: string | null
          erased_at?: string | null
          id?: string
          new_paypal_email?: string | null
          new_paypal_expires_at?: string | null
          new_paypal_token_hash?: string | null
          instagram?: string | null
          name: string
          paypal_email: string | null
          promotion_code_id?: string | null
          status?: string
          terms_accepted_at?: string
          test_mode: boolean
          tiktok?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          country?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          email_error?: string | null
          email_sent_at?: string | null
          erased_at?: string | null
          id?: string
          new_paypal_email?: string | null
          new_paypal_expires_at?: string | null
          new_paypal_token_hash?: string | null
          instagram?: string | null
          name?: string
          paypal_email?: string | null
          promotion_code_id?: string | null
          status?: string
          terms_accepted_at?: string
          test_mode?: boolean
          tiktok?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      referral_links: {
        Row: {
          code: string
          created_at: string
          customer_id: string | null
          email: string | null
          email_key: string | null
          id: string
        }
        Insert: {
          code: string
          created_at?: string
          customer_id?: string | null
          email?: string | null
          email_key?: string | null
          id?: string
        }
        Update: {
          code?: string
          created_at?: string
          customer_id?: string | null
          email?: string | null
          email_key?: string | null
          id?: string
        }
        Relationships: []
      }
      referral_settings: {
        Row: {
          enabled: boolean
          id: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          enabled?: boolean
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      referrals: {
        Row: {
          code_expires_at: string | null
          code_sent_at: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          friend_email: string | null
          friend_key: string | null
          gift_card_id: string | null
          id: string
          link_id: string
          order_id: string | null
          promotion_code: string | null
          promotion_code_id: string | null
          reason: string | null
          released_at: string | null
          reward_email_error: string | null
          reward_email_sent_at: string | null
          spent: number | null
          status: string
          test_mode: boolean
          updated_at: string
        }
        Insert: {
          code_expires_at?: string | null
          code_sent_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          friend_email?: string | null
          friend_key?: string | null
          gift_card_id?: string | null
          id?: string
          link_id: string
          order_id?: string | null
          promotion_code?: string | null
          promotion_code_id?: string | null
          reason?: string | null
          released_at?: string | null
          reward_email_error?: string | null
          reward_email_sent_at?: string | null
          spent?: number | null
          status?: string
          test_mode: boolean
          updated_at?: string
        }
        Update: {
          code_expires_at?: string | null
          code_sent_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          friend_email?: string | null
          friend_key?: string | null
          gift_card_id?: string | null
          id?: string
          link_id?: string
          order_id?: string | null
          promotion_code?: string | null
          promotion_code_id?: string | null
          reason?: string | null
          released_at?: string | null
          reward_email_error?: string | null
          reward_email_sent_at?: string | null
          spent?: number | null
          status?: string
          test_mode?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      marketing_emails: {
        Row: {
          attempts: number
          created_at: string
          email: string
          error: string | null
          first_order_signup_id: string | null
          flow: string
          id: string
          order_id: string | null
          promotion_code: string | null
          promotion_code_id: string | null
          recovery_url: string | null
          resend_id: string | null
          saved_design_id: string | null
          send_after: string
          sent_at: string | null
          skip_reason: string | null
          status: string
          step: number
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          email: string
          error?: string | null
          first_order_signup_id?: string | null
          flow: string
          id?: string
          order_id?: string | null
          promotion_code?: string | null
          promotion_code_id?: string | null
          recovery_url?: string | null
          resend_id?: string | null
          saved_design_id?: string | null
          send_after: string
          sent_at?: string | null
          skip_reason?: string | null
          status?: string
          step: number
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          email?: string
          error?: string | null
          first_order_signup_id?: string | null
          flow?: string
          id?: string
          order_id?: string | null
          promotion_code?: string | null
          promotion_code_id?: string | null
          recovery_url?: string | null
          resend_id?: string | null
          saved_design_id?: string | null
          send_after?: string
          sent_at?: string | null
          skip_reason?: string | null
          status?: string
          step?: number
          updated_at?: string
        }
        Relationships: []
      }
      marketing_suppressions: {
        Row: {
          created_at: string
          email: string
          reason: string
          source: string | null
        }
        Insert: {
          created_at?: string
          email: string
          reason?: string
          source?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          reason?: string
          source?: string | null
        }
        Relationships: []
      }
      order_emails: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          id: string
          order_id: string
          recipient: string
          resend_id: string | null
          sent_at: string | null
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          order_id: string
          recipient: string
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          order_id?: string
          recipient?: string
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_emails_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_settings: {
        Row: {
          data: Json
          id: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          data: Json
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: Json
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      order_events: {
        Row: {
          created_at: string
          data: Json
          id: string
          message: string | null
          order_id: string
          printify_event_id: string | null
          stripe_event_id: string | null
          type: string
        }
        Insert: {
          created_at?: string
          data?: Json
          id?: string
          message?: string | null
          order_id: string
          printify_event_id?: string | null
          stripe_event_id?: string | null
          type: string
        }
        Update: {
          created_at?: string
          data?: Json
          id?: string
          message?: string | null
          order_id?: string
          printify_event_id?: string | null
          stripe_event_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          addons_total: number
          artwork_approved_at: string | null
          artwork_approved_by: string | null
          back_artwork_url: string | null
          color: string | null
          customers_corner_opt_in: boolean
          customization: NonNullable<Json>
          designer_priority: boolean
          download_artwork: boolean
          front_artwork_url: string | null
          generated_car_image_id: string | null
          id: string
          illustration_mode: string
          include_source_files: boolean
          line_total: number | null
          order_id: string
          price: number
          printify_product_id: string | null
          printify_variant_id: number | null
          product_id: string
          quantity: number
          size: string
          unit_cost: number | null
        }
        Insert: {
          addons_total?: number
          artwork_approved_at?: string | null
          artwork_approved_by?: string | null
          back_artwork_url?: string | null
          color?: string | null
          customers_corner_opt_in?: boolean
          customization?: NonNullable<Json>
          designer_priority?: boolean
          download_artwork?: boolean
          front_artwork_url?: string | null
          generated_car_image_id?: string | null
          id?: string
          illustration_mode?: string
          include_source_files?: boolean
          line_total?: never
          order_id: string
          price: number
          printify_product_id?: string | null
          printify_variant_id?: number | null
          product_id: string
          quantity: number
          size: string
          unit_cost?: number | null
        }
        Update: {
          addons_total?: number
          artwork_approved_at?: string | null
          artwork_approved_by?: string | null
          back_artwork_url?: string | null
          color?: string | null
          customers_corner_opt_in?: boolean
          customization?: NonNullable<Json>
          designer_priority?: boolean
          download_artwork?: boolean
          front_artwork_url?: string | null
          generated_car_image_id?: string | null
          id?: string
          illustration_mode?: string
          include_source_files?: boolean
          line_total?: never
          order_id?: string
          price?: number
          printify_product_id?: string | null
          printify_variant_id?: number | null
          product_id?: string
          quantity?: number
          size?: string
          unit_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_generated_car_image_id_fkey"
            columns: ["generated_car_image_id"]
            isOneToOne: false
            referencedRelation: "generated_car_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          channel_fees: number | null
          channel_revenue: number | null
          costs_synced_at: string | null
          payment_fee: number | null
          printify_cost: number | null
          printify_shipping: number | null
          amount_discount: number
          amount_shipping: number
          amount_refunded: number
          channel: string
          created_at: string
          creator_id: string | null
          shared_design_id: string | null
          creator_commission: number
          corner_commission: number
          dispute_id: string | null
          dispute_status: string | null
          customer_email: string | null
          customer_id: string | null
          delivered_at: string | null
          discount_code: string | null
          external_order_id: string | null
          gift_card_amount: number
          gift_card_refunded: number
          promotion_code_id: string | null
          order_number: number | null
          id: string
          marketing_opt_in: boolean
          offer_parent_id: string | null
          offer_stage: string | null
          offer_terms: Json | null
          combined_shipping: boolean
          has_combined_shipping: boolean
          paid_at: string | null
          printify_order_id: string | null
          printify_status: string | null
          printify_status_at: string | null
          shipments: Json
          shipped_at: string | null
          shipping_address: Json | null
          shipping_method: string
          status: string
          stripe_payment_id: string | null
          stripe_session_id: string | null
          total: number
          tracking_carrier: string | null
          tracking_number: string | null
          tracking_url: string | null
        }
        Insert: {
          channel_fees?: number | null
          channel_revenue?: number | null
          costs_synced_at?: string | null
          payment_fee?: number | null
          printify_cost?: number | null
          printify_shipping?: number | null
          amount_discount?: number
          amount_shipping?: number
          amount_refunded?: number
          channel?: string
          created_at?: string
          creator_id?: string | null
          shared_design_id?: string | null
          creator_commission?: number
          customer_email?: string | null
          customer_id?: string | null
          delivered_at?: string | null
          discount_code?: string | null
          external_order_id?: string | null
          gift_card_amount?: number
          gift_card_refunded?: number
          promotion_code_id?: string | null
          order_number?: number | null
          id?: string
          marketing_opt_in?: boolean
          offer_parent_id?: string | null
          offer_stage?: string | null
          offer_terms?: Json | null
          combined_shipping?: boolean
          has_combined_shipping?: boolean
          paid_at?: string | null
          printify_order_id?: string | null
          printify_status?: string | null
          printify_status_at?: string | null
          shipments?: Json
          shipped_at?: string | null
          shipping_address?: Json | null
          shipping_method?: string
          status?: string
          stripe_payment_id?: string | null
          stripe_session_id?: string | null
          total: number
          tracking_carrier?: string | null
          tracking_number?: string | null
          tracking_url?: string | null
        }
        Update: {
          channel_fees?: number | null
          channel_revenue?: number | null
          costs_synced_at?: string | null
          payment_fee?: number | null
          printify_cost?: number | null
          printify_shipping?: number | null
          amount_discount?: number
          amount_shipping?: number
          amount_refunded?: number
          channel?: string
          created_at?: string
          creator_id?: string | null
          shared_design_id?: string | null
          creator_commission?: number
          customer_email?: string | null
          customer_id?: string | null
          delivered_at?: string | null
          discount_code?: string | null
          external_order_id?: string | null
          gift_card_amount?: number
          gift_card_refunded?: number
          promotion_code_id?: string | null
          order_number?: number | null
          id?: string
          marketing_opt_in?: boolean
          offer_parent_id?: string | null
          offer_stage?: string | null
          offer_terms?: Json | null
          combined_shipping?: boolean
          has_combined_shipping?: boolean
          paid_at?: string | null
          printify_order_id?: string | null
          printify_status?: string | null
          printify_status_at?: string | null
          shipments?: Json
          shipped_at?: string | null
          shipping_address?: Json | null
          shipping_method?: string
          status?: string
          stripe_payment_id?: string | null
          stripe_session_id?: string | null
          total?: number
          tracking_carrier?: string | null
          tracking_number?: string | null
          tracking_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_design_settings: {
        Row: { enabled: boolean; id: number; updated_at: string; updated_by: string | null }
        Insert: { enabled?: boolean; id?: number; updated_at?: string; updated_by?: string | null }
        Update: { enabled?: boolean; id?: number; updated_at?: string; updated_by?: string | null }
        Relationships: []
      }
      shared_designs: {
        Row: {
          created_at: string
          customer_id: string | null
          id: string
          make_yours: number
          opened_at: string | null
          order_id: string | null
          order_item_id: string | null
          picture_path: string | null
          product_id: string | null
          remove_key_hash: string
          removed_at: string | null
          removed_by: string | null
          shares: number
          source: string
          theme: string
          token: string
          visits: number
        }
        Insert: {
          customer_id?: string | null
          order_id?: string | null
          order_item_id?: string | null
          picture_path: string
          product_id?: string | null
          remove_key_hash: string
          source?: string
          theme: string
          token: string
        }
        Update: {
          opened_at?: string | null
          picture_path?: string | null
          removed_at?: string | null
          removed_by?: string | null
        }
        Relationships: []
      }
      print_areas: {
        Row: {
          angle: number
          color: string | null
          id: string
          position: string
          product_id: string
          scale: number
          updated_at: string
          x: number
          y: number
        }
        Insert: {
          angle?: number
          color?: string | null
          id?: string
          position: string
          product_id: string
          scale?: number
          updated_at?: string
          x?: number
          y?: number
        }
        Update: {
          angle?: number
          color?: string | null
          id?: string
          position?: string
          product_id?: string
          scale?: number
          updated_at?: string
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "print_areas_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      printify_events: {
        Row: {
          event_created_at: string | null
          id: string
          printify_order_id: string | null
          processed_at: string | null
          received_at: string
          type: string
        }
        Insert: {
          event_created_at?: string | null
          id: string
          printify_order_id?: string | null
          processed_at?: string | null
          received_at?: string
          type: string
        }
        Update: {
          event_created_at?: string | null
          id?: string
          printify_order_id?: string | null
          processed_at?: string | null
          received_at?: string
          type?: string
        }
        Relationships: []
      }
      product_drops: {
        Row: {
          available_from: string
          available_until: string
          background_label: string
          background_url: string
          created_at: string
          product_id: string
          source_product_id: string | null
          stock_cap: number | null
          updated_at: string
        }
        Insert: {
          available_from: string
          available_until: string
          background_label?: string
          background_url: string
          created_at?: string
          product_id: string
          source_product_id?: string | null
          stock_cap?: number | null
          updated_at?: string
        }
        Update: {
          available_from?: string
          available_until?: string
          background_label?: string
          background_url?: string
          created_at?: string
          product_id?: string
          source_product_id?: string | null
          stock_cap?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_drops_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_drops_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt: string
          color: string | null
          created_at: string
          id: string
          product_id: string
          sort_order: number
          storage_path: string | null
          url: string
        }
        Insert: {
          alt?: string
          color?: string | null
          created_at?: string
          id?: string
          product_id: string
          sort_order?: number
          storage_path?: string | null
          url: string
        }
        Update: {
          alt?: string
          color?: string | null
          created_at?: string
          id?: string
          product_id?: string
          sort_order?: number
          storage_path?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          available: boolean
          color: string | null
          color_hex: string | null
          cost: number | null
          created_at: string
          enabled: boolean
          id: string
          price: number
          printify_product_id: string
          printify_removed: boolean
          printify_variant_id: number
          product_id: string
          size: string
          sort_order: number
          synced_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          available?: boolean
          color?: string | null
          color_hex?: string | null
          cost?: number | null
          created_at?: string
          enabled?: boolean
          id?: string
          price: number
          printify_product_id: string
          printify_removed?: boolean
          printify_variant_id: number
          product_id: string
          size: string
          sort_order?: number
          synced_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          available?: boolean
          color?: string | null
          color_hex?: string | null
          cost?: number | null
          created_at?: string
          enabled?: boolean
          id?: string
          price?: number
          printify_product_id?: string
          printify_removed?: boolean
          printify_variant_id?: number
          product_id?: string
          size?: string
          sort_order?: number
          synced_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          base_price: number
          description: string | null
          id: string
          name: string
          printify_blueprint_id: string
          etsy_listing_ids: string[]
          printify_synced_at: string | null
          slug: string
          sort_order: number
          thumbnail_url: string | null
          type: string
          updated_at: string
          visibility: string
        }
        Insert: {
          active?: boolean
          base_price: number
          description?: string | null
          id?: string
          name: string
          printify_blueprint_id: string
          etsy_listing_ids?: string[]
          printify_synced_at?: string | null
          slug: string
          sort_order?: number
          thumbnail_url?: string | null
          type: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          active?: boolean
          base_price?: number
          description?: string | null
          id?: string
          name?: string
          printify_blueprint_id?: string
          etsy_listing_ids?: string[]
          printify_synced_at?: string | null
          slug?: string
          sort_order?: number
          thumbnail_url?: string | null
          type?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          count: number
          expires_at: string
          key: string
          window_start: string
        }
        Insert: {
          count?: number
          expires_at: string
          key: string
          window_start?: string
        }
        Update: {
          count?: number
          expires_at?: string
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      faq_groups: {
        Row: {
          created_at: string
          id: string
          position: number
          slug: string
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          position?: number
          slug: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          position?: number
          slug?: string
          title?: string
        }
        Relationships: []
      }
      faq_items: {
        Row: {
          answer: string
          created_at: string
          group_id: string
          home_position: number | null
          id: string
          position: number
          published: boolean
          question: string
          updated_at: string
        }
        Insert: {
          answer: string
          created_at?: string
          group_id: string
          home_position?: number | null
          id?: string
          position?: number
          published?: boolean
          question: string
          updated_at?: string
        }
        Update: {
          answer?: string
          created_at?: string
          group_id?: string
          home_position?: number | null
          id?: string
          position?: number
          published?: boolean
          question?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "faq_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "faq_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          author_name: string
          body: string
          created_at: string
          date_label: string
          etsy_listing_id: string | null
          etsy_review_id: string | null
          id: string
          incentivised: boolean
          order_id: string | null
          photo_path: string | null
          position: number
          published: boolean
          rating: number
          reviewed_at: string | null
          reward_email_id: string | null
          reward_error: string | null
          reward_expires_at: string | null
          reward_promotion_code: string | null
          reward_promotion_code_id: string | null
          reward_sent_at: string | null
          updated_at: string
          verified: boolean
        }
        Insert: {
          author_name: string
          body: string
          created_at?: string
          date_label?: string
          etsy_listing_id?: string | null
          etsy_review_id?: string | null
          id?: string
          incentivised?: boolean
          order_id?: string | null
          photo_path?: string | null
          position?: number
          published?: boolean
          rating: number
          reviewed_at?: string | null
          reward_email_id?: string | null
          reward_error?: string | null
          reward_expires_at?: string | null
          reward_promotion_code?: string | null
          reward_promotion_code_id?: string | null
          reward_sent_at?: string | null
          updated_at?: string
          verified?: boolean
        }
        Update: {
          author_name?: string
          body?: string
          created_at?: string
          date_label?: string
          etsy_listing_id?: string | null
          etsy_review_id?: string | null
          id?: string
          incentivised?: boolean
          order_id?: string | null
          photo_path?: string | null
          position?: number
          published?: boolean
          rating?: number
          reviewed_at?: string | null
          reward_email_id?: string | null
          reward_error?: string | null
          reward_expires_at?: string | null
          reward_promotion_code?: string | null
          reward_promotion_code_id?: string | null
          reward_sent_at?: string | null
          updated_at?: string
          verified?: boolean
        }
        Relationships: []
      }
      saved_designs: {
        Row: {
          color_title: string | null
          created_at: string
          customer_id: string | null
          email: string
          expires_at: string
          id: string
          ip_hash: string | null
          mockup_url: string | null
          product_id: string | null
          product_slug: string
          purchased_at: string | null
          size_title: string | null
          snapshot: Json
          token: string
        }
        Insert: {
          color_title?: string | null
          created_at?: string
          customer_id?: string | null
          email: string
          expires_at: string
          id?: string
          ip_hash?: string | null
          mockup_url?: string | null
          product_id?: string | null
          product_slug: string
          purchased_at?: string | null
          size_title?: string | null
          snapshot: Json
          token: string
        }
        Update: {
          color_title?: string | null
          created_at?: string
          customer_id?: string | null
          email?: string
          expires_at?: string
          id?: string
          ip_hash?: string | null
          mockup_url?: string | null
          product_id?: string | null
          product_slug?: string
          purchased_at?: string | null
          size_title?: string | null
          snapshot?: Json
          token?: string
        }
        Relationships: []
      }
      saved_replies: {
        Row: {
          body: string
          created_at: string
          id: string
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          title?: string
        }
        Relationships: []
      }
      site_content: {
        Row: {
          data: Json
          key: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          data: Json
          key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: Json
          key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          id: string
          processed_at: string | null
          received_at: string
          type: string
        }
        Insert: {
          id: string
          processed_at?: string | null
          received_at?: string
          type: string
        }
        Update: {
          id?: string
          processed_at?: string | null
          received_at?: string
          type?: string
        }
        Relationships: []
      }
    }
    Views: {
      customer_summaries: {
        Row: {
          anonymised_at: string | null
          channels: string[] | null
          created_at: string | null
          email: string | null
          first_order_at: string | null
          gross_cents: number | null
          id: string | null
          last_order_at: string | null
          ltv_cents: number | null
          marketing_consent: boolean | null
          marketing_consent_at: string | null
          marketing_consent_source: string | null
          name: string | null
          order_count: number | null
          refunded_cents: number | null
          tags: string[] | null
        }
        Relationships: []
      }
      customer_tag_counts: {
        Row: {
          customers: number | null
          tag: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      anonymise_customer: {
        Args: { p_admin: string; p_customer_id: string }
        Returns: undefined
      }
      claim_drop_stock: {
        Args: { p_order_id: string }
        Returns: {
          product_id: string
          stock_cap: number
          taken: number
        }[]
      }
      drop_units_taken: {
        Args: { p_include_pending?: boolean; p_product_ids: string[] }
        Returns: {
          product_id: string
          taken: number
        }[]
      }
      complete_gift_card_purchase: {
        Args: {
          p_buyer_email: string
          p_customer_id?: string
          p_gift_card_id: string
          p_payment_id: string
          p_purchase_id: string
        }
        Returns: boolean
      }
      correct_gift_card_recipient: {
        Args: { p_actor: string; p_email: string; p_purchase_id: string }
        Returns: boolean
      }
      refund_gift_card_purchase: {
        Args: { p_amount_refunded: number; p_purchase_id: string }
        Returns: Database["public"]["Tables"]["gift_card_purchases"]["Row"]
      }
      adjust_gift_card: {
        Args: {
          p_actor: string
          p_card_id: string
          p_change: number
          p_key: string
          p_reason: string
        }
        Returns: Database["public"]["Tables"]["gift_cards"]["Row"]
      }
      capture_gift_card_hold: {
        Args: {
          p_hold_id: string
        }
        Returns: Database["public"]["Tables"]["gift_card_holds"]["Row"]
      }
      hold_gift_card: {
        Args: {
          p_amount: number
          p_card_id: string
          p_key: string
          p_order_id?: string
        }
        Returns: Database["public"]["Tables"]["gift_card_holds"]["Row"]
      }
      issue_gift_card: {
        Args: {
          p_actor?: string
          p_amount: number
          p_code_encrypted: string
          p_code_hash: string
          p_code_last4: string
          p_customer_id?: string
          p_expires_at?: string
          p_key: string
          p_kind: string
          p_order_id?: string
          p_reason?: string
          p_source: string
        }
        Returns: Database["public"]["Tables"]["gift_cards"]["Row"]
      }
      refund_gift_card: {
        Args: {
          p_actor?: string
          p_amount: number
          p_hold_id: string
          p_key: string
          p_reason?: string
        }
        Returns: Database["public"]["Tables"]["gift_card_holds"]["Row"]
      }
      release_gift_card_hold: {
        Args: {
          p_hold_id: string
        }
        Returns: Database["public"]["Tables"]["gift_card_holds"]["Row"]
      }
      hold_order_gift_cards: {
        Args: {
          p_amount: number
          p_card_ids: string[]
          p_code_uses_left?: number
          p_discount?: number
          p_discount_code?: string
          p_first_order?: boolean
          p_order_id: string
          p_promotion_code_id?: string
          p_test_mode: boolean
        }
        Returns: undefined
      }
      promotion_code_uses: {
        Args: { p_promotion_code_id: string }
        Returns: number
      }
      capture_order_gift_cards: {
        Args: { p_order_id: string }
        Returns: number
      }
      release_order_gift_cards: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      refund_order_gift_cards: {
        Args: {
          p_actor?: string
          p_amount: number
          p_key: string
          p_order_id: string
          p_reason?: string
        }
        Returns: Database["public"]["Tables"]["orders"]["Row"]
      }
      record_order_card_refund: {
        Args: { p_card_refunded: number; p_order_id: string }
        Returns: undefined
      }
      set_gift_card_dispute: {
        Args: { p_key: string; p_purchase_id: string; p_status: string }
        Returns: Database["public"]["Tables"]["gift_card_purchases"]["Row"]
      }
      set_gift_card_disabled: {
        Args: {
          p_actor: string
          p_card_id: string
          p_disabled: boolean
          p_key: string
          p_reason: string
        }
        Returns: Database["public"]["Tables"]["gift_cards"]["Row"]
      }
      claim_referral: {
        Args: { p_email: string; p_link_id: string; p_test_mode: boolean }
        Returns: string | null
      }
      clean_gift_reminders: { Args: never; Returns: undefined }
      confirm_gift_reminders: {
        Args: { p_subscriber_id: string }
        Returns: number
      }
      decide_referral: {
        Args: { p_actor: string; p_approve: boolean; p_id: string }
        Returns: string | null
      }
      is_test_gift_card: {
        Args: { p_card_id: string }
        Returns: boolean
      }
      referral_code_email: {
        Args: { p_promotion_code_id: string }
        Returns: string | null
      }
      referral_link_code: {
        Args: { p_email: string; p_new_code: string; p_test_mode: boolean }
        Returns: string | null
      }
      cancel_creator_payout: { Args: { p_payout_id: string }; Returns: boolean }
      confirm_creator_paypal: { Args: { p_token_hash: string }; Returns: string | null }
      creator_balances: {
        Args: { p_creator_id?: string; p_test_mode: boolean }
        Returns: { creator_id: string; paid: number; pending: number; ready: number; sending: number }[]
      }
      count_shared_design: { Args: { p_event: string; p_token: string }; Returns: undefined }
      link_shared_designs: { Args: { p_ids: string[]; p_order_id: string }; Returns: undefined }
      list_shared_designs: {
        Args: { p_limit: number; p_offset: number; p_token: string | null }
        Returns: {
          created_at: string
          id: string
          make_yours: number
          orders: number
          product_name: string | null
          removed_at: string | null
          removed_by: string | null
          shares: number
          source: string
          token: string
          visits: number
        }[]
      }
      shared_design_totals: {
        Args: never
        Returns: { links: number; make_yours: number; orders: number; shares: number; visits: number }[]
      }
      shared_design_sources: {
        Args: never
        Returns: { links: number; make_yours: number; orders: number; shares: number; source: string; visits: number }[]
      }
      customers_corner_brands: { Args: never; Returns: { brand: string; listings: number }[] }
      orphaned_corner_previews: { Args: never; Returns: string[] }
      retire_unused_blog_files: { Args: never; Returns: string[] }
      publish_corner_fee: {
        Args: { p_fee_id: string; p_attempt: number; p_listing: Json }
        Returns: string
      }
      due_corner_fees: { Args: { p_order_id?: string }; Returns: string[] }
      corner_fee_totals: { Args: never; Returns: { paid_with: string; fees: number; amount: number }[] }
      settle_corner_commission: { Args: { p_order_id: string }; Returns: undefined }
      corner_orders_to_settle: { Args: { p_test_mode: boolean }; Returns: string[] }
      record_order_dispute: {
        Args: { p_dispute_id: string; p_payment_id: string; p_status: string }
        Returns: string | null
      }
      corner_balances: {
        Args: { p_owner_id?: string; p_test_mode: boolean }
        Returns: {
          owner_id: string
          pending: number
          ready: number
          sending: number
          paid: number
          credited: number
          in_review: number
        }[]
      }
      corner_design_sales: {
        Args: { p_owner_id?: string; p_test_mode: boolean }
        Returns: {
          listing_id: string | null
          owner_id: string
          sold: number | null
          pending: number
          ready: number
          earned: number
        }[]
      }
      open_corner_payout: {
        Args: { p_actor: string; p_minimum: number; p_owner_id: string }
        Returns: Database["public"]["Tables"]["customers_corner_payouts"]["Row"]
      }
      mark_corner_payout_paid: { Args: { p_actor: string; p_payout_id: string; p_reference: string }; Returns: string | null }
      cancel_corner_payout: { Args: { p_payout_id: string }; Returns: boolean }
      settle_corner_credit: {
        Args: { p_code_encrypted: string; p_code_hash: string; p_code_last4: string; p_owner_id: string }
        Returns: Json
      }
      corner_credits_to_settle: { Args: { p_test_mode: boolean }; Returns: string[] }
      decide_corner_commission: {
        Args: { p_actor: string; p_id: string; p_reason: string | null; p_status: string }
        Returns: string | null
      }
      set_corner_payout_method: {
        Args: {
          p_customer_id: string
          p_expires_at?: string
          p_method: string
          p_paypal_email?: string
          p_test_mode: boolean
          p_token_hash?: string
        }
        Returns: string
      }
      confirm_corner_paypal: { Args: { p_token_hash: string }; Returns: string | null }
      clean_shared_designs: { Args: never; Returns: undefined }
      orphaned_shared_pictures: { Args: never; Returns: string[] }
      creator_click_totals: { Args: { p_creator_id: string }; Returns: { recent: number; total: number }[] }
      creator_orders_to_settle: { Args: { p_rate: number; p_test_mode: boolean }; Returns: string[] }
      delete_old_creator_applications: { Args: never; Returns: number }
      erase_creator: { Args: { p_actor: string; p_creator_id: string }; Returns: undefined }
      mark_creator_payout_paid: {
        Args: { p_actor: string; p_payout_id: string; p_reference: string }
        Returns: string | null
      }
      open_creator_payout: {
        Args: { p_actor: string; p_creator_id: string; p_leaving_minimum: number; p_minimum: number }
        Returns: Database["public"]["Tables"]["creator_payouts"]["Row"]
      }
      record_creator_click: { Args: { p_creator_id: string }; Returns: undefined }
      set_creator_commission_cancelled: {
        Args: { p_actor: string; p_order_id: string; p_reason: string | null }
        Returns: boolean
      }
      settle_creator_commission: {
        Args: { p_order_id: string; p_payable_days: number; p_rate: number }
        Returns: Json
      }
      referral_orders_to_settle: {
        Args: { p_test_mode: boolean }
        Returns: string[]
      }
      remove_gift_reminder: {
        Args: { p_id: string; p_subscriber_id: string }
        Returns: undefined
      }
      request_gift_reminders: {
        Args: { p_dates: Json; p_email: string }
        Returns: Json
      }
      same_inbox: {
        Args: { p_a: string; p_b: string }
        Returns: boolean
      }
      save_gift_reminder: {
        Args: {
          p_day: number | null
          p_id: string | null
          p_label: string | null
          p_month: number | null
          p_occasion: string
          p_subscriber_id: string
        }
        Returns: undefined
      }
      settle_referral: {
        Args: { p_code_encrypted: string; p_code_hash: string; p_code_last4: string; p_order_id: string }
        Returns: Json
      }
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: {
          allowed: boolean
          hits: number
          retry_after_seconds: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database["public"]

export type Tables<T extends keyof DefaultSchema["Tables"]> =
  DefaultSchema["Tables"][T]["Row"]

export type TablesInsert<T extends keyof DefaultSchema["Tables"]> =
  DefaultSchema["Tables"][T]["Insert"]

export type TablesUpdate<T extends keyof DefaultSchema["Tables"]> =
  DefaultSchema["Tables"][T]["Update"]
