import os
import shutil
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from support_tickets.models import (
    IssueCategory,
    SupportTicket,
    TicketImage,
    TicketMessage,
    TicketStatusHistory,
)

User = get_user_model()


class Command(BaseCommand):
    help = "Populate sample support tickets with messages for demo purposes"

    def handle(self, *args, **kwargs):
        # Ensure issue categories exist
        categories = {
            "Payment Issue": IssueCategory.objects.filter(name="Payment Issue").first(),
            "App Issue": IssueCategory.objects.filter(name="App Issue").first(),
            "Content Issue": IssueCategory.objects.filter(name="Content Issue").first(),
        }

        missing = [name for name, cat in categories.items() if cat is None]
        if missing:
            self.stdout.write(
                self.style.ERROR(
                    f"Missing categories: {', '.join(missing)}. "
                    f"Run 'python manage.py populate_issue_categories' first."
                )
            )
            return

        # Create realistic users for each ticket
        users_data = [
            {
                "username": "+919845123678",
                "email": "anitha.ravichandran@gmail.com",
                "full_name": "Anitha Ravichandran",
                "phone_number": "+919845123678",
            },
            {
                "username": "+918723456190",
                "email": "karthik.selvan@yahoo.com",
                "full_name": "Karthik Selvan",
                "phone_number": "+918723456190",
            },
            {
                "username": "+917612893045",
                "email": "meena.sundaram@outlook.com",
                "full_name": "Meena Sundaram",
                "phone_number": "+917612893045",
            },
        ]

        users = []
        for u_data in users_data:
            user, created = User.objects.get_or_create(
                username=u_data["username"],
                defaults={
                    "email": u_data["email"],
                    "full_name": u_data["full_name"],
                    "phone_number": u_data["phone_number"],
                },
            )
            users.append(user)
            if created:
                self.stdout.write(
                    self.style.SUCCESS(f"Created user: {u_data['full_name']}")
                )

        # Get or create a support agent
        admin_user, admin_created = User.objects.get_or_create(
            username="rahul.sharma",
            defaults={
                "email": "rahul.sharma@kadhaishorts.com",
                "full_name": "Rahul Sharma",
                "is_staff": True,
            },
        )
        if admin_created:
            self.stdout.write(self.style.SUCCESS("Created support agent: Rahul Sharma"))

        # Path to fixture images (backend/assets/support_tickets/)
        assets_dir = (
            Path(__file__).resolve().parent.parent.parent.parent
            / "assets"
            / "support_tickets"
        )

        tickets_data = [
            # Ticket 1: Payment - coins not credited after purchase
            {
                "name": "Anitha Ravichandran",
                "email": "anitha.ravichandran@gmail.com",
                "phone": "+919845123678",
                "source": "APP",
                "issue_category": categories["Payment Issue"],
                "ticket_description": (
                    "I tried to purchase the 50 coins pack for ₹99 but "
                    "the app is showing 'Payment failed. Please try "
                    "again.' The amount of ₹99 was debited from my "
                    "Google Pay but I did not receive the coins. I need "
                    "the coins to unlock 'The Need' (Episode 3) of "
                    "Paying Guest."
                ),
                "status": "IN_PROGRESS",
                "user": users[0],
                "assigned_agent": admin_user,
                "image": assets_dir / "ticket1_payment_failed.jpeg",
                # 4 messages: SUPPORT, USER, SUPPORT, USER
                "messages": [
                    {
                        "sender": admin_user,
                        "sender_type": "SUPPORT",
                        "message": (
                            "Hi Anitha, thanks for reaching out. I can see "
                            "a pending transaction on your account. Could "
                            "you share your UPI reference number so I can "
                            "verify and fast-track the coin credit?"
                        ),
                    },
                    {
                        "sender": users[0],
                        "sender_type": "USER",
                        "message": (
                            "Yes, the UPI reference number is 839201745632. "
                            "I paid via Google Pay at around 2:30 PM today."
                        ),
                    },
                    {
                        "sender": admin_user,
                        "sender_type": "SUPPORT",
                        "message": (
                            "Thanks Anitha, I found the transaction. The "
                            "payment was received but the coin credit got "
                            "stuck due to a sync delay. I have manually "
                            "credited 50 coins plus the 5 bonus coins to "
                            "your account. Please restart the app and check."
                        ),
                    },
                    {
                        "sender": users[0],
                        "sender_type": "USER",
                        "message": (
                            "I restarted the app and the coins are showing "
                            "now. Thank you so much for the quick response!"
                        ),
                    },
                ],
                "status_history": [
                    {"status": "OPEN", "description": "Ticket created by user"},
                    {
                        "status": "IN_PROGRESS",
                        "description": "Verifying payment with UPI reference number",
                    },
                ],
            },
            # Ticket 2: App - episode not loading / playback error
            {
                "name": "Karthik Selvan",
                "email": "karthik.selvan@yahoo.com",
                "phone": "+918723456190",
                "source": "APP",
                "issue_category": categories["App Issue"],
                "ticket_description": (
                    "I unlocked 'The Siesta' (EP.5) of Paying Guest "
                    "using 15 coins but the screen is completely black. "
                    "The video is not loading at all, just a black screen "
                    "with the progress bar at 0. I have tried on both "
                    "Wi-Fi and mobile data. Other apps like YouTube work "
                    "fine. I am on the latest version of the app "
                    "(Android 14, Samsung Galaxy S23)."
                ),
                "status": "RESOLVED",
                "user": users[1],
                "assigned_agent": admin_user,
                "image": assets_dir / "ticket2_black_screen.jpeg",
                # 4 messages: SUPPORT, USER, SUPPORT, USER
                "messages": [
                    {
                        "sender": admin_user,
                        "sender_type": "SUPPORT",
                        "message": (
                            "Hi Karthik, sorry about this. We had a "
                            "temporary CDN issue earlier today that affected "
                            "some episodes. Could you try clearing the app "
                            "cache from Settings > Apps > Kadhai Shorts > "
                            "Clear Cache, and then try playing again?"
                        ),
                    },
                    {
                        "sender": users[1],
                        "sender_type": "USER",
                        "message": (
                            "I cleared the cache and tried again. It is "
                            "playing now but the quality looks very low, "
                            "like 360p. Is there a way to watch in HD?"
                        ),
                    },
                    {
                        "sender": admin_user,
                        "sender_type": "SUPPORT",
                        "message": (
                            "Glad it is playing now! The player starts at "
                            "a lower resolution to load faster. You can "
                            "tap the gear icon on the player and select "
                            "720p or 1080p. The CDN issue has been fully "
                            "resolved so HD should stream smoothly. Enjoy "
                            "the episode!"
                        ),
                    },
                    {
                        "sender": users[1],
                        "sender_type": "USER",
                        "message": (
                            "It is working perfectly in HD now. Thank you "
                            "for the help!"
                        ),
                    },
                ],
                "status_history": [
                    {"status": "OPEN", "description": "Ticket created by user"},
                    {
                        "status": "IN_PROGRESS",
                        "description": "Checking CDN and streaming status for the episode",
                    },
                    {
                        "status": "RESOLVED",
                        "description": "CDN issue resolved, user confirmed playback working",
                    },
                ],
            },
            # Ticket 3: Content - wrong language audio playing
            {
                "name": "Meena Sundaram",
                "email": "meena.sundaram@outlook.com",
                "phone": "+917612893045",
                "source": "APP",
                "issue_category": categories["Content Issue"],
                "ticket_description": (
                    "I selected Hindi as my preferred language in the "
                    "app but when I play Paying Guest episodes, the "
                    "audio is in Tamil. I tried switching to Hindi from "
                    "the player as well but it still plays Tamil audio. "
                    "I want to watch the show in Hindi."
                ),
                "status": "OPEN",
                "user": users[2],
                "assigned_agent": None,
                "image": assets_dir / "ticket3_audio_language.jpeg",
                # 4 messages: SUPPORT, USER, SUPPORT, USER
                "messages": [
                    {
                        "sender": admin_user,
                        "sender_type": "SUPPORT",
                        "message": (
                            "Hi Meena, thanks for letting us know. The "
                            "Hindi audio for Paying Guest has not been "
                            "uploaded yet, which is why it falls back to "
                            "Tamil. Our content team is currently working "
                            "on adding Hindi audio for all episodes."
                        ),
                    },
                    {
                        "sender": users[2],
                        "sender_type": "USER",
                        "message": (
                            "Oh I see. How long will it take? I already "
                            "used coins to unlock 'The Idea', 'The Ad', "
                            "'The Need' and 'Arrival' but I can only "
                            "understand Hindi."
                        ),
                    },
                    {
                        "sender": admin_user,
                        "sender_type": "SUPPORT",
                        "message": (
                            "Our content team confirmed that the Hindi "
                            "dubbed version for Paying Guest is scheduled "
                            "to go live by next week. We will notify you "
                            "once it is available. Apologies for the "
                            "inconvenience."
                        ),
                    },
                    {
                        "sender": users[2],
                        "sender_type": "USER",
                        "message": (
                            "Okay thank you. Can I get the coins refunded "
                            "for the episodes I unlocked until the Hindi "
                            "version is available?"
                        ),
                    },
                ],
                "status_history": [
                    {"status": "OPEN", "description": "Ticket created by user"},
                ],
            },
        ]

        created_count = 0
        skipped_count = 0

        for ticket_data in tickets_data:
            # Check if a similar ticket already exists
            exists = SupportTicket.objects.filter(
                user=ticket_data["user"],
                issue_category=ticket_data["issue_category"],
                ticket_description=ticket_data["ticket_description"],
            ).exists()

            if exists:
                skipped_count += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"Ticket already exists: "
                        f"{ticket_data['issue_category'].name} - skipped"
                    )
                )
                continue

            # Create ticket
            ticket = SupportTicket.objects.create(
                user=ticket_data["user"],
                name=ticket_data["name"],
                phone=ticket_data["phone"],
                email=ticket_data["email"],
                source=ticket_data["source"],
                issue_category=ticket_data["issue_category"],
                ticket_description=ticket_data["ticket_description"],
                status=ticket_data["status"],
                assigned_agent=ticket_data["assigned_agent"],
                resolved_at=(
                    timezone.now()
                    if ticket_data["status"] in ["RESOLVED", "CLOSED"]
                    else None
                ),
            )

            # Attach image
            image_path = ticket_data.get("image")
            if image_path and image_path.exists():
                media_dir = os.path.join(
                    settings.MEDIA_ROOT, "support_tickets", "images"
                )
                os.makedirs(media_dir, exist_ok=True)
                dest_filename = image_path.name
                dest_path = os.path.join(media_dir, dest_filename)
                shutil.copy2(str(image_path), dest_path)
                relative_path = os.path.join("support_tickets", "images", dest_filename)
                TicketImage.objects.create(
                    ticket=ticket,
                    image=relative_path,
                )
                self.stdout.write(
                    self.style.SUCCESS(f"  Attached image: {dest_filename}")
                )

            # Create messages
            for msg_data in ticket_data["messages"]:
                TicketMessage.objects.create(
                    ticket=ticket,
                    sender=msg_data["sender"],
                    sender_type=msg_data["sender_type"],
                    message=msg_data["message"],
                )

            # Create status history
            for history_data in ticket_data["status_history"]:
                TicketStatusHistory.objects.create(
                    ticket=ticket,
                    status=history_data["status"],
                    description=history_data["description"],
                    changed_by=admin_user,
                )

            created_count += 1
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created ticket: {ticket.feedback_id} - "
                    f"{ticket_data['issue_category'].name} [{ticket_data['status']}]"
                )
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"\nSummary: {created_count} tickets created, "
                f"{skipped_count} skipped (already existed)"
            )
        )
