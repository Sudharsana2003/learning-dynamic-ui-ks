# Coin Management - Frontend Integration Tasks


**Status:** Backend Complete ✅ | Frontend Integration In Progress 🔄  
**Priority:** High (Revenue Blocking)   
**Owner:** Frontend Team  
**Dependencies:** RevenueCat client account setup  
**Updated:** August 12, 2025 - Added new service layer endpoints

---

## 🎯 **Backend Architecture Complete** 

### ✅ Implemented Service Layer Pattern
- **PaymentService**: Purchase orchestration with RevenueCat integration
- **CoinAccountService**: Centralized coin balance and transaction management
- **EpisodeUnlockService**: Premium content access with coin spending logic
- **Clean Domain Separation**: payment_integration ↔ coin_management ↔ contents

### ✅ Current API Endpoints (Production Ready - Corrected URLs)

#### Payment Integration
```http
GET /api/payments/packages/                    # Get available coin packages 
POST /api/payments/orders/create/              # Create purchase order 
POST /api/payments/orders/verify/              # Verify RevenueCat purchase 
POST /api/payments/complete/                   # Complete purchase (alternative) 
GET /api/payments/history/                     # Get purchase history 
```

#### Coin Management  
```http
GET /api/coins/account/balance/                # Get current balance + stats 
GET /api/coins/account/transactions/           # Get transaction history 
```

#### Episode Unlocking (User Progress Module)
```http
POST /api/user_progress/unlocks/unlock/        # Unlock episode with coins 
GET /api/user_progress/unlocks/check-access/{id}/  # Check episode access status 
GET /api/user_progress/unlocks/                # Get user's unlocked episodes 
```

---

## 📱 Frontend Integration Checklist

### 1. Package Installation & Setup

#### Required Dependencies
```bash
# RevenueCat SDK for Expo (requires development build)
npx expo install react-native-purchases
npx expo install @react-native-async-storage/async-storage  # Token storage

# Optional: UI components for purchase flows
npx expo install react-native-purchases-ui  # Pre-built purchase UI
```

#### Environment Configuration
```typescript
// config/constants.ts
export const REVENUECAT_CONFIG = {
  IOS_API_KEY: 'your_ios_api_key',
  ANDROID_API_KEY: 'your_android_api_key',
  ENTITLEMENTS: {
    // Define any subscription entitlements if applicable
  }
};

export const API_ENDPOINTS = {
  // Payment endpoints (CORRECTED URLS)
  COIN_PACKAGES: '/api/payments/packages/',
  CREATE_PURCHASE_ORDER: '/api/payments/orders/create/',
  VERIFY_PURCHASE: '/api/payments/orders/verify/',
  COMPLETE_PURCHASE: '/api/payments/complete/',
  PURCHASE_HISTORY: '/api/payments/history/',
  
  // Coin management
  COIN_BALANCE: '/api/coins/account/balance/',
  COIN_TRANSACTIONS: '/api/coins/account/transactions/',
  
  // Episode unlocking (CORRECTED URLS)
  UNLOCK_EPISODE: '/api/user_progress/unlocks/unlock/',
  CHECK_ACCESS: '/api/user_progress/unlocks/check-access/{id}/',
  MY_UNLOCKED_EPISODES: '/api/user_progress/unlocks/'
};
```

### 2. RevenueCat Integration Setup

#### App Configuration
```typescript
// App.tsx or main app component
import React from 'react';
import Purchases from 'react-native-purchases';
import { REVENUECAT_CONFIG } from './config/constants';

export default function App() {
  useEffect(() => {
    const initRevenueCat = async () => {
      try {
        await Purchases.setLogLevel(Purchases.LOG_LEVEL.VERBOSE); // For debugging
        await Purchases.configure({
          apiKey: Platform.OS === 'ios' 
            ? REVENUECAT_CONFIG.IOS_API_KEY 
            : REVENUECAT_CONFIG.ANDROID_API_KEY,
        });
        
        // Set user ID (use your backend user ID)
        await Purchases.logIn(userStore.userId.toString());
        
        console.log('RevenueCat initialized successfully');
      } catch (error) {
        console.error('RevenueCat initialization failed:', error);
      }
    };

    if (userStore.isLoggedIn) {
      initRevenueCat();
    }
  }, [userStore.isLoggedIn]);

  return (
    // Your app components
  );
}
```

### 3. Coin Package Store Implementation

#### Create Coin Package Hook
```typescript
// hooks/useCoinPackages.ts
import { useState, useEffect } from 'react';
import { apiClient } from '../api/client';
import Purchases from 'react-native-purchases';

interface CoinPackage {
  id: number;
  name: string;
  coins: number;
  bonus_coins: number;
  total_coins: number;
  price: string;
  currency: string;
  revenuecat_product_id: string;
  is_active: boolean;
  display_order: number;
  description: string;
}

export const useCoinPackages = () => {
  const [packages, setPackages] = useState<CoinPackage[]>([]);
  const [revenuecat_products, setRevenueCatProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPackages = async () => {
    try {
      setLoading(true);
      
      // Fetch packages from backend
      const response = await apiClient.get('/api/payments/packages/');
      const backendPackages = response.data;
      
      // Fetch RevenueCat product info
      const offerings = await Purchases.getOfferings();
      const products = offerings.current?.availablePackages || [];
      
      // Merge backend data with RevenueCat pricing
      const mergedPackages = backendPackages.map(pkg => {
        const rcProduct = products.find(p => 
          p.product.identifier === pkg.revenuecat_product_id
        );
        return {
          ...pkg,
          revenuecat_price: rcProduct?.product.price || pkg.price,
          revenuecat_currency: rcProduct?.product.currencyCode || pkg.currency
        };
      });
      
      setPackages(mergedPackages);
      setRevenueCatProducts(products);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPackages();
  }, []);

  return { packages, revenuecat_products, loading, error, refetch: fetchPackages };
};
```

### 4. Purchase Flow Implementation

#### Purchase Service
```typescript
// services/purchaseService.ts
import { apiClient } from '../api/client';
import Purchases from 'react-native-purchases';

export class PurchaseService {
  
  static async purchaseCoinPackage(packageId: number) {
    try {
      // 1. Create purchase order in backend (CORRECTED URL)
      const orderResponse = await apiClient.post('/api/payments/orders/create/', {
        coin_package_id: packageId
      });
      
      if (!orderResponse.data.success) {
        throw new Error('Failed to create purchase order');
      }
      
      const { order_id, coin_package } = orderResponse.data;
      
      // 2. Find RevenueCat product
      const offerings = await Purchases.getOfferings();
      const products = offerings.current?.availablePackages || [];
      const rcPackage = products.find(p => 
        p.product.identifier === coin_package.revenuecat_product_id
      );
      
      if (!rcPackage) {
        throw new Error('Product not found in RevenueCat');
      }
      
      // 3. Make RevenueCat purchase
      const purchaseResult = await Purchases.purchasePackage(rcPackage);
      
      // 4. Verify purchase in backend (CORRECTED URL)
      const verificationResponse = await apiClient.post('/api/payments/orders/verify/', {
        order_id: order_id,
        receipt_data: purchaseResult.customerInfo.originalPurchaseDate
      });
      
      if (!verificationResponse.data.success) {
        throw new Error('Failed to verify purchase');
      }
      
      return {
        success: true,
        coins_added: verificationResponse.data.coins_added,
        new_balance: verificationResponse.data.new_balance
      };
      
    } catch (error) {
      console.error('Purchase failed:', error);
      throw error;
    }
  }
  
  static async restorePurchases() {
    try {
      const customerInfo = await Purchases.restorePurchases();
      // Handle any restoration logic
      return customerInfo;
    } catch (error) {
      console.error('Restore failed:', error);
      throw error;
    }
  }
}
```

### 5. Coin Balance Management

#### Coin Balance Hook
```typescript
// hooks/useCoinBalance.ts
import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../api/client';

interface CoinBalance {
  balance: number;
  lifetime_earned: number;
  lifetime_spent: number;
}

interface CoinTransaction {
  id: number;
  amount: number;
  transaction_type: 'earned' | 'spent';
  description: string;
  created_at: string;
  balance_after: number;
  episode?: {
    id: number;
    title: string;
    show: {
      id: number;
      title: string;
    };
  };
}

export const useCoinBalance = () => {
  const [balance, setBalance] = useState<CoinBalance | null>(null);
  const [transactions, setTransactions] = useState<CoinTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBalance = useCallback(async () => {
    try {
      setLoading(true);
      const response = await apiClient.get('/api/coins/account/balance/');
      setBalance(response.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTransactions = useCallback(async () => {
    try {
      const response = await apiClient.get('/api/coins/account/transactions/');
      setTransactions(response.data);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    fetchBalance();
    fetchTransactions();
  }, [fetchBalance, fetchTransactions]);

  return { 
    balance, 
    transactions, 
    loading, 
    error, 
    refetchBalance: fetchBalance,
    refetchTransactions: fetchTransactions
  };
};
```
  - [ ] Configure available products/packages matching backend

- [ ] **Purchase flow screens**
  - [ ] Buy coins popup/modal
  - [ ] Package selection with price comparison
  - [ ] Purchase confirmation dialog
  - [ ] Loading states during purchase processing

#### Purchase Verification
- [ ] **Backend verification**
  - [ ] Call `POST /api/payments/orders/verify/` after purchase (CORRECTED URL)
  - [ ] Required payload: `{order_id: string, receipt_data: string}`
  - [ ] Handle purchase success/failure responses
  - [ ] Update local coin balance after successful purchase
  - [ ] Show purchase success confirmation

### 3. UI/UX Implementation

#### Design Components
- [ ] **Coin-related UI elements**
  - [ ] Coin icon and branding
  - [ ] Package cards with value highlighting
  - [ ] Balance display with animations
  - [ ] Purchase success animations
  - [ ] Insufficient balance warning modals

#### Navigation Updates
- [ ] **Screen navigation**
  - [ ] Add "Buy Coins" navigation option
  - [ ] Integrate coin balance in main navigation
  - [ ] Episode unlock flow navigation
  - [ ] Purchase history screen

---

## 🔧 Backend Configuration Tasks

### Episode Configuration
- [ ] **Set episode coin costs**
  - [ ] Use Django admin panel at `/admin/contents/episode/`
  - [ ] Set `coin_cost` field for premium episodes (default: 0 for free)
  - [ ] Recommended costs: 5-15 coins per premium episode

- [ ] **Configure episode unlock rules**
  - [ ] Set sequential unlock requirements (must unlock previous episodes)
  - [ ] Configure free vs premium episode ratios
  - [ ] Set up episode release schedules

### Admin Panel Setup
- [ ] **Coin management admin**
  - [ ] Train client on coin package management
  - [ ] Set up coin transaction monitoring
  - [ ] Configure promotional coin grants
  - [ ] Set up analytics dashboard

### Expo Development Build Setup ⚠️ CRITICAL
- [ ] **EAS Configuration Required**
  ```json
  // eas.json
  {
    "build": {
      "development": {
        "developmentClient": true,
        "distribution": "internal"
      },
      "preview": {
        "distribution": "internal"
      },
      "production": {}
    }
  }
  ```
- [ ] **RevenueCat SDK Installation**
  ```bash
  npx expo install expo-dev-client
  npx expo install react-native-purchases react-native-purchases-ui
  ```
- [ ] **Build Commands**
  ```bash
  # iOS Development Build
  eas build --platform ios --profile development
  
  # Android Development Build  
  eas build --platform android --profile development
  ```

---

## 🧪 Testing Requirements

### Development Testing
- [ ] **Expo Development Build Setup**
  - [ ] Install EAS CLI: `npm install -g eas-cli`
  - [ ] Configure EAS: `eas build:configure`
  - [ ] Update `eas.json` with development client profile
  - [ ] Build for testing: `eas build --platform ios --profile development`

- [ ] **API integration tests**
  - [ ] Test all coin API endpoints with React Native
  - [ ] Verify JWT authentication flow
  - [ ] Test error handling and edge cases
  - [ ] Load testing with multiple users

### Purchase Testing  
- [ ] **RevenueCat sandbox testing**
  - [ ] Set up RevenueCat sandbox accounts
  - [ ] Build Expo development build (RevenueCat doesn't work in Expo Go)
  - [ ] Test iOS App Store sandbox purchases on development build
  - [ ] Test Google Play sandbox purchases on development build
  - [ ] Verify webhook processing

### User Flow Testing
- [ ] **End-to-end scenarios**
  - [ ] New user onboarding with welcome coins
  - [ ] Purchase coins → unlock episode workflow
  - [ ] Insufficient balance handling
  - [ ] Purchase failure recovery

---

## 🚀 Production Deployment

### RevenueCat Production Setup
- [ ] **Client account configuration**
  ```
  Required from client:
  - RevenueCat production project
  - App Store Connect app setup
  - Google Play Console app setup
  - Product ID configurations
  ```

- [ ] **Webhook configuration**
  - [ ] Set production webhook URL: `https://yourdomain.com/api/payments/webhook/revenuecat/` (CORRECTED URL)
  - [ ] Configure webhook authentication
  - [ ] Test production webhook delivery

### App Store Configuration
- [ ] **iOS setup**
  - [ ] Configure in-app purchase products in App Store Connect
  - [ ] Match product IDs with RevenueCat configuration
  - [ ] Submit for App Store review

- [ ] **Android setup**  
  - [ ] Configure in-app products in Google Play Console
  - [ ] Set up Play Billing library
  - [ ] Test with Play Console sandbox

---

## 📊 Success Metrics

### Technical Metrics
- [ ] **API performance**
  - [ ] Coin balance API response time < 200ms
  - [ ] Purchase verification success rate > 99%
  - [ ] Episode unlock success rate > 99%

### Business Metrics
- [ ] **Revenue tracking**
  - [ ] Daily coin sales tracking
  - [ ] Episode unlock conversion rates
  - [ ] User retention after first purchase
  - [ ] Average revenue per user (ARPU)

---

## 🔗 Related Files

- **Backend Implementation:** `/backend/coin_management/`
- **API Documentation:** `/backend/coin_management/urls.py`
- **Test Scripts:** `/backend/test_coin_system.py`
- **Database Models:** `/backend/coin_management/models.py`

---

## 📞 Support & Quick Reference

### Authentication Headers Required
```javascript
headers: {
  'Authorization': `Bearer ${jwt_token}`,
  'Content-Type': 'application/json'
}
```

### Key Response Structures
```javascript
// Balance Response
{balance: 100, lifetime_earned: 500, lifetime_spent: 400}

// Package Response
{id: 1, name: "Starter Pack", coins: 55, bonus_coins: 10, price: "₹99"}

// Spend Response (Success)
{success: true, new_balance: 45, episode_unlocked: true}
```

### RevenueCat Expo Integration
```javascript
// App.tsx - RevenueCat initialization
import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';

export default function App() {
  useEffect(() => {
    Purchases.setLogLevel(LOG_LEVEL.VERBOSE);
    
    if (Platform.OS === 'ios') {
      Purchases.configure({apiKey: '<revenuecat_ios_api_key>'});
    } else if (Platform.OS === 'android') {
      Purchases.configure({apiKey: '<revenuecat_android_api_key>'});
    }
  }, []);
}
```

### RevenueCat Integration
### 6. Episode Unlocking Integration (NEW)

#### Episode Access Hook
```typescript
// hooks/useEpisodeAccess.ts
import { useState, useCallback } from 'react';
import { apiClient } from '../api/client';

interface EpisodeAccessInfo {
  has_access: boolean;
  reason: string;
  code: 'FREE' | 'UNLOCKED' | 'REQUIRES_COINS' | 'TIME_LOCKED';
  coin_cost?: number;
  can_afford?: boolean;
  current_balance?: number;
  unlock_time?: string;
}

interface UnlockResult {
  success: boolean;
  message?: string;
  error?: string;
  episode_id?: number;
  coins_spent?: number;
  remaining_balance?: number;
  unlocked_at?: string;
  already_unlocked?: boolean;
  code?: string;
}

export const useEpisodeAccess = () => {
  const [loading, setLoading] = useState(false);

  const checkAccess = useCallback(async (episodeId: number): Promise<EpisodeAccessInfo> => {
    try {
      setLoading(true);
      const response = await apiClient.get(`/api/user_progress/unlocks/check-access/${episodeId}/`);
      return response.data;
    } finally {
      setLoading(false);
    }
  }, []);

  const unlockEpisode = useCallback(async (episodeId: number): Promise<UnlockResult> => {
    try {
      setLoading(true);
      const response = await apiClient.post('/api/user_progress/unlocks/unlock/', {
        episode_id: episodeId
      });
      return response.data;
    } catch (error) {
      if (error.response?.data) {
        return error.response.data; // Backend returns structured error
      }
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  const getUnlockedEpisodes = useCallback(async () => {
    try {
      const response = await apiClient.get('/api/user_progress/unlocks/');
      return response.data;
    } catch (error) {
      console.error('Failed to fetch unlocked episodes:', error);
      throw error;
    }
  }, []);

  return { 
    checkAccess, 
    unlockEpisode, 
    getUnlockedEpisodes, 
    loading 
  };
};
```

---

## 🧪 Testing Strategy

### Backend Testing (Completed ✅)
- Service layer unit tests with comprehensive coverage
- API endpoint integration tests  
- Payment flow simulation tests
- Episode unlock logic validation
- Error handling and edge cases

### Frontend Testing Checklist
- [ ] **RevenueCat Integration Tests**
  - [ ] Purchase flow in development build
  - [ ] Receipt validation with backend
  - [ ] Error handling for failed purchases
  - [ ] Restore purchases functionality

- [ ] **UI Component Tests**
  - [ ] Coin balance widget updates
  - [ ] Episode unlock button states
  - [ ] Insufficient coins handling
  - [ ] Loading states and error messages

- [ ] **E2E Testing**
  - [ ] Complete purchase-to-unlock flow
  - [ ] Balance updates after purchases
  - [ ] Offline/online state handling
  - [ ] Multiple episode unlocks

---

## 🚀 Deployment Considerations

### RevenueCat Configuration
- [ ] **Store Setup**
  - [ ] App Store Connect: Configure in-app purchases
  - [ ] Google Play Console: Set up billing products
  - [ ] RevenueCat dashboard: Match product IDs

- [ ] **Backend Configuration**
  - [ ] Update `CoinPackage.revenuecat_product_id` to match store products
  - [ ] Configure RevenueCat webhook URLs for production (CORRECTED: `/api/payments/webhook/revenuecat/`)
  - [ ] Set up proper environment variables

### Build Configuration  
- [ ] **Expo Development Build**
  - [ ] RevenueCat requires development build (not Expo Go)
  - [ ] Configure `app.json` with proper bundle identifiers
  - [ ] Add RevenueCat SDK to development build

### Production Checklist
- [ ] **Security**
  - [ ] Secure API keys and secrets
  - [ ] Receipt validation server-side only
  - [ ] Rate limiting on coin-related endpoints

- [ ] **Monitoring**
  - [ ] Purchase success/failure tracking
  - [ ] RevenueCat webhook monitoring  
  - [ ] User balance audit logs

---

## 📚 Documentation Links

- **Backend API Documentation**: `/Agent/api-endpoints.md`
- **Architecture Overview**: `/Agent/architecture.md`  
- **RevenueCat Documentation**: https://docs.revenuecat.com/
- **Expo Development Builds**: https://docs.expo.dev/development/introduction/

---

**Frontend Implementation Status: Ready for Development** 🚀
**Backend Status: Production Ready** ✅
