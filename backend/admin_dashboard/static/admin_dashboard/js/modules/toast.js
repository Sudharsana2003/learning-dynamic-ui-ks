/**
 * Toast Notification Module
 *
 * Provides global toast notifications for the admin dashboard.
 * Supports success, error, warning, and info message types.
 */

/**
 * Show a toast notification
 * @param {string} type - The type of alert: 'success', 'error', 'warning', 'info'
 * @param {string} message - The message to display
 * @param {number} duration - How long to show the toast (ms), default 5000
 */
export function showAlert(type, message, duration = 5000) {
    const toastContainer = document.getElementById('globalToastContainer');
    if (!toastContainer) {
        console.warn('Global toast container not found');
        return;
    }

    // Create unique ID for this toast
    const toastId = 'toast_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

    // Determine alert class and icon
    const alertClass = type === 'error' ? 'danger' : type;
    let icon = '';
    switch (type) {
        case 'success':
            icon = 'fas fa-check-circle';
            break;
        case 'error':
            icon = 'fas fa-exclamation-triangle';
            break;
        case 'warning':
            icon = 'fas fa-exclamation-circle';
            break;
        case 'info':
            icon = 'fas fa-info-circle';
            break;
        default:
            icon = 'fas fa-bell';
    }

    // Create toast HTML
    const toastHtml = `
        <div class="admin-toast admin-toast-${alertClass} fade show" role="alert" id="${toastId}">
            <button type="button" class="btn-close" aria-label="Close">&times;</button>
            <div class="d-flex align-items-start">
                <i class="${icon} me-2 mt-1"></i>
                <div class="flex-grow-1">${message}</div>
            </div>
        </div>
    `;

    // Add toast to container
    toastContainer.insertAdjacentHTML('afterbegin', toastHtml);

    // Get the newly created toast element
    const toastElement = document.getElementById(toastId);

    // Auto-remove after specified duration
    const autoRemoveTimer = setTimeout(() => {
        removeToast(toastElement);
    }, duration);

    // Handle manual close button
    const closeButton = toastElement.querySelector('.btn-close');
    closeButton.addEventListener('click', () => {
        clearTimeout(autoRemoveTimer);
        removeToast(toastElement);
    });

    // Clean up old toasts if too many
    const maxToasts = 5;
    const allToasts = toastContainer.querySelectorAll('.admin-toast');
    if (allToasts.length > maxToasts) {
        for (let i = maxToasts; i < allToasts.length; i++) {
            removeToast(allToasts[i]);
        }
    }
}

/**
 * Remove a toast element with animation
 * @param {HTMLElement} element - The toast element to remove
 */
function removeToast(element) {
    if (!element || !element.parentElement) return;

    element.classList.add('removing');
    setTimeout(() => {
        if (element && element.parentElement) {
            element.remove();
        }
    }, 300); // Match CSS animation duration
}

// Make showAlert available globally for backward compatibility
window.showAlert = showAlert;
