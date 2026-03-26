import logging

from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models import Max
from django.utils import timezone

from coin_management.services import CoinAccountService
from contents.models import Episode
from core.posthog_client import capture_event

from .models import EpisodeResumeState, UserEpisodeUnlock, VideoWatchHistory

logger = logging.getLogger(__name__)


class EpisodeUnlockService:
    """Service for managing episode unlocks with coin transactions"""

    @staticmethod
    def unlock_episode(user, episode, unlock_method="coins", admin_user=None):
        """
        Unlock an episode for a user with proper coin handling

        Args:
            user: The user unlocking the episode
            episode: The episode to unlock
            unlock_method: Method of unlock ('coins', 'admin', 'free', 'promo')
            admin_user: Admin user for admin unlocks

        Returns:
            UserEpisodeUnlock instance

        Raises:
            ValidationError: If unlock fails validation
        """
        # Check if already unlocked with valid unlock
        existing_unlock = UserEpisodeUnlock.objects.filter(
            user=user, episode=episode
        ).first()

        # Return existing unlock if it's still valid
        if existing_unlock and existing_unlock.is_valid_unlock():
            return existing_unlock

        # If existing unlock is invalid (e.g., free unlock on now-paid episode),
        # delete it and allow re-unlock with proper payment
        if existing_unlock and not existing_unlock.is_valid_unlock():
            logger.info(
                f"Removing invalid unlock: user={user.id}, episode={episode.id}, "
                f"method={existing_unlock.unlock_method}, current_cost={episode.coin_cost}"
            )
            existing_unlock.delete()

        coins_to_spend = 0

        # Calculate coins needed based on unlock method
        if unlock_method == "coins":
            coins_to_spend = episode.coin_cost or 0
            if coins_to_spend > 0:
                # Check user has sufficient coins
                account_service = CoinAccountService()
                if not account_service.has_sufficient_coins(user, coins_to_spend):
                    raise ValidationError(
                        f"Insufficient coins. Required: {coins_to_spend}"
                    )
        elif unlock_method == "admin":
            if not admin_user or not admin_user.is_staff:
                raise ValidationError("Admin unlock requires staff user")
            coins_to_spend = episode.coin_cost or 0
        elif unlock_method in ["free", "promotion"]:
            coins_to_spend = 0

        # Perform unlock with transaction
        with transaction.atomic():
            # Deduct coins if needed
            if coins_to_spend > 0:
                account_service = CoinAccountService()
                if unlock_method == "coins":
                    account_service.spend_coins(
                        user,
                        coins_to_spend,
                        f"Unlocked episode: {episode.title}",
                        episode=episode,
                    )
                elif unlock_method == "admin":
                    # Admin unlocks don't deduct from user, handled separately
                    pass

            # Create unlock record
            unlock = UserEpisodeUnlock.objects.create(
                user=user,
                episode=episode,
                coins_spent=coins_to_spend,
                unlock_method=unlock_method,
            )

            # Track episode unlock event in PostHog with spend velocity
            from datetime import timedelta

            from django.utils import timezone

            from coin_management.models import CoinTransaction, UserCoin

            # Calculate user's coin spend velocity
            recent_transactions = CoinTransaction.objects.filter(
                user=user,
                transaction_type="spent",
                created_at__gte=timezone.now() - timedelta(days=7),
            ).count()

            # Get user's purchase history for context
            total_purchases = CoinTransaction.objects.filter(
                user=user, transaction_type="purchased"
            ).count()

            # Get user's total episodes unlocked
            total_episodes_unlocked = UserEpisodeUnlock.objects.filter(
                user=user
            ).count()

            # Calculate episodes per purchase ratio (engagement metric)
            episodes_per_purchase = (
                total_episodes_unlocked / total_purchases if total_purchases > 0 else 0
            )

            # Get user's coin account for lifetime stats
            try:
                coin_account = UserCoin.objects.get(user=user)
                lifetime_spent = coin_account.lifetime_spent
            except UserCoin.DoesNotExist:
                lifetime_spent = 0

            capture_event(
                "episode_unlocked",
                user.id,
                {
                    "episode_id": episode.id,
                    "episode_title": episode.title,
                    "show_name": episode.show.title if episode.show else "Unknown",
                    "unlock_method": unlock_method,
                    "coins_spent": coins_to_spend,
                    "episode_number": (
                        episode.episode_number
                        if hasattr(episode, "episode_number")
                        else None
                    ),
                    "episode_duration": (
                        episode.duration if hasattr(episode, "duration") else None
                    ),
                    # Spend velocity metrics
                    "coins_spent_last_7_days": recent_transactions,
                    "total_episodes_unlocked": total_episodes_unlocked,
                    "total_purchases": total_purchases,
                    "episodes_per_purchase": round(episodes_per_purchase, 2),
                    "lifetime_coins_spent": lifetime_spent,
                    "user_segment": (
                        "power_user"
                        if episodes_per_purchase > 5
                        else (
                            "active"
                            if episodes_per_purchase > 2
                            else "casual" if episodes_per_purchase > 0 else "first_time"
                        )
                    ),
                },
            )

            return unlock

    @staticmethod
    def get_user_unlocks(user, episode=None, validate=True):
        """
        Get user's episode unlocks, optionally filtered by episode.

        Args:
            user: User instance
            episode: Optional Episode instance to filter by
            validate: If True, only return valid unlocks (default: True)

        Returns:
            QuerySet of UserEpisodeUnlock objects
        """
        queryset = UserEpisodeUnlock.objects.filter(user=user)
        if episode:
            queryset = queryset.filter(episode=episode)

        # Filter to valid unlocks only if requested
        if validate:
            # Get all unlocks with their episodes
            unlocks = queryset.select_related("episode").order_by("-unlocked_at")
            # Filter in Python to only valid unlocks
            valid_unlock_ids = [
                unlock.id for unlock in unlocks if unlock.is_valid_unlock()
            ]
            queryset = UserEpisodeUnlock.objects.filter(id__in=valid_unlock_ids)

        return queryset.order_by("-unlocked_at")

    @staticmethod
    def is_episode_unlocked(user, episode):
        """
        Check if user has unlocked a specific episode with valid unlock.

        Validates that free unlocks are still valid (episode must still be free).
        Paid unlocks (coins, admin, promotion) are always valid.
        """
        unlock = UserEpisodeUnlock.objects.filter(user=user, episode=episode).first()
        if not unlock:
            return False
        return unlock.is_valid_unlock()

    @staticmethod
    def get_unlock_stats(user=None, episode=None):
        """Get unlock statistics"""
        queryset = UserEpisodeUnlock.objects.all()

        if user:
            queryset = queryset.filter(user=user)
        if episode:
            queryset = queryset.filter(episode=episode)

        return {
            "total_unlocks": queryset.count(),
            "coins_spent": queryset.aggregate(total=models.Sum("coins_spent"))["total"]
            or 0,
            "unlock_methods": queryset.values("unlock_method").annotate(
                count=models.Count("id")
            ),
        }

    @staticmethod
    def get_invalid_unlocks(user=None):
        """
        Find all invalid unlock records (e.g., free unlocks on now-paid episodes).

        Useful for cleanup operations and auditing.

        Args:
            user: Optional user to filter by

        Returns:
            List of invalid UserEpisodeUnlock objects
        """
        queryset = UserEpisodeUnlock.objects.select_related("episode")
        if user:
            queryset = queryset.filter(user=user)

        invalid_unlocks = []
        for unlock in queryset:
            if not unlock.is_valid_unlock():
                invalid_unlocks.append(unlock)

        return invalid_unlocks

    @staticmethod
    def cleanup_invalid_unlocks(user=None, dry_run=True):
        """
        Remove invalid unlock records (e.g., free unlocks on now-paid episodes).

        Args:
            user: Optional user to filter by
            dry_run: If True, only return count without deleting (default: True)

        Returns:
            dict with count of invalid unlocks and deleted count
        """
        invalid_unlocks = EpisodeUnlockService.get_invalid_unlocks(user=user)
        count = len(invalid_unlocks)

        if not dry_run:
            deleted = 0
            for unlock in invalid_unlocks:
                logger.info(
                    f"Deleting invalid unlock: user={unlock.user.id}, "
                    f"episode={unlock.episode.id}, method={unlock.unlock_method}, "
                    f"current_cost={unlock.episode.coin_cost}"
                )
                unlock.delete()
                deleted += 1

            return {"invalid_count": count, "deleted": deleted}

        return {"invalid_count": count, "deleted": 0, "dry_run": True}

    @staticmethod
    def check_episode_access(user, episode_id):
        """
        Comprehensive episode access verification

        Returns detailed access information including:
        - has_access: Boolean access status
        - access_reason: Human readable reason
        - user_balance: Current coin balance (when coin system enabled)
        - can_afford: Whether user can afford to unlock
        - already_unlocked: Whether episode is already unlocked
        - has_subscription: Whether user has active subscription
        - coin_system_enabled: Whether coin system is currently active
        """
        from coin_management.services import CoinAccountService
        from contents.models import Episode
        from core.feature_flags import is_feature_enabled
        from payment_integration.services import UnifiedPurchaseService

        try:
            episode = Episode.objects.get(id=episode_id, is_active=True)
        except Episode.DoesNotExist:
            return {
                "has_access": False,
                "access_reason": "Episode not found or not available",
                "can_afford": False,
                "already_unlocked": False,
                "has_subscription": False,
            }

        coin_system_enabled = is_feature_enabled("enable_coin_system")

        # Check if user has active subscription (premium access - always applies)
        unified_service = UnifiedPurchaseService()
        active_subscription = unified_service.get_active_subscription(user)

        if active_subscription:
            return {
                "has_access": True,
                "access_reason": "Premium subscription active",
                "can_afford": True,
                "already_unlocked": False,
                "has_subscription": True,
                "subscription_plan": active_subscription.product.name,
                "subscription_expires_at": active_subscription.expires_at.isoformat(),
                "coin_system_enabled": coin_system_enabled,
            }

        # Check if user has active weekend pass (feature-flag gated)
        if is_feature_enabled("enable_weekend_pass"):
            active_weekend_pass = unified_service.get_active_weekend_pass(user)
            if active_weekend_pass:
                return {
                    "has_access": True,
                    "access_reason": "Weekend pass active",
                    "coin_cost": episode.coin_cost or 0,
                    "user_balance": 0,
                    "can_afford": True,
                    "already_unlocked": False,
                    "has_subscription": False,
                    "has_weekend_pass": True,
                    "weekend_pass_expires_at": active_weekend_pass.expires_at.isoformat(),
                    "coin_system_enabled": coin_system_enabled,
                }

        # Check if already unlocked with valid unlock
        existing_unlock = UserEpisodeUnlock.objects.filter(
            user=user, episode=episode
        ).first()

        if existing_unlock and existing_unlock.is_valid_unlock():
            return {
                "has_access": True,
                "access_reason": "Already unlocked",
                "can_afford": True,
                "already_unlocked": True,
                "has_subscription": False,
                "unlock_method": existing_unlock.unlock_method,
                "unlocked_at": existing_unlock.unlocked_at,
                "coin_system_enabled": coin_system_enabled,
            }

        # If unlock exists but is invalid (e.g., free unlock on now-paid episode)
        # Continue to check other access methods
        if existing_unlock and not existing_unlock.is_valid_unlock():
            logger.info(
                f"Invalid unlock found for user={user.id}, episode={episode.id}: "
                f"unlock_method={existing_unlock.unlock_method}, current_cost={episode.coin_cost}"
            )

        # Determine which lock systems apply
        iap_enabled = is_feature_enabled("enable_show_level_unlock")
        coin_locked = coin_system_enabled and episode.coin_cost > 0

        # IAP uses global episode position (not per-season episode_number)
        iap_locked = False
        if iap_enabled:
            global_index = (
                list(
                    Episode.objects.filter(show_id=episode.show_id, is_active=True)
                    .order_by("season__number", "episode_number")
                    .values_list("id", flat=True)
                ).index(episode.id)
                + 1
            )
            iap_locked = global_index > 5

        # If neither system locks this episode, it's free
        if not coin_locked and not iap_locked:
            return {
                "has_access": True,
                "access_reason": "Free episode",
                "can_afford": True,
                "already_unlocked": False,
                "has_subscription": False,
                "coin_system_enabled": coin_system_enabled,
            }

        # Check IAP content purchases (episode or series)
        if iap_locked:
            if unified_service.has_content_access(user, episode):
                return {
                    "has_access": True,
                    "access_reason": "Content purchased",
                    "can_afford": True,
                    "already_unlocked": True,
                    "has_subscription": False,
                    "coin_system_enabled": coin_system_enabled,
                }

        # If only IAP locks it (coins disabled), deny — needs IAP purchase
        if iap_locked and not coin_locked:
            return {
                "has_access": False,
                "access_reason": "Purchase required to watch this episode",
                "can_afford": False,
                "already_unlocked": False,
                "has_subscription": False,
                "coin_system_enabled": coin_system_enabled,
            }

        # Coin system path — episode has coin_cost > 0
        if not coin_system_enabled:
            return {
                "has_access": False,
                "access_reason": "Subscription required to watch this episode",
                "can_afford": False,
                "already_unlocked": False,
                "has_subscription": False,
                "coin_system_enabled": False,
                "coin_cost": episode.coin_cost,
            }

        coin_service = CoinAccountService()
        try:
            account, _ = coin_service.get_or_create_account(user)
            user_balance = account.balance
        except Exception:
            user_balance = 0

        can_afford = user_balance >= episode.coin_cost
        access_reason = "Can unlock" if can_afford else "Insufficient coins"

        return {
            "has_access": False,
            "access_reason": "Episode is not Unlocked - " + access_reason,
            "user_balance": user_balance,
            "can_afford": can_afford,
            "already_unlocked": False,
            "has_subscription": False,
            "coin_cost": episode.coin_cost,
            "coin_system_enabled": True,
        }


class ContinueWatchingService:
    """Service for managing continue watching functionality with dual-model approach"""

    @staticmethod
    def get_continue_watching_episodes(user, limit=10):
        """
        Returns episodes with partial progress for 'Continue Watching' section.
        Uses EpisodeResumeState for clean resume functionality.
        """
        return (
            EpisodeResumeState.objects.filter(
                user=user,
                watch_percentage__gte=5.0,  # At least 5% watched
                watch_percentage__lt=95.0,  # Less than 95% (not completed)
            )
            .select_related("episode", "episode__show")
            .order_by("-last_watched_at")[:limit]
        )

    @staticmethod
    def get_continue_watching_series(user, limit=6):
        """
        Returns series with their last watched episode for 'Continue Watching' carousel.
        One entry per series, showing the episode to resume.
        """
        # Get the most recent resume state per series for incomplete episodes
        latest_per_series = (
            EpisodeResumeState.objects.filter(
                user=user,
                watch_percentage__gte=5.0,
                watch_percentage__lt=95.0,
            )
            .values("episode__show")
            .annotate(latest_watch=Max("last_watched_at"))
            .values_list("episode__show", "latest_watch")
        )

        # Get the actual records
        continue_watching = []
        for show_id, latest_watch in latest_per_series[:limit]:
            resume_state = (
                EpisodeResumeState.objects.filter(
                    user=user, episode__show_id=show_id, last_watched_at=latest_watch
                )
                .select_related("episode", "episode__show")
                .first()
            )

            if resume_state:
                continue_watching.append(resume_state)

        return sorted(continue_watching, key=lambda x: x.last_watched_at, reverse=True)

    @staticmethod
    def get_next_episode_to_watch(user, show_id):
        """
        Returns the next episode to watch in a series:
        1. If there's incomplete episode, return that
        2. If last episode completed, return next episode
        3. If never watched, return first episode
        """
        # Check for incomplete episode
        incomplete = (
            EpisodeResumeState.objects.filter(
                user=user,
                episode__show_id=show_id,
                watch_percentage__gte=5.0,
                watch_percentage__lt=95.0,
            )
            .order_by("-last_watched_at")
            .first()
        )

        if incomplete:
            return incomplete.episode

        # Check for completed episodes
        completed_episodes = EpisodeResumeState.objects.filter(
            user=user, episode__show_id=show_id, is_completed=True
        ).values_list("episode__episode_number", flat=True)

        if completed_episodes:
            # Get next episode after highest completed
            max_completed = max(completed_episodes)
            next_episode = Episode.objects.filter(
                show_id=show_id, episode_number=max_completed + 1
            ).first()

            if next_episode:
                return next_episode

        # Return first episode if never watched
        return (
            Episode.objects.filter(show_id=show_id).order_by("episode_number").first()
        )

    @staticmethod
    def start_watch_session(user, episode_id, device_type="mobile", session_id=None):
        """
        Starts a new watch session for analytics tracking.
        Returns the session ID for subsequent progress updates.
        """
        try:
            episode = Episode.objects.get(id=episode_id)

            session = VideoWatchHistory.objects.create(
                user=user,
                episode=episode,
                device_type=device_type,
                session_id=session_id
                or f"session_{episode_id}_{timezone.now().timestamp()}",
            )

            return {
                "success": True,
                "session_id": session.session_id,
                "watch_session_id": session.id,
            }

        except Episode.DoesNotExist:
            return {"success": False, "error": "Episode not found"}
        except Exception as e:
            return {"success": False, "error": str(e)}

    @staticmethod
    def update_watch_progress(
        user,
        episode_id,
        position_seconds,
        duration_seconds=None,
        device_type="mobile",
        session_id=None,
    ):
        """
        Updates both watch session and resume state.
        Creates or updates resume state for continue watching functionality.
        """
        try:
            episode = Episode.objects.get(id=episode_id)

            # Update or create resume state for continue watching
            resume_state, created = EpisodeResumeState.objects.get_or_create(
                user=user,
                episode=episode,
                defaults={"last_device_type": device_type, "total_watch_count": 1},
            )

            # Update resume position to the furthest point reached
            if position_seconds > resume_state.resume_position_seconds:
                resume_state.resume_position_seconds = position_seconds

            if duration_seconds:
                resume_state.total_duration_seconds = duration_seconds
                resume_state.watch_percentage = (
                    resume_state.resume_position_seconds / duration_seconds
                ) * 100
                resume_state.is_completed = resume_state.watch_percentage >= 95.0

            resume_state.last_device_type = device_type

            if not created:
                # Increment watch count if this is a new session
                current_session_exists = (
                    VideoWatchHistory.objects.filter(
                        user=user, episode=episode, session_id=session_id
                    ).exists()
                    if session_id
                    else True
                )

                if not current_session_exists:
                    resume_state.total_watch_count += 1

            resume_state.save()

            # Also create/update current watch session for analytics
            if session_id:
                session = VideoWatchHistory.objects.filter(
                    user=user, episode=episode, session_id=session_id
                ).first()

                if session:
                    session.position_reached = max(
                        session.position_reached, position_seconds
                    )
                    if duration_seconds:
                        session.total_video_duration = duration_seconds
                        session.completion_percentage = (
                            session.position_reached / duration_seconds
                        ) * 100
                    session.save()

            return {
                "success": True,
                "watch_percentage": resume_state.watch_percentage,
                "is_completed": resume_state.is_completed,
                "is_resumable": resume_state.is_resumable,
                "resume_position": resume_state.resume_position_seconds,
            }

        except Episode.DoesNotExist:
            return {"success": False, "error": "Episode not found"}
        except Exception as e:
            return {"success": False, "error": str(e)}

    @staticmethod
    def end_watch_session(
        user, episode_id, session_id, final_position, total_watch_duration
    ):
        """
        Ends a watch session and updates analytics.
        Called when user stops watching or switches episodes.
        """
        try:
            session = VideoWatchHistory.objects.filter(
                user=user, episode_id=episode_id, session_id=session_id
            ).first()

            if session:
                session.session_end = timezone.now()
                session.watch_duration_seconds = total_watch_duration
                session.position_reached = final_position

                if session.total_video_duration > 0:
                    session.completion_percentage = (
                        final_position / session.total_video_duration
                    ) * 100

                session.save()

                # Update resume state based on this completed session
                resume_state = EpisodeResumeState.objects.filter(
                    user=user, episode_id=episode_id
                ).first()

                if resume_state:
                    resume_state.update_from_session(session)

                return {"success": True}

            return {"success": False, "error": "Session not found"}

        except Exception as e:
            return {"success": False, "error": str(e)}

    @staticmethod
    def get_viewing_analytics(user, days=30):
        """
        Returns viewing analytics for the user over the specified period.
        Uses VideoWatchHistory for detailed analytics.
        """
        from datetime import timedelta

        from django.utils import timezone

        start_date = timezone.now() - timedelta(days=days)

        sessions = VideoWatchHistory.objects.filter(
            user=user, session_start__gte=start_date
        ).select_related("episode", "episode__show")

        # Calculate analytics
        total_sessions = sessions.count()
        total_watch_time = sum(
            s.watch_duration_seconds for s in sessions if s.watch_duration_seconds
        )
        unique_episodes = sessions.values("episode").distinct().count()
        unique_shows = sessions.values("episode__show").distinct().count()

        # Daily breakdown
        daily_stats = {}
        for session in sessions:
            date_key = session.session_start.date()
            if date_key not in daily_stats:
                daily_stats[date_key] = {
                    "sessions": 0,
                    "watch_time": 0,
                    "episodes": set(),
                }
            daily_stats[date_key]["sessions"] += 1
            daily_stats[date_key]["watch_time"] += session.watch_duration_seconds or 0
            daily_stats[date_key]["episodes"].add(session.episode_id)

        # Convert sets to counts
        for date_key in daily_stats:
            daily_stats[date_key]["unique_episodes"] = len(
                daily_stats[date_key]["episodes"]
            )
            del daily_stats[date_key]["episodes"]

        return {
            "total_sessions": total_sessions,
            "total_watch_time_hours": total_watch_time / 3600,
            "unique_episodes_watched": unique_episodes,
            "unique_shows_watched": unique_shows,
            "average_session_length_minutes": (
                (total_watch_time / total_sessions / 60) if total_sessions > 0 else 0
            ),
            "daily_breakdown": daily_stats,
        }
