import { createContext, useContext } from 'react';
import { Dimensions } from 'react-native';

const { height } = Dimensions.get('window');

export const FeedHeightContext = createContext<number>(height);

export const useFeedHeight = () => useContext(FeedHeightContext);
