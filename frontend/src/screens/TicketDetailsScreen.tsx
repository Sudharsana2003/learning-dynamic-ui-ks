import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  StatusBar,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { RootStackParamList } from '../types/navigation';
import { getTicketById, SupportTicket } from '@/api/ticket';

import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import Logo from '@/assets/topBar/Logo.svg';
import GreenCircle from '@/assets/tickets/green_circle.svg';
import BlueCircle from '@/assets/tickets/blue_circle.svg';
import Tick from '@/assets/tickets/tick.svg';
import SendArrowIcon from '@/assets/tickets/arrow.svg';
import PlusIcon from '@/assets/tickets/plus.svg';

const getStatusColor = (status: string) => {
  switch (status) {
    case 'OPEN':
      return { color: '#00A63E', bgColor: '#DCFCE7' };
    case 'IN_PROGRESS':
      return { color: '#155DFC', bgColor: '#DBEAFE' };
    case 'RESOLVED':
      return { color: '#00A63E', bgColor: '#DCFCE7' };
    case 'CLOSED':
      return { color: '#666', bgColor: '#E5E5E5' };
    default:
      return { color: '#155DFC', bgColor: '#DBEAFE' };
  }
};

const getStatusType = (status: string): 'success' | 'pending' => {
  return status === 'RESOLVED' || status === 'CLOSED' ? 'success' : 'pending';
};

const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

type TicketDetailsScreenRouteProp = RouteProp<RootStackParamList, 'TicketDetailsScreen'>;
type TicketDetailsScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'TicketDetailsScreen'
>;

const TicketDetailsScreen: React.FC = () => {
  const navigation = useNavigation<TicketDetailsScreenNavigationProp>();
  const route = useRoute<TicketDetailsScreenRouteProp>();
  const { ticketId } = route.params;
  const scrollRef = useRef<ScrollView>(null);

  const [ticketData, setTicketData] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [indicatorOffset, setIndicatorOffset] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const trackVerticalPadding = 40;
  const actualTrackHeight = containerHeight - trackVerticalPadding;

  const handleHeight =
    contentHeight > 0 ? Math.max(30, (containerHeight / contentHeight) * actualTrackHeight) : 40;

  const scrollHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const totalScrollableDistance = contentSize.height - layoutMeasurement.height;

    if (totalScrollableDistance > 0) {
      const scrollFraction = contentOffset.y / totalScrollableDistance;
      const maxHandleTravel = actualTrackHeight - handleHeight;
      setIndicatorOffset(scrollFraction * maxHandleTravel);
    }
  };

  useEffect(() => {
    const fetchTicketDetails = async () => {
      try {
        setLoading(true);
        const data = await getTicketById(ticketId);
        setTicketData(data);
      } catch (error) {
        console.error('Failed to fetch ticket details:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchTicketDetails();
  }, [ticketId]);

  useEffect(() => {
    const showListener = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardOpen(true);
      scrollRef.current?.scrollToEnd({ animated: true });
    });

    const hideListener = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardOpen(false);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      });
    });

    return () => {
      showListener.remove();
      hideListener.remove();
    };
  }, []);

  /** ================= FOOTER ================= */
  const Footer = (
    <View style={styles.footerSection}>
      <GlobalText style={styles.footerNote}>
        A customer service representative will reply within 24 hours.
      </GlobalText>

      <View style={styles.chatBarLayout}>
        <Pressable
          style={styles.inputWrapper}
          onPress={() => navigation.navigate('ChatScreen', { ticketId })}
        >
          <TextInput
            placeholder="Add a comment..."
            placeholderTextColor="#999"
            style={styles.textInput}
            editable={false}
            pointerEvents="none"
          />
        </Pressable>

        <Pressable
          style={styles.sendButton}
          onPress={() => navigation.navigate('ChatScreen', { ticketId })}
        >
          <SendArrowIcon width={scaleSize(22)} height={scaleSize(22)} />
        </Pressable>

        {/* Temporarily hidden - Image upload button */}
        {/* <Pressable style={styles.plusButton}>
          <PlusIcon width={scaleSize(22)} height={scaleSize(22)} />
        </Pressable> */}
      </View>
    </View>
  );

  /** ================= MAIN CONTENT ================= */
  const MainContent = loading ? (
    <View style={styles.loadingContainer}>
      <ActivityIndicator size="large" color="#CF2E4E" />
      <GlobalText style={styles.loadingText}>Loading ticket details...</GlobalText>
    </View>
  ) : !ticketData ? (
    <View style={styles.loadingContainer}>
      <GlobalText style={styles.errorText}>Failed to load ticket details</GlobalText>
    </View>
  ) : (
    <ScrollView
      ref={scrollRef}
      style={styles.mainPageScroll}
      contentContainerStyle={[
        styles.mainPageScrollContent,
        Platform.OS === 'android' && { paddingBottom: 120 },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      scrollEnabled={keyboardOpen}
    >
      {/* STATUS TIMELINE */}
      <View style={styles.timelineCard}>
        <GlobalText style={styles.timelineTitle}>Status Timeline</GlobalText>

        {ticketData.status_history &&
          ticketData.status_history.map((historyItem) => {
            const { color, bgColor } = getStatusColor(historyItem.status);
            const type = getStatusType(historyItem.status);

            return (
              <View key={historyItem.id} style={styles.statusRowContainer}>
                <View style={styles.statusRow}>
                  <View style={[styles.outerCircle, { backgroundColor: bgColor }]}>
                    {type === 'success' ? (
                      <View style={styles.iconCenterer}>
                        <GreenCircle width={20} height={20} />
                        <View style={styles.tickWrapper}>
                          <Tick width={14} height={14} />
                        </View>
                      </View>
                    ) : (
                      <View style={styles.iconCenterer}>
                        <BlueCircle width={20} height={20} />
                        <View style={styles.exclamationWrapper}>
                          <View style={styles.exclamationLine} />
                          <View style={styles.exclamationDot} />
                        </View>
                      </View>
                    )}
                  </View>

                  <View style={styles.textGroup}>
                    <GlobalText style={styles.mainStatusText}>{historyItem.description}</GlobalText>
                    <GlobalText style={styles.subStatusText}>
                      {formatDate(historyItem.created_at)}
                    </GlobalText>
                  </View>
                </View>
              </View>
            );
          })}
      </View>

      {/* DETAILS CARD */}
      <View
        style={styles.detailsCardContainer}
        onLayout={(e: LayoutChangeEvent) => setContainerHeight(e.nativeEvent.layout.height)}
      >
        {contentHeight > containerHeight && (
          <View style={styles.customScrollTrack}>
            <View
              style={[
                styles.customScrollHandle,
                { height: handleHeight, transform: [{ translateY: indicatorOffset }] },
              ]}
            />
          </View>
        )}

        <ScrollView
          showsVerticalScrollIndicator={false}
          scrollEnabled={!keyboardOpen}
          onScroll={scrollHandler}
          onContentSizeChange={(_, h) => setContentHeight(h)}
          scrollEventThrottle={16}
          contentContainerStyle={styles.detailsInternalPadding}
          bounces={false}
          overScrollMode="never"
        >
          {ticketData.feedback_id && (
            <View style={styles.detailItem}>
              <GlobalText style={styles.detailLabel}>Feedback ID</GlobalText>
              <GlobalText style={styles.detailValue}>{ticketData.feedback_id}</GlobalText>
            </View>
          )}

          <View style={styles.detailItem}>
            <GlobalText style={styles.detailLabel}>Issue Type</GlobalText>
            <GlobalText style={styles.detailValue}>{ticketData.issue_category_name}</GlobalText>
          </View>

          <View style={styles.detailItem}>
            <GlobalText style={styles.detailLabel}>Description</GlobalText>
            <GlobalText style={styles.detailValue}>{ticketData.ticket_description}</GlobalText>
          </View>

          {ticketData.images && ticketData.images.length > 0 && (
            <View style={styles.detailItem}>
              <GlobalText style={styles.detailLabel}>Uploaded Images</GlobalText>
              {ticketData.images.map((img, idx) => (
                <Image
                  key={img.id}
                  source={{ uri: img.image_url }}
                  style={[styles.imagePlaceholder, idx > 0 && { marginTop: 8 }]}
                  resizeMode="cover"
                />
              ))}
            </View>
          )}

          <View style={styles.detailItem}>
            <GlobalText style={styles.detailLabel}>Email</GlobalText>
            <GlobalText style={styles.detailValue}>{ticketData.email}</GlobalText>
          </View>
        </ScrollView>
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <StatusBar barStyle="light-content" />

      {/* ================= HEADER ================= */}
      <View style={styles.fixedHeader}>
        <View style={styles.logoContainer}>
          <Logo width={scaleSize(26)} height={scaleSize(36)} />
        </View>

        <Pressable style={styles.header} onPress={() => navigation.goBack()}>
          <View style={styles.headerRow}>
            <LeftArrow width={scaleSize(8)} height={scaleSize(14)} />
            <GlobalText style={[typography.heading1, styles.title]}>Ticket Details</GlobalText>
          </View>

          <GlobalText style={styles.subtitle}>Track your support request</GlobalText>
        </Pressable>
      </View>

      {/* PLATFORM-SAFE LAYOUT */}
      {Platform.OS === 'android' ? (
        <KeyboardAvoidingView style={styles.keyboardContainer} behavior="height">
          {MainContent}
          {Footer}
        </KeyboardAvoidingView>
      ) : (
        <>
          <KeyboardAvoidingView
            style={styles.keyboardContainer}
            behavior="padding"
            keyboardVerticalOffset={0}
          >
            {MainContent}
          </KeyboardAvoidingView>

          <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={90}>
            {Footer}
          </KeyboardAvoidingView>
        </>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0f0f0f' },
  fixedHeader: {
    paddingHorizontal: scaleSize(20),
    paddingTop: scaleSize(30),
    backgroundColor: '#0f0f0f',
    zIndex: 10,
  },
  keyboardContainer: { flex: 1 },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: scaleSize(20),
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: scaleSize(16),
    marginTop: scaleSize(16),
  },
  errorText: {
    color: '#CF2E4E',
    fontSize: scaleSize(16),
    textAlign: 'center',
  },
  mainPageScroll: { flex: 1 },
  mainPageScrollContent: { paddingHorizontal: scaleSize(20), paddingBottom: 20 },
  logoContainer: { alignSelf: 'flex-start', marginBottom: scaleSize(16) },
  header: { marginBottom: scaleSize(15) },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: scaleSize(8) },
  title: { color: '#FFFFFF' },
  subtitle: {
    color: '#FFFFFF',
    fontSize: scaleSize(14),
    marginTop: scaleSize(8),
    marginLeft: scaleSize(16),
  },
  timelineCard: {
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#F3E8FF',
    padding: 16,
    marginBottom: 16,
    marginTop: 4,
  },
  timelineTitle: { fontSize: 20, color: '#FFFFFF', fontWeight: '700', marginBottom: 8 },
  statusRowContainer: { marginBottom: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  outerCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconCenterer: { justifyContent: 'center', alignItems: 'center', position: 'relative' },
  exclamationWrapper: { position: 'absolute', alignItems: 'center' },
  exclamationLine: {
    width: 2,
    height: 6,
    backgroundColor: '#155DFC',
    borderRadius: 1,
    marginBottom: 1.5,
  },
  exclamationDot: { width: 2, height: 2, backgroundColor: '#155DFC', borderRadius: 1 },
  textGroup: { marginLeft: 12 },
  mainStatusText: { fontSize: 16, color: '#FFFFFF', fontWeight: '400' },
  subStatusText: { fontSize: 14, color: '#FFFFFF' },
  detailsCardContainer: {
    minHeight: 200,
    maxHeight: 280,
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#F3E8FF',
    overflow: 'hidden',
    position: 'relative',
    flexShrink: 1,
  },
  detailsInternalPadding: { padding: 16 },
  customScrollTrack: { position: 'absolute', right: 6, top: 16, bottom: 16, width: 6, zIndex: 10 },
  customScrollHandle: { width: 6, backgroundColor: '#949494', borderRadius: 3, minHeight: 20 },
  detailItem: { marginBottom: 16 },
  detailLabel: { color: '#FFFFFF', fontSize: 14, marginBottom: 6 },
  detailValue: { fontSize: 16, color: '#FFFFFF', fontWeight: '500' },
  imageContainer: { marginTop: 12 },
  imagePlaceholder: {
    width: 100,
    height: 120,
    backgroundColor: '#333',
    borderRadius: 8,
    marginTop: 8,
  },
  footerSection: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 32,
    backgroundColor: '#0f0f0f',
  },
  footerNote: { textAlign: 'center', color: '#FFFFFF', fontSize: 13, marginBottom: 16 },
  chatBarLayout: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  plusButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  inputWrapper: {
    flex: 1,
    height: 44,
    backgroundColor: '#FFF',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  textInput: { flex: 1, paddingHorizontal: 12, color: '#000', fontSize: 14 },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tickWrapper: {
    position: 'absolute',
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    transform: [{ translateX: 2 }, { translateY: -2 }],
    zIndex: 10,
  },
});

export default TicketDetailsScreen;
