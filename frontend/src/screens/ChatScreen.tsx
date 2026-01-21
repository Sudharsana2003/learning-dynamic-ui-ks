import React, { useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Image,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { GlobalText } from '../components/common/GlobalText';
import { scaleSize } from '../utils/responsiveUtils';
import { typography } from '../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';

import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import Logo from '@/assets/topBar/Logo.svg';
import SendArrowIcon from '@/assets/tickets/arrow.svg';
import PlusIcon from '@/assets/tickets/plus.svg';
import UnresolvedIcon from '@/assets/tickets/unResolved.svg';
import ResolvedIcon from '@/assets/tickets/Resolved.svg';
import SupportAvatarIcon from '@/assets/tickets/support_avatar.svg';

const ChatScreen: React.FC = () => {
  const navigation = useNavigation();
  const [message, setMessage] = useState('');

  const [messages] = useState([
    {
      id: '1',
      sender: 'System',
      content: 'A customer service representative will reply within 24 hours.',
    },
    {
      id: '2',
      sender: 'Time',
      content: '11-08-2025 07:12',
    },
    {
      id: '3',
      sender: 'User',
      content: 'Test comment',
      userInitial: 'G',
    },
    {
      id: '4',
      sender: 'Time',
      content: '11-08-2025 07:13',
    },
    {
      id: '5',
      sender: 'Support',
      content:
        'Dear Valued User,\n\nThanks for reaching out.\n\nPlease describe your issue with details so that we can help you solve your problem. You also also review FAQs via Profile→Feedback.\n\nEnjoy watching videos on KadhaiShort. We look forward to your further contact.\n\nBest regards,\nKadhaiShort Support Team',
    },
    {
      id: '6',
      sender: 'User',
      content: '', // optional text
      userInitial: 'G',
      time: '11-08-2025 07:15',
      image: 'https://i.pinimg.com/736x/8a/38/2a/8a382acd88464f686b0e15b74d63f65c.jpg', // local image path
    },
  ]);

  const handleSendMessage = () => {
    if (message.trim()) {
      setMessage('');
    }
  };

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
        <ScrollView style={styles.messagesContainer} contentContainerStyle={{ paddingBottom: 40 }}>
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

              {/* 3. User Comment (G) */}
              {/* 3. User Comment (G) */}
              {msg.sender === 'User' && (
                <View key={msg.id}>
                  {/* 1. TIMESTAMP - Moved here to ensure it is CENTERED on the screen */}
                  {msg.time && <GlobalText style={styles.timeLabel}>{msg.time}</GlobalText>}

                  {/* 2. MESSAGE ROW - This remains aligned to the right */}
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
              {/* 4. Support Rep Comment (Avatar Icon) */}
              {msg.sender === 'Support' && (
                <View style={styles.supportRow}>
                  <View style={styles.avatarCircle}>
                    <SupportAvatarIcon width={scaleSize(20)} height={scaleSize(20)} />
                  </View>
                  <View style={styles.supportBubble}>
                    <GlobalText style={styles.supportText}>{msg.content}</GlobalText>

                    {/* Status Container (Horizontal Line Removed) */}
                    <View style={styles.statusContainer}>
                      <Pressable style={styles.statusBtn}>
                        <UnresolvedIcon width={scaleSize(24)} height={scaleSize(24)} />
                        <GlobalText style={styles.statusBtnText}>Unresolved</GlobalText>
                      </Pressable>
                      <View style={styles.verticalDivider} />
                      <Pressable style={styles.statusBtn}>
                        <ResolvedIcon width={scaleSize(24)} height={scaleSize(24)} />
                        <GlobalText style={styles.statusBtnText}>Resolved</GlobalText>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}
            </View>
          ))}
        </ScrollView>

        {/* ================= FOOTER ================= */}
        <View style={styles.footerSection}>
          <View style={styles.chatBarLayout}>
            <View style={styles.inputWrapper}>
              <TextInput
                value={message}
                onChangeText={setMessage}
                placeholder="Add a comment..."
                placeholderTextColor="#999"
                style={styles.textInput}
              />
            </View>
            <Pressable style={styles.sendButton} onPress={handleSendMessage}>
              <SendArrowIcon width={scaleSize(22)} height={scaleSize(22)} />
            </Pressable>
            <Pressable style={styles.plusButton}>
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

  supportRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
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
  chatBarLayout: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inputWrapper: {
    flex: 1,
    height: 44,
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
    height: 44,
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
