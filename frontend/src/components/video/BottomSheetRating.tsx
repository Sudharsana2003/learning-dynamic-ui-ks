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
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  // Slide in / out animation
  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          damping: 20,
          stiffness: 150,
        }),
      ]).start();
    } else {
      fadeAnim.setValue(0);
      slideAnim.setValue(SCREEN_HEIGHT);
    }
  }, [visible, fadeAnim, slideAnim]);

  // Keyboard shift to prevent overlap
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onKeyboardShow = (e: any) => {
      const keyboardHeight = e.endCoordinates.height;
      Animated.spring(translateY, {
        toValue: -keyboardHeight,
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
      slideAnim.setValue(SCREEN_HEIGHT);
    }
  }, [visible, translateY, slideAnim]);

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
    <View style={styles.overlay}>
      {/* Backdrop */}
      <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
      </Animated.View>

      {/* Bottom sheet container */}
      <Animated.View
        style={[
          styles.bottomContainer,
          {
            opacity: fadeAnim,
            transform: [{ translateY: Animated.add(slideAnim, translateY) }],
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
          style={[
            styles.container,
            {
              borderColor: colors.border.secondary,
              borderWidth: 1.5,
              borderBottomWidth: 0,
            },
          ]}
        >
          {/* Header: X (left) | Title (center) | Submit (right) */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={handleClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.headerButton}
            >
              <CloseIcon size={22} color={colors.text.muted} />
            </TouchableOpacity>

            <View style={styles.headerCenter} />

            <TouchableOpacity
              onPress={handleSubmit}
              disabled={submitting || submitted}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={[styles.headerButton, { alignItems: 'flex-end' }]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.ui.accent} />
              ) : submitted ? (
                <View style={styles.submittedRow}>
                  <GlobalText
                    style={[typography.bodyText, { color: colors.text.primary, fontWeight: '600' }]}
                  >
                    {t('bottom_sheet_rating.submitted', 'Submitted')}
                  </GlobalText>
                  <View style={styles.greenTick}>
                    <GlobalText style={styles.tickText}>{'\u2713'}</GlobalText>
                  </View>
                </View>
              ) : (
                <GlobalText
                  style={[typography.bodyText, { color: colors.ui.accent, fontWeight: '600' }]}
                >
                  {t('bottom_sheet_rating.submit', 'Submit')}
                </GlobalText>
              )}
            </TouchableOpacity>
          </View>

          {/* Title */}
          <GlobalText style={[styles.title, { color: colors.text.primary }]}>
            {t('bottom_sheet_rating.title', 'Tap the stars to rate this Drama')}
          </GlobalText>

          {/* Star Rating Label */}
          {selectedRating > 0 && (
            <GlobalText style={[styles.starLabel, { color: colors.text.secondary }]}>
              {t(STAR_LABELS[selectedRating], '')}
            </GlobalText>
          )}

          {/* Star Rating */}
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

          {/* Comment Input */}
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
          />
        </LinearGradient>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 9999,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  bottomContainer: {
    width: '100%',
    paddingHorizontal: scaleSize(6),
  },
  container: {
    borderTopLeftRadius: scaleSize(20),
    borderTopRightRadius: scaleSize(20),
    padding: scaleSize(20),
    paddingTop: scaleSize(16),
    paddingBottom: scaleSize(32),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: scaleSize(16),
  },
  headerButton: {
    minWidth: scaleSize(50),
  },
  headerCenter: {
    flex: 1,
  },
  title: {
    fontSize: scaleSize(18),
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: scaleSize(4),
  },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: scaleSize(10),
    marginBottom: scaleSize(20),
  },
  starPressable: {
    padding: scaleSize(4),
  },
  starIcon: {
    fontSize: scaleSize(34),
    color: '#5C5C5C',
  },
  starFilled: {
    color: '#ffcc00eb',
  },
  submittedRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  greenTick: {
    width: scaleSize(20),
    height: scaleSize(20),
    borderRadius: scaleSize(10),
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: scaleSize(8),
  },
  tickText: {
    color: '#FFFFFF',
    fontSize: scaleSize(12),
    fontWeight: '700',
  },
  starLabel: {
    fontSize: scaleSize(18),
    fontWeight: '600',
    textAlign: 'center' as const,
    marginTop: scaleSize(8),
    marginBottom: scaleSize(4),
  },
  commentInput: {
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(14),
    paddingVertical: scaleSize(10),
    fontSize: scaleSize(13),
    fontFamily: 'Roboto_400Regular',
    minHeight: scaleSize(70),
    maxHeight: scaleSize(90),
  },
});

export default BottomSheetRating;
