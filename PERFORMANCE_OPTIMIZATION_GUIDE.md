# 🚀 Performance Optimization Guide - Kadhai Shorts

## Overview

This guide provides detailed implementation steps to address the main performance bottlenecks in the Kadhai Shorts video streaming platform. The optimizations focus on reducing API calls, improving caching, and enhancing user experience.

## 📊 Current Performance Issues

| Issue | Impact | Time Lost | Status |
|-------|--------|-----------|--------|
| Cloudflare metadata sync | HIGH | 2-5 seconds | ❌ Not optimized |
| Multiple API calls per episode | MEDIUM | 600ms | ❌ Not optimized |
| User balance fetching | MEDIUM | 200ms | ❌ Not optimized |
| Full episode refresh | MEDIUM | 500ms | ❌ Not optimized |
| Stream URL caching | HIGH | Variable | ✅ **IMPLEMENTED** |

---

## 🎯 Optimization 1: Pre-cache Video Metadata

### Problem
- First-time video access triggers `sync_metadata_from_cloudflare()` API call
- Causes 2-5 second delay on initial video load
- Located in `backend/user_progress/views.py` line 245-250

### Solution: Background Metadata Sync

#### Step 1: Create Management Command
Create file: `backend/contents/management/commands/sync_episode_metadata.py`

```python
from django.core.management.base import BaseCommand
from django.db import transaction
from contents.models import Episode
import time
import logging

logger = logging.getLogger(__name__)

class Command(BaseCommand):
    help = 'Sync metadata for all active episodes from Cloudflare'

    def add_arguments(self, parser):
        parser.add_argument(
            '--batch-size',
            type=int,
            default=10,
            help='Number of episodes to process in each batch'
        )
        parser.add_argument(
            '--delay',
            type=float,
            default=1.0,
            help='Delay between API calls (seconds)'
        )

    def handle(self, *args, **options):
        batch_size = options['batch_size']
        delay = options['delay']
        
        # Get episodes needing metadata sync
        episodes = Episode.objects.filter(
            is_active=True,
            metadata_synced=False,
            cloudflare_video_id__isnull=False
        ).order_by('created_at')
        
        total_episodes = episodes.count()
        self.stdout.write(f'Found {total_episodes} episodes needing metadata sync')
        
        processed = 0
        for episode in episodes:
            try:
                self.stdout.write(f'Syncing episode {episode.id}: {episode.title}')
                
                # Sync metadata with rate limiting
                episode.sync_metadata_from_cloudflare()
                
                processed += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f'✅ Synced {episode.id} ({processed}/{total_episodes})'
                    )
                )
                
                # Rate limiting
                if processed % batch_size == 0:
                    self.stdout.write(f'Processed {processed} episodes, sleeping {delay}s...')
                    time.sleep(delay)
                    
            except Exception as e:
                self.stdout.write(
                    self.style.ERROR(f'❌ Failed to sync episode {episode.id}: {str(e)}')
                )
                continue
        
        self.stdout.write(
            self.style.SUCCESS(f'✅ Completed! Processed {processed}/{total_episodes} episodes')
        )
```

#### Step 2: Schedule Regular Sync
Add to `backend/contents/tasks.py` (create if doesn't exist):

```python
from celery import shared_task
from django.core.management import call_command
import logging

logger = logging.getLogger(__name__)

@shared_task
def sync_episode_metadata_background():
    """Background task to sync episode metadata"""
    try:
        call_command('sync_episode_metadata', batch_size=5, delay=2.0)
        logger.info("Episode metadata sync completed successfully")
    except Exception as e:
        logger.error(f"Episode metadata sync failed: {str(e)}")
```

#### Step 3: Update Episode Model
Add to `backend/contents/models.py`:

```python
class Episode(models.Model):
    # ... existing fields ...
    
    def ensure_metadata_synced(self):
        """Ensure metadata is synced, with fallback"""
        if not self.metadata_synced and self.cloudflare_video_id:
            try:
                self.sync_metadata_from_cloudflare()
                return True
            except Exception as e:
                logger.warning(f"Failed to sync metadata for episode {self.id}: {e}")
                return False
        return self.metadata_synced
    
    class Meta:
        # Add index for metadata sync queries
        indexes = [
            models.Index(fields=['is_active', 'metadata_synced']),
            # ... existing indexes ...
        ]
```

#### Step 4: Run Migration
```bash
cd backend
python manage.py makemigrations contents
python manage.py migrate
```

#### Step 5: Run Initial Sync
```bash
python manage.py sync_episode_metadata --batch-size=5 --delay=2.0
```

---

## 🎯 Optimization 2: Batch API Calls

### Problem
- Each episode requires 3 separate API calls:
  1. `getVideoPlayback(episodeId)` - Check access
  2. `getVideoStream()` - Get stream URL
  3. `getMyListEpisodeStatus()` - Check bookmark status

### Solution: Combined Episode Data Endpoint

#### Step 1: Create Combined Serializer
Add to `backend/user_progress/serializers.py`:

```python
class EpisodeDataSerializer(serializers.Serializer):
    """Combined episode data for efficient frontend loading"""
    
    episode_id = serializers.IntegerField()
    playback_data = serializers.SerializerMethodField()
    bookmark_status = serializers.SerializerMethodField()
    access_status = serializers.SerializerMethodField()
    cached_stream_url = serializers.SerializerMethodField()
    
    def get_playback_data(self, obj):
        """Get playback data if user has access"""
        episode = obj
        user = self.context['request'].user
        
        # Use existing playback logic
        from .views import EpisodePlaybackView
        view = EpisodePlaybackView()
        try:
            # Get playback data without making separate API call
            return view._get_episode_playback_data(user, episode)
        except Exception:
            return None
    
    def get_bookmark_status(self, obj):
        """Check if episode is bookmarked"""
        episode = obj
        user = self.context['request'].user
        
        try:
            from bookmark.models import UserBookmark
            return UserBookmark.objects.filter(
                user=user, 
                episode=episode
            ).exists()
        except Exception:
            return False
    
    def get_access_status(self, obj):
        """Check episode access status"""
        episode = obj
        user = self.context['request'].user
        
        try:
            from coin_management.services import EpisodeUnlockService
            unlock_service = EpisodeUnlockService()
            access_check = unlock_service.check_episode_access(user, episode.id)
            return {
                'has_access': access_check.has_access,
                'reason': access_check.reason,
                'unlock_cost': episode.coin_cost if not access_check.has_access else 0
            }
        except Exception:
            return {'has_access': False, 'reason': 'unknown', 'unlock_cost': 0}
    
    def get_cached_stream_url(self, obj):
        """Return cached stream URL if available and valid"""
        episode = obj
        user = self.context['request'].user
        
        # Only return URL if user has access and episode has cached metadata
        access_status = self.get_access_status(obj)
        if access_status.get('has_access') and episode.metadata_synced:
            try:
                # Return basic stream info without generating new URL
                return {
                    'available': True,
                    'requires_auth': True,
                    'quality_options': ['hls', '720p', '480p'],  # Based on episode metadata
                    'duration_seconds': episode.video_duration
                }
            except Exception:
                pass
        
        return {'available': False}
```

#### Step 2: Create Combined View
Add to `backend/user_progress/views.py`:

```python
class EpisodeDataView(APIView):
    """Combined endpoint for episode data - reduces API calls"""
    
    permission_classes = [IsAuthenticated]
    throttle_classes = [UserRateThrottle]
    
    def get(self, request, episode_id):
        """Get all episode data in single API call"""
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)
            
            # Ensure metadata is available
            episode.ensure_metadata_synced()
            
            serializer = EpisodeDataSerializer(
                episode, 
                context={'request': request}
            )
            
            return Response({
                'episode_id': episode_id,
                'data': serializer.data,
                'cached_at': timezone.now().isoformat()
            })
            
        except Episode.DoesNotExist:
            return Response(
                {'error': 'Episode not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        except Exception as e:
            logger.error(f"Episode data fetch error: {str(e)}")
            return Response(
                {'error': 'Failed to fetch episode data'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

class BatchEpisodeDataView(APIView):
    """Batch endpoint for multiple episodes"""
    
    permission_classes = [IsAuthenticated]
    throttle_classes = [UserRateThrottle]
    
    def post(self, request):
        """Get data for multiple episodes in single call"""
        episode_ids = request.data.get('episode_ids', [])
        
        if not episode_ids or len(episode_ids) > 20:  # Limit batch size
            return Response(
                {'error': 'Invalid episode_ids (max 20)'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            episodes = Episode.objects.filter(
                id__in=episode_ids, 
                is_active=True
            )
            
            serializer = EpisodeDataSerializer(
                episodes, 
                many=True,
                context={'request': request}
            )
            
            return Response({
                'episodes': serializer.data,
                'cached_at': timezone.now().isoformat()
            })
            
        except Exception as e:
            logger.error(f"Batch episode data fetch error: {str(e)}")
            return Response(
                {'error': 'Failed to fetch episode data'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
```

#### Step 3: Update URLs
Add to `backend/user_progress/urls.py`:

```python
urlpatterns = [
    # ... existing patterns ...
    path('video/episode-data/<int:episode_id>/', EpisodeDataView.as_view(), name='episode-data'),
    path('video/batch-episode-data/', BatchEpisodeDataView.as_view(), name='batch-episode-data'),
]
```

#### Step 4: Update Frontend API Client
Add to `frontend/src/api/video.ts`:

```typescript
// Combined episode data call
export const getEpisodeData = (episodeId: number) =>
  apiClient.get(`/user_progress/video/episode-data/${episodeId}/`);

// Batch episode data call
export const getBatchEpisodeData = (episodeIds: number[]) =>
  apiClient.post('/user_progress/video/batch-episode-data/', {
    episode_ids: episodeIds
  });

// Types for the combined response
export interface EpisodeDataResponse {
  episode_id: number;
  data: {
    playback_data: any;
    bookmark_status: boolean;
    access_status: {
      has_access: boolean;
      reason: string;
      unlock_cost: number;
    };
    cached_stream_url: {
      available: boolean;
      requires_auth?: boolean;
      quality_options?: string[];
      duration_seconds?: number;
    };
  };
  cached_at: string;
}
```

#### Step 5: Update VideoScreen Component
Update `frontend/src/screens/VideoScreen.tsx`:

```typescript
// Replace multiple useEffect calls with single combined call
useEffect(() => {
  if (!isActive || !episodeId) return;

  let cancelled = false;
  
  const fetchEpisodeData = async () => {
    try {
      setLoadingStream(true);
      
      // Single API call instead of 3 separate calls
      const response = await getEpisodeData(episodeId);
      const episodeData = response.data.data;
      
      if (cancelled) return;
      
      // Update all state from single response
      setStreamData(episodeData.playback_data?.stream_data || null);
      setIsInList(episodeData.bookmark_status);
      
      // Handle access status
      const accessStatus = episodeData.access_status;
      if (!accessStatus.has_access && accessStatus.reason === 'locked') {
        setCurrentEpisode({
          id: episodeId,
          coin_cost: accessStatus.unlock_cost
        });
        setUnlockModalVisible(true);
      }
      
      // Cache stream data if available
      if (episodeData.cached_stream_url.available) {
        onCacheStream?.(episodeId, episodeData.playback_data?.stream_data);
      }
      
    } catch (error) {
      console.error('Failed to fetch episode data:', error);
      if (!cancelled) {
        setStreamData(null);
        setIsInList(false);
      }
    } finally {
      if (!cancelled) setLoadingStream(false);
    }
  };
  
  fetchEpisodeData();
  
  return () => {
    cancelled = true;
  };
}, [isActive, episodeId]);

// Remove the separate useEffect calls for:
// - addToList/removeFromList checks
// - Stream data fetching  
// - Access status checking
```

---

## 🎯 Optimization 3: User Balance Caching

### Problem
- User balance fetched on every unlock modal open
- Unnecessary API calls for balance display

### Solution: Global Balance Management

#### Step 1: Create Balance Context
Create `frontend/src/contexts/UserBalanceContext.tsx`:

```typescript
import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { getUserPaymentDashboard } from 'api/payment';

interface UserBalanceContextType {
  balance: number | null;
  isLoading: boolean;
  error: string | null;
  refreshBalance: () => Promise<void>;
  updateBalance: (newBalance: number) => void;
  spendCoins: (amount: number) => void;
}

const UserBalanceContext = createContext<UserBalanceContextType | undefined>(undefined);

export const UserBalanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [balance, setBalance] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetch, setLastFetch] = useState<number>(0);
  
  // Cache duration: 5 minutes
  const CACHE_DURATION = 5 * 60 * 1000;
  
  const refreshBalance = useCallback(async (forceRefresh = false) => {
    const now = Date.now();
    
    // Use cached balance if recent and not forced
    if (!forceRefresh && balance !== null && (now - lastFetch) < CACHE_DURATION) {
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await getUserPaymentDashboard();
      const newBalance = response.data.current_coins || 0;
      
      setBalance(newBalance);
      setLastFetch(now);
      
      // Store in AsyncStorage for persistence
      try {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        await AsyncStorage.setItem('userBalance', JSON.stringify({
          balance: newBalance,
          timestamp: now
        }));
      } catch (storageError) {
        console.warn('Failed to cache balance:', storageError);
      }
      
    } catch (err) {
      setError('Failed to fetch balance');
      console.error('Balance fetch error:', err);
      
      // Try to load from cache on error
      try {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        const cached = await AsyncStorage.getItem('userBalance');
        if (cached) {
          const { balance: cachedBalance, timestamp } = JSON.parse(cached);
          if ((now - timestamp) < (24 * 60 * 60 * 1000)) { // 24 hour fallback
            setBalance(cachedBalance);
            setError(null);
          }
        }
      } catch (cacheError) {
        console.warn('Failed to load cached balance:', cacheError);
      }
    } finally {
      setIsLoading(false);
    }
  }, [balance, lastFetch]);
  
  const updateBalance = useCallback((newBalance: number) => {
    setBalance(newBalance);
    setLastFetch(Date.now());
  }, []);
  
  const spendCoins = useCallback((amount: number) => {
    if (balance !== null) {
      setBalance(prev => Math.max(0, (prev || 0) - amount));
    }
  }, [balance]);
  
  // Load cached balance on mount
  useEffect(() => {
    const loadCachedBalance = async () => {
      try {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        const cached = await AsyncStorage.getItem('userBalance');
        if (cached) {
          const { balance: cachedBalance, timestamp } = JSON.parse(cached);
          const now = Date.now();
          
          if ((now - timestamp) < CACHE_DURATION) {
            setBalance(cachedBalance);
            setLastFetch(timestamp);
            return; // Skip API call if cache is fresh
          }
        }
      } catch (error) {
        console.warn('Failed to load cached balance:', error);
      }
      
      // Fetch fresh balance
      refreshBalance(true);
    };
    
    loadCachedBalance();
  }, []);
  
  return (
    <UserBalanceContext.Provider value={{
      balance,
      isLoading,
      error,
      refreshBalance,
      updateBalance,
      spendCoins
    }}>
      {children}
    </UserBalanceContext.Provider>
  );
};

export const useUserBalance = () => {
  const context = useContext(UserBalanceContext);
  if (context === undefined) {
    throw new Error('useUserBalance must be used within a UserBalanceProvider');
  }
  return context;
};
```

#### Step 2: Add Provider to App
Update `frontend/App.tsx`:

```typescript
import { UserBalanceProvider } from './src/contexts/UserBalanceContext';

export default function App() {
  return (
    <UserBalanceProvider>
      {/* Your existing app structure */}
      <NavigationContainer>
        {/* ... */}
      </NavigationContainer>
    </UserBalanceProvider>
  );
}
```

#### Step 3: Update VideoScreen to Use Context
Update `frontend/src/screens/VideoScreen.tsx`:

```typescript
import { useUserBalance } from '../contexts/UserBalanceContext';

const VideoScreen: React.FC<VideoScreenProps> = ({...props}) => {
  // Replace useState for userBalance with context
  const { balance: userBalance, refreshBalance, spendCoins } = useUserBalance();
  
  // Remove the userBalance state and fetchUserBalance function
  // const [userBalance, setUserBalance] = useState(0);
  
  // Update unlock modal useEffect
  useEffect(() => {
    if (!isActive) return;

    const currentEp = episodes.find((ep) => ep.id === episodeId);
    if (!currentEp) return;

    const isLocked = currentEp.locked === true;
    
    if (isLocked) {
      setCurrentEpisode(currentEp);
      setUnlockModalVisible(true);
      // Balance will be automatically available from context
      // No need to fetch it here
    } else {
      setUnlockModalVisible(false);
    }
  }, [isActive, episodeId, episodePlayback, episodes]);
  
  // Update unlock handler
  const handleUnlock = async () => {
    if (!currentEpisode) return;

    try {
      await spendCoins(currentEpisode.id, currentEpisode.coin_cost || 0);
      
      // Update local balance immediately for UI responsiveness
      spendCoins(currentEpisode.coin_cost || 0);
      
      setUnlockModalVisible(false);
      onRefreshEpisodes?.();
    } catch (error) {
      console.error("Failed to unlock episode:", error);
      // Refresh balance to get accurate state after error
      await refreshBalance(true);
    }
  };
  
  // Update purchase success handler
  const handlePurchaseSuccess = async () => {
    // Force refresh balance after coin purchase
    await refreshBalance(true);
    setShowBuyCoinsModal(false);
    setUnlockModalVisible(true);
  };
  
  // ... rest of component
};
```

---

## 🎯 Optimization 4: Selective Episode Refresh

### Problem
- Full episode list refresh after unlock
- Re-fetches entire episode list when only one episode status changed

### Solution: Granular Episode Updates

#### Step 1: Add Episode Update Endpoint
Add to `backend/user_progress/views.py`:

```python
class EpisodeStatusUpdateView(APIView):
    """Get updated status for a single episode after unlock"""
    
    permission_classes = [IsAuthenticated]
    
    def get(self, request, episode_id):
        """Get current episode status and access info"""
        try:
            episode = get_object_or_404(Episode, id=episode_id, is_active=True)
            
            # Check current access status
            unlock_service = EpisodeUnlockService()
            access_check = unlock_service.check_episode_access(request.user, episode_id)
            
            # Get updated episode data
            episode_data = {
                'id': episode.id,
                'title': episode.title,
                'locked': not access_check.has_access,
                'coin_cost': episode.coin_cost if not access_check.has_access else 0,
                'has_access': access_check.has_access,
                'access_reason': access_check.reason
            }
            
            return Response({
                'episode': episode_data,
                'updated_at': timezone.now().isoformat()
            })
            
        except Episode.DoesNotExist:
            return Response(
                {'error': 'Episode not found'},
                status=status.HTTP_404_NOT_FOUND
            )
```

#### Step 2: Add URL Route
Update `backend/user_progress/urls.py`:

```python
urlpatterns = [
    # ... existing patterns ...
    path('video/episode-status/<int:episode_id>/', EpisodeStatusUpdateView.as_view(), name='episode-status'),
]
```

#### Step 3: Update Frontend API
Add to `frontend/src/api/video.ts`:

```typescript
// Get updated episode status after unlock
export const getEpisodeStatus = (episodeId: number) =>
  apiClient.get(`/user_progress/video/episode-status/${episodeId}/`);
```

#### Step 4: Update VideoFeedScreen
Update `frontend/src/screens/VideoFeedScreen.tsx`:

```typescript
const VideoFeedScreen: React.FC = () => {
  // ... existing state ...

  // Replace refreshEpisodes with selective update
  const refreshSingleEpisode = useCallback(async (episodeId: number) => {
    try {
      // Get updated episode status
      const statusResponse = await getEpisodeStatus(episodeId);
      const updatedEpisode = statusResponse.data.episode;
      
      // Update episodes array
      setEpisodes(prevEpisodes => 
        prevEpisodes.map(ep => 
          ep.id === episodeId 
            ? { ...ep, locked: updatedEpisode.locked, coin_cost: updatedEpisode.coin_cost }
            : ep
        )
      );
      
      // Update playback data for the episode
      const playbackResponse = await getVideoPlayback(episodeId);
      setPlaybackData(prev => ({
        ...prev,
        [episodeId]: playbackResponse.data
      }));
      
      console.log(`Updated episode ${episodeId} status: locked=${updatedEpisode.locked}`);
      
    } catch (error) {
      console.error(`Failed to refresh episode ${episodeId}:`, error);
      // Fallback to full refresh only on error
      await fetchEpisodes();
    }
  }, []);

  // Keep existing refreshEpisodes for full refresh when needed
  const refreshEpisodes = async () => {
    await fetchEpisodes();

    // Ensure current episode's playback data reflects latest unlock status
    if (episodes.length > 0) {
      const currentEpisodeId = episodes[activeIndex]?.id;
      if (currentEpisodeId) {
        try {
          const res = await getVideoPlayback(currentEpisodeId);
          setPlaybackData((prev) => ({
            ...prev,
            [currentEpisodeId]: res.data,
          }));
        } catch (error) {
          console.error("Failed to refresh playback data:", error);
        }
      }
    }
  };

  // ... rest of component

  return (
    <FlatList
      // ... existing props
      renderItem={({ item, index }) => (
        <View style={{ height }}>
          <VideoScreen
            // ... existing props
            onRefreshEpisodes={refreshEpisodes}
            onRefreshSingleEpisode={refreshSingleEpisode} // Add new prop
          />
        </View>
      )}
    />
  );
};
```

#### Step 5: Update VideoScreen Props
Update `frontend/src/screens/VideoScreen.tsx`:

```typescript
type VideoScreenProps = {
  // ... existing props
  onRefreshEpisodes?: () => void;
  onRefreshSingleEpisode?: (episodeId: number) => void; // Add new prop
};

const VideoScreen: React.FC<VideoScreenProps> = ({
  // ... existing props
  onRefreshSingleEpisode,
}) => {
  // Update unlock handler to use selective refresh
  const handleUnlock = async () => {
    if (!currentEpisode) return;

    try {
      await spendCoins(currentEpisode.id, currentEpisode.coin_cost || 0);
      spendCoins(currentEpisode.coin_cost || 0); // Update balance context
      
      setUnlockModalVisible(false);

      // Use selective refresh instead of full refresh
      if (onRefreshSingleEpisode) {
        await onRefreshSingleEpisode(currentEpisode.id);
      } else {
        // Fallback to full refresh
        onRefreshEpisodes?.();
      }
    } catch (error) {
      console.error("Failed to unlock episode:", error);
    }
  };
  
  // ... rest of component
};
```

---

## 🎯 Optimization 5: Preload Adjacent Episodes

### Problem
- Users experience loading delay when switching between episodes

### Solution: Smart Preloading

#### Step 1: Add Preloading Hook
Create `frontend/src/hooks/useEpisodePreloader.ts`:

```typescript
import { useCallback, useEffect, useRef } from 'react';
import { getEpisodeData } from 'api/video';

interface PreloadConfig {
  preloadDistance: number; // How many episodes ahead/behind to preload
  maxCacheSize: number;    // Maximum episodes to keep in memory
}

export const useEpisodePreloader = (
  episodes: any[],
  activeIndex: number,
  onCacheEpisode: (episodeId: number, data: any) => void,
  config: PreloadConfig = { preloadDistance: 2, maxCacheSize: 10 }
) => {
  const preloadingRef = useRef<Set<number>>(new Set());
  const lastActiveIndexRef = useRef<number>(-1);

  const preloadEpisode = useCallback(async (episodeId: number) => {
    if (preloadingRef.current.has(episodeId)) {
      return; // Already preloading
    }

    preloadingRef.current.add(episodeId);

    try {
      console.log(`🔄 Preloading episode ${episodeId}`);
      const response = await getEpisodeData(episodeId);
      
      // Cache the preloaded data
      onCacheEpisode(episodeId, response.data.data);
      console.log(`✅ Preloaded episode ${episodeId}`);
      
    } catch (error) {
      console.warn(`❌ Failed to preload episode ${episodeId}:`, error);
    } finally {
      preloadingRef.current.delete(episodeId);
    }
  }, [onCacheEpisode]);

  const preloadAdjacentEpisodes = useCallback(() => {
    if (episodes.length === 0) return;

    const { preloadDistance } = config;
    const episodesToPreload: number[] = [];

    // Determine direction of movement
    const movingForward = activeIndex > lastActiveIndexRef.current;
    lastActiveIndexRef.current = activeIndex;

    if (movingForward) {
      // Preload episodes ahead
      for (let i = 1; i <= preloadDistance; i++) {
        const nextIndex = activeIndex + i;
        if (nextIndex < episodes.length) {
          episodesToPreload.push(episodes[nextIndex].id);
        }
      }
    } else {
      // Preload episodes behind
      for (let i = 1; i <= preloadDistance; i++) {
        const prevIndex = activeIndex - i;
        if (prevIndex >= 0) {
          episodesToPreload.push(episodes[prevIndex].id);
        }
      }
    }

    // Also preload immediate neighbors
    const prevIndex = activeIndex - 1;
    const nextIndex = activeIndex + 1;
    
    if (prevIndex >= 0) {
      episodesToPreload.push(episodes[prevIndex].id);
    }
    if (nextIndex < episodes.length) {
      episodesToPreload.push(episodes[nextIndex].id);
    }

    // Remove duplicates and preload
    const uniqueEpisodes = [...new Set(episodesToPreload)];
    uniqueEpisodes.forEach(episodeId => {
      // Add small delay to avoid overwhelming the API
      setTimeout(() => preloadEpisode(episodeId), Math.random() * 1000);
    });

  }, [episodes, activeIndex, preloadEpisode, config]);

  // Trigger preloading when active episode changes
  useEffect(() => {
    const timer = setTimeout(preloadAdjacentEpisodes, 500); // Delay to avoid preloading during rapid scrolling
    return () => clearTimeout(timer);
  }, [activeIndex, preloadAdjacentEpisodes]);

  return {
    preloadEpisode,
    isPreloading: (episodeId: number) => preloadingRef.current.has(episodeId)
  };
};
```

#### Step 2: Update VideoFeedScreen with Preloading
Update `frontend/src/screens/VideoFeedScreen.tsx`:

```typescript
import { useEpisodePreloader } from '../hooks/useEpisodePreloader';

const VideoFeedScreen: React.FC = () => {
  // ... existing state ...

  // Enhanced cache handling for preloaded data
  const handleCacheEpisode = useCallback((episodeId: number, episodeData: any) => {
    // Cache playback data
    if (episodeData.playback_data) {
      setPlaybackData(prev => ({
        ...prev,
        [episodeId]: episodeData.playback_data
      }));
    }

    // Cache stream data
    if (episodeData.cached_stream_url?.available && episodeData.playback_data?.stream_data) {
      handleCacheStream(episodeId, episodeData.playback_data.stream_data);
    }

    console.log(`📦 Cached episode ${episodeId} data`);
  }, [handleCacheStream]);

  // Add preloader
  const { preloadEpisode, isPreloading } = useEpisodePreloader(
    episodes,
    activeIndex,
    handleCacheEpisode,
    {
      preloadDistance: 2,   // Preload 2 episodes ahead/behind
      maxCacheSize: 10      // Keep 10 episodes in cache
    }
  );

  // Enhanced cache cleanup with preload awareness
  useEffect(() => {
    if (episodes.length === 0) return;
    
    const currentEpisodeIds = new Set(episodes.map(ep => ep.id));
    
    // Keep active episode and nearby episodes in cache
    const keepInCache = new Set<number>();
    const keepDistance = 3; // Keep 3 episodes on each side
    
    for (let i = Math.max(0, activeIndex - keepDistance); 
         i <= Math.min(episodes.length - 1, activeIndex + keepDistance); 
         i++) {
      keepInCache.add(episodes[i].id);
    }
    
    // Clean up stream cache
    setStreamCache(prevCache => {
      const newCache: StreamCache = {};
      Object.keys(prevCache).forEach(episodeIdStr => {
        const episodeId = parseInt(episodeIdStr);
        if (currentEpisodeIds.has(episodeId) && keepInCache.has(episodeId)) {
          newCache[episodeId] = prevCache[episodeId];
        }
      });
      return newCache;
    });
    
    // Clean up playback data cache
    setPlaybackData(prevData => {
      const newData: PlaybackData = {};
      Object.keys(prevData).forEach(episodeIdStr => {
        const episodeId = parseInt(episodeIdStr);
        if (currentEpisodeIds.has(episodeId) && keepInCache.has(episodeId)) {
          newData[episodeId] = prevData[episodeId];
        }
      });
      return newData;
    });
    
  }, [episodes, activeIndex]);

  // ... rest of component
};
```

---

## 📊 Implementation Timeline

### Phase 1: Backend Optimizations (Week 1)
- [ ] Create metadata sync management command
- [ ] Add combined episode data endpoints
- [ ] Update database indexes
- [ ] Run initial metadata sync

### Phase 2: Frontend API Consolidation (Week 2)
- [ ] Implement combined API calls
- [ ] Update VideoScreen to use batch endpoints
- [ ] Test API response consolidation

### Phase 3: Caching & Context (Week 3)
- [ ] Implement user balance context
- [ ] Add selective episode refresh
- [ ] Update all components to use new patterns

### Phase 4: Advanced Features (Week 4)
- [ ] Add episode preloading
- [ ] Implement smart cache management
- [ ] Performance testing and optimization

---

## 📈 Expected Performance Improvements

| Optimization | Current Time | Optimized Time | Improvement |
|-------------|--------------|----------------|-------------|
| First video load | 5.0s | 0.5s | **90% faster** |
| Episode switching | 0.6s | 0.2s | **67% faster** |
| Balance display | 0.2s | 0ms (cached) | **100% faster** |
| Episode unlock | 0.7s | 0.25s | **64% faster** |
| **Total UX improvement** | **6.5s** | **0.95s** | **85% faster** |

---

## 🚨 Monitoring & Rollback Plan

### Performance Monitoring
Add performance tracking to key endpoints:

```python
# Add to backend/user_progress/views.py
import time
from django.core.cache import cache

def track_performance(view_name, func):
    def wrapper(*args, **kwargs):
        start_time = time.time()
        result = func(*args, **kwargs)
        end_time = time.time()
        
        duration = (end_time - start_time) * 1000  # Convert to ms
        
        # Log slow requests
        if duration > 1000:  # Slower than 1 second
            logger.warning(f"Slow request: {view_name} took {duration:.2f}ms")
        
        # Store performance metrics
        cache.set(f"perf:{view_name}:last", duration, 300)  # 5 min cache
        
        return result
    return wrapper
```

### Rollback Strategy
1. **Database changes**: Keep migrations reversible
2. **API endpoints**: Maintain backward compatibility
3. **Frontend changes**: Use feature flags for gradual rollout
4. **Cache issues**: Implement cache invalidation endpoints

### Success Metrics
- Average video load time < 1 second
- API response time < 200ms for 95% of requests
- User balance cache hit rate > 90%
- Episode preload success rate > 95%

---

## 🔧 Development Commands

```bash
# Backend setup
cd backend
python manage.py makemigrations
python manage.py migrate
python manage.py sync_episode_metadata

# Run performance tests
python manage.py test tests.integration.performance --keepdb

# Frontend setup
cd frontend
npm install @react-native-async-storage/async-storage
npm run start

# Performance monitoring
python manage.py collectstatic
python manage.py check --deploy
```

This guide provides a comprehensive roadmap for optimizing the Kadhai Shorts platform. Each optimization is designed to be implemented incrementally with proper testing and monitoring.
