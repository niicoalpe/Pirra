export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type GroupMode = 'weekly' | 'trip'
export type BetStatus = 'open' | 'closed' | 'resolved'
export type BetOption = 'A' | 'B'
export type ReactionEmoji = '🔥' | '😂' | '💀' | '🤡'
export type LeaveGroupAction = 'left' | 'left_and_transferred' | 'group_deleted'

export interface LeaveGroupResult {
  action: LeaveGroupAction
  new_leader_id: string | null
}

export const REACTION_EMOJIS: readonly ReactionEmoji[] = [
  '🔥',
  '😂',
  '💀',
  '🤡',
] as const

export type Database = {
  public: {
    Tables: {
      groups: {
        Row: {
          id: string
          name: string
          invite_code: string
          created_by: string
          current_week_start: string
          weekly_stake: string
          mode: GroupMode
          trip_ends_at: string | null
          stake_chooser_user_id?: string | null
          stake_chooser_nickname?: string | null
          stake_locked?: boolean
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          invite_code?: string
          created_by: string
          current_week_start?: string
          weekly_stake?: string
          mode?: GroupMode
          trip_ends_at?: string | null
          stake_chooser_user_id?: string | null
          stake_chooser_nickname?: string | null
          stake_locked?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          invite_code?: string
          created_by?: string
          current_week_start?: string
          weekly_stake?: string
          mode?: GroupMode
          trip_ends_at?: string | null
          stake_chooser_user_id?: string | null
          stake_chooser_nickname?: string | null
          stake_locked?: boolean
          created_at?: string
        }
        Relationships: []
      }
      group_members: {
        Row: {
          id: string
          group_id: string
          user_id: string
          nickname: string
          avatar_emoji: string | null
          avatar_url: string | null
          balance: number
          last_rescue_at: string | null
          joined_at?: string
        }
        Insert: {
          id?: string
          group_id: string
          user_id: string
          nickname: string
          avatar_emoji?: string | null
          avatar_url?: string | null
          balance?: number
          last_rescue_at?: string | null
          joined_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          user_id?: string
          nickname?: string
          avatar_emoji?: string | null
          avatar_url?: string | null
          balance?: number
          last_rescue_at?: string | null
          joined_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'group_members_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'groups'
            referencedColumns: ['id']
          },
        ]
      }
      bets: {
        Row: {
          id: string
          group_id: string
          creator_id: string
          title: string
          option_a: string
          option_b: string
          is_daily: boolean
          bonus_pot: number
          closes_at: string
          status: BetStatus
          winner_option: BetOption | null
          proof_image_url: string | null
          resolved_by?: string | null
          expiry_notified_at?: string | null
          vetoed_member_ids: string[]
          veto_payout: number
          created_at: string
        }
        Insert: {
          id?: string
          group_id: string
          creator_id: string
          title: string
          option_a: string
          option_b: string
          is_daily?: boolean
          bonus_pot?: number
          closes_at: string
          status?: BetStatus
          winner_option?: BetOption | null
          proof_image_url?: string | null
          resolved_by?: string | null
          expiry_notified_at?: string | null
          vetoed_member_ids?: string[]
          veto_payout?: number
          created_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          creator_id?: string
          title?: string
          option_a?: string
          option_b?: string
          is_daily?: boolean
          bonus_pot?: number
          closes_at?: string
          status?: BetStatus
          winner_option?: BetOption | null
          proof_image_url?: string | null
          resolved_by?: string | null
          expiry_notified_at?: string | null
          vetoed_member_ids?: string[]
          veto_payout?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'bets_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'groups'
            referencedColumns: ['id']
          },
        ]
      }
      wagers: {
        Row: {
          id: string
          bet_id: string
          user_id: string
          chosen_option: BetOption
          amount: number
          created_at: string
        }
        Insert: {
          id?: string
          bet_id: string
          user_id: string
          chosen_option: BetOption
          amount: number
          created_at?: string
        }
        Update: {
          id?: string
          bet_id?: string
          user_id?: string
          chosen_option?: BetOption
          amount?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'wagers_bet_id_fkey'
            columns: ['bet_id']
            isOneToOne: false
            referencedRelation: 'bets'
            referencedColumns: ['id']
          },
        ]
      }
      bet_reactions: {
        Row: {
          id: string
          bet_id: string
          user_id: string
          emoji: ReactionEmoji
          created_at: string
        }
        Insert: {
          id?: string
          bet_id: string
          user_id: string
          emoji: ReactionEmoji
          created_at?: string
        }
        Update: {
          id?: string
          bet_id?: string
          user_id?: string
          emoji?: ReactionEmoji
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'bet_reactions_bet_id_fkey'
            columns: ['bet_id']
            isOneToOne: false
            referencedRelation: 'bets'
            referencedColumns: ['id']
          },
        ]
      }
      weekly_history: {
        Row: {
          id: string
          group_id: string
          week_start: string
          winner_nickname: string
          winner_balance: number
          loser_nickname: string
          loser_balance: number
          created_at: string
        }
        Insert: {
          id?: string
          group_id: string
          week_start: string
          winner_nickname: string
          winner_balance: number
          loser_nickname: string
          loser_balance: number
          created_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          week_start?: string
          winner_nickname?: string
          winner_balance?: number
          loser_nickname?: string
          loser_balance?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'weekly_history_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'groups'
            referencedColumns: ['id']
          },
        ]
      }
      push_subscriptions: {
        Row: {
          id: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          endpoint?: string
          p256dh?: string
          auth?: string
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_group_member: {
        Args: {
          p_group_id: string
        }
        Returns: boolean
      }
      user_has_wager_on_bet: {
        Args: {
          p_bet_id: string
        }
        Returns: boolean
      }
      create_bet: {
        Args: {
          p_group_id: string
          p_title: string
          p_option_a: string
          p_option_b: string
          p_closes_at: string
          p_is_daily?: boolean
          p_vetoed_member_ids?: string[]
        }
        Returns: Database['public']['Tables']['bets']['Row']
      }
      place_wager: {
        Args: {
          p_bet_id: string
          p_option: BetOption
          p_amount: number
        }
        Returns: Database['public']['Tables']['wagers']['Row']
      }
      resolve_bet: {
        Args: {
          p_bet_id: string
          p_winner_option: BetOption
          p_proof_url?: string | null
        }
        Returns: Database['public']['Tables']['bets']['Row']
      }
      claim_daily_rescue: {
        Args: {
          p_group_id: string
        }
        Returns: Database['public']['Tables']['group_members']['Row']
      }
      check_and_reset_week: {
        Args: {
          p_group_id: string
        }
        Returns: boolean
      }
      create_group_with_member: {
        Args: {
          p_name: string
          p_nickname: string
          p_mode?: GroupMode
          p_trip_ends_at?: string | null
        }
        Returns: Database['public']['Tables']['groups']['Row']
      }
      join_group_by_code: {
        Args: {
          p_invite_code: string
          p_nickname: string
        }
        Returns: Database['public']['Tables']['groups']['Row']
      }
      update_group_stake: {
        Args: {
          p_group_id: string
          p_stake: string
        }
        Returns: Database['public']['Tables']['groups']['Row']
      }
      spin_group_stake_chooser: {
        Args: {
          p_group_id: string
          p_candidate_user_id?: string | null
          p_candidate_nickname?: string | null
        }
        Returns: {
          chooser_user_id: string
          chooser_nickname: string
          already_chosen: boolean
        }
      }
      update_member_profile: {
        Args: {
          p_group_id: string
          p_nickname: string
          p_avatar_emoji?: string | null
          p_avatar_url?: string | null
        }
        Returns: Database['public']['Tables']['group_members']['Row']
      }
      get_group_bet_participant_counts: {
        Args: {
          p_group_id: string
        }
        Returns: {
          bet_id: string
          participant_count: number
        }[]
      }
      leave_group: {
        Args: {
          p_group_id: string
        }
        Returns: LeaveGroupResult
      }
      delete_group: {
        Args: {
          p_group_id: string
        }
        Returns: {
          action: 'group_deleted'
        }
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

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert']
export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update']

export type Group = Tables<'groups'>
export type GroupMember = Tables<'group_members'>
export type Bet = Tables<'bets'>
export type Wager = Tables<'wagers'>
export type BetReaction = Tables<'bet_reactions'>
export type WeeklyHistory = Tables<'weekly_history'>
export type PushSubscriptionRow = Tables<'push_subscriptions'>
