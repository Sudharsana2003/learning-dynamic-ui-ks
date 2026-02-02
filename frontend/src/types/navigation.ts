export type RootStackParamList = {
  // Tab Navigator
  Root: undefined;

  // Auth Screens
  PhoneNumber: undefined;
  AddUserInfoScreen: undefined;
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
  MembershipList: undefined;
  DetailedMembershipScreen: {
    plan: {
      id: string;
      title: string;
      desc: string;
      price: string;
      priceValue: string;
      duration: string;
      strike?: string;
      autoRenew: string;
    };
  };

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
