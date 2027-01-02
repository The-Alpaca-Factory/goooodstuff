
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "ai_credit_ledger": {
                  Row: {
                    "created_at": string,"credit_spent": boolean | null,"credits": number | null,"expires_at": string | null,"feature": string,"id": string,"kind": string,"neurons_reserved": number | null,"neurons_used": number | null,"settled_at": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"credit_spent"?: boolean | null,"credits"?: number | null,"expires_at"?: string | null,"feature"?: string,"id"?: string,"kind": string,"neurons_reserved"?: number | null,"neurons_used"?: number | null,"settled_at"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"credit_spent"?: boolean | null,"credits"?: number | null,"expires_at"?: string | null,"feature"?: string,"id"?: string,"kind"?: string,"neurons_reserved"?: number | null,"neurons_used"?: number | null,"settled_at"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"booking_promptpay_targets": {
                  Row: {
                    "booking_id": string,"created_at": string,"target": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"created_at"?: string,"target": string,"target_type": string
                  }
                  Update: {
                    "booking_id"?: string,"created_at"?: string,"target"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_promptpay_targets_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "adults": number,"cancellation_policy_snapshot": string,"cancelled_at": string | null,"checked_in_at": string | null,"created_at": string,"guest_contact": string,"guest_name": string,"guest_note": string | null,"guest_user_id": string | null,"id": string,"is_walk_in": boolean,"listing_id": string,"overdue_reminder_sent_at": string | null,"paid_to_previous_qr": boolean,"payment_method": string,"refunded_at": string | null,"rejection_reason": string | null,"seat_count": number | null,"selected_options": NonNullable<Json>,"session_id": string,"slip_check_job_id": string | null,"slip_check_requested_at": string | null,"slip_replaced_at": string | null,"status": string,"studio_id": string,"subtotal": number,"ticket_code": string,"total": number,"transfer_slip_path": string | null,"transfer_slip_ref_hint": string | null,"unit_price_snapshot": number,"updated_at": string,"youth_price_snapshot": number,"youths": number,"booking_guest_email": string | null
                  }
                  ComputedFields: "booking_guest_email"
                  Insert: {
                    "adults"?: number,"cancellation_policy_snapshot": string,"cancelled_at"?: string | null,"checked_in_at"?: string | null,"created_at"?: string,"guest_contact": string,"guest_name": string,"guest_note"?: string | null,"guest_user_id"?: string | null,"id"?: string,"is_walk_in"?: boolean,"listing_id": string,"overdue_reminder_sent_at"?: string | null,"paid_to_previous_qr"?: boolean,"payment_method"?: string,"refunded_at"?: string | null,"rejection_reason"?: string | null,"seat_count"?: never,"selected_options"?: NonNullable<Json>,"session_id": string,"slip_check_job_id"?: string | null,"slip_check_requested_at"?: string | null,"slip_replaced_at"?: string | null,"status": string,"studio_id": string,"subtotal": number,"ticket_code": string,"total": number,"transfer_slip_path"?: string | null,"transfer_slip_ref_hint"?: string | null,"unit_price_snapshot": number,"updated_at"?: string,"youth_price_snapshot"?: number,"youths"?: number
                  }
                  Update: {
                    "adults"?: number,"cancellation_policy_snapshot"?: string,"cancelled_at"?: string | null,"checked_in_at"?: string | null,"created_at"?: string,"guest_contact"?: string,"guest_name"?: string,"guest_note"?: string | null,"guest_user_id"?: string | null,"id"?: string,"is_walk_in"?: boolean,"listing_id"?: string,"overdue_reminder_sent_at"?: string | null,"paid_to_previous_qr"?: boolean,"payment_method"?: string,"refunded_at"?: string | null,"rejection_reason"?: string | null,"seat_count"?: never,"selected_options"?: NonNullable<Json>,"session_id"?: string,"slip_check_job_id"?: string | null,"slip_check_requested_at"?: string | null,"slip_replaced_at"?: string | null,"status"?: string,"studio_id"?: string,"subtotal"?: number,"ticket_code"?: string,"total"?: number,"transfer_slip_path"?: string | null,"transfer_slip_ref_hint"?: string | null,"unit_price_snapshot"?: number,"updated_at"?: string,"youth_price_snapshot"?: number,"youths"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_guest_user_id_fkey"
      columns: ["guest_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "public_listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_studio_id_fkey"
      columns: ["studio_id"]
isOneToOne: false
      referencedRelation: "studios"
      referencedColumns: ["id"]
    }
                  ]
                },"listing_promptpay_qrs": {
                  Row: {
                    "created_at": string,"id": string,"listing_id": string,"qr_url": string,"target": string | null,"target_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"listing_id": string,"qr_url": string,"target"?: string | null,"target_type"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"listing_id"?: string,"qr_url"?: string,"target"?: string | null,"target_type"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "listing_promptpay_qrs_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listing_promptpay_qrs_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "public_listings"
      referencedColumns: ["id"]
    }
                  ]
                },"listings": {
                  Row: {
                    "about": NonNullable<Json>,"cancellation_policy": string,"categories": (string)[],"category": string,"created_at": string,"custom_categories": (string)[],"custom_category_label": string | null,"duration_hours": number,"google_maps_url": string | null,"highlights": (string)[],"host_ids": (string)[],"id": string,"images": NonNullable<Json>,"level": string,"max_group_size": number,"meeting_note": string,"meeting_point": string,"neighborhood": string,"price": number,"pricing_options": NonNullable<Json>,"promptpay_account_name": string | null,"promptpay_id": string | null,"promptpay_qr_url": string | null,"promptpay_target": string | null,"promptpay_target_type": string | null,"rating_avg": number,"review_count": number,"schedule_config": Json | null,"slug": string,"status": string,"studio_id": string,"tagline": string,"title": string,"updated_at": string,"venue_lat": number | null,"venue_lng": number | null,"video": Json | null,"youth_allowed": boolean,"youth_note": string | null,"youth_price": number,"listing_payment_destination": Json | null,"listing_promptpay_qr_id": string | null
                  }
                  ComputedFields: "listing_payment_destination" | "listing_promptpay_qr_id"
                  Insert: {
                    "about"?: NonNullable<Json>,"cancellation_policy"?: string,"categories"?: (string)[],"category": string,"created_at"?: string,"custom_categories"?: (string)[],"custom_category_label"?: string | null,"duration_hours"?: number,"google_maps_url"?: string | null,"highlights"?: (string)[],"host_ids"?: (string)[],"id"?: string,"images"?: NonNullable<Json>,"level"?: string,"max_group_size"?: number,"meeting_note"?: string,"meeting_point"?: string,"neighborhood": string,"price": number,"pricing_options"?: NonNullable<Json>,"promptpay_account_name"?: string | null,"promptpay_id"?: string | null,"promptpay_qr_url"?: string | null,"promptpay_target"?: string | null,"promptpay_target_type"?: string | null,"rating_avg"?: number,"review_count"?: number,"schedule_config"?: Json | null,"slug": string,"status"?: string,"studio_id": string,"tagline"?: string,"title": string,"updated_at"?: string,"venue_lat"?: number | null,"venue_lng"?: number | null,"video"?: Json | null,"youth_allowed"?: boolean,"youth_note"?: string | null,"youth_price"?: number
                  }
                  Update: {
                    "about"?: NonNullable<Json>,"cancellation_policy"?: string,"categories"?: (string)[],"category"?: string,"created_at"?: string,"custom_categories"?: (string)[],"custom_category_label"?: string | null,"duration_hours"?: number,"google_maps_url"?: string | null,"highlights"?: (string)[],"host_ids"?: (string)[],"id"?: string,"images"?: NonNullable<Json>,"level"?: string,"max_group_size"?: number,"meeting_note"?: string,"meeting_point"?: string,"neighborhood"?: string,"price"?: number,"pricing_options"?: NonNullable<Json>,"promptpay_account_name"?: string | null,"promptpay_id"?: string | null,"promptpay_qr_url"?: string | null,"promptpay_target"?: string | null,"promptpay_target_type"?: string | null,"rating_avg"?: number,"review_count"?: number,"schedule_config"?: Json | null,"slug"?: string,"status"?: string,"studio_id"?: string,"tagline"?: string,"title"?: string,"updated_at"?: string,"venue_lat"?: number | null,"venue_lng"?: number | null,"video"?: Json | null,"youth_allowed"?: boolean,"youth_note"?: string | null,"youth_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "listings_studio_id_fkey"
      columns: ["studio_id"]
isOneToOne: false
      referencedRelation: "studios"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "booking_id": string | null,"created_at": string,"event": string,"id": string,"read_at": string | null,"recipient_id": string,"studio_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"created_at"?: string,"event": string,"id"?: string,"read_at"?: string | null,"recipient_id": string,"studio_id"?: string | null
                  }
                  Update: {
                    "booking_id"?: string | null,"created_at"?: string,"event"?: string,"id"?: string,"read_at"?: string | null,"recipient_id"?: string,"studio_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_studio_id_fkey"
      columns: ["studio_id"]
isOneToOne: false
      referencedRelation: "studios"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_detail_reads": {
                  Row: {
                    "listing_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "listing_id": string,"read_at"?: string,"user_id": string
                  }
                  Update: {
                    "listing_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_detail_reads_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_detail_reads_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "public_listings"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_verifications": {
                  Row: {
                    "amount": number | null,"booking_id": string,"checked_at": string,"created_at": string,"id": string,"provider": string,"provider_ref": string | null,"raw_code": string | null,"reason": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"booking_id": string,"checked_at"?: string,"created_at"?: string,"id"?: string,"provider": string,"provider_ref"?: string | null,"raw_code"?: string | null,"reason"?: string | null,"status": string
                  }
                  Update: {
                    "amount"?: number | null,"booking_id"?: string,"checked_at"?: string,"created_at"?: string,"id"?: string,"provider"?: string,"provider_ref"?: string | null,"raw_code"?: string | null,"reason"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_verifications_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "contact_phone_or_line": string | null,"created_at": string,"custom_categories": (string)[],"display_name": string,"email": string | null,"favorite_neighborhoods": (string)[],"id": string,"interests": (string)[],"is_admin": boolean,"language": string | null,"onboarding_completed": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_phone_or_line"?: string | null,"created_at"?: string,"custom_categories"?: (string)[],"display_name"?: string,"email"?: string | null,"favorite_neighborhoods"?: (string)[],"id": string,"interests"?: (string)[],"is_admin"?: boolean,"language"?: string | null,"onboarding_completed"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "contact_phone_or_line"?: string | null,"created_at"?: string,"custom_categories"?: (string)[],"display_name"?: string,"email"?: string | null,"favorite_neighborhoods"?: (string)[],"id"?: string,"interests"?: (string)[],"is_admin"?: boolean,"language"?: string | null,"onboarding_completed"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"device_label": string | null,"endpoint": string,"id": string,"last_used_at": string | null,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"device_label"?: string | null,"endpoint": string,"id"?: string,"last_used_at"?: string | null,"p256dh": string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"device_label"?: string | null,"endpoint"?: string,"id"?: string,"last_used_at"?: string | null,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reviews": {
                  Row: {
                    "booking_id": string,"comment": string,"created_at": string,"id": string,"listing_id": string,"rating": number,"reviewer_name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"comment"?: string,"created_at"?: string,"id"?: string,"listing_id": string,"rating": number,"reviewer_name": string,"user_id": string
                  }
                  Update: {
                    "booking_id"?: string,"comment"?: string,"created_at"?: string,"id"?: string,"listing_id"?: string,"rating"?: number,"reviewer_name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "public_listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_listings": {
                  Row: {
                    "created_at": string,"listing_slug": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"listing_slug": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"listing_slug"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_listings_listing_slug_fkey"
      columns: ["listing_slug"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "saved_listings_listing_slug_fkey"
      columns: ["listing_slug"]
isOneToOne: false
      referencedRelation: "public_listings"
      referencedColumns: ["slug"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "booked_seats": number,"cancel_reason": string | null,"capacity": number,"created_at": string,"ends_at": string,"host_marked_full": boolean,"id": string,"listing_id": string,"starts_at": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booked_seats"?: number,"cancel_reason"?: string | null,"capacity": number,"created_at"?: string,"ends_at": string,"host_marked_full"?: boolean,"id"?: string,"listing_id": string,"starts_at": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "booked_seats"?: number,"cancel_reason"?: string | null,"capacity"?: number,"created_at"?: string,"ends_at"?: string,"host_marked_full"?: boolean,"id"?: string,"listing_id"?: string,"starts_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sessions_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "public_listings"
      referencedColumns: ["id"]
    }
                  ]
                },"studio_schedule_styles": {
                  Row: {
                    "background": string | null,"body_font": string,"date_style": string,"design": string,"highlight": string | null,"ink": string | null,"no_photo": boolean,"note": string,"photo_fade": number,"photo_place": string,"show_full": boolean,"show_names": boolean,"show_prices": boolean,"studio_id": string,"time_format": string,"title_font": string,"title_size": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "background"?: string | null,"body_font": string,"date_style": string,"design": string,"highlight"?: string | null,"ink"?: string | null,"no_photo": boolean,"note": string,"photo_fade": number,"photo_place": string,"show_full": boolean,"show_names": boolean,"show_prices": boolean,"studio_id": string,"time_format": string,"title_font": string,"title_size": number,"updated_at"?: string
                  }
                  Update: {
                    "background"?: string | null,"body_font"?: string,"date_style"?: string,"design"?: string,"highlight"?: string | null,"ink"?: string | null,"no_photo"?: boolean,"note"?: string,"photo_fade"?: number,"photo_place"?: string,"show_full"?: boolean,"show_names"?: boolean,"show_prices"?: boolean,"studio_id"?: string,"time_format"?: string,"title_font"?: string,"title_size"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "studio_schedule_styles_studio_id_fkey"
      columns: ["studio_id"]
isOneToOne: true
      referencedRelation: "studios"
      referencedColumns: ["id"]
    }
                  ]
                },"studios": {
                  Row: {
                    "bio": string,"created_at": string,"custom_categories": (string)[],"default_google_maps_url": string | null,"default_meeting_note": string,"default_meeting_point": string,"default_promptpay_account_name": string | null,"default_promptpay_id": string | null,"default_promptpay_qr_url": string | null,"default_promptpay_target": string | null,"default_promptpay_target_type": string | null,"host_contact": string | null,"hosts": NonNullable<Json>,"id": string,"name": string,"owner_id": string,"photo_url": string | null,"primary_neighborhood": string,"rejection_note": string | null,"slug": string,"social_links": (string)[],"teaching_categories": (string)[],"updated_at": string,"verification_documents": NonNullable<Json>,"verification_link": string | null,"verification_note": string | null,"verification_status": string,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bio"?: string,"created_at"?: string,"custom_categories"?: (string)[],"default_google_maps_url"?: string | null,"default_meeting_note"?: string,"default_meeting_point"?: string,"default_promptpay_account_name"?: string | null,"default_promptpay_id"?: string | null,"default_promptpay_qr_url"?: string | null,"default_promptpay_target"?: string | null,"default_promptpay_target_type"?: string | null,"host_contact"?: string | null,"hosts"?: NonNullable<Json>,"id"?: string,"name": string,"owner_id": string,"photo_url"?: string | null,"primary_neighborhood"?: string,"rejection_note"?: string | null,"slug"?: string,"social_links"?: (string)[],"teaching_categories"?: (string)[],"updated_at"?: string,"verification_documents"?: NonNullable<Json>,"verification_link"?: string | null,"verification_note"?: string | null,"verification_status"?: string,"verified_at"?: string | null
                  }
                  Update: {
                    "bio"?: string,"created_at"?: string,"custom_categories"?: (string)[],"default_google_maps_url"?: string | null,"default_meeting_note"?: string,"default_meeting_point"?: string,"default_promptpay_account_name"?: string | null,"default_promptpay_id"?: string | null,"default_promptpay_qr_url"?: string | null,"default_promptpay_target"?: string | null,"default_promptpay_target_type"?: string | null,"host_contact"?: string | null,"hosts"?: NonNullable<Json>,"id"?: string,"name"?: string,"owner_id"?: string,"photo_url"?: string | null,"primary_neighborhood"?: string,"rejection_note"?: string | null,"slug"?: string,"social_links"?: (string)[],"teaching_categories"?: (string)[],"updated_at"?: string,"verification_documents"?: NonNullable<Json>,"verification_link"?: string | null,"verification_note"?: string | null,"verification_status"?: string,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "studios_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "public_listings": {
                  Row: {
                    "categories": (string)[],"category": string,"created_at": string,"custom_categories": (string)[],"custom_category_label": string | null,"duration_hours": number,"host_ids": (string)[],"id": string,"images": NonNullable<Json>,"max_group_size": number,"meeting_point": string,"neighborhood": string,"price": number,"pricing_options": NonNullable<Json>,"rating_avg": number,"review_count": number,"slug": string,"status": string,"studio_id": string,"tagline": string,"title": string,"youth_allowed": boolean,"youth_price": number
                  }
                  ComputedFields: never
                  Insert: {
                           "categories"?: (string)[] | null,"category"?: string | null,"created_at"?: string | null,"custom_categories"?: (string)[] | null,"custom_category_label"?: string | null,"duration_hours"?: number | null,"host_ids"?: (string)[] | null,"id"?: string | null,"images"?: Json | null,"max_group_size"?: number | null,"meeting_point"?: string | null,"neighborhood"?: string | null,"price"?: number | null,"pricing_options"?: Json | null,"rating_avg"?: number | null,"review_count"?: number | null,"slug"?: string | null,"status"?: string | null,"studio_id"?: string | null,"tagline"?: string | null,"title"?: string | null,"youth_allowed"?: boolean | null,"youth_price"?: number | null
                         }
                        Update: {
                           "categories"?: (string)[] | null,"category"?: string | null,"created_at"?: string | null,"custom_categories"?: (string)[] | null,"custom_category_label"?: string | null,"duration_hours"?: number | null,"host_ids"?: (string)[] | null,"id"?: string | null,"images"?: Json | null,"max_group_size"?: number | null,"meeting_point"?: string | null,"neighborhood"?: string | null,"price"?: number | null,"pricing_options"?: Json | null,"rating_avg"?: number | null,"review_count"?: number | null,"slug"?: string | null,"status"?: string | null,"studio_id"?: string | null,"tagline"?: string | null,"title"?: string | null,"youth_allowed"?: boolean | null,"youth_price"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "listings_studio_id_fkey"
      columns: ["studio_id"]
isOneToOne: false
      referencedRelation: "studios"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "ai_credit_balance":
{ Args: { "p_now": string,"p_user_id": string }; Returns: {
              "credits_left": number,"granted_left": number,"monthly_total": number,"reset_date": string
            }[]
                           },
"assert_booking_rate_limit":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"backfill_booking_promptpay_targets":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"booking_guest_email":
{ Args: { "b": Omit<Database["public"]['Tables']["bookings"]['Row'], Database["public"]['Tables']["bookings"]['ComputedFields']> }; Returns: string
                           },
"booking_option_quantities":
{ Args: { "p_options": Json }; Returns: Json
                           },
"can_read_payment_qr":
{ Args: { "p_name": string }; Returns: boolean
                           },
"claim_slip_check":
{ Args: { "p_booking_id": string }; Returns: string
                           },
"create_free_booking":
{ Args: { "p_adults": number,"p_guest_contact": string,"p_guest_name": string,"p_guest_note"?: string,"p_selected_options"?: Json,"p_session_id": string,"p_youths": number }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_paid_booking":
{ Args: { "p_adults": number,"p_guest_contact": string,"p_guest_name": string,"p_guest_note"?: string,"p_promptpay_qr_id"?: string,"p_selected_options"?: Json,"p_session_id": string,"p_transfer_slip_path": string,"p_transfer_slip_ref_hint"?: string,"p_youths": number }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_empty_user":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"generate_ticket_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_booking_host_contact":
{ Args: { "p_booking_id": string }; Returns: string
                           },
"get_host_payment_details":
{ Args: { "p_listing_ids": (string)[] }; Returns: {
              "destination": Json,"listing_id": string,"own": Json
            }[]
                           },
"get_payment_details":
{ Args: { "p_listing_id": string }; Returns: Json
                           },
"get_studio_private_fields":
{ Args: { "p_studio_ids": (string)[] }; Returns: {
              "host_contact": string,"rejection_note": string,"studio_id": string,"verification_documents": Json,"verification_link": string,"verification_note": string
            }[]
                           },
"guest_cancel_booking":
{ Args: { "p_booking_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"guest_replace_transfer_slip":
{ Args: { "p_booking_id": string,"p_new_path": string,"p_ref_hint"?: string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_add_walk_in_guest":
{ Args: { "p_adults": number,"p_check_in_now"?: boolean,"p_guest_contact": string,"p_guest_name": string,"p_guest_note"?: string,"p_selected_options"?: Json,"p_session_id": string,"p_youths": number }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_approve_booking":
{ Args: { "p_booking_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_cancel_session":
{ Args: { "p_reason": string,"p_session_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: false
        isSetofReturn: true
      } },
"host_check_in_booking":
{ Args: { "p_booking_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_mark_booking_refunded":
{ Args: { "p_booking_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_reject_booking":
{ Args: { "p_booking_id": string,"p_reason": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_remove_session":
{ Args: { "p_session_id": string }; Returns: string
                           },
"host_set_session_full":
{ Args: { "p_marked_full": boolean,"p_session_id": string }; Returns: {
              "booked_seats": number,
"cancel_reason": string | null,
"capacity": number,
"created_at": string,
"ends_at": string,
"host_marked_full": boolean,
"id": string,
"listing_id": string,
"starts_at": string,
"status": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"host_update_session":
{ Args: { "p_capacity": number,"p_ends_at"?: string,"p_session_id": string,"p_starts_at"?: string,"p_status"?: string }; Returns: {
              "booked_seats": number,
"cancel_reason": string | null,
"capacity": number,
"created_at": string,
"ends_at": string,
"host_marked_full": boolean,
"id": string,
"listing_id": string,
"starts_at": string,
"status": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_google_maps_url":
{ Args: { "p_url": string }; Returns: boolean
                           },
"is_safe_listing_image_url":
{ Args: { "p_url": string }; Returns: boolean
                           },
"is_valid_listing_video":
{ Args: { "p_video": Json }; Returns: boolean
                           },
"listing_has_paid_pricing":
{ Args: { "p_price": number,"p_pricing_options": Json }; Returns: boolean
                           },
"listing_image_urls_are_safe":
{ Args: { "p_images": Json }; Returns: boolean
                           },
"listing_payment_destination":
{ Args: { "l": Omit<Database["public"]['Tables']["listings"]['Row'], Database["public"]['Tables']["listings"]['ComputedFields']> }; Returns: Json
                           },
"listing_pricing_options_are_valid":
{ Args: { "p_options": Json }; Returns: boolean
                           },
"listing_promptpay_qr_id":
{ Args: { "l": Omit<Database["public"]['Tables']["listings"]['Row'], Database["public"]['Tables']["listings"]['ComputedFields']> }; Returns: string
                           },
"mark_all_notifications_read":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mark_notification_read":
{ Args: { "p_id": string }; Returns: undefined
                           },
"my_ai_credits":
{ Args: Record<PropertyKey, never>; Returns: {
              "credits_left": number,"granted_left": number,"monthly_total": number,"reset_date": string
            }[]
                           },
"my_booked_studio_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"next_studio_slug":
{ Args: { "p_name": string }; Returns: string
                           },
"payment_qr_object_path":
{ Args: { "p_url": string }; Returns: string
                           },
"payment_qrs_not_copied":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_listing_promptpay_qr":
{ Args: { "p_listing_id": string }; Returns: undefined
                           },
"reserve_ai_credit":
{ Args: { "p_daily_neuron_budget": number,"p_reserve_neurons": number,"p_user_id": string }; Returns: {
              "credits_left": number,"reservation_id": string
            }[]
                           },
"reserve_ai_credit_at":
{ Args: { "p_daily_neuron_budget": number,"p_now": string,"p_reserve_neurons": number,"p_user_id": string }; Returns: {
              "credits_left": number,"reservation_id": string
            }[]
                           },
"resolve_booking_selected_options":
{ Args: { "p_listing_pricing_options": Json,"p_selected_options": Json }; Returns: {
              "selected_options": Json,"subtotal": number,"total_seats": number
            }[]
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_device_label"?: string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"settle_ai_credit":
{ Args: { "p_neurons_used"?: number,"p_reservation_id": string,"p_spend_credit": boolean }; Returns: number
                           },
"settle_ai_credit_at":
{ Args: { "p_neurons_used": number,"p_now": string,"p_reservation_id": string,"p_spend_credit": boolean }; Returns: number
                           },
"slip_ref_active_elsewhere":
{ Args: { "p_except_booking_id"?: string,"p_provider_ref": string }; Returns: boolean
                           },
"slip_ref_conflict":
{ Args: { "p_except_booking_id"?: string,"p_provider_ref": string }; Returns: string
                           },
"slip_ref_in_use":
{ Args: { "p_trans_ref": string }; Returns: boolean
                           },
"studio_has_published_free_listing":
{ Args: { "p_studio_id": string }; Returns: boolean
                           },
"submit_listing_review":
{ Args: { "p_comment"?: string,"p_listing_id": string,"p_rating": number }; Returns: {
              "booking_id": string,
"comment": string,
"created_at": string,
"id": string,
"listing_id": string,
"rating": number,
"reviewer_name": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "reviews"
        isOneToOne: true
        isSetofReturn: false
      } },
"system_confirm_booking":
{ Args: { "p_booking_id": string,"p_verification_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"system_reject_duplicate_slip":
{ Args: { "p_booking_id": string,"p_verification_id": string }; Returns: {
              "adults": number,
"cancellation_policy_snapshot": string,
"cancelled_at": string | null,
"checked_in_at": string | null,
"created_at": string,
"guest_contact": string,
"guest_name": string,
"guest_note": string | null,
"guest_user_id": string | null,
"id": string,
"is_walk_in": boolean,
"listing_id": string,
"overdue_reminder_sent_at": string | null,
"paid_to_previous_qr": boolean,
"payment_method": string,
"refunded_at": string | null,
"rejection_reason": string | null,
"seat_count": number | null,
"selected_options": NonNullable<Json>,
"session_id": string,
"slip_check_job_id": string | null,
"slip_check_requested_at": string | null,
"slip_replaced_at": string | null,
"status": string,
"studio_id": string,
"subtotal": number,
"ticket_code": string,
"total": number,
"transfer_slip_path": string | null,
"transfer_slip_ref_hint": string | null,
"unit_price_snapshot": number,
"updated_at": string,
"youth_price_snapshot": number,
"youths": number
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"system_start_slip_check":
{ Args: { "p_booking_id": string,"p_job_id": string }; Returns: boolean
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
