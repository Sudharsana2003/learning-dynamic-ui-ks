import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class NotificationSendResponse:
    """Standardized response for all notification send operations."""

    success: bool
    sent_count: int
    total_tokens: int
    provider: str = ""
    errors: List[str] = field(default_factory=list)


class NotificationProviderBase(ABC):
    """
    Abstract base class for push notification providers.

    Implementations must provide:
    - send_to_users(): Send to specific users
    - send_to_all_users(): Broadcast to all active users
    - get_notifiable_user_ids(): Fetch user IDs with active tokens
    - provider_name: String identifier for logging and queue messages
    """

    @abstractmethod
    def send_to_users(
        self,
        user_ids: List[int],
        title: str,
        body: str,
        data: Optional[Dict] = None,
    ) -> NotificationSendResponse:
        """Send notification to specific users."""
        pass

    @abstractmethod
    def send_to_all_users(
        self,
        title: str,
        body: str,
        data: Optional[Dict] = None,
    ) -> NotificationSendResponse:
        """Send notification to all users with active tokens."""
        pass

    @abstractmethod
    def get_notifiable_user_ids(
        self, user_ids: Optional[List[int]] = None
    ) -> List[int]:
        """
        Return user IDs that have active tokens and notifications enabled.

        Args:
            user_ids: If provided, filter to this subset. If None, return all.

        Returns:
            List of user IDs eligible to receive notifications.
        """
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Return the provider name (used for logging and queue messages)."""
        pass
