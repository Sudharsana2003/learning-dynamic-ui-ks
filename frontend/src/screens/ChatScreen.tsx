import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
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
import Logo from '@/assets/topBar/Logo.svg';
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
      Alert.alert('Error', 'Failed to load messages');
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
      content: 'A customer service representative will reply within 24 hours.',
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
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert('Permission Required', 'Please allow access to your photo library');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
        base64: false,
      });

      if (!result.canceled && result.assets[0]) {
        setSelectedImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Image picker error:', error);
      Alert.alert('Error', 'Failed to pick image');
    }
  };

  const handleSendMessage = async () => {
    if ((!message.trim() && !selectedImage) || sending) {
      return;
    }

    try {
      setSending(true);

      // Prepare image if selected
      let imageFile = null;
      if (selectedImage) {
        const filename = selectedImage.split('/').pop() || 'image.jpg';
        imageFile = {
          uri: selectedImage,
          type: 'image/jpeg',
          name: filename,
        } as any;
      }

      await sendTicketMessage(ticketId, message.trim(), imageFile);

      await trackEvent('ticket_message_sent', {
        ticket_id: ticketId,
        has_image: !!selectedImage,
        message_length: message.length,
      });

      // Clear inputs
      setMessage('');
      setSelectedImage(null);

      // Refresh messages
      await fetchData();
    } catch (error: any) {
      console.error('Failed to send message:', error);
      Alert.alert('Error', 'Failed to send message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleResolveTicket = async () => {
    try {
      Alert.alert('Resolve Ticket', 'Are you sure you want to mark this ticket as resolved?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Resolve',
          onPress: async () => {
            try {
              await resolveTicket(ticketId);
              await trackEvent('ticket_resolved', { ticket_id: ticketId });
              Alert.alert('Success', 'Ticket marked as resolved');
              navigation.goBack();
            } catch (error) {
              console.error('Failed to resolve ticket:', error);
              Alert.alert('Error', 'Failed to resolve ticket');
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
      <View style={[styles.safeArea, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#CF2E4E" />
        <GlobalText style={{ color: '#FFFFFF', marginTop: 16 }}>Loading messages...</GlobalText>
      </View>
    );
  }

  return (
    <View style={styles.safeArea}>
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
        <View style={styles.headerDivider} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={{ paddingBottom: 40 }}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.map((msg) => (
            <View key={msg.id}>
              {/* 1. System Line */}
              {msg.sender === 'System' && (
                <View style={styles.systemContainer}>
                  <GlobalText style={styles.systemText}>{msg.content}</GlobalText>
                </View>
              )}

              {/* 2. Time Line */}
              {msg.sender === 'Time' && (
                <GlobalText style={styles.timeLabel}>{msg.content}</GlobalText>
              )}

              {/* 3. User Comment */}
              {msg.sender === 'User' && (
                <View key={msg.id}>
                  {/* TIMESTAMP */}
                  {msg.time && <GlobalText style={styles.timeLabel}>{msg.time}</GlobalText>}

                  {/* MESSAGE ROW */}
                  <View style={styles.userRow}>
                    <View style={{ alignItems: 'flex-end' }}>
                      {/* TEXT BUBBLE */}
                      {msg.content !== '' && (
                        <View style={styles.userBubbleWrapper}>
                          <LinearGradient
                            colors={['#161616', '#CF2E4E']}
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
                        <View style={styles.userImageWrapper}>
                          <Image
                            source={{ uri: msg.image }}
                            style={styles.userImage}
                            resizeMode="cover"
                          />
                        </View>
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
                  <View style={styles.avatarCircle}>
                    <SupportAvatarIcon width={scaleSize(20)} height={scaleSize(20)} />
                  </View>
                  <View style={styles.supportBubble}>
                    <GlobalText style={styles.supportText}>{msg.content}</GlobalText>

                    {/* IMAGE ATTACHMENT */}
                    {msg.image && (
                      <Image
                        source={{ uri: msg.image }}
                        style={[styles.userImage, { marginTop: 12 }]}
                        resizeMode="cover"
                      />
                    )}

                    {/* Status Container - Only show on last support message if ticket is not resolved */}
                    {msg.isLastSupportMessage &&
                      ticket &&
                      ticket.status !== 'RESOLVED' &&
                      ticket.status !== 'CLOSED' && (
                        <View style={styles.statusContainer}>
                          <Pressable style={styles.statusBtn} disabled>
                            <UnresolvedIcon width={scaleSize(24)} height={scaleSize(24)} />
                            <GlobalText style={styles.statusBtnText}>Unresolved</GlobalText>
                          </Pressable>
                          <View style={styles.verticalDivider} />
                          <Pressable style={styles.statusBtn} onPress={handleResolveTicket}>
                            <ResolvedIcon width={scaleSize(24)} height={scaleSize(24)} />
                            <GlobalText style={styles.statusBtnText}>Resolved</GlobalText>
                          </Pressable>
                        </View>
                      )}
                  </View>
                </View>
              )}
            </View>
          ))}
        </ScrollView>

        {/* ================= FOOTER ================= */}
        <View style={styles.footerSection}>
          {/* Selected Image Preview */}
          {selectedImage && (
            <View style={styles.selectedImageContainer}>
              <Image
                source={{ uri: selectedImage }}
                style={styles.selectedImagePreview}
                resizeMode="cover"
              />
              <Pressable style={styles.removeImageButton} onPress={() => setSelectedImage(null)}>
                <GlobalText style={styles.removeImageText}>×</GlobalText>
              </Pressable>
            </View>
          )}

          <View style={styles.chatBarLayout}>
            <View style={styles.inputWrapper}>
              <TextInput
                value={message}
                onChangeText={setMessage}
                placeholder="Add a comment..."
                placeholderTextColor="#999"
                style={styles.textInput}
                multiline
                maxLength={500}
              />
            </View>
            <Pressable
              style={styles.sendButton}
              onPress={handleSendMessage}
              disabled={sending || (!message.trim() && !selectedImage)}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <SendArrowIcon width={scaleSize(22)} height={scaleSize(22)} />
              )}
            </Pressable>
            <Pressable style={styles.plusButton} onPress={handleImagePick}>
              <PlusIcon width={scaleSize(22)} height={scaleSize(22)} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0f0f0f' },
  fixedHeader: {
    paddingHorizontal: scaleSize(20),
    paddingTop: scaleSize(30),
    backgroundColor: '#0f0f0f',
  },
  logoContainer: { alignSelf: 'flex-start', marginBottom: scaleSize(16) },
  header: { marginBottom: scaleSize(15) },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: scaleSize(8) },
  title: { color: '#FFFFFF' },
  subtitle: {
    color: '#FFFFFF',
    fontSize: scaleSize(14),
    marginTop: scaleSize(8),
    marginLeft: scaleSize(16),
    opacity: 0.8,
  },
  headerDivider: {
    height: 1,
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
    color: '#E0E0E0',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 30,
    lineHeight: 20,
  },

  timeLabel: {
    color: '#666',
    fontSize: 11,
    textAlign: 'center',
    marginVertical: 15,
  },

  userRow: {
    flexDirection: 'row',
    alignSelf: 'flex-end',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  userBubble: {
    width: 138,
    minHeight: 44,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 16,
    borderBottomLeftRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 19,
    justifyContent: 'center',
  },
  userText: {
    color: '#FFF',
    fontFamily: 'Arial',
    fontWeight: '400',
    fontStyle: 'normal',
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#364153',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Arial',
  },

  supportRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  supportBubble: {
    flex: 1,
    backgroundColor: '#161616',
    borderRadius: 16,
    padding: 16,
  },
  supportText: {
    color: '#BBB',
    fontFamily: 'Arial',
    fontWeight: '400',
    fontStyle: 'normal',
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0,
  },

  statusContainer: {
    flexDirection: 'row',
    marginTop: 10,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statusBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusBtnText: { color: '#BBB', fontSize: 13 },
  verticalDivider: { width: 1, height: 40, backgroundColor: '#262626' },

  footerSection: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 32,
    backgroundColor: '#0f0f0f',
  },
  selectedImageContainer: {
    marginBottom: 12,
    alignSelf: 'flex-start',
    position: 'relative',
  },
  selectedImagePreview: {
    width: 80,
    height: 80,
    borderRadius: 8,
  },
  removeImageButton: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF3B30',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeImageText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '700',
  },
  chatBarLayout: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inputWrapper: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    backgroundColor: '#FFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  textInput: { flex: 1, color: '#000', fontSize: 14 },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  plusButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userAvatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#364153',
    justifyContent: 'center',
    alignItems: 'center',
  },

  userBubbleWrapper: {
    width: 138,
    minHeight: 44,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 16,
    borderBottomLeftRadius: 16,
    overflow: 'hidden',
  },
  userImageWrapper: {
    marginTop: 6,
    borderRadius: 12,
    overflow: 'hidden',
  },

  userBubbleGradient: {
    flex: 1,
    paddingTop: 10,
    paddingRight: 19,
    paddingBottom: 10,
    paddingLeft: 19,
    justifyContent: 'center',
  },

  userImage: {
    width: 130,
    height: 286,
    borderRadius: 12,
  },
});

export default ChatScreen;
