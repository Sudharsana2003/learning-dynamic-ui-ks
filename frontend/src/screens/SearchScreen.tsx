import React, { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  StyleSheet,
  Image,
  TouchableOpacity,
} from "react-native";
import BackButton from "../assets/homeScreen/BackButton.svg";
import SearchIcon from "../assets/topBar/Search.svg";
import { useNavigation } from "@react-navigation/native";
import { typography } from "theme/typography";
import { searchUserProgress } from "api/search";
import { useTranslation } from "react-i18next";

export type Show = {
  genre: any;
  id: number;
  title: string;
  thumbnail?: string | null;
  total_views: number;
};

const SearchScreen = () => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Show[]>([]);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const navigation = useNavigation<any>();
  const { t } = useTranslation();

  // Cleanup timeout on component unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  const handleSearch = async (text: string) => {
    setQuery(text);

    // Clear the previous timeout if user is still typing
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    // Set a timeout for 0.5 seconds
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const response = await searchUserProgress(text);
        const list: Show[] = response?.data ?? [];
        setResults(list);
      } catch (error) {
        console.error(error);
      }
    }, 500);
  };

  const handleShowPress = (show: Show) => {
    navigation.navigate("VideoFeedScreen", { showId: show.id });
  };

  useEffect(() => {
    // Initial fetch
    handleSearch("");
  }, []);

  const formatViews = (views: number): string => {
    if (views >= 1000000) {
      return `${(views / 1000000).toFixed(1)}M`;
    } else if (views >= 1000) {
      return `${(views / 1000).toFixed(1)}K`;
    }
    return views.toString();
  };

  const renderShow = ({ item, index }: { item: Show; index: number }) => {
    const rank = index + 1;
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => handleShowPress(item)}
        activeOpacity={0.7}
      >
        {/* Rank badge */}
        <View style={styles.rankWrap}>
          <Text style={[typography.bodyText, styles.rankText]}>{rank}</Text>
        </View>

        {/* Poster */}
        {item.thumbnail ? (
          <Image source={{ uri: item.thumbnail }} style={styles.poster} />
        ) : (
          <View style={[styles.poster, styles.posterPlaceholder]}>
            <Text style={[typography.bodyText, styles.posterPlaceholderText]}>
              {item.title?.charAt(0)?.toUpperCase() ?? "•"}
            </Text>
          </View>
        )}

        {/* Title + subtitle */}
        <View style={styles.meta}>
          <Text style={[typography.bodyText, styles.title]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text
            style={[typography.smallText, styles.subtitle]}
            numberOfLines={1}
          >
            {item?.genre?.name}
          </Text>
        </View>

        {/* Views pill */}
        <View style={styles.viewsPill}>
          <Text style={[typography.smallText, styles.viewsText]}>
            {`${formatViews(item.total_views || 0)} ${t(
              "search_screen.views_suffix"
            )}`}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const Header = (
    <View style={styles.header}>
      <TouchableOpacity
        onPress={() => navigation.navigate("Root")}
        style={{ paddingHorizontal: 5 }}
      >
        <BackButton width={13} height={24} />
      </TouchableOpacity>

      <View style={styles.searchWrap}>
        <SearchIcon width={16} height={16} />
        <TextInput
          style={[typography.smallText, styles.searchInput]}
          placeholder={t("search_screen.search_placeholder")}
          placeholderTextColor="#888"
          value={query}
          onChangeText={handleSearch}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>
    </View>
  );
  const showListTitle = query
    ? t("search_screen.results_title")
    : t("search_screen.trending_searches_title");

  return (
    <View style={styles.container}>
      {Header}
      <Text style={[typography.smallText, styles.listTitle]}>
        {showListTitle}
      </Text>

      <FlatList
        data={results}
        renderItem={renderShow}
        keyExtractor={(item) => String(item.id)}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        contentContainerStyle={{ paddingBottom: 24 }}
      />
    </View>
  );
};

const CARD_BG = "#1B1B1B";

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
    paddingHorizontal: 12,
    paddingTop: 10,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    gap: 8,
  },
  searchWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#222",
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
  },

  listTitle: {
    opacity: 0.8,
    marginBottom: 10,
  },

  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CARD_BG,
    borderRadius: 12,
    padding: 10,
  },
  rankWrap: {
    width: 30,
    height: 44,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  rankText: {
    fontSize: 16,
  },

  poster: {
    width: 49,
    height: 66,
    borderRadius: 6,
    backgroundColor: "#333",
    marginRight: 10,
  },
  posterPlaceholder: {
    justifyContent: "center",
    alignItems: "center",
  },
  posterPlaceholderText: {
    color: "#777",
    fontSize: 16,
  },

  meta: {
    flex: 1,
  },
  title: {
    fontSize: 15,
  },
  subtitle: {
    marginTop: 2,
  },

  viewsPill: {
    backgroundColor: "#2A2A2A",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginLeft: 8,
  },
  viewsText: {
    color: "#929596",
  },
});

export default SearchScreen;
