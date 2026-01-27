/**
 * Modal Fix Module
 *
 * Fixes modal z-index and interaction issues with Bootstrap modals.
 */

/**
 * Initialize modal fixes
 */
export function initModalFix() {
    // Fix modal z-index when opening
    document.addEventListener('show.bs.modal', handleModalShow);

    // Ensure interactive elements work when modal is shown
    document.addEventListener('shown.bs.modal', handleModalShown);

    // Handle modal backdrop clicks properly
    document.addEventListener('click', handleBackdropClick);
}

/**
 * Handle modal show event - set proper z-index
 * @param {Event} event - The Bootstrap modal show event
 */
function handleModalShow(event) {
    const modal = event.target;

    // Ensure modal has proper z-index
    modal.style.zIndex = '10055';
    modal.style.pointerEvents = 'auto';

    // Find and fix modal content
    const modalDialog = modal.querySelector('.modal-dialog');
    const modalContent = modal.querySelector('.modal-content');

    if (modalDialog) {
        modalDialog.style.zIndex = '10056';
        modalDialog.style.pointerEvents = 'auto';
        modalDialog.style.position = 'relative';
    }

    if (modalContent) {
        modalContent.style.zIndex = '10057';
        modalContent.style.pointerEvents = 'auto';
        modalContent.style.position = 'relative';
        modalContent.style.backgroundColor = '#fff';
    }
}

/**
 * Handle modal shown event - ensure all interactive elements work
 * @param {Event} event - The Bootstrap modal shown event
 */
function handleModalShown(event) {
    const modal = event.target;
    const backdrop = document.querySelector('.modal-backdrop');

    if (backdrop) {
        backdrop.style.zIndex = '10050';
        backdrop.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
        backdrop.style.pointerEvents = 'auto';
    }

    // Ensure all modal interactive elements work
    const interactiveElements = modal.querySelectorAll(
        'button, input, select, textarea, a, [tabindex]'
    );
    interactiveElements.forEach(element => {
        element.style.pointerEvents = 'auto';
        element.style.position = 'relative';
        element.style.zIndex = '1';
    });

    // Force focus on the modal
    modal.focus();
}

/**
 * Handle backdrop clicks to close modal properly
 * @param {Event} event - The click event
 */
function handleBackdropClick(event) {
    if (!event.target.classList.contains('modal')) {
        return;
    }

    // Only close modal if clicking the backdrop, not the modal content
    const modalDialog = event.target.querySelector('.modal-dialog');
    if (!modalDialog) return;

    const rect = modalDialog.getBoundingClientRect();
    const x = event.clientX;
    const y = event.clientY;

    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
        // Clicked outside modal content, close it
        const modal = bootstrap.Modal.getInstance(event.target);
        if (modal) {
            modal.hide();
        }
    }
}
