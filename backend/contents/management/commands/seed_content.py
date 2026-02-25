"""
Management command to populate the database with seed content data:
Languages, Genres, Shows, Seasons, and Episodes.

Usage:
    python manage.py seed_content          # Create seed data (skip existing)
    python manage.py seed_content --reset  # Clear and recreate all seed data
"""

import urllib.request
from pathlib import PurePosixPath
from urllib.parse import unquote, urlparse

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand

from contents.models import Episode, Genre, Season, Show, VideoStreamingSettings
from language.models import Language

# Modeltranslation language codes (for setting per-language video IDs)
TRANSLATION_LANG_CODES = [code for code, _ in settings.LANGUAGES]

# Azure Blob base URL for seed images
BLOB_BASE = "https://kadhaishortstest.blob.core.windows.net/kadhaishortsmedia/mock_content_datas"

# ── Language definitions ──────────────────────────────────────────────
LANGUAGES = [
    {
        "code": "bn",
        "name": "Bengali",
        "native_name": "বাংলা",
        "image": f"{BLOB_BASE}/languages/bengali.png",
    },
    {
        "code": "hi",
        "name": "Hindi",
        "native_name": "हिन्दी",
        "image": f"{BLOB_BASE}/languages/hindi.png",
    },
    {
        "code": "kn",
        "name": "Kannada",
        "native_name": "ಕನ್ನಡ",
        "image": f"{BLOB_BASE}/languages/kannada.png",
    },
    {
        "code": "ml",
        "name": "Malayalam",
        "native_name": "മലയാളം",
        "image": f"{BLOB_BASE}/languages/malayalam.png",
    },
    {
        "code": "ta",
        "name": "Tamil",
        "native_name": "தமிழ்",
        "image": f"{BLOB_BASE}/languages/tamil.png",
    },
    {
        "code": "te",
        "name": "Telugu",
        "native_name": "తెలుగు",
        "image": f"{BLOB_BASE}/languages/telugu.png",
    },
    {"code": "en", "name": "English", "native_name": "English", "image": ""},
]

# ── Genre definitions ─────────────────────────────────────────────────
GENRES = [
    {"name": "Comedy", "display_order": 1, "image": f"{BLOB_BASE}/genres/comedy.png"},
    {
        "name": "Slice of Life",
        "display_order": 2,
        "image": f"{BLOB_BASE}/genres/slice of life.png",
    },
    {"name": "Romance", "display_order": 3, "image": f"{BLOB_BASE}/genres/romance.png"},
    {
        "name": "Thriller",
        "display_order": 4,
        "image": f"{BLOB_BASE}/genres/thriller.png",
    },
]

# ── Bunny CDN video IDs grouped by language ───────────────────────────
# Each episode cycles within each language group so every episode has
# a video for every language.
BUNNY_VIDEOS_BY_LANG = {
    "te": [
        "dfd2cb28-9b60-4ea2-8ebd-96402da69e69",
        "a800f308-1b12-4d49-89c3-aa0e1010b9e6",
        "ea7548c2-8b39-4795-a77e-abb9c25c1c8b",
        "5dbfed54-e4dd-4e6a-a7c1-153ab8148dfe",
        "3f8d96db-0609-4b26-95cf-d0f345cfabe9",
        "814b9cd2-7b9d-4623-ac41-43b70067412f",
        "b323acf3-16a7-4fe1-85d0-38c7d0d37cd0",
        "32682348-f602-45ed-815d-119c02cf37d8",
        "5b937b83-81ee-4836-9664-d307c27c72b3",
    ],
    "ta": [
        "7ffd40f0-d6e2-4129-b2fc-1864ab5705ee",
        "1aa58d66-96d0-4eeb-a956-4b9838acf77b",
        "79a70ae4-ebaa-44fb-89bf-a2c01fbbe9ac",
        "57768eef-c856-4e04-bb3f-298aae4e9fe8",
        "9ebb9180-80bd-47b9-8c60-e1093d16f865",
        "eaead9f5-7f26-4fb9-9e16-7b08ec58c78f",
        "8d38b9c4-a033-4fdd-8c22-9fd35874c7ea",
        "3d68eda0-b677-452b-a0dd-408169f05c7c",
        "6ab46659-92c9-4f84-9dc0-bb8839a0c43f",
        "174c16dc-b9e2-4b2c-8487-d08801fea6b8",
        "059e4951-db71-4f19-91f5-85b6ee7a946c",
        "0197c2dd-41d5-44f3-995b-271d9881269a",
        "51d95508-acb8-403c-ab69-1f1eea10e107",
        "bcf89234-dfa3-4c2c-89e9-88225e161ef7",
        "38d57adb-84f8-4cc1-b7fb-c9abc97cae57",
        "5ef47696-4140-4bfc-9c03-5d7bd92c2f7c",
        "c00a53c8-846b-470e-92a6-97bbf83ad527",
        "c3e72c9c-9871-4e03-8a80-1e0bdb460930",
        "c60a3c52-2b8d-4efc-aeda-2a7175485eb5",
        "cb40e124-5d2e-464d-b3ee-58f75c00d5e7",
        "ddcd7ba3-aeaa-49b8-a57a-79202c1d3d7d",
        "abf7ad94-b65b-4947-bc0d-275deb7ff406",
        "e8d6cc2a-1771-4f87-b7e1-cd5a5356f0bf",
        "6cde5331-ca04-4a72-a530-54566237c87a",
        "ca32972a-72f3-4093-9971-a80203b77e20",
        "d5145616-e8cf-42f3-a273-e7df950b8061",
        "7c1c2a72-c63b-4cde-a0a1-ddfa0cd78076",
        "e5d8bf67-1782-4ae1-9e0b-2669566fc23f",
        "35de6cf4-24a8-491e-b590-0d43fec9fa56",
        "169362f0-1fa6-41d4-b2b4-a8f35bcca4b4",
        "a88c4a00-c5cc-412c-85c7-9e9e6d177eb0",
        "d4fa3083-47e8-4c16-832c-0e80617d9f56",
        "afe55b83-b1a7-426b-8434-69111a6c8ddd",
        "28e46684-1cb5-4cf9-b839-61fca3e3e850",
        "24d0f489-ea32-4e0f-95b8-a82a2888c1bf",
        "373a620c-6b49-4354-bc77-b1a926d77b1f",
        "a67d1636-36c4-455a-bce4-fcc38a4e8838",
        "f313063b-f8ed-4b4a-8d51-245e1c8d3daa",
        "61d614b9-006b-4d31-84cd-8a5f333bd1bf",
        "4de5cf65-1c40-4210-894d-ea2b5e3fc96e",
    ],
    "ml": [
        "d8bd4b79-c9a6-4821-b0a5-e97542bcf433",
        "8458a3a1-6eb1-4e04-9d1f-314836b43efe",
        "f5b354ec-4c7c-4fc9-85ec-efd13f50e40a",
        "b7d52815-211b-472f-8445-7dff12c043bc",
        "c3d851ff-e585-4ee6-bae2-92a22a20d92d",
        "bf833d13-f95e-4a9b-a944-c9ee591ac5a9",
        "b103780d-c5dd-4983-932b-b691c10d8a53",
        "d5f1da1b-8ee5-4c45-9446-21434e5524aa",
        "6e461c1c-a99d-4fda-b4ca-ebd1b0003403",
    ],
    "kn": [
        "a588534f-f1da-44cf-9084-bac771af45e2",
        "75245f44-6de2-4dbe-905c-e339bc2da7c3",
        "4d5b8aed-103d-4343-a9d2-3e3a3367a984",
        "013b4f90-0626-4917-b822-ebb56ae53f39",
        "7b033724-a9f4-45ce-babb-bae394df3967",
        "9cedfa19-d7ed-4e91-bdb2-4877c2d3a8d6",
        "18d2ffa5-e419-4545-a18c-a9e480217679",
        "986c9310-5c51-468b-9946-bba77373ddd5",
        "e8458ba3-9d40-47c7-ae2e-7b6083341308",
        "d4b3dd04-a42a-48b0-bd17-dfa08510354a",
        "b069af7a-2ea3-4f57-a065-a6a9cf1ef5ed",
        "4671ec4f-ea71-4b1b-adc2-d91bd5d41e75",
        "093ddaeb-8ebe-4b92-81a5-d0cf053bfe28",
        "66f99af7-8dc8-41f2-a0b4-8ead1769374c",
        "038cf4ad-ca89-44c6-a236-522bbc3c349e",
        "b94661de-cdd4-42be-a43e-29e21d9c347a",
        "56877fd5-5b88-4382-8fe5-1ba3b6e6b136",
        "fed5c027-ac59-4067-a630-e1ce6477d4f5",
        "0d4ce5e6-92f6-4b89-bd66-831f3b7fb53d",
        "d280862c-f282-46c5-ba3b-f2056be6ca91",
        "06f1e995-d41d-4aec-be36-d217b64b680b",
        "608d9165-20ad-4f4f-b055-362a25537cbe",
        "586d1996-aaf0-4f8c-92d0-58d629903798",
        "0e4224db-2419-462e-9e22-a0b7899015de",
        "070b4333-3e60-4d2e-bf92-5fdb33ba2bf1",
    ],
}

# ── Show → Episodes mapping ──────────────────────────────────────────
# Each show has a genre, a thumbnail image filename, and a list of episodes.
EPISODES_PER_SEASON = 3
SEASONS_PER_SHOW = 2

# Each show has 2 seasons × 3 episodes = 6 episodes.
# Episodes list is ordered: first 3 = Season 1, next 3 = Season 2.
SHOWS = [
    {
        "title": "Super Subbu's Challenge",
        "genre": "Comedy",
        "thumbnail": f"{BLOB_BASE}/shows/Super Subbu Challenge - Comedy.png",
        "description": "Subbu takes on wild internet challenges with his friends, and nothing ever goes as planned. Expect epic fails, funny twists, and pure chaos.",  # noqa: E501
        # Native language translations (ta, te, kn, ml)
        "translations": {
            "ta": {
                "title": "சூப்பர் சுப்புவின் சவால்",
                "description": "சுப்பு தன் நண்பர்களுடன் வைரல் சவால்களை எதிர்கொள்கிறான், எதுவும் திட்டப்படி நடப்பதில்லை. மிகப்பெரிய தோல்விகள், சுவாரசியமான திருப்பங்கள் மற்றும் குழப்பம்.",  # noqa: E501
            },
            "te": {
                "title": "సూపర్ సుబ్బు ఛాలెంజ్",
                "description": "సుబ్బు తన స్నేహితులతో వైరల్ ఛాలెంజ్‌లు చేస్తాడు, ఏదీ ప్లాన్ ప్రకారం జరగదు. ఎపిక్ ఫెయిల్స్, ఫన్నీ ట్విస్ట్‌లు మరియు పూర్తి గందరగోళం.",  # noqa: E501
            },
        },
        "episodes": [
            "YouTube Idea Gone Wrong?",
            "Is Earning Really Sweet?",
            "Kitchen Office Hack",
            # Season 2
            "Water Purifier Hack Chaos",
            "Indoor Garden Hack",
            "Expense Tracker Hack",
        ],
    },
    {
        "title": "Home Turf Hijinks",
        "genre": "Comedy",
        "thumbnail": f"{BLOB_BASE}/shows/Home Turf Hijinks - Comedy.png",
        "description": "A family tries every life hack they find online, turning their home into a battleground of DIY disasters and hilarious experiments.",  # noqa: E501
        "translations": {
            "ta": {
                "title": "வீட்டு மைதான குறும்புகள்",
                "description": "ஒரு குடும்பம் ஆன்லைனில் கிடைக்கும் ஒவ்வொரு ஹேக்கையும் முயற்சிக்கிறது, வீட்டை DIY பேரழிவுகளின் களமாக மாற்றுகிறது.",  # noqa: E501
            },
            "te": {
                "title": "ఇంటి మైదానం అల్లరి",
                "description": "ఒక కుటుంబం ఆన్‌లైన్‌లో దొరికే ప్రతి లైఫ్ హ్యాక్‌ని ప్రయత్నిస్తుంది, ఇంటిని DIY విపత్తుల యుద్ధభూమిగా మారుస్తుంది.",  # noqa: E501
            },
        },
        "episodes": [
            "Sound System Hack",
            "Floor-Cleaning Robot Hack",
            "The Talking Dog",
            # Season 2
            "The Lost Artifact",
            "The Secret Recipe",
            "The Dog Days of Summer",
        ],
    },
    {
        "title": "Public Prank Party",
        "genre": "Comedy",
        "thumbnail": f"{BLOB_BASE}/shows/Public Prank Party - Comedy.png",
        "description": "A group of friends pull off outrageous pranks in public places, but the real comedy is when their own pranks backfire on them.",  # noqa: E501
        "translations": {
            "kn": {
                "title": "ಸಾರ್ವಜನಿಕ ಪ್ರಾಂಕ್ ಪಾರ್ಟಿ",
                "description": "ಸ್ನೇಹಿತರ ಗುಂಪು ಸಾರ್ವಜನಿಕ ಸ್ಥಳಗಳಲ್ಲಿ ಅದ್ಭುತ ಪ್ರಾಂಕ್‌ಗಳನ್ನು ಮಾಡುತ್ತಾರೆ, ಆದರೆ ನಿಜವಾದ ಹಾಸ್ಯ ಅವರ ಪ್ರಾಂಕ್‌ಗಳು ಅವರ ಮೇಲೆಯೇ ತಿರುಗಿ ಬಿದ್ದಾಗ.",  # noqa: E501
            },
            "ml": {
                "title": "പബ്ലിക് പ്രാങ്ക് പാർട്ടി",
                "description": "സുഹൃത്തുക്കളുടെ ഒരു കൂട്ടം പൊതുസ്ഥലങ്ങളിൽ കിടിലൻ പ്രാങ്കുകൾ ചെയ്യുന്നു, പക്ഷേ അവരുടെ സ്വന്തം പ്രാങ്കുകൾ തിരിച്ചടിക്കുമ്പോഴാണ് യഥാർത്ഥ ഹാസ്യം.",  # noqa: E501
            },
        },
        "episodes": [
            "The Messy Painter",
            "The Sleepwalking Robot",
            "The Shadowy Figure",
            # Season 2
            "The Fake Celebrity",
            "The Invisible Rope",
            "The Surprise Flash Mob",
        ],
    },
    {
        "title": "Kitchen Kadhai",
        "genre": "Slice of Life",
        "thumbnail": f"{BLOB_BASE}/shows/Kitchen Kadhai - Slice of Life.png",
        "description": "Heartwarming stories that unfold in and around the kitchen, where every recipe carries a memory and every meal brings the family together.",  # noqa: E501
        "translations": {
            "ta": {
                "title": "கிச்சன் கதை",
                "description": "சமையலறையில் நடக்கும் இதயத்தைத் தொடும் கதைகள், ஒவ்வொரு சமையல் குறிப்பிலும் ஒரு நினைவு, ஒவ்வொரு உணவிலும் குடும்பம் ஒன்று சேரும்.",  # noqa: E501
            },
            "ml": {
                "title": "കിച്ചൺ കഥൈ",
                "description": "അടുക്കളയിൽ നിന്ന് വിരിയുന്ന ഹൃദയസ്പർശിയായ കഥകൾ, ഓരോ പാചകക്കുറിപ്പിലും ഒരു ഓർമ്മ, ഓരോ ഭക്ഷണത്തിലും കുടുംബം ഒന്നിക്കുന്നു.",  # noqa: E501
            },
        },
        "episodes": [
            "Grandma's Secret Spice",
            "The Burnt Biryani",
            "Midnight Snack Wars",
            # Season 2
            "The Missing Tadka",
            "Festival Feast Frenzy",
            "The Lunch Box Mix-Up",
        ],
    },
    {
        "title": "Wi-Fi Woes at Home",
        "genre": "Slice of Life",
        "thumbnail": f"{BLOB_BASE}/shows/Wi-Fi Woes at Home - Slice of Life.png",
        "description": "A middle-class family's daily battles with slow internet, device wars, and the endless quest for a stable Wi-Fi connection.",  # noqa: E501
        "translations": {
            "te": {
                "title": "ఇంట్లో వై-ఫై కష్టాలు",
                "description": "ఒక మధ్యతరగతి కుటుంబం నెమ్మదిగా ఇంటర్నెట్, డివైస్ యుద్ధాలు మరియు స్థిరమైన వై-ఫై కనెక్షన్ కోసం నిరంతర అన్వేషణతో రోజువారీ పోరాటాలు.",  # noqa: E501
            },
            "kn": {
                "title": "ಮನೆಯಲ್ಲಿ ವೈ-ಫೈ ಕಷ್ಟಗಳು",
                "description": "ಮಧ್ಯಮ ವರ್ಗದ ಕುಟುಂಬದ ನಿಧಾನ ಇಂಟರ್ನೆಟ್, ಡಿವೈಸ್ ಯುದ್ಧಗಳು ಮತ್ತು ಸ್ಥಿರವಾದ ವೈ-ಫೈ ಸಂಪರ್ಕಕ್ಕಾಗಿ ನಿರಂತರ ಹುಡುಕಾಟ.",  # noqa: E501
            },
        },
        "episodes": [
            "The Buffer Zone",
            "Password Pandemonium",
            "The Dead Spot",
            # Season 2
            "Router Reboot Ritual",
            "The Video Call Disaster",
            "Bandwidth Bandits",
        ],
    },
    {
        "title": "Coastal Secrets",
        "genre": "Slice of Life",
        "thumbnail": f"{BLOB_BASE}/shows/Coastal Secrets - Slice of Life.png",
        "description": "A quiet coastal town holds stories beneath its calm surface. Fishermen, lighthouse keepers, and locals share tales of love, loss, and hope.",  # noqa: E501
        "translations": {
            "ta": {
                "title": "கடலோர ரகசியங்கள்",
                "description": "அமைதியான கடலோர நகரம் அதன் அமைதியான மேற்பரப்பின் கீழ் கதைகளை மறைத்து வைத்திருக்கிறது. மீனவர்கள், கலங்கரை காவலர்கள் மற்றும் உள்ளூர் மக்கள் காதல், இழப்பு மற்றும் நம்பிக்கையின் கதைகளைப் பகிர்கிறார்கள்.",  # noqa: E501
            },
            "ml": {
                "title": "തീരദേശ രഹസ്യങ്ങൾ",
                "description": "ശാന്തമായ ഒരു തീരദേശ പട്ടണം അതിന്റെ ശാന്തമായ ഉപരിതലത്തിന് കീഴിൽ കഥകൾ ഒളിപ്പിച്ചിരിക്കുന്നു. മത്സ്യത്തൊഴിലാളികളും വിളക്കുമാടം കാവൽക്കാരും നാട്ടുകാരും പ്രണയം, നഷ്ടം, പ്രതീക്ഷ എന്നിവയുടെ കഥകൾ പങ്കിടുന്നു.",  # noqa: E501
            },
        },
        "episodes": [
            "The Lighthouse Keeper",
            "Tides of Change",
            "The Fisherman's Tale",
            # Season 2
            "Monsoon Memories",
            "The Hidden Cove",
            "Sunset Confessions",
        ],
    },
    {
        "title": "Love at First Sight",
        "genre": "Romance",
        "thumbnail": f"{BLOB_BASE}/shows/Love at First Sight - Romance.png",
        "description": "Two strangers keep bumping into each other in the most unexpected places. Is it coincidence or destiny pulling them together?",  # noqa: E501
        "translations": {
            "ta": {
                "title": "முதல் பார்வையில் காதல்",
                "description": "இரண்டு அந்நியர்கள் எதிர்பாராத இடங்களில் மீண்டும் மீண்டும் சந்தித்துக் கொள்கிறார்கள். இது தற்செயலா அல்லது விதியா?",  # noqa: E501
            },
            "te": {
                "title": "మొదటి చూపులో ప్రేమ",
                "description": "ఇద్దరు అపరిచితులు అనుకోని ప్రదేశాలలో మళ్ళీ మళ్ళీ కలుసుకుంటారు. ఇది యాదృచ్ఛికమా లేదా విధి వారిని కలుపుతోందా?",  # noqa: E501
            },
        },
        "episodes": [
            "The Coffee Spill",
            "Wrong Number, Right Person",
            "The Shared Umbrella",
            # Season 2
            "The Missed Train",
            "Bookstore Butterflies",
            "The Rooftop Confession",
        ],
    },
    {
        "title": "Rainy Rendezvous",
        "genre": "Romance",
        "thumbnail": f"{BLOB_BASE}/shows/Rainy Rendezvous - Romance.png",
        "description": "Every time it rains, two people find themselves drawn to each other. The monsoon becomes the backdrop of a beautiful, slow-burning love story.",  # noqa: E501
        "translations": {
            "kn": {
                "title": "ಮಳೆಯ ಭೇಟಿ",
                "description": "ಪ್ರತಿ ಬಾರಿ ಮಳೆ ಬಂದಾಗ, ಇಬ್ಬರು ವ್ಯಕ್ತಿಗಳು ಒಬ್ಬರನ್ನೊಬ್ಬರು ಆಕರ್ಷಿಸಿಕೊಳ್ಳುತ್ತಾರೆ. ಮಳೆಗಾಲ ಒಂದು ಸುಂದರವಾದ ಪ್ರೇಮ ಕಥೆಯ ಹಿನ್ನೆಲೆಯಾಗುತ್ತದೆ.",  # noqa: E501
            },
            "ml": {
                "title": "മഴയിലെ കൂടിക്കാഴ്ച",
                "description": "ഓരോ മഴ പെയ്യുമ്പോഴും രണ്ടു പേർ പരസ്പരം ആകർഷിക്കപ്പെടുന്നു. മൺസൂൺ ഒരു മനോഹരമായ പ്രണയകഥയുടെ പശ്ചാത്തലമാകുന്നു.",  # noqa: E501
            },
        },
        "episodes": [
            "Puddle of Feelings",
            "The Forgotten Jacket",
            "Storm Shelter Strangers",
            # Season 2
            "Thunder and Heartbeats",
            "The Rainbow Promise",
            "Dancing in the Drizzle",
        ],
    },
    {
        "title": "Night Secret",
        "genre": "Thriller",
        "thumbnail": f"{BLOB_BASE}/shows/Night Secret - Thriller.png",
        "description": "Strange things happen in a quiet neighbourhood after dark. A curious resident starts investigating, only to uncover secrets that were meant to stay buried.",  # noqa: E501
        "translations": {
            "te": {
                "title": "రాత్రి రహస్యం",
                "description": "చీకటి పడ్డాక ఒక ప్రశాంతమైన పరిసరాల్లో విచిత్రమైన విషయాలు జరుగుతాయి. ఒక ఆసక్తిగల నివాసి దర్యాప్తు చేయడం మొదలుపెడతాడు, పాతిపెట్టిన రహస్యాలను బయటపెడతాడు.",  # noqa: E501
            },
            "kn": {
                "title": "ರಾತ್ರಿಯ ರಹಸ್ಯ",
                "description": "ಕತ್ತಲಾದ ನಂತರ ಶಾಂತ ನೆರೆಹೊರೆಯಲ್ಲಿ ವಿಚಿತ್ರ ಘಟನೆಗಳು ನಡೆಯುತ್ತವೆ. ಕುತೂಹಲಿ ನಿವಾಸಿ ತನಿಖೆ ಪ್ರಾರಂಭಿಸುತ್ತಾನೆ, ಹೂಳಲ್ಪಟ್ಟ ರಹಸ್ಯಗಳನ್ನು ಬಯಲು ಮಾಡುತ್ತಾನೆ.",  # noqa: E501
            },
        },
        "episodes": [
            "The Flickering Light",
            "Footsteps at Midnight",
            "The Vanishing Neighbor",
            # Season 2
            "Shadows on the Wall",
            "The Anonymous Letter",
            "The Final Knock",
        ],
    },
    {
        "title": "Locked Room",
        "genre": "Thriller",
        "thumbnail": f"{BLOB_BASE}/shows/Locked Room - Thriller.png",
        "description": "A group of strangers wake up in a sealed room with no memory of how they got there. They must solve puzzles and trust each other to find a way out.",  # noqa: E501
        "translations": {
            "ta": {
                "title": "பூட்டிய அறை",
                "description": "அந்நியர்கள் ஒரு மூடிய அறையில் விழிக்கிறார்கள், அவர்கள் எப்படி வந்தார்கள் என்ற நினைவு இல்லை. வெளியேற புதிர்களை தீர்க்க வேண்டும், ஒருவரை ஒருவர் நம்ப வேண்டும்.",  # noqa: E501
            },
            "te": {
                "title": "తాళం వేసిన గది",
                "description": "అపరిచితుల సమూహం ఒక సీల్ చేసిన గదిలో మెలకువ వస్తారు, వారు అక్కడికి ఎలా వచ్చారో గుర్తు లేదు. బయటికి దారి కనుగొనడానికి పజిల్స్ పరిష్కరించి ఒకరినొకరు నమ్మాలి.",  # noqa: E501
            },
        },
        "episodes": [
            "The Missing Key",
            "Voices Behind the Door",
            "The Broken Window",
            # Season 2
            "The Hidden Passage",
            "Countdown to Escape",
            "The Truth Unlocked",
        ],
    },
]


def _download_image(url):
    """Download an image from a URL and return (filename, ContentFile) or None."""
    if not url:
        return None
    try:
        response = urllib.request.urlopen(url)
        content = response.read()
        filename = PurePosixPath(unquote(urlparse(url).path)).name
        return filename, ContentFile(content)
    except Exception:
        return None


class Command(BaseCommand):
    help = "Populate database with seed Languages, Genres, Shows, Seasons, and Episodes"

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Delete existing seed-related data before creating",
        )

    # ── Main entry point ──────────────────────────────────────────────
    def handle(self, *args, **options):
        if options["reset"]:
            self._reset()

        self._seed_languages()
        genre_map = self._seed_genres()
        self._seed_shows(genre_map)

        self._print_summary()

    # ── Reset ─────────────────────────────────────────────────────────
    def _reset(self):
        self.stdout.write("Resetting seed data...")
        Episode.objects.all().delete()
        Season.objects.all().delete()
        Show.objects.all().delete()
        Genre.objects.all().delete()
        Language.objects.all().delete()
        self.stdout.write(self.style.SUCCESS("  Reset complete."))

    # ── Languages ─────────────────────────────────────────────────────
    def _seed_languages(self):
        created = 0
        for lang_data in LANGUAGES:
            lang, was_created = Language.objects.get_or_create(
                code=lang_data["code"],
                defaults={
                    "name": lang_data["name"],
                    "native_name": lang_data["native_name"],
                },
            )
            # Download and save image if missing
            if not lang.image and lang_data.get("image"):
                result = _download_image(lang_data["image"])
                if result:
                    filename, content = result
                    lang.image.save(filename, content, save=True)
                    self.stdout.write(
                        f"  {'Created' if was_created else 'Updated'} language: {lang.name} (with image)"
                    )
                else:
                    self.stdout.write(
                        f"  {'Created' if was_created else 'Skipped'} language: {lang.name}"
                    )
            elif was_created:
                self.stdout.write(f"  Created language: {lang.name}")
            else:
                self.stdout.write(f"  Language already exists: {lang.name}")

            if was_created:
                created += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Languages: {created} created, {len(LANGUAGES) - created} skipped"
            )
        )

    # ── Genres ────────────────────────────────────────────────────────
    def _seed_genres(self):
        genre_map = {}
        created = 0
        for genre_data in GENRES:
            genre, was_created = Genre.objects.get_or_create(
                name=genre_data["name"],
                defaults={
                    "display_order": genre_data["display_order"],
                },
            )
            # Download and save image if missing
            if not genre.tag_image and genre_data.get("image"):
                result = _download_image(genre_data["image"])
                if result:
                    filename, content = result
                    genre.tag_image.save(filename, content, save=True)
                    self.stdout.write(
                        f"  {'Created' if was_created else 'Updated'} genre: {genre.name} (with image)"
                    )
                else:
                    self.stdout.write(
                        f"  {'Created' if was_created else 'Skipped'} genre: {genre.name}"
                    )
            elif was_created:
                self.stdout.write(f"  Created genre: {genre.name}")
            else:
                self.stdout.write(f"  Genre already exists: {genre.name}")

            if was_created:
                created += 1

            genre_map[genre.name] = genre

        self.stdout.write(
            self.style.SUCCESS(
                f"Genres: {created} created, {len(GENRES) - created} skipped"
            )
        )
        return genre_map

    # ── Shows, Seasons & Episodes ─────────────────────────────────────
    def _seed_shows(self, genre_map):
        shows_created = 0
        seasons_created = 0
        episodes_created = 0
        video_idx = 0  # global counter for cycling through BUNNY_VIDEO_IDS

        for show_data in SHOWS:
            genre = genre_map.get(show_data["genre"])
            show, was_created = Show.objects.get_or_create(
                title=show_data["title"],
                defaults={
                    "genre": genre,
                    "description": show_data["description"],
                    "thumbnail": show_data["thumbnail"],
                },
            )

            if was_created:
                # Set native language translations (title + description)
                translations = show_data.get("translations", {})
                if translations:
                    update_fields = []
                    for lang_code, fields in translations.items():
                        if "title" in fields:
                            setattr(show, f"title_{lang_code}", fields["title"])
                            update_fields.append(f"title_{lang_code}")
                        if "description" in fields:
                            setattr(
                                show, f"description_{lang_code}", fields["description"]
                            )
                            update_fields.append(f"description_{lang_code}")
                    if update_fields:
                        show.save(update_fields=update_fields)

                shows_created += 1
                self.stdout.write(f"  Created show: {show.title}")
            else:
                self.stdout.write(f"  Show already exists: {show.title}")

            # Create 2 seasons with 3 episodes each
            episode_titles = show_data["episodes"]
            if not episode_titles:
                continue

            for season_num in range(1, SEASONS_PER_SHOW + 1):
                season, season_was_created = Season.objects.get_or_create(
                    show=show,
                    number=season_num,
                    defaults={"title": f"Season {season_num}"},
                )
                if season_was_created:
                    seasons_created += 1

                # Slice episode titles for this season
                start = (season_num - 1) * EPISODES_PER_SEASON
                end = start + EPISODES_PER_SEASON
                season_episodes = episode_titles[start:end]

                for ep_idx, ep_title in enumerate(season_episodes, start=1):
                    ep, ep_was_created = Episode.objects.get_or_create(
                        show=show,
                        title=ep_title,
                        defaults={
                            "season": season,
                            "episode_number": ep_idx,
                            "coin_cost": 0,
                            "preferred_provider": "bunny",
                        },
                    )
                    if ep_was_created:
                        # Assign a video ID per language, cycling within
                        # each language's pool of Bunny videos
                        for lang_code, vid_list in BUNNY_VIDEOS_BY_LANG.items():
                            vid = vid_list[video_idx % len(vid_list)]
                            setattr(ep, f"bunny_video_id_{lang_code}", vid)
                            setattr(ep, f"bunny_processing_status_{lang_code}", "ready")
                        # English fallback: use the Tamil video
                        ta_vid = BUNNY_VIDEOS_BY_LANG["ta"][
                            video_idx % len(BUNNY_VIDEOS_BY_LANG["ta"])
                        ]
                        ep.bunny_video_id_en = ta_vid
                        ep.bunny_processing_status_en = "ready"
                        ep.save()
                        video_idx += 1
                        episodes_created += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Shows: {shows_created} created, {len(SHOWS) - shows_created} skipped"
            )
        )
        self.stdout.write(self.style.SUCCESS(f"Seasons: {seasons_created} created"))
        self.stdout.write(self.style.SUCCESS(f"Episodes: {episodes_created} created"))

    # ── Summary ───────────────────────────────────────────────────────
    def _print_summary(self):
        self.stdout.write("\n── Database Summary ──")
        self.stdout.write(f"  Languages : {Language.objects.count()}")
        self.stdout.write(f"  Genres    : {Genre.objects.count()}")
        self.stdout.write(f"  Shows     : {Show.objects.count()}")
        self.stdout.write(f"  Seasons   : {Season.objects.count()}")
        self.stdout.write(f"  Episodes  : {Episode.objects.count()}")
