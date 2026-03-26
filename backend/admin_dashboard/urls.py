from django.urls import path

from . import access_views, api_views, faq_views, referral_views, support_views, views

app_name = "admin_dashboard"

urlpatterns = [
    # Authentication
    path("login/", views.dashboard_login, name="dashboard_login"),
    path("logout/", views.dashboard_logout, name="dashboard_logout"),
    # Profile
    path("profile/", views.profile, name="profile"),
    path("profile/change-password/", views.change_password, name="change_password"),
    # Dashboard home
    path("", views.dashboard_home, name="dashboard_home"),
    # Access Management (Super Admin only)
    path(
        "access-management/", access_views.access_management, name="access_management"
    ),
    path(
        "access-management/toggle-cms-access/",
        access_views.toggle_cms_access,
        name="toggle_cms_access",
    ),
    path(
        "access-management/assign-role/", access_views.assign_role, name="assign_role"
    ),
    path(
        "access-management/remove-cms-access/",
        access_views.remove_cms_access,
        name="remove_cms_access",
    ),
    path(
        "access-management/create-cms-user/",
        access_views.create_cms_user,
        name="create_cms_user",
    ),
    # CMS User Management (Super Admin only)
    path(
        "cms-users/<int:user_id>/", access_views.cms_user_detail, name="cms_user_detail"
    ),
    path(
        "cms-users/<int:user_id>/edit/",
        access_views.cms_user_edit,
        name="cms_user_edit",
    ),
    path(
        "cms-users/<int:user_id>/delete/",
        access_views.cms_user_delete,
        name="cms_user_delete",
    ),
    # Show management
    path("shows/", views.show_list, name="show_list"),
    path("shows/create/", views.show_create, name="show_create"),
    path("shows/<int:show_id>/", views.show_detail, name="show_detail"),
    path("shows/<int:show_id>/edit/", views.show_edit, name="show_edit"),
    path(
        "shows/<int:show_id>/toggle-active/",
        views.toggle_show_active,
        name="toggle_show_active",
    ),
    # Season management
    path(
        "shows/<int:show_id>/seasons/",
        views.season_list,
        name="season_list",
    ),
    path(
        "shows/<int:show_id>/seasons/create/",
        views.season_create,
        name="season_create",
    ),
    path(
        "shows/<int:show_id>/seasons/<int:season_id>/edit/",
        views.season_edit,
        name="season_edit",
    ),
    path(
        "seasons/<int:season_id>/toggle-active/",
        views.season_toggle_active,
        name="season_toggle_active",
    ),
    # Episode management
    path(
        "ajax/get-next-episode-number/",
        views.get_next_episode_number_ajax,
        name="get_next_episode_number_ajax",
    ),
    path(
        "shows/<int:show_id>/episodes/create/",
        views.episode_create,
        name="episode_create",
    ),
    path("episodes/<int:episode_id>/", views.episode_detail, name="episode_detail"),
    path("episodes/<int:episode_id>/edit/", views.episode_edit, name="episode_edit"),
    # Trailer management
    path(
        "shows/<int:show_id>/trailers/",
        views.trailer_list,
        name="trailer_list",
    ),
    path(
        "shows/<int:show_id>/trailers/create/",
        views.trailer_create,
        name="trailer_create",
    ),
    path("trailers/<int:trailer_id>/", views.trailer_detail, name="trailer_detail"),
    path("trailers/<int:trailer_id>/edit/", views.trailer_edit, name="trailer_edit"),
    # Video upload API endpoints (Cloudflare)
    path(
        "episodes/<int:episode_id>/generate-upload-url/",
        views.generate_upload_url,
        name="generate_upload_url",
    ),
    path(
        "episodes/<int:episode_id>/upload-from-url/",
        views.upload_from_url,
        name="upload_from_url",
    ),
    path(
        "episodes/<int:episode_id>/cloudflare/update-status/",
        views.update_cloudflare_status,
        name="update_cloudflare_status",
    ),
    # Video upload API endpoints (Bunny CDN)
    path(
        "episodes/<int:episode_id>/bunny/generate-tus-upload/",
        views.generate_bunny_tus_upload,
        name="generate_bunny_tus_upload",
    ),
    path(
        "episodes/<int:episode_id>/bunny/upload-from-url/",
        views.bunny_upload_from_url,
        name="bunny_upload_from_url",
    ),
    path(
        "episodes/<int:episode_id>/bunny/preview-url/",
        views.generate_bunny_preview_url,
        name="generate_bunny_preview_url",
    ),
    path(
        "episodes/<int:episode_id>/bunny/refresh-status/",
        views.refresh_bunny_status,
        name="refresh_bunny_status",
    ),
    path(
        "episodes/<int:episode_id>/bunny/update-status/",
        views.update_bunny_status,
        name="update_bunny_status",
    ),
    # Multi-provider endpoints
    path(
        "episodes/<int:episode_id>/refresh-status/",
        views.refresh_video_status,
        name="refresh_video_status",
    ),
    path(
        "episodes/<int:episode_id>/preview-url/",
        views.generate_preview_url,
        name="generate_preview_url",
    ),
    # Webhook endpoints for Cloudflare notifications
    path(
        "episodes/<int:episode_id>/video-webhook/",
        views.video_upload_webhook,
        name="video_upload_webhook",
    ),
    # User Management
    path("users/", views.user_list, name="user_list"),
    path("users/<int:user_id>/", views.user_detail, name="user_detail"),
    path(
        "users/<int:user_id>/login-history/",
        views.user_login_history,
        name="user_login_history",
    ),
    path(
        "users/<int:user_id>/transactions/",
        views.user_transactions,
        name="user_transactions",
    ),
    path("users/<int:user_id>/purchases/", views.user_purchases, name="user_purchases"),
    path(
        "users/<int:user_id>/watch-history/",
        views.user_watch_history,
        name="user_watch_history",
    ),
    path("users/<int:user_id>/edit/", views.user_edit, name="user_edit"),
    path("users/search/", views.user_search, name="user_search"),
    path("users/bulk-actions/", views.user_bulk_actions, name="user_bulk_actions"),
    path("notifications/", views.notification_center, name="notification_center"),
    path(
        "notifications/queue/", views.notification_queue_list, name="notification_queue"
    ),
    path(
        "notifications/queue/<int:queue_id>/cancel/",
        views.notification_cancel,
        name="notification_cancel",
    ),
    path("notifications/log/", views.notification_log, name="notification_log"),
    path(
        "ajax/notification-shows/",
        views.notification_shows_api,
        name="notification_shows_api",
    ),
    path(
        "ajax/notification-users-from-excel/",
        views.notification_users_from_excel,
        name="notification_users_from_excel",
    ),
    # Purchase & Revenue Management
    path("purchases/", views.purchase_list, name="purchase_list"),
    path(
        "purchases/export/", views.export_purchase_orders, name="export_purchase_orders"
    ),
    path("purchases/<str:order_id>/", views.purchase_detail, name="purchase_detail"),
    path(
        "purchases/<str:order_id>/refund/",
        views.purchase_refund,
        name="purchase_refund",
    ),
    path("revenue/", views.revenue_dashboard, name="revenue_dashboard"),
    path(
        "coin-packages/", views.coin_package_management, name="coin_package_management"
    ),
    path(
        "coin-packages/<int:package_id>/toggle-active/",
        views.coin_package_toggle_active,
        name="coin_package_toggle_active",
    ),
    path(
        "coin-packages/guidelines/",
        views.coin_management_guidelines,
        name="coin_management_guidelines",
    ),
    # Referral Management (Coin Admin)
    path(
        "referrals/config/",
        referral_views.referral_config_view,
        name="referral_config",
    ),
    path(
        "referrals/list/",
        referral_views.referral_list_view,
        name="referral_list",
    ),
    path(
        "referrals/<int:referral_id>/",
        referral_views.referral_detail_view,
        name="referral_detail",
    ),
    # Subscription Management
    path(
        "subscriptions/",
        views.subscription_plan_management,
        name="subscription_plan_management",
    ),
    path(
        "subscriptions/<int:plan_id>/toggle-active/",
        views.subscription_plan_toggle_active,
        name="subscription_plan_toggle_active",
    ),
    path(
        "subscriptions/<int:plan_id>/delete/",
        views.subscription_plan_delete,
        name="subscription_plan_delete",
    ),
    path(
        "subscriptions/users/",
        views.user_subscription_list,
        name="user_subscription_list",
    ),
    path(
        "subscriptions/users/<int:subscription_id>/",
        views.user_subscription_detail,
        name="user_subscription_detail",
    ),
    path(
        "subscriptions/users/<int:subscription_id>/extend/",
        views.user_subscription_extend,
        name="user_subscription_extend",
    ),
    path(
        "subscriptions/users/<int:subscription_id>/cancel/",
        views.user_subscription_cancel,
        name="user_subscription_cancel",
    ),
    path(
        "subscriptions/users/<int:subscription_id>/delete/",
        views.user_subscription_delete,
        name="user_subscription_delete",
    ),
    path(
        "subscriptions/guidelines/",
        views.subscription_management_guidelines,
        name="subscription_management_guidelines",
    ),
    # Store Product Management (Unified)
    path(
        "store-products/",
        views.store_product_management,
        name="store_product_management",
    ),
    # Weekend Pass Management
    path(
        "weekend-passes/",
        views.weekend_pass_management,
        name="weekend_pass_management",
    ),
    path(
        "weekend-passes/<int:offer_id>/toggle-active/",
        views.weekend_pass_toggle_active,
        name="weekend_pass_toggle_active",
    ),
    path(
        "weekend-passes/purchases/",
        views.weekend_pass_purchases,
        name="weekend_pass_purchases",
    ),
    path("analytics/", views.analytics_dashboard, name="analytics_dashboard"),
    # Analytics endpoints
    path(
        "api/analytics/episode-views/",
        views.episode_views_api,
        name="episode_views_api",
    ),
    path(
        "ajax/analytics-charts/",
        views.get_analytics_chart_data,
        name="analytics_charts",
    ),
    path("ajax/user-analytics/", views.get_user_analytics, name="user_analytics"),
    path(
        "ajax/revenue-analytics/", views.get_revenue_analytics, name="revenue_analytics"
    ),
    path(
        "ajax/realtime-analytics/",
        views.get_realtime_analytics,
        name="realtime_analytics",
    ),
    path("ajax/user-actions/", views.handle_user_actions, name="user_actions"),
    # Genre Management
    path("genres/", views.genre_list, name="genre_list"),
    path("genres/create/", views.genre_create, name="genre_create"),
    path("genres/<int:genre_id>/edit/", views.genre_edit, name="genre_edit"),
    path("genres/<int:genre_id>/delete/", views.genre_delete, name="genre_delete"),
    path(
        "genres/<int:genre_id>/toggle-active/",
        views.genre_toggle_active,
        name="genre_toggle_active",
    ),
    # Language Management
    path("languages/", views.language_list, name="language_list"),
    path("languages/create/", views.language_create, name="language_create"),
    path(
        "languages/<int:language_id>/edit/", views.language_edit, name="language_edit"
    ),
    path(
        "languages/<int:language_id>/delete/",
        views.language_delete,
        name="language_delete",
    ),
    # CDN Settings
    path("settings/cdn/", views.cdn_settings, name="cdn_settings"),
    # OTP Provider Settings
    path("settings/otp/", views.otp_settings, name="otp_settings"),
    # Reports and Analytics
    path("reports/coin-grants/", views.coin_grant_report, name="coin_grant_report"),
    path(
        "reports/coins-unlocks/",
        views.coins_unlock_dashboard,
        name="coins_unlock_dashboard",
    ),
    path(
        "reports/top-episodes-unlocks/",
        views.top_episodes_by_unlocks,
        name="top_episodes_by_unlocks",
    ),
    path(
        "reports/top-users-coins/", views.top_users_by_coins, name="top_users_by_coins"
    ),
    path(
        "reports/order-summary/",
        views.order_summary_report,
        name="order_summary_report",
    ),
    path(
        "reports/order-summary/export/",
        views.export_order_summary,
        name="export_order_summary",
    ),
    # Reward Task Management
    path("rewards/tasks/", views.reward_task_list, name="reward_task_list"),
    path("rewards/tasks/create/", views.reward_task_create, name="reward_task_create"),
    path(
        "rewards/tasks/<int:task_id>/",
        views.reward_task_detail,
        name="reward_task_detail",
    ),
    path(
        "rewards/tasks/<int:task_id>/edit/",
        views.reward_task_edit,
        name="reward_task_edit",
    ),
    path(
        "rewards/tasks/<int:task_id>/delete/",
        views.reward_task_delete,
        name="reward_task_delete",
    ),
    path(
        "rewards/tasks/<int:task_id>/toggle-active/",
        views.reward_task_toggle_active,
        name="reward_task_toggle_active",
    ),
    # Reward Audit
    path("rewards/claims/", views.reward_claim_list, name="reward_claim_list"),
    path(
        "rewards/claims/<int:claim_id>/",
        views.reward_claim_detail,
        name="reward_claim_detail",
    ),
    # Check-in Reward Configuration
    path("checkin/rewards/", views.checkin_reward_list, name="checkin_reward_list"),
    path(
        "checkin/rewards/create/",
        views.checkin_reward_create,
        name="checkin_reward_create",
    ),
    path(
        "checkin/rewards/<int:config_id>/",
        views.checkin_reward_detail,
        name="checkin_reward_detail",
    ),
    path(
        "checkin/rewards/<int:config_id>/edit/",
        views.checkin_reward_edit,
        name="checkin_reward_edit",
    ),
    path(
        "checkin/rewards/<int:config_id>/delete/",
        views.checkin_reward_delete,
        name="checkin_reward_delete",
    ),
    path(
        "checkin/rewards/<int:config_id>/toggle-active/",
        views.checkin_reward_toggle_active,
        name="checkin_reward_toggle_active",
    ),
    # Check-in Audit
    path("checkin/history/", views.checkin_history_list, name="checkin_history_list"),
    # Multi-Provider Video Management API (NEW)
    path(
        "api/episodes/<int:episode_id>/update-provider/",
        api_views.update_episode_provider,
        name="api_update_provider",
    ),
    path(
        "api/episodes/<int:episode_id>/upload-cloudflare/",
        api_views.upload_cloudflare_video,
        name="api_upload_cloudflare",
    ),
    path(
        "api/episodes/<int:episode_id>/upload-cloudflare-url/",
        api_views.upload_cloudflare_url,
        name="api_upload_cloudflare_url",
    ),
    path(
        "api/episodes/<int:episode_id>/upload-bunny/",
        api_views.upload_bunny_video,
        name="api_upload_bunny",
    ),
    # Language-specific video uploads (separate videos per language)
    path(
        "api/audio-tracks/<str:track_id>/upload-cloudflare/",
        api_views.upload_cloudflare_language_video,
        name="api_upload_cloudflare_language",
    ),
    path(
        "api/audio-tracks/<str:track_id>/upload-bunny/",
        api_views.upload_bunny_language_video,
        name="api_upload_bunny_language",
    ),
    path(
        "api/audio-tracks/<str:track_id>/update-video-id/",
        api_views.update_audio_track_video_id,
        name="api_update_track_video_id",
    ),
    path(
        "api/audio-tracks/<str:track_id>/remove-video/",
        api_views.remove_language_specific_video,
        name="api_remove_track_video",
    ),
    path(
        "api/audio-tracks/<str:track_id>/replace-video/",
        api_views.replace_language_specific_video,
        name="api_replace_track_video",
    ),
    path(
        "api/audio-tracks/<str:track_id>/refresh-status/",
        api_views.refresh_language_version_status,
        name="api_refresh_language_status",
    ),
    # --- Subtitle / Caption routes ---
    path(
        "api/episodes/<int:episode_id>/subtitles/upload/",
        api_views.upload_episode_subtitle,
        name="api_upload_episode_subtitle",
    ),
    path(
        "api/episodes/<int:episode_id>/subtitles/<str:subtitle_lang_code>/delete/",
        api_views.delete_episode_subtitle,
        name="api_delete_episode_subtitle",
    ),
    path(
        "api/episodes/<int:episode_id>/subtitles/",
        api_views.list_episode_subtitles,
        name="api_list_episode_subtitles",
    ),
    path(
        "api/episodes/<int:episode_id>/subtitles/<str:subtitle_lang_code>/resync/",
        api_views.resync_episode_subtitle,
        name="api_resync_episode_subtitle",
    ),
    path(
        "api/audio-tracks/<str:track_id>/subtitles/upload/",
        api_views.upload_track_subtitle,
        name="api_upload_track_subtitle",
    ),
    path(
        "api/audio-tracks/<str:track_id>/subtitles/<str:subtitle_lang_code>/delete/",
        api_views.delete_track_subtitle,
        name="api_delete_track_subtitle",
    ),
    path(
        "api/audio-tracks/<str:track_id>/subtitles/<str:subtitle_lang_code>/resync/",
        api_views.resync_track_subtitle,
        name="api_resync_track_subtitle",
    ),
    path(
        "api/episodes/<int:episode_id>/refresh-cloudflare-status/",
        api_views.refresh_cloudflare_status,
        name="api_refresh_cloudflare_status",
    ),
    path(
        "api/episodes/<int:episode_id>/refresh-bunny-status/",
        api_views.refresh_bunny_status,
        name="api_refresh_bunny_status",
    ),
    path(
        "api/episodes/<int:episode_id>/remove-cloudflare-video/",
        api_views.remove_cloudflare_video,
        name="api_remove_cloudflare_video",
    ),
    path(
        "api/episodes/<int:episode_id>/remove-bunny-video/",
        api_views.remove_bunny_video,
        name="api_remove_bunny_video",
    ),
    path(
        "api/episodes/<int:episode_id>/cloudflare-preview-url/",
        api_views.get_cloudflare_preview_url,
        name="api_cloudflare_preview_url",
    ),
    path(
        "api/episodes/<int:episode_id>/bunny-preview-url/",
        api_views.get_bunny_preview_url,
        name="api_bunny_preview_url",
    ),
    # Trailer Video Management API
    path(
        "api/trailers/<int:trailer_id>/upload-cloudflare/",
        api_views.upload_cloudflare_trailer_video,
        name="api_upload_cloudflare_trailer",
    ),
    path(
        "api/trailers/<int:trailer_id>/upload-bunny/",
        api_views.upload_bunny_trailer_video,
        name="api_upload_bunny_trailer",
    ),
    path(
        "api/trailers/<int:trailer_id>/update-provider/",
        api_views.update_trailer_provider,
        name="api_update_trailer_provider",
    ),
    path(
        "api/trailers/<int:trailer_id>/cloudflare-preview-url/",
        api_views.get_trailer_cloudflare_preview_url,
        name="api_trailer_cloudflare_preview_url",
    ),
    path(
        "api/trailers/<int:trailer_id>/bunny-preview-url/",
        api_views.get_trailer_bunny_preview_url,
        name="api_trailer_bunny_preview_url",
    ),
    # Language-specific trailer uploads
    path(
        "api/trailer-tracks/<str:track_id>/upload-cloudflare/",
        api_views.upload_cloudflare_language_trailer_video,
        name="api_upload_cloudflare_language_trailer",
    ),
    path(
        "api/trailer-tracks/<str:track_id>/upload-bunny/",
        api_views.upload_bunny_language_trailer_video,
        name="api_upload_bunny_language_trailer",
    ),
    path(
        "api/trailer-tracks/<str:track_id>/refresh-status/",
        api_views.refresh_trailer_language_status,
        name="api_refresh_trailer_language_status",
    ),
    path(
        "api/trailer-tracks/<str:track_id>/remove-video/",
        api_views.remove_trailer_language_video,
        name="api_remove_trailer_language_video",
    ),
    path(
        "api/shows/upload-thumbnail/",
        api_views.upload_show_thumbnail,
        name="api_upload_show_thumbnail",
    ),
    path(
        "api/shows/upload-word-art/",
        api_views.upload_show_word_art,
        name="api_upload_show_word_art",
    ),
    # Feature Flag Management (Super Admin only)
    path("feature-flags/", views.feature_flag_list, name="feature_flag_list"),
    path(
        "feature-flags/create/", views.feature_flag_create, name="feature_flag_create"
    ),
    path(
        "feature-flags/<int:flag_id>/edit/",
        views.feature_flag_edit,
        name="feature_flag_edit",
    ),
    path(
        "feature-flags/<int:flag_id>/toggle/",
        views.feature_flag_toggle,
        name="feature_flag_toggle",
    ),
    path(
        "feature-flags/<int:flag_id>/delete/",
        views.feature_flag_delete,
        name="feature_flag_delete",
    ),
    # Config Rule Management (Super Admin only)
    path("config-rules/", views.config_rule_list, name="config_rule_list"),
    path("config-rules/create/", views.config_rule_create, name="config_rule_create"),
    path(
        "config-rules/<int:config_id>/edit/",
        views.config_rule_edit,
        name="config_rule_edit",
    ),
    path(
        "config-rules/<int:config_id>/delete/",
        views.config_rule_delete,
        name="config_rule_delete",
    ),
    # Support Ticket Management
    path("support-tickets/", support_views.ticket_list, name="ticket_list"),
    path(
        "support-tickets/<int:ticket_id>/",
        support_views.ticket_detail,
        name="ticket_detail",
    ),
    path(
        "support-tickets/<int:ticket_id>/reply/",
        support_views.send_ticket_reply,
        name="send_ticket_reply",
    ),
    path(
        "support-tickets/<int:ticket_id>/update-status/",
        support_views.update_ticket_status,
        name="update_ticket_status",
    ),
    path(
        "support-tickets/<int:ticket_id>/assign/",
        support_views.assign_ticket,
        name="assign_ticket",
    ),
    path(
        "support-tickets/<int:ticket_id>/assign-to-self/",
        support_views.assign_to_self,
        name="assign_to_self",
    ),
    path(
        "support-tickets/bulk-actions/",
        support_views.bulk_ticket_actions,
        name="bulk_ticket_actions",
    ),
    path(
        "support-tickets/categories/",
        support_views.ticket_categories,
        name="ticket_categories",
    ),
    path(
        "support-tickets/categories/create/",
        support_views.create_category,
        name="create_category",
    ),
    path(
        "support-tickets/categories/<int:category_id>/edit/",
        support_views.edit_category,
        name="edit_category",
    ),
    path(
        "support-tickets/categories/<int:category_id>/delete/",
        support_views.delete_category,
        name="delete_category",
    ),
    path(
        "support-tickets/categories/<int:category_id>/toggle/",
        support_views.toggle_category_status,
        name="toggle_category_status",
    ),
    path(
        "api/support/agents/",
        support_views.get_available_agents,
        name="get_available_agents",
    ),
    # FAQ Management (Support Admin only)
    path("faqs/", faq_views.faq_management, name="faq_management"),
    path(
        "faqs/categories/create/",
        faq_views.create_faq_category,
        name="create_faq_category",
    ),
    path(
        "faqs/categories/<int:category_id>/edit/",
        faq_views.edit_faq_category,
        name="edit_faq_category",
    ),
    path(
        "faqs/categories/<int:category_id>/toggle/",
        faq_views.toggle_faq_category_status,
        name="toggle_faq_category_status",
    ),
    path(
        "faqs/categories/<int:category_id>/delete/",
        faq_views.delete_faq_category,
        name="delete_faq_category",
    ),
    path("faqs/create/", faq_views.create_faq, name="create_faq"),
    path("faqs/<int:faq_id>/edit/", faq_views.edit_faq, name="edit_faq"),
    path("faqs/<int:faq_id>/delete/", faq_views.delete_faq, name="delete_faq"),
    # App Version Management (Super Admin only)
    path("app-versions/", views.app_version_list, name="app_version_list"),
    path(
        "app-versions/<int:config_id>/edit/",
        views.app_version_edit,
        name="app_version_edit",
    ),
    path(
        "app-versions/<int:config_id>/toggle/",
        views.app_version_toggle,
        name="app_version_toggle",
    ),
]
