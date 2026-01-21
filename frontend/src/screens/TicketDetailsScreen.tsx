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
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';

import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import Logo from '@/assets/topBar/Logo.svg';
import GreenCircle from '@/assets/tickets/green_circle.svg';
import BlueCircle from '@/assets/tickets/blue_circle.svg';
import Tick from '@/assets/tickets/tick.svg';
import SendArrowIcon from '@/assets/tickets/arrow.svg';
import PlusIcon from '@/assets/tickets/plus.svg';

interface StatusItem {
  id: string;
  title: string;
  subtitle: string;
  color: string;
  bgColor: string;
  type: 'success' | 'pending';
}

interface DetailItem {
  label: string;
  value: string;
  imageUrl?: string;
}

const STATUS_TIMELINE: StatusItem[] = [
  {
    id: '1',
    title: 'Ticket Submitted',
    subtitle: 'November 7, 2025',
    color: '#00A63E',
    bgColor: '#DCFCE7',
    type: 'success',
  },
  {
    id: '2',
    title: 'Under Review',
    subtitle: 'Support team is investigating',
    color: '#155DFC',
    bgColor: '#DBEAFE',
    type: 'pending',
  },
];

const FEEDBACK_DETAILS: DetailItem[] = [
  { label: 'Feedback ID', value: 'TXN8472639' },
  { label: 'User Name', value: 'John Doe' },
  { label: 'Email', value: 'john.doe@example.com' },
  { label: 'Issue Type', value: 'Payment Error' },
  { label: 'Status', value: 'Pending' },
  { label: 'Submitted On', value: 'January 14, 2026' },
  { label: 'Priority', value: 'High' },
  { label: 'Assigned Agent', value: 'Jane Smith' },
  { label: 'Department', value: 'Support' },
  { label: 'Last Updated', value: 'January 14, 2026, 10:30 AM' },
  {
    label: 'Episode Number',
    value: 'EP123',
    imageUrl: 'https://images.pexels.com/photos/56866/garden-rose-red-pink-56866.jpeg',
  },
  { label: 'Comments', value: 'User reported an issue with payment gateway.' },
];

const TicketDetailsScreen: React.FC = () => {
  const navigation = useNavigation();
  const scrollRef = useRef<ScrollView>(null);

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
        <View style={styles.inputWrapper}>
          <TextInput
            placeholder="Add a comment..."
            placeholderTextColor="#999"
            style={styles.textInput}
          />
        </View>

        <Pressable
          style={styles.sendButton}
          onPress={() => navigation.navigate('ChatScreen' as never)}
        >
          <SendArrowIcon width={scaleSize(22)} height={scaleSize(22)} />
        </Pressable>

        <Pressable style={styles.plusButton}>
          <PlusIcon width={scaleSize(22)} height={scaleSize(22)} />
        </Pressable>
      </View>
    </View>
  );

  /** ================= MAIN CONTENT ================= */
  const MainContent = (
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

        {STATUS_TIMELINE.map((item) => (
          <View key={item.id} style={styles.statusRowContainer}>
            <View style={styles.statusRow}>
              <View style={[styles.outerCircle, { backgroundColor: item.bgColor }]}>
                {item.type === 'success' ? (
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
                <GlobalText style={styles.mainStatusText}>{item.title}</GlobalText>
                <GlobalText style={styles.subStatusText}>{item.subtitle}</GlobalText>
              </View>
            </View>
          </View>
        ))}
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
          {FEEDBACK_DETAILS.map((detail, idx) => (
            <View key={idx} style={styles.detailItem}>
              <GlobalText style={styles.detailLabel}>{detail.label}</GlobalText>
              <GlobalText style={styles.detailValue}>{detail.value}</GlobalText>

              {detail.imageUrl && (
                <View style={styles.imageContainer}>
                  <GlobalText style={styles.detailLabel}>Uploaded Image</GlobalText>
                  <Image
                    source={{ uri: detail.imageUrl }}
                    style={styles.imagePlaceholder}
                    resizeMode="cover"
                  />
                </View>
              )}
            </View>
          ))}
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
