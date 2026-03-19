import React, { useState, useEffect, useRef } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
  Animated,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { GlobalText } from '../components/common/GlobalText';
import { scaleSize } from '../utils/responsiveUtils';
import { typography } from '../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';
import { RootStackParamList } from '../types/navigation';
import {
  getTicketById,
  getTicketMessages,
  sendTicketMessage,
  resolveTicket,
  SupportTicket,
  TicketMessage,
} from '@/api/ticket';
import { trackScreenView, trackEvent } from '@/services/posthog';

import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import { KS_LOGO } from '@/constants/logos';
import SendArrowIcon from '@/assets/tickets/arrow.svg';
import PlusIcon from '@/assets/tickets/plus.svg';
import UnresolvedIcon from '@/assets/tickets/unResolved.svg';
import ResolvedIcon from '@/assets/tickets/Resolved.svg';
import SupportAvatarIcon from '@/assets/tickets/support_avatar.svg';

type ChatScreenRouteProp = RouteProp<RootStackParamList, 'ChatScreen'>;

interface DisplayMessage {
  id: string;
  sender: 'System' | 'Time' | 'User' | 'Support';
  content: string;
  userInitial?: string;
  time?: string;
  image?: string;
  isLastSupportMessage?: boolean;
}

const ChatScreen: React.FC = () => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<ChatScreenRouteProp>();
  const { ticketId } = route.params;
  const scrollViewRef = useRef<ScrollView>(null);

  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [userInitial, setUserInitial] = useState('U');
  const [isImagePreviewVisible, setIsImagePreviewVisible] = useState(false);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [inputHeight, setInputHeight] = useState(scaleSize(44)); // Dynamic input height

  // Custom scroll indicator for input
  const scrollBarTranslateY = useRef(new Animated.Value(0)).current;
  const scrollBarOpacity = useRef(new Animated.Value(0)).current;
  const [scrollBarHeight, setScrollBarHeight] = useState(scaleSize(20));
  const [isInputScrollable, setIsInputScrollable] = useState(false);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentHeightRef = useRef(0);
  const MAX_INPUT_HEIGHT = scaleSize(120);
  // Wrapper padding (top+bottom): scaleSize(6)*2 = scaleSize(12)
  const TRACK_HEIGHT = MAX_INPUT_HEIGHT - scaleSize(12);
  // TextInput visible text area: maxHeight scaleSize(108) minus its own paddingVertical scaleSize(6)*2
  const VISIBLE_TEXT_HEIGHT = scaleSize(108) - scaleSize(12);

  const flashScrollBar = () => {
    scrollBarOpacity.setValue(1);
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = setTimeout(() => {
      Animated.timing(scrollBarOpacity, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }).start();
    }, 1200);
  };

  const handleInputScroll = (event: any) => {
    const scrollY = event.nativeEvent.contentOffset?.y ?? 0;
    const contentHeight = contentHeightRef.current;
    if (contentHeight <= VISIBLE_TEXT_HEIGHT) return;

    const ratio = VISIBLE_TEXT_HEIGHT / contentHeight;
    const barH = Math.max(scaleSize(16), ratio * TRACK_HEIGHT);
    setScrollBarHeight(barH);

    const maxScroll = contentHeight - VISIBLE_TEXT_HEIGHT;
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
    scrollBarTranslateY.setValue(progress * (TRACK_HEIGHT - barH));
    flashScrollBar();
  };

  // Scroll to bottom when keyboard opens
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    });

    return () => showSub.remove();
  }, []);

  useEffect(() => {
    return () => {
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    trackScreenView('Chat Screen');
    fetchData();
  }, [ticketId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [ticketData, messagesData] = await Promise.all([
        getTicketById(ticketId),
        getTicketMessages(ticketId),
      ]);

      setTicket(ticketData);

      // Get user's first initial
      if (ticketData.name) {
        setUserInitial(ticketData.name.charAt(0).toUpperCase());
      } else if (ticketData.user_name) {
        setUserInitial(ticketData.user_name.charAt(0).toUpperCase());
      }

      // Transform messages to display format
      const displayMessages = transformMessages(messagesData.messages || []);
      setMessages(displayMessages);

      // Scroll to bottom after messages load
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (error) {
      console.error('Failed to fetch chat data:', error);
      Alert.alert(t('chat_screen.error'), t('chat_screen.failed_to_load_messages'));
    } finally {
      setLoading(false);
    }
  };

  const transformMessages = (apiMessages: TicketMessage[]): DisplayMessage[] => {
    const displayMessages: DisplayMessage[] = [];

    // Add system message at the start
    displayMessages.push({
      id: 'system',
      sender: 'System',
      content: t('chat_screen.system_message'),
    });

    // Group messages by date and add timestamps
    let lastDate = '';
    const sortedMessages = [...apiMessages].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    // Find the last support message index
    let lastSupportMessageIndex = -1;
    for (let i = sortedMessages.length - 1; i >= 0; i--) {
      if (sortedMessages[i].sender_type === 'SUPPORT') {
        lastSupportMessageIndex = i;
        break;
      }
    }

    sortedMessages.forEach((msg, index) => {
      const msgDate = new Date(msg.created_at);
      const dateStr = msgDate.toLocaleDateString('en-US', {
        month: '2-digit',
        day: '2-digit',
        year: 'numeric',
      });
      const timeStr = msgDate.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });

      // Add date separator if date changed
      if (dateStr !== lastDate) {
        displayMessages.push({
          id: `time-${msg.id}`,
          sender: 'Time',
          content: `${dateStr} ${timeStr}`,
        });
        lastDate = dateStr;
      }

      // Add the message
      displayMessages.push({
        id: msg.id.toString(),
        sender: msg.sender_type === 'USER' ? 'User' : 'Support',
        content: msg.message || '',
        userInitial: msg.sender_type === 'USER' ? userInitial : undefined,
        time: timeStr,
        image: msg.image_url || undefined,
        isLastSupportMessage: msg.sender_type === 'SUPPORT' && index === lastSupportMessageIndex,
      });
    });

    return displayMessages;
  };

  const handleImagePick = async () => {
    try {
      const ImagePicker = await import('expo-image-picker');
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          t('chat_screen.permission_required'),
          t('chat_screen.photo_library_permission')
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 1,
        base64: false,
      });

      if (!result.canceled && result.assets[0]) {
        setSelectedImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Image picker error:', error);
      Alert.alert(t('chat_screen.error'), t('chat_screen.failed_to_pick_image'));
    }
  };

  const handleSendMessage = async () => {
    if ((!message.trim() && !selectedImage) || sending) {
      return;
    }

    const messageText = message.trim();
    const imageUri = selectedImage;

    try {
      setSending(true);

      const tempMessage: DisplayMessage = {
        id: `temp-${Date.now()}`,
        sender: 'User',
        content: messageText,
        userInitial,
        time: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        image: imageUri || undefined,
      };
      setMessages((prev) => [...prev, tempMessage]);

      setMessage('');
      setSelectedImage(null);
      setInputHeight(scaleSize(44)); // Reset input height after sending

      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);

      // Prepare image if selected
      let imageFile = null;
      if (imageUri) {
        const filename = imageUri.split('/').pop() || 'image.jpg';
        imageFile = {
          uri: imageUri,
          type: 'image/jpeg',
          name: filename,
        } as any;
      }

      await sendTicketMessage(ticketId, messageText, imageFile);

      await trackEvent('ticket_message_sent', {
        ticket_id: ticketId,
        has_image: !!imageUri,
        message_length: messageText.length,
      });

      const messagesData = await getTicketMessages(ticketId);
      const displayMessages = transformMessages(messagesData.messages || []);
      setMessages(displayMessages);

      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (error: any) {
      console.error('Failed to send message:', error);
      Alert.alert(t('chat_screen.error'), t('chat_screen.failed_to_send_message'));
      try {
        const messagesData = await getTicketMessages(ticketId);
        const displayMessages = transformMessages(messagesData.messages || []);
        setMessages(displayMessages);
      } catch (refetchError) {
        console.error('Failed to refetch messages:', refetchError);
      }
    } finally {
      setSending(false);
    }
  };

  const handleResolveTicket = async () => {
    try {
      Alert.alert(t('chat_screen.resolve_ticket'), t('chat_screen.resolve_ticket_confirm'), [
        { text: t('chat_screen.cancel'), style: 'cancel' },
        {
          text: t('chat_screen.resolve'),
          onPress: async () => {
            try {
              await resolveTicket(ticketId);
              await trackEvent('ticket_resolved', { ticket_id: ticketId });
              Alert.alert(t('chat_screen.success'), t('chat_screen.ticket_marked_resolved'));
              navigation.goBack();
            } catch (error) {
              console.error('Failed to resolve ticket:', error);
              Alert.alert(t('chat_screen.error'), t('chat_screen.failed_to_resolve_ticket'));
            }
          },
        },
      ]);
    } catch (error) {
      console.error('Error showing resolve dialog:', error);
    }
  };

  if (loading) {
    return (
      <View
        style={[
          styles.safeArea,
          {
            backgroundColor: colors.background.primary,
            justifyContent: 'center',
            alignItems: 'center',
          },
        ]}
      >
        <ActivityIndicator size="large" color={colors.brand.primary} />
        <GlobalText style={{ color: colors.text.primary, marginTop: 16 }}>
          {t('chat_screen.loading_messages')}
        </GlobalText>
      </View>
    );
  }

  return (
    <View style={[styles.safeArea, { backgroundColor: colors.background.primary }]}>
      {/* ================= HEADER ================= */}
      <View style={[styles.fixedHeader, { backgroundColor: colors.background.primary }]}>
        <View style={styles.logoContainer}>
          <Image
            source={KS_LOGO}
            style={{
              width: scaleSize(40),
              height: scaleSize(40),
              borderRadius: scaleSize(9),
              overflow: 'hidden',
            }}
          />
        </View>
        <Pressable style={styles.header} onPress={() => navigation.goBack()}>
          <View style={styles.headerRow}>
            <LeftArrow width={scaleSize(8)} height={scaleSize(14)} color={colors.text.primary} />
            <GlobalText style={[typography.heading1, styles.title, { color: colors.text.primary }]}>
              {t('chat_screen.ticket_details_title')}
            </GlobalText>
          </View>
          <GlobalText style={[styles.subtitle, { color: colors.text.secondary }]}>
            {t('chat_screen.track_support_request')}
          </GlobalText>
        </Pressable>
        <View style={styles.headerDivider} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 45 : 0}
      >
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scrollViewRef}
            style={styles.messagesContainer}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={true}
            onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
          >
            {messages.map((msg) => (
              <View key={msg.id}>
                {/* 1. System Line */}
                {msg.sender === 'System' && (
                  <View style={styles.systemContainer}>
                    <GlobalText style={[styles.systemText, { color: colors.text.secondary }]}>
                      {msg.content}
                    </GlobalText>
                  </View>
                )}

                {/* 2. Time Line */}
                {msg.sender === 'Time' && (
                  <GlobalText style={[styles.timeLabel, { color: colors.text.tertiary }]}>
                    {msg.content}
                  </GlobalText>
                )}

                {/* 3. User Comment */}
                {msg.sender === 'User' && (
                  <View key={msg.id}>
                    {/* TIMESTAMP */}
                    {msg.time && (
                      <GlobalText style={[styles.timeLabel, { color: colors.text.tertiary }]}>
                        {msg.time}
                      </GlobalText>
                    )}

                    {/* MESSAGE ROW */}
                    <View style={styles.userOuterContainer}>
                      <View style={styles.userMessageContent}>
                        {/* TEXT BUBBLE */}
                        {msg.content !== '' && (
                          <View style={styles.userBubbleWrapper}>
                            <LinearGradient
                              colors={['#161616', colors.brand.primary]}
                              start={{ x: 0.5, y: 0 }}
                              end={{ x: 0.5, y: 1 }}
                              style={styles.userBubbleGradient}
                            >
                              <GlobalText style={styles.userText}>{msg.content}</GlobalText>
                            </LinearGradient>
                          </View>
                        )}

                        {/* IMAGE ATTACHMENT */}
                        {msg.image && (
                          <Pressable
                            onPress={() => {
                              if (!msg.image) return;
                              setPreviewImageUri(msg.image);

                              setIsImagePreviewVisible(true);
                            }}
                            style={styles.userImageWrapper}
                          >
                            <Image
                              source={{ uri: msg.image }}
                              style={styles.userImage}
                              resizeMode="cover"
                            />
                          </Pressable>
                        )}
                      </View>

                      {/* USER AVATAR */}
                      <View style={styles.userAvatarCircle}>
                        <GlobalText style={styles.avatarLetter}>{msg.userInitial}</GlobalText>
                      </View>
                    </View>
                  </View>
                )}

                {/* 4. Support Rep Comment */}
                {msg.sender === 'Support' && (
                  <View style={styles.supportRow}>
                    <View style={[styles.avatarCircle, { borderColor: colors.border.primary }]}>
                      <SupportAvatarIcon width={scaleSize(20)} height={scaleSize(20)} />
                    </View>
                    <View style={styles.supportBubble}>
                      <GlobalText style={[styles.supportText, { color: '#FFF' }]}>
                        {msg.content}
                      </GlobalText>

                      {/* IMAGE ATTACHMENT */}
                      {msg.image && (
                        <Pressable
                          onPress={() => {
                            if (!msg.image) return;
                            setPreviewImageUri(msg.image);
                            setIsImagePreviewVisible(true);
                          }}
                        >
                          <Image
                            source={{ uri: msg.image }}
                            style={[styles.userImage, { marginTop: 12 }]}
                            resizeMode="cover"
                          />
                        </Pressable>
                      )}

                      {/* Status Container - Only show on last support message if ticket is not resolved */}
                      {msg.isLastSupportMessage &&
                        ticket &&
                        ticket.status !== 'RESOLVED' &&
                        ticket.status !== 'CLOSED' && (
                          <View style={styles.statusContainer}>
                            <Pressable style={styles.statusBtn} disabled>
                              <UnresolvedIcon width={scaleSize(24)} height={scaleSize(24)} />
                              <GlobalText style={[styles.statusBtnText, { color: '#FFF' }]}>
                                {t('chat_screen.unresolved_status')}
                              </GlobalText>
                            </Pressable>
                            <View style={styles.verticalDivider} />
                            <Pressable style={styles.statusBtn} onPress={handleResolveTicket}>
                              <ResolvedIcon width={scaleSize(24)} height={scaleSize(24)} />
                              <GlobalText style={[styles.statusBtnText, { color: '#FFF' }]}>
                                {t('chat_screen.resolved_status')}
                              </GlobalText>
                            </Pressable>
                          </View>
                        )}
                    </View>
                  </View>
                )}
              </View>
            ))}
          </ScrollView>
        </View>

        {/* ================= FOOTER ================= */}
        <View style={[styles.footerSection, { backgroundColor: colors.background.primary }]}>
          {ticket && (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') ? (
            <View style={[styles.resolvedNotice, { backgroundColor: colors.background.secondary }]}>
              <GlobalText style={[styles.resolvedNoticeText, { color: colors.text.secondary }]}>
                {t('chat_screen.ticket_closed_message', {
                  status: t(`chat_screen.status_${ticket.status.toLowerCase()}`),
                })}
              </GlobalText>
              <GlobalText style={[styles.resolvedNoticeSubtext, { color: colors.text.tertiary }]}>
                {t('chat_screen.create_new_ticket_message')}
              </GlobalText>
            </View>
          ) : (
            <>
              {/* Selected Image Preview */}
              {selectedImage && (
                <View style={styles.selectedImageContainer}>
                  <Image
                    source={{ uri: selectedImage }}
                    style={styles.selectedImagePreview}
                    resizeMode="cover"
                  />
                  <Pressable
                    style={styles.removeImageButton}
                    onPress={() => setSelectedImage(null)}
                  >
                    <GlobalText style={styles.removeImageText}>×</GlobalText>
                  </Pressable>
                </View>
              )}

              <View style={styles.chatBarLayout}>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: colors.background.secondary,
                      height: inputHeight,
                    },
                  ]}
                >
                  <TextInput
                    value={message}
                    onChangeText={setMessage}
                    placeholder={t('chat_screen.add_comment_placeholder')}
                    placeholderTextColor={colors.text.tertiary}
                    style={[
                      styles.textInput,
                      {
                        color: colors.background.primary === '#FFFFFF' ? '#000' : '#FFF',
                      },
                    ]}
                    multiline
                    maxLength={500}
                    scrollEnabled={true}
                    onScroll={handleInputScroll}
                    onContentSizeChange={(event) => {
                      const contentHeight = event.nativeEvent.contentSize.height;
                      contentHeightRef.current = contentHeight;
                      const minHeight = scaleSize(44);
                      const paddingVertical = scaleSize(12);
                      const finalHeight = Math.max(
                        minHeight,
                        Math.min(MAX_INPUT_HEIGHT, contentHeight + paddingVertical)
                      );
                      setInputHeight(finalHeight);

                      const scrollable = finalHeight >= MAX_INPUT_HEIGHT;
                      setIsInputScrollable(scrollable);

                      if (scrollable) {
                        const ratio = VISIBLE_TEXT_HEIGHT / contentHeight;
                        const barH = Math.max(scaleSize(16), ratio * TRACK_HEIGHT);
                        setScrollBarHeight(barH);
                        // User is typing at bottom, so position scrollbar at bottom
                        scrollBarTranslateY.setValue(TRACK_HEIGHT - barH);
                        flashScrollBar();
                      } else {
                        scrollBarOpacity.setValue(0);
                        if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
                      }
                    }}
                  />
                  {isInputScrollable && (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.customScrollIndicator,
                        {
                          height: scrollBarHeight,
                          opacity: scrollBarOpacity,
                          transform: [{ translateY: scrollBarTranslateY }],
                          backgroundColor:
                            colors.background.primary === '#FFFFFF'
                              ? 'rgba(0, 0, 0, 0.25)'
                              : 'rgba(255, 255, 255, 0.35)',
                        },
                      ]}
                    />
                  )}
                </View>
                <Pressable
                  style={[styles.sendButton, { backgroundColor: colors.background.secondary }]}
                  onPress={handleSendMessage}
                  disabled={sending || (!message.trim() && !selectedImage)}
                >
                  {sending ? (
                    <ActivityIndicator size="small" color="#000" />
                  ) : (
                    <SendArrowIcon width={scaleSize(22)} height={scaleSize(22)} />
                  )}
                </Pressable>
                <Pressable
                  style={[styles.plusButton, { backgroundColor: colors.background.secondary }]}
                  onPress={handleImagePick}
                >
                  <PlusIcon width={scaleSize(22)} height={scaleSize(22)} />
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
      {/* ================= IMAGE PREVIEW MODAL ================= */}
      <Modal visible={isImagePreviewVisible} transparent animationType="fade">
        <Pressable style={styles.imageModalOverlay} onPress={() => setIsImagePreviewVisible(false)}>
          {previewImageUri && (
            <Image
              source={{ uri: previewImageUri }}
              style={styles.fullScreenImage}
              resizeMode="contain"
            />
          )}
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fixedHeader: {
    paddingHorizontal: scaleSize(20),
    paddingTop: scaleSize(30),
  },
  logoContainer: { alignSelf: 'flex-start', marginBottom: scaleSize(16) },
  header: { marginBottom: scaleSize(15) },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: scaleSize(8) },
  title: {},
  subtitle: {
    fontSize: scaleSize(14),
    marginTop: scaleSize(8),
    marginLeft: scaleSize(16),
    opacity: 0.8,
  },
  headerDivider: {
    height: scaleSize(1),
    backgroundColor: '#1A1A1A',
    marginTop: scaleSize(15),
    width: '100%',
  },

  messagesContainer: { flex: 1, paddingHorizontal: scaleSize(20) },

  systemContainer: {
    marginTop: scaleSize(40),
    marginBottom: scaleSize(10),
    alignItems: 'center',
  },
  systemText: {
    fontSize: scaleSize(14),
    textAlign: 'center',
    paddingHorizontal: scaleSize(30),
    lineHeight: scaleSize(20),
  },

  timeLabel: {
    color: '#666',
    fontSize: scaleSize(11),
    textAlign: 'center',
    marginVertical: scaleSize(15),
  },
  userText: {
    color: '#FFF',
    fontFamily: 'Arial',
    fontWeight: '400',
    fontStyle: 'normal',
    fontSize: scaleSize(16),
    lineHeight: scaleSize(24),
    letterSpacing: 0,
  },
  avatarCircle: {
    width: scaleSize(32),
    height: scaleSize(32),
    borderRadius: scaleSize(16),
    backgroundColor: '#364153',
    borderWidth: scaleSize(1.5),
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    color: '#FFF',
    fontSize: scaleSize(16),
    fontWeight: '700',
    fontFamily: 'Arial',
  },

  supportRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: scaleSize(10),
    marginBottom: scaleSize(10),
  },
  supportBubble: {
    flex: 1,
    backgroundColor: '#161616',
    borderRadius: scaleSize(16),
    padding: scaleSize(16),
  },
  supportText: {
    color: '#BBB',
    fontFamily: 'Arial',
    fontWeight: '400',
    fontStyle: 'normal',
    fontSize: scaleSize(16),
    lineHeight: scaleSize(24),
    letterSpacing: 0,
  },

  statusContainer: {
    flexDirection: 'row',
    marginTop: scaleSize(10),
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statusBtn: { flexDirection: 'row', alignItems: 'center', gap: scaleSize(10) },
  statusBtnText: { color: '#BBB', fontSize: scaleSize(13) },
  verticalDivider: { width: scaleSize(1), height: scaleSize(40), backgroundColor: '#262626' },

  footerSection: {
    paddingHorizontal: scaleSize(20),
    paddingTop: scaleSize(12),
    paddingBottom: Platform.OS === 'ios' ? scaleSize(24) : scaleSize(32),
  },
  selectedImageContainer: {
    marginBottom: scaleSize(12),
    alignSelf: 'flex-start',
    position: 'relative',
  },
  selectedImagePreview: {
    width: scaleSize(80),
    height: scaleSize(80),
    borderRadius: scaleSize(8),
  },
  removeImageButton: {
    position: 'absolute',
    top: scaleSize(-8),
    right: scaleSize(-8),
    width: scaleSize(24),
    height: scaleSize(24),
    borderRadius: scaleSize(12),
    backgroundColor: '#FF3B30',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeImageText: {
    color: '#FFF',
    fontSize: scaleSize(18),
    fontWeight: '700',
  },
  chatBarLayout: { flexDirection: 'row', alignItems: 'flex-end', gap: scaleSize(10) },
  inputWrapper: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(6),
    justifyContent: 'center',
  },
  textInput: {
    flex: 0,
    color: '#000',
    fontSize: scaleSize(14),
    paddingVertical: scaleSize(6),
    maxHeight: scaleSize(108),
  },
  customScrollIndicator: {
    position: 'absolute' as const,
    right: scaleSize(3),
    top: scaleSize(6),
    width: scaleSize(3),
    borderRadius: scaleSize(1.5),
  },
  sendButton: {
    width: scaleSize(44),
    height: scaleSize(44),
    borderRadius: scaleSize(22),
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  plusButton: {
    width: scaleSize(44),
    height: scaleSize(44),
    borderRadius: scaleSize(22),
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userAvatarCircle: {
    width: scaleSize(32),
    height: scaleSize(32),
    borderRadius: scaleSize(16),
    backgroundColor: '#364153',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userImageWrapper: {
    marginTop: scaleSize(6),
    borderRadius: scaleSize(12),
    overflow: 'hidden',
  },

  userImage: {
    width: scaleSize(130),
    height: scaleSize(286),
    borderRadius: scaleSize(12),
  },
  imageModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  fullScreenImage: {
    width: '100%',
    height: '100%',
  },
  userOuterContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'flex-start',
    width: '100%',
    gap: scaleSize(10),
    marginBottom: scaleSize(10),
  },
  userMessageContent: {
    alignItems: 'flex-end',
    flexShrink: 1,
    maxWidth: '80%',
  },
  userBubbleWrapper: {
    borderRadius: 16,
    borderTopRightRadius: 4,
    overflow: 'hidden',
  },
  userBubbleGradient: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  resolvedNotice: {
    padding: scaleSize(16),
    borderRadius: scaleSize(12),
    marginHorizontal: scaleSize(16),
    marginBottom: scaleSize(16),
    alignItems: 'center',
  },
  resolvedNoticeText: {
    fontSize: scaleSize(14),
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: scaleSize(4),
  },
  resolvedNoticeSubtext: {
    fontSize: scaleSize(12),
    textAlign: 'center',
  },
});

export default ChatScreen;
