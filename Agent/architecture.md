# System Architecture Overview

## High-Level Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│  React Native   │    │  Django REST    │    │   External      │
│   Frontend      │◄──►│    Backend      │◄──►│   Services      │
│                 │    │                 │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
│                      │                      │
├─ Expo Framework     ├─ Django 5.2.4       ├─ MessageCentral
├─ React Navigation  ├─ DRF 3.16.0          ├─ RevenueCat ✅
├─ JWT Auth          ├─ SQLite/PostgreSQL   ├─ App Store/Play Store
├─ Video Player      ├─ JWT Authentication  ├─ (Future: CDN)
├─ EAS Build ✅      ├─ Coin Management ✅  ├─ (Future: Redis)
└─ Local Storage     └─ Media File Serving  └─ (Future: Analytics)
```

## Data Flow Architecture

### Authentication Flow
```
Mobile App → Phone Number → Backend → MessageCentral API
     ↓              ↓              ↓            ↓
OTP Verification ← OTP Code ← Verification ID ← SMS OTP
     ↓
JWT Token Generation → Secure Storage → API Requests
```

### Content Delivery Flow
```
User Request → React Native → API Client → Django Views
     ↓              ↓              ↓           ↓
Video Player ← Video URL ← API Response ← Database Query
     ↓              ↓              ↓           ↓
Playback Stats → Analytics → Backend → Progress Tracking
```

### Coin Economy Flow ✅ IMPLEMENTED
```
User Purchase → RevenueCat SDK → App Store/Play Store → Purchase Receipt
     ↓                ↓                ↓                       ↓
Receipt Verify → PaymentService → CoinAccountService → UserCoin Balance
     ↓                ↓                ↓                       ↓
Episode Unlock → EpisodeUnlockService → Spend Coins → EpisodeUnlock Record

Architecture Components:
├─ PaymentService: Purchase orchestration and RevenueCat integration
├─ CoinAccountService: Centralized coin balance and transaction management  
├─ EpisodeUnlockService: Premium content access with coin spending logic
└─ Service Layer Pattern: Clean separation of business logic from views

Note: RevenueCat requires Expo Development Build (not compatible with Expo Go)
```

### Service Layer Architecture ✅ NEW
```
┌─────────────────────────────────────────────────────────────────┐
│                        API Layer (Views)                        │
├─────────────────────────────────────────────────────────────────┤
│                      Service Layer                              │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │ PaymentService  │ │CoinAccountService│ │EpisodeUnlockSvc │   │
│  │                 │ │                 │ │                 │   │
│  │ - Purchase      │ │ - Balance Mgmt  │ │ - Access Check  │   │
│  │ - Verification  │ │ - Transactions  │ │ - Coin Spending │   │
│  │ - RevenueCat    │ │ - Add/Spend     │ │ - Unlock Logic  │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│                       Model Layer                               │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │  CoinPackage    │ │   UserCoin      │ │  EpisodeUnlock  │   │
│  │  PurchaseOrder  │ │ CoinTransaction │ │    Episode      │   │
│  │     Payment     │ │                 │ │                 │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
└─────────────────────────────────────────────────────────────────┘

Benefits:
✅ Clean separation of concerns
✅ Centralized business logic
✅ Easy testing and mocking
✅ Transactional safety with @atomic decorators
✅ Consistent error handling across services
```

## Backend Architecture

### Django Project Structure
```
backend/
├── core/                    # Project settings and main URLs
│   ├── settings.py         # Configuration
│   ├── urls.py            # Main URL routing
│   └── wsgi.py            # WSGI application
├── contents/               # Content management (IMPLEMENTED ✅)
│   ├── models.py          # Show, Episode, Genre models
│   ├── views.py           # Admin-only content management  
│   ├── serializers.py     # DRF serializers (ShowListSerializer fixed)
│   ├── admin.py           # Administrative interface with analytics
│   └── urls.py            # Admin content management routes
├── user_progress/         # User interaction tracking (IMPLEMENTED ✅)
│   ├── models.py          # UserEpisodeUnlock, Reservation models
│   ├── views.py           # Home, Search, Reserve, Stats APIs
│   ├── serializers.py     # User progress serializers
│   ├── admin.py           # Progress tracking admin interface
│   └── urls.py            # User-facing API routes
├── user_management/        # User auth and profiles (IMPLEMENTED ✅)
│   ├── models.py          # CustomUser with phone auth
│   ├── views.py           # Auth APIs, OTP verification
│   ├── serializers.py     # User profile serializers
│   ├── admin.py           # User management administrative interface
│   └── urls.py            # User API routes
├── language/              # Language support (IMPLEMENTED ✅)
│   ├── models.py          # Language model with audio preferences
│   ├── admin.py           # Language management admin
│   └── [tests, migrations] # Complete language system
├── coin_management/       # Virtual currency (IMPLEMENTED ✅)
│   ├── models.py          # UserCoin, CoinPackage, CoinTransaction, RevenueCatWebhook
│   ├── views.py           # Coin APIs & RevenueCat integration
│   ├── serializers.py     # Coin transaction serializers
│   ├── services.py        # RevenueCat service integration
│   ├── admin.py           # Comprehensive coin management admin
│   ├── signals.py         # Automatic coin account creation
│   └── urls.py            # Coin API routes
├── user_progress/         # User interaction tracking (IMPLEMENTED ✅)
│   ├── models.py          # UserEpisodeUnlock with unlock methods, Reservation
│   ├── views.py           # Home, Search, Reserve, Stats APIs  
│   ├── serializers.py     # Progress tracking serializers
│   ├── admin.py           # Progress and reservation admin
│   └── urls.py            # User-facing API routes
├── wrappers/              # External service integrations (IMPLEMENTED ✅)
│   ├── auth_io.py         # MessageCentral OTP wrapper
│   └── internal_otp.py    # Development OTP fallback
├── [IMPLEMENTED MODULES]  # Core functionality complete ✅
│   ├── contents/          # Content management system
│   ├── user_management/   # User authentication & profiles  
│   ├── coin_management/   # Virtual currency & payments
│   ├── user_progress/     # Episode unlocks & reservations
│   └── language/          # Multi-language support
└── [PENDING APPS]         # Future enhancements 📋
    ├── bookmark/          # User favorites (basic structure exists)
    ├── payment_integration/ # Payment and billing features 
    ├── notification/      # Push notifications (basic structure exists)
    ├── episodes/          # Advanced episode management (basic structure exists)
    └── video_streaming/   # Advanced video delivery (basic structure exists)
```

### Database Schema Design

#### Current Implementation Status ✅
- **All core models implemented and tested**
- **86 comprehensive tests covering all functionality**  
- **Proper foreign key relationships and constraints**
- **Enhanced models with analytics capabilities**

```mermaid
erDiagram
    CustomUser ||--o{ Reservation : makes
    CustomUser ||--o{ UserEpisodeUnlock : unlocks
    CustomUser ||--o{ UserCoin : has_account
    CustomUser ||--o{ CoinTransaction : performs
    CustomUser }o--|| Language : speaks
    
    Show ||--o{ Episode : contains
    Show }o--|| Genre : belongs_to
    Show ||--o{ Reservation : reserved
    
    Episode }o--|| Language : audio_language
    Episode }o--|| Genre : episode_genre
    Episode ||--o{ UserEpisodeUnlock : unlocked_by
    
    Language ||--o{ CustomUser : preferred_language
    Language ||--o{ Episode : episode_language
    
    Genre ||--o{ Show : categorizes
    Genre ||--o{ Episode : episode_category
    
    CoinPackage ||--o{ CoinTransaction : purchased_as
    CoinPackage ||--o{ PurchaseOrder : package_for
    
    UserCoin ||--o{ CoinTransaction : account_transactions
    
    PurchaseOrder }o--|| CustomUser : belongs_to
    PurchaseOrder }o--|| CoinPackage : for_package
```

#### Advanced Model Features ✅
- **UserEpisodeUnlock**: Tracks unlock methods (free, coins, admin, promotion) and coin costs
- **Reservation**: User reservations for coming-soon shows with proper constraints
- **CoinTransaction**: Immutable transaction records for audit trail
- **UserCoin**: Centralized coin balance management with lifetime tracking
- **CoinPackage**: Flexible pricing with bonus coins and RevenueCat integration

### API Layer Architecture

#### Test Coverage Architecture ✅ NEW
```
Test Suite (86 Tests) - Comprehensive Coverage
├─ Contents Module (3 tests)
│  ├─ GenreModelTest: Genre creation and string representation
│  ├─ ShowModelTest: Show creation with genre relationships  
│  └─ EpisodeModelTest: Episode creation with show relationships
├─ User Management (8 tests)
│  ├─ CustomUserModelTest: Phone auth, profiles, language preferences
│  ├─ LanguageUpdateSerializerTest: Serializer validation
│  ├─ UserManagementAPITest: API endpoints and OTP flow
│  └─ UserManagementIntegrationTest: Complete registration flow
├─ Language Module (8 tests)
│  ├─ LanguageModelTest: Model creation, uniqueness, relationships
│  ├─ LanguageQueryTest: Language analytics and user preferences
│  └─ LanguageRelationshipTest: Foreign key relationships and cascades
├─ Coin Management (16 tests)
│  ├─ UserCoinModelTest: Balance management, add/spend operations
│  ├─ CoinTransactionModelTest: Transaction ordering and audit trail
│  ├─ PaymentModelsTestCase: Purchase order creation and workflow
│  ├─ PaymentServiceTest: RevenueCat integration and service layer
│  ├─ CoinManagementAPITest: API endpoints and authentication
│  ├─ CoinManagementIntegrationTest: Complete purchase workflow
│  └─ EpisodeUnlockWithCoinsTest: Episode unlocking with coin spending
├─ User Progress (30 tests)
│  ├─ UserEpisodeUnlockModelTest: Basic unlock functionality (8 tests)
│  ├─ UserProgressQueryTest: Analytics and progress tracking (3 tests)  
│  ├─ UserProgressAPITest: Basic API endpoint testing (2 tests)
│  ├─ ReservationModelTest: Comprehensive reservation testing (9 tests)
│  ├─ UserProgressAPIViewsTest: Enhanced API behavior testing (7 tests)
│  └─ UserEpisodeUnlockEnhancedTest: Advanced unlock features (5 tests)
└─ Payment Integration (21 tests)
   ├─ CoinPackageAPITest: Package management and purchase APIs
   ├─ PaymentIntegrationTestCase: Payment workflow testing
   └─ PaymentServiceTest: Service layer integration testing

Key Testing Patterns:
✅ Model validation and constraint testing
✅ API endpoint authentication and authorization  
✅ Business logic validation in service layers
✅ Database relationship and cascade testing
✅ Error handling and edge case coverage
✅ Integration testing for complete workflows
```

#### API Security & Authentication ✅ IMPLEMENTED
- **JWT-based authentication** with refresh tokens
- **Phone number as primary identifier** with OTP verification  
- **Custom user model** with profile fields and language preferences
- **Proper permission classes**: IsAuthenticated/IsAdminUser on all endpoints
- **URL security audit**: All endpoints properly secured and tested

#### Content Management APIs ✅ IMPLEMENTED  
- **RESTful API design** with proper HTTP methods
- **Serializer-based data transformation** (ShowListSerializer fixed for actual fields)
- **Architectural separation**: Contents (admin/CMS) vs User Progress (user-facing APIs)
- **Admin interfaces**: Comprehensive admin panels with analytics dashboards
- **Genre-based content filtering** with display ordering

#### User Progress APIs ✅ IMPLEMENTED
- **Home screen API**: Featured content and user recommendations
- **Search API**: Content discovery with proper authentication
- **Reservation API**: Coming-soon show reservations with validation
- **Progress tracking**: Episode unlock history and analytics
- **Statistics API**: User progress metrics and completion tracking

**Media Handling**
- File uploads to local media directory
- URL-based media serving (development)
- Future: CDN integration for production

## Frontend Architecture

### React Native App Structure
```
frontend/src/
├── api/                    # API integration layer
│   ├── apiClient.ts       # Axios configuration
│   └── auth.ts            # Authentication APIs
├── components/            # Reusable UI components
│   ├── SplashScreen.tsx   # App initialization
│   ├── StyledSolidButton.tsx # Custom button
│   ├── home/              # Home screen components
│   └── video/             # Video player components
├── navigation/            # App navigation
│   └── BottomTabNavigator.tsx # Tab-based navigation
├── screens/               # Screen components
│   ├── HomeScreen.tsx     # Content discovery
│   ├── VideoScreen.tsx    # Video player
│   ├── SearchScreen.tsx   # Content search
│   └── [Auth Screens]     # Login flow
├── types/                 # TypeScript definitions
│   └── types.ts           # Data models
├── utils/                 # Utility functions
├── theme/                 # UI theme and styling
├── config/                # App configuration
│   └── apiConfig.ts       # Environment-based API URLs
└── assets/                # Static assets (SVG icons)
```

### State Management Pattern
- **Local State**: React hooks (useState, useEffect)
- **Navigation State**: React Navigation
- **Authentication State**: SecureStore + Context
- **API State**: Direct API calls with loading states
- **Future**: Consider Redux Toolkit for complex state

### Navigation Architecture
```
App.tsx
├── AuthStack (Unauthenticated)
│   ├── PhoneNumberVerifyScreen
│   ├── AddUserInfoScreen
│   ├── OtpVerificationScreen
│   ├── VerificationSuccessScreen
│   └── SelectLanguageScreen
└── MainStack (Authenticated)
    ├── BottomTabNavigator
    │   ├── Home
    │   ├── My List (placeholder)
    │   └── Profile (placeholder)
    ├── VideoFeedScreen
    └── SearchScreen
```

## Integration Architecture

### External Services
1. **MessageCentral API**
   - OTP generation and verification
   - SMS delivery
   - Wrapper implementation in backend

2. **Future Integrations**
   - CDN for video delivery (AWS CloudFront, Cloudflare)
   - Payment gateways (Stripe, Razorpay)
   - Push notifications (FCM, APNS)
   - Analytics (Google Analytics, Mixpanel)
   - Caching (Redis)

### Development Environment
- **Backend**: Django development server (port 8000)
- **Frontend**: Expo development server (automatic port detection)
- **Database**: SQLite for development
- **Media Files**: Local file serving

### Production Considerations
- **Database**: PostgreSQL with proper indexing
- **Media Storage**: Cloud storage (AWS S3) + CDN
- **Video Streaming**: Adaptive bitrate streaming
- **Caching**: Redis for session management and API caching
- **Load Balancing**: Multiple Django instances behind load balancer
- **Security**: HTTPS, CORS configuration, rate limiting

## Security Architecture

### Authentication Security
- JWT tokens with expiration
- Secure token storage (expo-secure-store)
- Phone number verification
- Rate limiting on OTP endpoints

### API Security
- Token-based authentication
- Input validation and sanitization
- CORS configuration
- Future: API rate limiting, request signing

### Data Security
- User data encryption at rest
- Secure media file serving
- Privacy compliance (GDPR, CCPA)
- Content access controls

## Performance Considerations

### Backend Performance
- Database query optimization
- API response caching
- Media file compression
- Background task processing

### Frontend Performance
- Image/video lazy loading
- Component memoization
- Efficient list rendering
- Offline content caching

### Scaling Strategy
- Horizontal database scaling
- CDN for global content delivery
- Microservices migration path
- Real-time features with WebSockets
