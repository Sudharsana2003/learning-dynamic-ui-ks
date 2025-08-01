import React, { useRef, useState } from "react";
import {
  View,
  FlatList,
  Dimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";
import VideoScreen from "./VideoScreen";

const { height } = Dimensions.get("window");

const VIDEO_LIST = [
  { id: "1", url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4" },
  { id: "2", url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4" },
  { id: "3", url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4" },
];

export default function VideoFeedScreen() {
  const [activeIndex, setActiveIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);

  const handleMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const contentOffsetY = event.nativeEvent.contentOffset.y;
    const newIndex = Math.round(contentOffsetY / height);

    if (newIndex !== activeIndex) {
      setActiveIndex(newIndex);
    }
  };

  React.useEffect(() => {
    // This useEffect is good for programmatic scrolls if activeIndex changes
    if (flatListRef.current) {
      flatListRef.current.scrollToIndex({ index: activeIndex, animated: true });
    }
  }, [activeIndex]);

  return (
    <FlatList
      ref={flatListRef}
      data={VIDEO_LIST}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => (
        <View style={{ height, backgroundColor: "black" }}>
          <VideoScreen videoUrl={item.url} isActive={index === activeIndex} />
        </View>
      )}
      pagingEnabled={false} 
      showsVerticalScrollIndicator={false}
      snapToInterval={height} 
      decelerationRate="fast" 
      disableIntervalMomentum={true} 
      scrollEventThrottle={16}
      onMomentumScrollEnd={handleMomentumScrollEnd}
    />
  );
}
