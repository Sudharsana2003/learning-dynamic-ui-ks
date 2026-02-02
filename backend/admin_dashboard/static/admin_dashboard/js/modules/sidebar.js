/**
 * Sidebar Module
 *
 * Manages sidebar collapse state persistence using localStorage.
 */

// Section IDs for state management
const SECTION_IDS = [
    'contentCreationSection',
    'audienceSection',
    'businessSection',
    'administrationSection'
];

/**
 * Initialize sidebar collapse state persistence
 */
export function initSidebar() {
    restoreCollapseStates();
    setupCollapseListeners();
}

/**
 * Restore collapse states from localStorage
 */
function restoreCollapseStates() {
    SECTION_IDS.forEach(sectionId => {
        const section = document.getElementById(sectionId);
        if (!section) return;

        const storageKey = `sidebar_${sectionId}`;
        const isCollapsed = localStorage.getItem(storageKey) === 'false';

        if (isCollapsed) {
            // Remove 'show' class to collapse the section
            section.classList.remove('show');

            // Update aria-expanded attribute on header
            const header = document.querySelector(`[data-bs-target="#${sectionId}"]`);
            if (header) {
                header.setAttribute('aria-expanded', 'false');
            }
        }
    });
}

/**
 * Setup event listeners to save collapse state changes
 */
function setupCollapseListeners() {
    SECTION_IDS.forEach(sectionId => {
        const section = document.getElementById(sectionId);
        if (!section) return;

        const storageKey = `sidebar_${sectionId}`;

        // Listen for collapse events
        section.addEventListener('hidden.bs.collapse', function () {
            localStorage.setItem(storageKey, 'false');
        });

        section.addEventListener('shown.bs.collapse', function () {
            localStorage.setItem(storageKey, 'true');
        });
    });
}
