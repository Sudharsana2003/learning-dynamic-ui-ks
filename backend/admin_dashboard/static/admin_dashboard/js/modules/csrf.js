/**
 * CSRF Token Module
 *
 * Provides CSRF token retrieval for AJAX requests.
 */

/**
 * Get a cookie value by name
 * @param {string} name - The cookie name
 * @returns {string|null} The cookie value or null
 */
export function getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i].trim();
            if (cookie.substring(0, name.length + 1) === (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
}

/**
 * Get the CSRF token from cookies
 * @returns {string|null} The CSRF token or null
 */
export function getCSRFToken() {
    return getCookie('csrftoken');
}

/**
 * Get the CSRF token from a form element
 * @returns {string|null} The CSRF token or null
 */
export function getCSRFTokenFromForm() {
    const element = document.querySelector('[name=csrfmiddlewaretoken]');
    return element ? element.value : null;
}

// Make CSRF token available globally for backward compatibility
window.getCookie = getCookie;
window.csrfToken = getCSRFToken();
