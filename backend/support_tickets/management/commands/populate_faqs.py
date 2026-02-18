from django.core.management.base import BaseCommand

from support_tickets.models import FAQ, FAQCategory

FAQ_DATA = [
    {
        "name": "Payment Issues",
        "display_order": 1,
        "faqs": [
            {
                "question": "How do I purchase coins?",
                "answer": (
                    "You can purchase coins by navigating to your Profile page"
                    " and tapping on the 'Buy Coins' button. We accept various"
                    " payment methods including credit/debit cards and UPI."
                    " Select your preferred coin package and complete the payment"
                    " to add coins to your account instantly."
                ),
            },
            {
                "question": "My payment failed but money was deducted. What should I do?",
                "answer": (
                    "If your payment failed but money was deducted, please wait"
                    " for 24-48 hours as the amount is usually refunded"
                    " automatically to your original payment method. If you"
                    " don't receive the refund within 48 hours, please create a"
                    " support ticket with your transaction details and we'll"
                    " assist you promptly."
                ),
            },
            {
                "question": "Can I get a refund for purchased coins?",
                "answer": (
                    "Coin purchases are generally non-refundable as per our"
                    " terms of service. However, if you've experienced a"
                    " technical issue or unauthorized purchase, please contact"
                    " our support team within 7 days of the transaction and"
                    " we'll review your case."
                ),
            },
        ],
    },
    {
        "name": "Product Issues",
        "display_order": 2,
        "faqs": [
            {
                "question": "Why is the video not playing?",
                "answer": (
                    "Video playback issues can occur due to slow internet"
                    " connection, app cache issues, or temporary server"
                    " problems. Try these steps: 1) Check your internet"
                    " connection, 2) Close and reopen the app, 3) Clear app"
                    " cache from Settings, 4) Update the app to the latest"
                    " version. If the issue persists, please create a support"
                    " ticket."
                ),
            },
            {
                "question": "How do I change the video quality?",
                "answer": (
                    "While watching a video, tap on the settings icon (gear) in"
                    " the player controls. You'll see quality options ranging"
                    " from 360p to 1080p. Select your preferred quality. Note"
                    " that higher quality requires a faster internet connection"
                    " for smooth playback."
                ),
            },
            {
                "question": "How do I change the audio language?",
                "answer": (
                    "Tap on the language icon while watching a video to see"
                    " available audio languages. Select your preferred language"
                    " and the audio will switch immediately. Not all episodes"
                    " may have multiple language options available."
                ),
            },
        ],
    },
    {
        "name": "Content Issues",
        "display_order": 3,
        "faqs": [
            {
                "question": "Why is some content locked?",
                "answer": (
                    "Some premium episodes require coins to unlock. You can"
                    " purchase coins from the Profile section. Once unlocked,"
                    " the episode will be available to watch anytime without"
                    " additional charges. Free episodes are marked with a"
                    " 'Free' badge."
                ),
            },
            {
                "question": "How do I report inappropriate content?",
                "answer": (
                    "If you find any content that violates our community"
                    " guidelines, please create a support ticket with the show"
                    " name, episode number, and a brief description of the"
                    " issue. Our content team will review and take appropriate"
                    " action within 24-48 hours."
                ),
            },
            {
                "question": "Why can't I find a specific show?",
                "answer": (
                    "Some shows may be region-restricted or temporarily"
                    " unavailable due to licensing. Use the search feature to"
                    " find content. If you believe a show should be available"
                    " but isn't appearing, please let us know through a support"
                    " ticket."
                ),
            },
        ],
    },
    {
        "name": "Account",
        "display_order": 4,
        "faqs": [
            {
                "question": "How do I change my phone number?",
                "answer": (
                    "Currently, changing your phone number requires contacting"
                    " our support team. Please create a support ticket with your"
                    " current registered number and the new number you'd like to"
                    " use. We'll verify your identity and update your account"
                    " within 24 hours."
                ),
            },
            {
                "question": "How do I delete my account?",
                "answer": (
                    "You can request account deletion from Settings > Delete"
                    " Account. Please note that this action is irreversible and"
                    " will permanently delete all your data including watch"
                    " history, coins, and unlocked episodes. The deletion"
                    " process takes up to 30 days."
                ),
            },
            {
                "question": "My coins disappeared. What happened?",
                "answer": (
                    "Coins may be deducted when you unlock episodes or purchase"
                    " premium content. Check your transaction history in the"
                    " Profile section to see recent coin usage. If you notice"
                    " any unauthorized transactions, please contact support"
                    " immediately."
                ),
            },
        ],
    },
]


class Command(BaseCommand):
    help = "Populate initial FAQ categories and questions"

    def handle(self, *args, **kwargs):
        """Create initial FAQ categories and FAQs if they don't exist."""

        categories_created = 0
        categories_existing = 0
        faqs_created = 0
        faqs_existing = 0

        for category_data in FAQ_DATA:
            category, created = FAQCategory.objects.get_or_create(
                name=category_data["name"],
                defaults={"display_order": category_data["display_order"]},
            )

            if created:
                categories_created += 1
                self.stdout.write(
                    self.style.SUCCESS(f"Created category: {category.name}")
                )
            else:
                categories_existing += 1
                self.stdout.write(
                    self.style.WARNING(f"Category already exists: {category.name}")
                )

            for faq_index, faq_data in enumerate(category_data["faqs"], start=1):
                faq, created = FAQ.objects.get_or_create(
                    category=category,
                    question=faq_data["question"],
                    defaults={
                        "answer": faq_data["answer"],
                    },
                )

                if created:
                    faqs_created += 1
                    self.stdout.write(
                        self.style.SUCCESS(f"  Created FAQ: {faq.question}")
                    )
                else:
                    faqs_existing += 1
                    self.stdout.write(
                        self.style.WARNING(f"  FAQ already exists: {faq.question}")
                    )

        self.stdout.write(
            self.style.SUCCESS(
                f"\nSummary: {categories_created} categories created,"
                f" {categories_existing} already existed |"
                f" {faqs_created} FAQs created,"
                f" {faqs_existing} already existed"
            )
        )
