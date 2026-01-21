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
  VerificationSuccessScreen: undefined;
  SelectLanguageScreen: { fromSettings?: boolean };

  // Profile Related Screens
  SettingsScreen: undefined;
  HelpAndFeedbackScreen: undefined;
  CoinPurchase: undefined;
  ProfilePictureScreen: { imageUri?: string };
  MembershipScreen: undefined;

  // Help & Support Screens
  HelpAndFeedback: undefined;
  FAQScreen: undefined;
  SupportTicketScreen: undefined;
  MyTicketsScreen: undefined;
  TicketDetailsScreen: undefined;
};

export type TabParamList = {
  Home: undefined;
  'My List': { initialTab?: 'following' | 'history' | 'reserved' } | undefined;
  Profile: undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
