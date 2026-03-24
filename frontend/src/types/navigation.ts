export type RootStackParamList = {
  // Tab Navigator
  Root: undefined;

  // Auth Screens
  PhoneNumber: undefined;
  AddUserInfoScreen: {
    phoneNumber?: string;
    countryCode?: string;
    email?: string;
    accessToken?: string;
    prefillName?: string;
  };
  OtpVerificationScreen: { phoneNumber: string };

  // Main App Screens
  Home: undefined;
  Search: undefined;
  VideoFeedScreen: { showId: number };
  EpisodeEntryScreen: { episodeId: number };
  TrailerEntryScreen: { trailerId: number; showId?: number };
  VerificationSuccessScreen: undefined;
  SelectLanguageScreen: { fromSettings?: boolean };

  // Profile Related Screens
  SettingsScreen: undefined;
  HelpAndFeedbackScreen: undefined;
  CoinPurchase: undefined;
  ProfilePictureScreen: { imageUri?: string };
  MyWalletScreen: undefined;
  MembershipScreen: undefined;
  TransactionHistoryScreen: undefined;
  ConsumptionRecordsScreen: undefined;
  RewardsScreen: undefined;
  RewardCoinsHistoryScreen: undefined;
  MembershipList: undefined;
  DetailedMembershipScreen: {
    /**
     * Display-formatted plan data for UI rendering.
     * Created by formatPlanForDisplay() in MembershipScreen/MembershipList.
     */
    plan: {
      id: string; // Plan ID as string (formatted for display)
      title: string; // Plan name (e.g., "Monthly Premium")
      desc: string; // Description text for UI
      price: string; // Formatted price with symbol and period (e.g., "₹299/month")
      priceValue: string; // Formatted price without period (e.g., "₹299")
      duration: string; // Duration label (e.g., "month", "year", "")
      strike?: string; // Strikethrough price for discounts
      autoRenew: string; // Auto-renew text (e.g., "Auto renew- Cancel anytime")
      /**
       * Original API response from SubscriptionPlan.
       * Used for purchase flow via SubscriptionService.purchaseSubscription().
       * Contains raw values needed for RevenueCat integration.
       */
      subscriptionPlan?: {
        id: number; // API plan ID (numeric)
        name: string; // Raw plan name from API
        description: string; // Raw description from API
        price: string; // Raw price value (e.g., "299")
        currency: string; // Currency code (e.g., "INR")
        billing_period: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'lifetime';
        billing_period_display: string; // Human-readable period
        monthly_coin_grant: number; // Coins granted per month
        ad_free: boolean; // Ad-free benefit
        early_access: boolean; // Early access benefit
        exclusive_content: boolean; // Exclusive content benefit
        revenuecat_product_id: string; // RevenueCat product identifier
        revenuecat_entitlement_id: string; // RevenueCat entitlement identifier
        is_active: boolean; // Whether plan is available for purchase
      };
    };
  };

  // Manage active subscription
  ManageMembershipScreen: undefined;

  // Genre Screen
  GenreScreen: { genreId: number; genreName: string };

  // Festival Offer Screen
  FestivalOfferScreen: undefined;

  // Referral Screen
  ReferralScreen: undefined;
  WeekendPassScreen: undefined;

  // Help & Support Screens
  HelpAndFeedback: undefined;
  FAQScreen: undefined;
  SupportTicketScreen: undefined;
  MyTicketsScreen: undefined;
  TicketDetailsScreen: { ticketId: number };
  ChatScreen: { ticketId: number };
};

export type TabParamList = {
  Home: undefined;
  Explore: { trailerId?: number; showId?: number } | undefined;
  'My List': { initialTab?: 'following' | 'history' | 'reserved' } | undefined;
  Profile: undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
