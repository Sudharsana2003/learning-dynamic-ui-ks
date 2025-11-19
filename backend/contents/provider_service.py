"""
Provider Selection Service for Video Streaming

Resolves which CDN provider (Cloudflare or Bunny) should be used for streaming
based on episode preferences, global settings, and video availability.
"""

import logging
from typing import Optional, Dict, Any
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
        
        Args:
            episode: Episode model instance
            
        Returns:
            str: 'cloudflare' or 'bunny'
        """
        return episode.primary_provider

    @staticmethod
    def get_video_id_for_provider(episode, provider: str, language_code: Optional[str] = None) -> Optional[str]:
        """
        Get the appropriate video ID for the given provider and language.
        
        Supports two models:
        1. Single video with multi-audio tracks (Cloudflare/Bunny native multi-audio)
        2. Separate video per language (stored in EpisodeAudioTrack)
        
        Args:
            episode: Episode model instance
            provider: 'cloudflare' or 'bunny'
            language_code: Optional language code (e.g., 'hi', 'ta', 'en')
            
        Returns:
            Video ID string or None if not available
        """
        # If language is specified, check for language-specific video first
        if language_code:
            try:
                audio_track = episode.audio_tracks.filter(
                    language__code=language_code,
                    is_active=True
                ).first()
                
                if audio_track:
                    if provider == "cloudflare" and audio_track.cloudflare_video_id:
                        logger.info(f"Using language-specific Cloudflare video for {episode.id} - {language_code}")
                        return audio_track.cloudflare_video_id
                    elif provider == "bunny" and audio_track.bunny_video_id:
                        logger.info(f"Using language-specific Bunny video for {episode.id} - {language_code}")
                        return audio_track.bunny_video_id
            except Exception as e:
                logger.warning(f"Error checking language-specific video: {e}")
        
        # Fallback to episode-level video (multi-audio track model)
        if provider == "cloudflare":
            return episode.cloudflare_video_id
        elif provider == "bunny":
            return episode.bunny_video_id
        
        return None

    @staticmethod
    def get_library_id_for_bunny(episode, language_code: Optional[str] = None) -> Optional[str]:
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
                    language__code=language_code,
                    is_active=True
                ).first()
                
                if audio_track and audio_track.bunny_library_id:
                    return audio_track.bunny_library_id
            except Exception as e:
                logger.warning(f"Error checking language-specific library: {e}")
        
        # Fallback to episode-level setting (if we add it)
        # For now, return None - library ID should be in settings
        return None

    @staticmethod
    def validate_episode_streaming_capability(episode, language_code: Optional[str] = None) -> Dict[str, Any]:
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
            "available_languages": list(episode.available_languages)
        }

        # Check if episode is active
        if not episode.is_active:
            result["error"] = "Episode is not active"
            return result

        # Get active provider
        provider = ProviderSelectionService.get_active_provider(episode)
        result["provider"] = provider

        # Get video ID for provider and language
        video_id = ProviderSelectionService.get_video_id_for_provider(
            episode, provider, language_code
        )

        if not video_id:
            if language_code:
                result["error"] = f"No video available for {provider} in language {language_code}"
            else:
                result["error"] = f"No video available for {provider}"
            return result

        result["video_id"] = video_id

        # Check processing status
        if provider == "cloudflare":
            status = episode.cloudflare_processing_status
        else:
            status = episode.bunny_processing_status

        if status != "ready":
            result["error"] = f"Video is not ready (status: {status})"
            return result

        # Check language availability if specified
        if language_code:
            if not episode.is_available_in_language(language_code):
                result["error"] = f"Episode not available in language: {language_code}"
                return result
            
            if language_code not in result["available_languages"]:
                result["error"] = f"Language {language_code} not available for this episode"
                return result

        result["can_stream"] = True
        return result

    @staticmethod
    def get_streaming_config(episode, language_code: Optional[str] = None) -> Dict[str, Any]:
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
            "language_code": language_code,
            "available_languages": validation["available_languages"]
        }

        # Add Bunny-specific config
        if validation["provider"] == "bunny":
            config["library_id"] = ProviderSelectionService.get_library_id_for_bunny(
                episode, language_code
            )

        return config
