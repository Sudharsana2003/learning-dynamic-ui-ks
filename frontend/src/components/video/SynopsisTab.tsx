import React, { useState, useEffect } from 'react';
import { View, ScrollView, RefreshControl, TouchableOpacity, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { ShowData } from '../../types/episode';
import { getHomeData } from '../../api/home';
import { ShowModal } from '../../types/episode';

type Props = {
  showData: ShowData | null;
  totalEpisodes: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onShowPress?: (showId: number) => void;
};

const SynopsisTab: React.FC<Props> = ({ showData, isRefreshing, onRefresh, onShowPress }) => {
  const { colors } = useTheme();
  const [moreLikeThisShows, setMoreLikeThisShows] = useState<ShowModal[]>([]);
  const [isLoadingShows, setIsLoadingShows] = useState(false);

  useEffect(() => {
    fetchMoreLikeThisShows();
  }, [showData?.genre?.id]);

  const fetchMoreLikeThisShows = async () => {
    if (!showData?.genre?.id) return;

    setIsLoadingShows(true);
    try {
      const response = await getHomeData(showData.genre.id);
      const data = response.data;

      const allShows: ShowModal[] = [];
      const seenIds = new Set<number>();

      if (data) {
        Object.keys(data).forEach((sectionKey) => {
          const section = data[sectionKey];

          if (section?.items && Array.isArray(section.items)) {
            section.items.forEach((item: any) => {
              if (item.id !== showData.id && !seenIds.has(item.id)) {
                seenIds.add(item.id);
                allShows.push({
                  id: item.id,
                  title: item.title,
                  thumbnail: item.thumbnail,
                  genre: item.genre || showData.genre,
                });
              }
            });
          }
        });
      }
      setMoreLikeThisShows(allShows.slice(0, 9));
    } catch (error) {
      setMoreLikeThisShows([]);
    } finally {
      setIsLoadingShows(false);
    }
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: 20 }}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={colors.ui.accent}
          colors={[colors.ui.accent]}
        />
      }
    >
      {/* Description */}
      <View style={{ marginBottom: 24 }}>
        <GlobalText style={[typography.bodyText, { color: colors.text.primary, lineHeight: 20 }]}>
          {showData?.description}
        </GlobalText>
      </View>

      {/* More Like This section */}
      <View>
        <GlobalText
          style={[
            typography.heading2,
            { fontSize: 16, marginBottom: 12, color: colors.text.primary },
          ]}
        >
          More Like this
        </GlobalText>

        {/* Grid Layout - 3 columns */}
        {isLoadingShows ? (
          <View style={{ padding: 20, alignItems: 'center' }}>
            <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
              Loading shows...
            </GlobalText>
          </View>
        ) : (
          moreLikeThisShows.length > 0 && (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              {moreLikeThisShows.map((show) => (
                <TouchableOpacity
                  key={show.id}
                  style={{ width: '31%' }}
                  onPress={() => onShowPress?.(show.id)}
                  activeOpacity={0.7}
                >
                  {/* Show Thumbnail */}
                  <View
                    style={{
                      width: '100%',
                      aspectRatio: 2 / 3,
                      backgroundColor: colors.background.tertiary,
                      borderRadius: 8,
                      overflow: 'hidden',
                      marginBottom: 6,
                    }}
                  >
                    {show.thumbnail ? (
                      <Image
                        source={{ uri: show.thumbnail }}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        style={{
                          flex: 1,
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        <GlobalText style={[typography.smallText, { color: colors.text.tertiary }]}>
                          No Image
                        </GlobalText>
                      </View>
                    )}
                  </View>

                  {/* Show Title */}
                  <GlobalText
                    style={[
                      typography.bodyText,
                      { fontSize: 12, marginBottom: 2, color: colors.text.primary },
                    ]}
                    numberOfLines={2}
                  >
                    {show.title}
                  </GlobalText>

                  {/* Genre */}
                  <GlobalText
                    style={[typography.smallText, { color: colors.text.muted, fontSize: 11 }]}
                    numberOfLines={1}
                  >
                    {show.genre?.name || 'Unknown'}
                  </GlobalText>
                </TouchableOpacity>
              ))}
            </View>
          )
        )}
      </View>
    </ScrollView>
  );
};

export default SynopsisTab;
