/**
 * Kadhai Shorts Admin Dashboard - Main JavaScript Entry Point
 *
 * This file imports and initializes all dashboard modules using ES6 imports.
 * Extracted from inline scripts in base.html for better maintainability.
 */

import { showAlert } from './modules/toast.js';
import { initUserSearch } from './modules/user-search.js';
import { initSidebar } from './modules/sidebar.js';
import { initModalFix } from './modules/modal-fix.js';
import { initPermissions } from './modules/permissions.js';
import { getCookie, getCSRFToken, getCSRFTokenFromForm } from './modules/csrf.js';

// Initialize all modules when DOM is ready
document.addEventListener('DOMContentLoaded', function () {
    // Initialize sidebar collapse persistence
    initSidebar();

    // Initialize quick user search
    initUserSearch();

    // Initialize modal fixes
    initModalFix();

    // Initialize permission tooltips and disabled menu items
    initPermissions();

    console.log('Admin dashboard modules initialized');
});

// Export functions for global use and backward compatibility
export {
    showAlert,
    getCookie,
    getCSRFToken,
    getCSRFTokenFromForm
};
