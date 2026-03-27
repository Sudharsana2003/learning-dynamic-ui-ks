import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
  Platform,
  Animated,
  Dimensions,
  Modal,
} from 'react-native';
import GlobalText from '../common/GlobalText';
import CloseIcon from '@assets/CloseIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from 'theme/typography';
import { scaleSize } from '@/utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { getShowRatingStats, rateShow } from '../../api/rating';

interface BottomSheetRatingProps {
  visible: boolean;
  showId: number;
  onClose: () => void;
  onSubmitSuccess?: () => void;
}

const STAR_COUNT = 5;
const SCREEN_HEIGHT = Dimensions.get('window').height;

const STAR_LABELS: Record<number, string> = {
  1: 'bottom_sheet_rating.star_1',
  2: 'bottom_sheet_rating.star_2',
  3: 'bottom_sheet_rating.star_3',
  4: 'bottom_sheet_rating.star_4',
  5: 'bottom_sheet_rating.star_5',
};

const BottomSheetRating: React.FC<BottomSheetRatingProps> = ({
  visible,
  showId,
  onClose,
  onSubmitSuccess,
}) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const [selectedRating, setSelectedRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  // Fade + scale in on visible
  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          useNativeDriver: true,
          damping: 18,
          stiffness: 160,
        }),
      ]).start();
    } else {
      fadeAnim.setValue(0);
      scaleAnim.setValue(0.95);
    }
  }, [visible, fadeAnim, scaleAnim]);

  // Keyboard shift — move modal up enough so it clears keyboard on both platforms
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onKeyboardShow = (e: any) => {
      const keyboardHeight = e.endCoordinates.height;
      // Shift modal up by half keyboard height so content clears the keyboard.
      // Capped at 40% of screen to avoid going off the top.
      const shift = Math.min(keyboardHeight * 0.5, SCREEN_HEIGHT * 0.4);
      Animated.spring(translateY, {
        toValue: -shift,
        useNativeDriver: true,
        damping: 20,
        stiffness: 150,
      }).start();
    };

    const onKeyboardHide = () => {
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 150,
      }).start();
    };

    const showSub = Keyboard.addListener(showEvent, onKeyboardShow);
    const hideSub = Keyboard.addListener(hideEvent, onKeyboardHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [translateY]);

  // Fetch existing rating when visible
  useEffect(() => {
    if (!visible) return;

    setSelectedRating(0);
    setComment('');
    setSubmitted(false);
    setSubmitting(false);

    if (!showId) return;

    const fetchExistingRating = async () => {
      try {
        const response = await getShowRatingStats(showId);
        const data = response.data;
        if (data.user_rating) {
          setSelectedRating(data.user_rating);
        }
        if (data.user_comment) {
          setComment(data.user_comment);
        }
      } catch {
        // Silent fail
      }
    };

    fetchExistingRating();
  }, [visible, showId]);

  // Reset on close
  useEffect(() => {
    if (!visible) {
      setSelectedRating(0);
      setComment('');
      setSubmitting(false);
      setSubmitted(false);
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const handleClose = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const handleSubmit = useCallback(async () => {
    if (submitting || submitted) return;

    Keyboard.dismiss();
    setSubmitting(true);

    try {
      await rateShow(showId, {
        rating: selectedRating > 0 ? selectedRating : undefined,
        comment: comment.trim() || undefined,
      });
      setSubmitting(false);
      setSubmitted(true);
      onSubmitSuccess?.();
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch {
      setSubmitting(false);
      setSubmitted(true);
      setTimeout(() => {
        onClose();
      }, 1500);
    }
  }, [showId, selectedRating, comment, submitting, submitted, onClose, onSubmitSuccess]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      statusBarTranslucent={true}
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        {/* Backdrop */}
        <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        {/* Centered card */}
        <Animated.View
          style={[
            styles.centerWrap,
            {
              opacity: fadeAnim,
              transform: [{ translateY }, { scale: scaleAnim }],
            },
          ]}
        >
          <LinearGradient
            colors={
              [
                isDark ? '#3D1A1A' : '#F5E0E0',
                colors.background.primary,
                colors.background.primary,
              ] as [string, string, string]
            }
            locations={[0, 0.3, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={[styles.container, { borderColor: colors.border.secondary, borderWidth: 1.5 }]}
          >
            {/* Close button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={handleClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <CloseIcon size={20} color={colors.text.muted} />
            </TouchableOpacity>

            {/* Title */}
            <GlobalText style={[styles.title, { color: colors.text.primary }]}>
              {t('bottom_sheet_rating.title', 'Tap the stars to rate this Drama')}
            </GlobalText>

            {/* Star label (appears after selection) */}
            {selectedRating > 0 && (
              <GlobalText style={[styles.starLabel, { color: colors.text.secondary }]}>
                {t(STAR_LABELS[selectedRating], '')}
              </GlobalText>
            )}

            {/* Star rating */}
            <View style={styles.starsRow}>
              {Array.from({ length: STAR_COUNT }, (_, i) => {
                const starNumber = i + 1;
                const isFilled = starNumber <= selectedRating;
                return (
                  <Pressable
                    key={starNumber}
                    onPress={() => setSelectedRating(starNumber)}
                    style={styles.starPressable}
                  >
                    <GlobalText style={[styles.starIcon, isFilled && styles.starFilled]}>
                      {isFilled ? '\u2605' : '\u2606'}
                    </GlobalText>
                  </Pressable>
                );
              })}
            </View>

            {/* Comment input */}
            <TextInput
              style={[
                styles.commentInput,
                {
                  backgroundColor: colors.background.input,
                  borderColor: colors.border.primary,
                  color: colors.text.primary,
                },
              ]}
              placeholder={t(
                'bottom_sheet_rating.comment_placeholder',
                'Share your thoughts on the story, subtitles, voice acting, or anything else'
              )}
              placeholderTextColor={colors.text.disabled}
              value={comment}
              onChangeText={setComment}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={500}
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
            />

            {/* Submit button */}
            <TouchableOpacity
              onPress={handleSubmit}
              activeOpacity={0.8}
              disabled={submitting || submitted}
            >
              <LinearGradient
                colors={[
                  colors.brand.gradientStart,
                  colors.brand.gradientMid,
                  colors.brand.gradientEnd,
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.submitButton, submitting && styles.disabledButton]}
              >
                {submitting ? (
                  <View style={styles.submitRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <GlobalText
                      style={[
                        typography.bodyText,
                        { color: '#FFFFFF', fontWeight: '600', marginLeft: scaleSize(8) },
                      ]}
                    >
                      {t('show_rating_modal.submitting', 'Submitting...')}
                    </GlobalText>
                  </View>
                ) : submitted ? (
                  <GlobalText
                    style={[typography.bodyText, { color: '#FFFFFF', fontWeight: '600' }]}
                  >
                    {t('show_rating_modal.submit_success', 'Thanks for your feedback!')}
                  </GlobalText>
                ) : (
                  <GlobalText
                    style={[typography.bodyText, { color: '#FFFFFF', fontWeight: '600' }]}
                  >
                    {t('bottom_sheet_rating.submit', 'Submit')}
                  </GlobalText>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  centerWrap: {
    width: '85%',
    maxWidth: scaleSize(340),
  },
  container: {
    borderRadius: scaleSize(16),
    padding: scaleSize(24),
    paddingTop: scaleSize(32),
  },
  closeButton: {
    position: 'absolute',
    top: scaleSize(12),
    right: scaleSize(12),
    zIndex: 1,
  },
  title: {
    fontSize: scaleSize(18),
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: scaleSize(4),
  },
  starLabel: {
    fontSize: scaleSize(16),
    fontWeight: '600',
    textAlign: 'center',
    marginTop: scaleSize(6),
    marginBottom: scaleSize(2),
  },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: scaleSize(8),
    marginTop: scaleSize(12),
    marginBottom: scaleSize(20),
  },
  starPressable: {
    padding: scaleSize(4),
  },
  starIcon: {
    fontSize: scaleSize(32),
    color: '#5C5C5C',
  },
  starFilled: {
    color: '#ffcc00eb',
  },
  commentInput: {
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(14),
    paddingVertical: scaleSize(12),
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
    minHeight: scaleSize(90),
    marginBottom: scaleSize(20),
  },
  submitButton: {
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.6,
  },
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default BottomSheetRating;
