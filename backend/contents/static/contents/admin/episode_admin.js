(function($) {
    'use strict';

    $(document).ready(function() {
        // Auto-populate episode number based on selected season
        const seasonField = $('#id_season');
        const episodeNumberField = $('#id_episode_number');

        if (seasonField.length && episodeNumberField.length) {
            // Only auto-populate if this is a new episode (no episode number set)
            const isNewEpisode = !episodeNumberField.val() || episodeNumberField.val() === '0';

            seasonField.on('change', function() {
                const seasonId = $(this).val();

                if (seasonId && isNewEpisode) {
                    // Make AJAX request to get the next episode number for this season
                    $.ajax({
                        url: '/admin/contents/episode/get-next-episode-number/',
                        type: 'GET',
                        data: {
                            season_id: seasonId
                        },
                        success: function(response) {
                            if (response.next_episode_number) {
                                episodeNumberField.val(response.next_episode_number);
                                episodeNumberField.css('background-color', '#d4edda'); // Light green highlight

                                // Remove highlight after 2 seconds
                                setTimeout(function() {
                                    episodeNumberField.css('background-color', '');
                                }, 2000);
                            }
                        },
                        error: function(_xhr, _status, error) {
                            console.error('Error fetching next episode number:', error);
                        }
                    });
                }
            });

            // If season is already selected on page load, trigger the change event
            if (seasonField.val() && isNewEpisode) {
                seasonField.trigger('change');
            }
        }
    });
})(django.jQuery);
