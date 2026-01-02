"""
Provider Selection Service for Video Streaming

Resolves which CDN provider (Cloudflare or Bunny) should be used for streaming
based on episode preferences, global settings, and video availability.
"""

import logging
from typing import Any, Dict, Optional

from django.core.exceptions import ValidationError

logger = logging.getLogger(__name__)


class ProviderSelectionService:
    """
    Service for determining active video provider for episodes and audio tracks.

    Resolution logic:
    1. Episode preferred_provider (if not 'default')
    2. Global default from VideoStreamingSettings
    3. Fallback to available video (cloudflare → bunny)
    """

    @staticmethod
    def get_active_provider(episode) -> str:
        """
        Get the active provider for an episode.
        Smartly handles fallback if the preferred provider has no content
        but the alternative provider does (checking both main video and audio tracks).

        Args:
            episode: Episode model instance

        Returns:
            str: 'cloudflare' or 'bunny'
        """
        # Start with the model's primary provider logic (respects preferences)
        provider = episode.primary_provider

        # Check if the selected provider actually has content
        has_content = False
        if provider == "cloudflare":
            has_content = (
                bool(episode.cloudflare_video_id)
                or episode.audio_tracks.filter(
                    cloudflare_video_id__isnull=False
                ).exists()
            )

            # If Cloudflare is empty, check if Bunny has content
            if not has_content:
                has_bunny = (
                    bool(episode.bunny_video_id)
                    or episode.audio_tracks.filter(
                        bunny_video_id__isnull=False
                    ).exists()
                )
                if has_bunny:
                    return "bunny"

        elif provider == "bunny":
            has_content = (
                bool(episode.bunny_video_id)
                or episode.audio_tracks.filter(bunny_video_id__isnull=False).exists()
            )

            # If Bunny is empty, check if Cloudflare has content
            if not has_content:
                has_cloudflare = (
                    bool(episode.cloudflare_video_id)
                    or episode.audio_tracks.filter(
                        cloudflare_video_id__isnull=False
                    ).exists()
                )
                if has_cloudflare:
                    return "cloudflare"

        return provider

    @staticmethod
    def get_video_id_for_provider(
        episode, provider: str, language_code: Optional[str] = None
    ) -> tuple[Optional[str], Optional[str]]:
        """
        Get the appropriate video ID for the given provider and language.

        Uses translation fields to retrieve language-specific videos.
        Falls back to any available language if requested language not available.

        Args:
            episode: Episode model instance
            provider: 'cloudflare' or 'bunny'
            language_code: Optional language code (e.g., 'hi', 'ta', 'en')

        Returns:
            Tuple of (video_id, actual_language_code) or (None, None) if not available
        """
        # If language is specified, check for language-specific video using translation fields
        if language_code:
            video_id = episode.get_language_video_id(language_code, provider)
            if video_id:
                logger.info(
                    f"Using language-specific {provider} video for episode {episode.id} - {language_code}"
                )
                return video_id, language_code
            else:
                logger.warning(
                    f"No {provider} video found for episode {episode.id} in language {language_code}, will try fallback"
                )

        # Fallback: Try to find any available video for this provider in any language
        # Get all available tracks and find first one with video for this provider
        available_tracks = episode.get_available_language_tracks()
        for track in available_tracks:
            if provider == "cloudflare" and track.get("cloudflare_video_id"):
                fallback_lang = track.get("language").code
                logger.info(
                    f"Falling back to {provider} video in language {fallback_lang} for episode {episode.id}"
                )
                return track.get("cloudflare_video_id"), fallback_lang
            elif provider == "bunny" and track.get("bunny_video_id"):
                fallback_lang = track.get("language").code
                logger.info(
                    f"Falling back to {provider} video in language {fallback_lang} for episode {episode.id}"
                )
                return track.get("bunny_video_id"), fallback_lang

        # Last resort: Check episode-level video IDs (for legacy compatibility)
        if provider == "cloudflare" and episode.cloudflare_video_id:
            return episode.cloudflare_video_id, None
        elif provider == "bunny" and episode.bunny_video_id:
            return episode.bunny_video_id, None

        return None, None

    @staticmethod
    def get_library_id_for_bunny(
        episode, language_code: Optional[str] = None
    ) -> Optional[str]:
        """
        Get Bunny library ID for the given episode and language.

        Args:
            episode: Episode model instance
            language_code: Optional language code

        Returns:
            Library ID string or None
        """
        if language_code:
            try:
                audio_track = episode.audio_tracks.filter(
                    language__code=language_code, is_active=True
                ).first()

                if audio_track and audio_track.bunny_library_id:
                    return audio_track.bunny_library_id
            except Exception as e:
                logger.warning(f"Error checking language-specific library: {e}")

        # Fallback to episode-level setting (if we add it)
        # For now, return None - library ID should be in settings
        return None

    @staticmethod
    def validate_episode_streaming_capability(
        episode, language_code: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Validate if episode can be streamed and provide detailed status.

        Args:
            episode: Episode model instance
            language_code: Optional language code

        Returns:
            Dict with keys: can_stream (bool), provider (str), video_id (str),
                           error (str), available_languages (list)
        """
        result = {
            "can_stream": False,
            "provider": None,
            "video_id": None,
            "error": None,
            "available_languages": list(episode.available_languages),
        }

        # Check if episode is active
        if not episode.is_active:
            result["error"] = "Episode is not active"
            return result

        # Get active provider
        provider = ProviderSelectionService.get_active_provider(episode)
        result["provider"] = provider

        # Get video ID for provider and language (returns tuple with actual language used)
        video_id, actual_language = ProviderSelectionService.get_video_id_for_provider(
            episode, provider, language_code
        )

        if not video_id:
            if language_code:
                result["error"] = (
                    f"No video available for {provider} in language {language_code}"
                )
            else:
                result["error"] = f"No video available for {provider}"
            return result

        result["video_id"] = video_id
        result["actual_language"] = (
            actual_language  # Track which language was actually used
        )

        # Check processing status using translation field methods
        # Use actual_language if fallback occurred, otherwise use requested language_code
        check_language = actual_language or language_code
        if check_language:
            # Get status for specific language from translation fields
            status = episode.get_language_status(check_language, provider)
            if not status:
                # If no status for this language, it means no video exists
                # But we already have video_id, so this is unlikely
                if provider == "cloudflare":
                    status = episode.cloudflare_processing_status
                else:
                    status = episode.bunny_processing_status
        else:
            # No specific language, use episode-level status
            if provider == "cloudflare":
                status = episode.cloudflare_processing_status
            else:
                status = episode.bunny_processing_status

        if status != "ready":
            if language_code:
                result["error"] = (
                    f"Video for language {language_code} is not ready (status: {status})"
                )
            else:
                result["error"] = f"Video is not ready (status: {status})"
            return result

        # Check language availability if specified
        if language_code:
            if not episode.is_available_in_language(language_code):
                result["error"] = f"Episode not available in language: {language_code}"
                return result

            if language_code not in result["available_languages"]:
                result["error"] = (
                    f"Language {language_code} not available for this episode"
                )
                return result

        result["can_stream"] = True
        return result

    @staticmethod
    def get_streaming_config(
        episode, language_code: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Get complete streaming configuration for an episode.

        Args:
            episode: Episode model instance
            language_code: Optional language code

        Returns:
            Dict with provider, video_id, library_id (for Bunny), language info

        Raises:
            ValidationError: If episode cannot be streamed
        """
        validation = ProviderSelectionService.validate_episode_streaming_capability(
            episode, language_code
        )

        if not validation["can_stream"]:
            raise ValidationError(validation["error"])

        config = {
            "provider": validation["provider"],
            "video_id": validation["video_id"],
            "language_code": validation.get("actual_language")
            or language_code,  # Use fallback language if occurred
            "requested_language": language_code,  # Track what user requested
            "available_languages": validation["available_languages"],
        }

        # Add Bunny-specific config
        if validation["provider"] == "bunny":
            config["library_id"] = ProviderSelectionService.get_library_id_for_bunny(
                episode, language_code
            )

        return config
