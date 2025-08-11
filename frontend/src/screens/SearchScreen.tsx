import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  StyleSheet,
  Image,
  TouchableOpacity,
} from "react-native";
import apiClient from "../api/apiClient";
import BackButton from "../assets/homeScreen/BackButton.svg";
import SearchIcon from "../assets/topBar/Search.svg";
import { useNavigation } from "@react-navigation/native";

// Response object:
// { id: number, title: string, thumbnail: string | null }
export type Show = {
  id: number;
  title: string;
  thumbnail?: string | null;
  views?: number; // temporary until backend adds it
};

const SearchScreen = () => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Show[]>([]);
  const [trending, setTrending] = useState<Show[]>([]);

  const navigation = useNavigation<any>();

  useEffect(() => {
    const fetchTrending = async () => {
      try {
        const response = await apiClient.get("contents/search/");
        // normalize + add dummy views
        const list: Show[] = (response?.data?.trending_searches ?? []).map(
          (s: Show) => ({ ...s, views: 10 })
        );
        setTrending(list);
      } catch (error) {
        console.error(error);
      }
    };

    fetchTrending();
  }, []);

  const handleSearch = async (text: string) => {
    setQuery(text);
    if (text.length > 2) {
      try {
        const response = await apiClient.get(`contents/search/?q=${text}`);
        const list: Show[] = (response?.data ?? []).map((s: Show) => ({
          ...s,
          views: 10, // dummy for now
        }));
        setResults(list);
      } catch (error) {
        console.error(error);
      }
    } else {
      setResults([]);
    }
  };

  const renderShow = ({ item, index }: { item: Show; index: number }) => {
    const rank = index + 1;
    return (
      <View style={styles.card}>
        {/* Rank badge */}
        <View style={styles.rankWrap}>
          <Text style={styles.rankText}>{rank}</Text>
        </View>

        {/* Poster */}
        {item.thumbnail ? (
          <Image source={{ uri: item.thumbnail }} style={styles.poster} />
        ) : (
          <View style={[styles.poster, styles.posterPlaceholder]}>
            <Text style={styles.posterPlaceholderText}>
              {item.title?.charAt(0)?.toUpperCase() ?? "•"}
            </Text>
          </View>
        )}

        {/* Title + (optional) subtitle */}
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {/* Placeholder genre/subtitle to match visual hierarchy */}
            {/* Replace with real field when available */}
            {/* e.g., item.genre */}
            Comedy
          </Text>
        </View>

        {/* Views pill (right side) */}
        <View style={styles.viewsPill}>
          <Text style={styles.viewsText}>{`${item.views ?? 10}k views `}</Text>
        </View>
      </View>
    );
  };

  const Header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => navigation.navigate("Home")} style={{paddingHorizontal:5}}>
        <BackButton width={13} height={24} />
      </TouchableOpacity>

      <View style={styles.searchWrap}>
        <SearchIcon width={16} height={16} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search shows"
          placeholderTextColor="#888"
          value={query}
          onChangeText={handleSearch}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>
    </View>
  );

  const showList = results.length > 0 ? results : trending;
  const showListTitle = results.length > 0 ? "Results" : "Trending Searches";

  return (
    <View style={styles.container}>
      {Header}
      <Text style={styles.listTitle}>{showListTitle}</Text>

      <FlatList
        data={showList}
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
    paddingTop: 50,
  },

  /* Header / search */
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    gap: 8,
  },
  backArrow: {
    color: "#fff",
    fontSize: 28,
    paddingHorizontal: 4,
    paddingVertical: 2,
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
  searchIcon: {
    color: "#888",
    fontSize: 16,
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    color: "#fff",
    fontSize: 14,
    paddingVertical: 0,
  },

  /* Section title */
  listTitle: {
    color: "#fff",
    fontSize: 14,
    opacity: 0.8,
    marginBottom: 10,
  },

  /* Card row */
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
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },

  poster: {
    width: 63,
    height: 63,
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
    fontWeight: "700",
    fontSize: 16,
  },

  meta: {
    flex: 1,
  },
  title: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
  },
  subtitle: {
    color: "#aaa",
    fontSize: 12,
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
    color: "#9AA0A6",
    fontSize: 12,
  },
});

export default SearchScreen;
