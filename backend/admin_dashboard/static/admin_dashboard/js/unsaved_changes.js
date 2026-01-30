/**
 * Unsaved Changes Guard for CMS Admin Dashboard
 *
 * Prevents navigation away from pages with unsaved form changes.
 * Provides Save/Discard/Cancel options when user attempts to leave.
 *
 * Usage:
 * - Add data-unsaved-guard to forms or containers to track
 * - Add data-unsaved-save to custom save buttons (optional)
 * - Forms with data-unsaved-guard will auto-track all inputs
 */

(function() {
    'use strict';

    // State management
    let isDirty = false;
    let originalFormData = new Map();
    let guardedForm = null;
    let pendingNavigation = null;
    let isSubmitting = false;
    let allowPopstate = 0; // Number of upcoming popstate events to allow without blocking

    // Modal reference
    let modal = null;
    let modalInstance = null;

    /**
     * Initialize the unsaved changes guard
     */
    function init() {
        // Find the modal element
        modal = document.getElementById('unsavedChangesModal');
        if (!modal) {
            console.warn('Unsaved changes modal not found in DOM');
            return;
        }

        // Initialize Bootstrap modal instance
        modalInstance = new bootstrap.Modal(modal, {
            backdrop: 'static',
            keyboard: false
        });

        // Find guarded elements
        const guardedElements = document.querySelectorAll('[data-unsaved-guard]');

        if (guardedElements.length === 0) {
            // No guarded elements on this page
            return;
        }

        // Wait for page to fully initialize before capturing state
        // This prevents capturing mid-initialization values
        setTimeout(() => {
            // Initialize each guarded element
            guardedElements.forEach(element => {
                if (element.tagName === 'FORM') {
                    initializeForm(element);
                } else {
                    initializeContainer(element);
                }
            });

            // Setup modal button handlers
            setupModalHandlers();

            // Intercept navigation
            interceptNavigation();

            // Browser beforeunload event
            window.addEventListener('beforeunload', handleBeforeUnload);

            // Initialize button states (disabled when form is clean)
            updateButtonStates();

            console.log('Unsaved changes guard initialized');
        }, 100); // Small delay to allow page initialization to complete
    }

    /**
     * Initialize a form element
     */
    function initializeForm(form) {
        guardedForm = form;

        // Store original form data
        captureFormState(form);

        // Track form changes
        form.addEventListener('input', handleFormChange);
        form.addEventListener('change', handleFormChange);

        // Track form submission
        form.addEventListener('submit', handleFormSubmit);

        console.log('Form initialized for unsaved changes tracking:', form.id || form.name);
    }

    /**
     * Initialize a non-form container
     */
    function initializeContainer(container) {
        // For non-form containers, track all inputs within
        const inputs = container.querySelectorAll('input, textarea, select');

        inputs.forEach(input => {
            captureInputState(input);
            input.addEventListener('input', handleFormChange);
            input.addEventListener('change', handleFormChange);
        });

        // Look for custom save button
        const saveButton = container.querySelector('[data-unsaved-save]');
        if (saveButton) {
            saveButton.addEventListener('click', handleCustomSave);
        }

        console.log('Container initialized for unsaved changes tracking:', container.id);
    }

    /**
     * Capture current state of all form fields
     */
    function captureFormState(form) {
        originalFormData.clear();

        const formData = new FormData(form);
        for (let [key, value] of formData.entries()) {
            // Store as string for consistent comparison
            originalFormData.set(key, String(value));
        }

        // Also capture unchecked checkboxes and unselected radios
        const inputs = form.querySelectorAll('input, textarea, select');
        inputs.forEach(input => {
            if (input.type === 'checkbox') {
                const key = (input.name || input.id) + '_checked_' + (input.value || 'default');
                originalFormData.set(key, input.checked);
            } else if (input.type === 'radio') {
                const key = (input.name || input.id) + '_checked_' + (input.value || 'default');
                originalFormData.set(key, input.checked);
            }
        });
    }

    /**
     * Capture state of a single input
     */
    function captureInputState(input) {
        const key = input.name || input.id;
        if (!key) return;

        if (input.type === 'checkbox') {
            const checkKey = key + '_checked_' + (input.value || 'default');
            originalFormData.set(checkKey, input.checked);
        } else if (input.type === 'radio') {
            const checkKey = key + '_checked_' + (input.value || 'default');
            originalFormData.set(checkKey, input.checked);
        } else {
            // Store as string for consistent comparison
            originalFormData.set(key, String(input.value));
        }
    }

    /**
     * Check if form has unsaved changes
     */
    function hasUnsavedChanges() {
        if (!guardedForm) {
            // For non-form containers, manually check all tracked inputs
            const container = document.querySelector('[data-unsaved-guard]');
            if (!container) return false;

            const inputs = container.querySelectorAll('input, textarea, select');
            for (let input of inputs) {
                const key = input.name || input.id;
                if (!key) continue;

                if (input.type === 'checkbox') {
                    const checkKey = key + '_checked_' + (input.value || 'default');
                    if (originalFormData.has(checkKey)) {
                        if (input.checked !== originalFormData.get(checkKey)) {
                            return true;
                        }
                    }
                } else if (input.type === 'radio') {
                    const checkKey = key + '_checked_' + (input.value || 'default');
                    if (originalFormData.has(checkKey)) {
                        if (input.checked !== originalFormData.get(checkKey)) {
                            return true;
                        }
                    }
                } else {
                    if (originalFormData.has(key)) {
                        const originalValue = originalFormData.get(key);
                        const currentValue = String(input.value);
                        if (currentValue !== originalValue) {
                            return true;
                        }
                    }
                }
            }
            return false;
        }

        const currentFormData = new FormData(guardedForm);

        // Check all original form data values
        for (let [key, originalValue] of originalFormData.entries()) {
            // Handle checkbox/radio keys with _checked_ pattern
            if (key.includes('_checked_')) {
                const parts = key.split('_checked_');
                const fieldName = parts[0];
                const fieldValue = parts[1] === 'default' ? '' : parts[1];
                const input = guardedForm.querySelector(`[name="${fieldName}"][value="${fieldValue}"]`) ||
                             guardedForm.querySelector(`[id="${fieldName}"][value="${fieldValue}"]`) ||
                             guardedForm.querySelector(`[name="${fieldName}"]`) ||
                             guardedForm.querySelector(`[id="${fieldName}"]`);

                if (input && (input.type === 'checkbox' || input.type === 'radio')) {
                    if (input.checked !== originalValue) {
                        return true;
                    }
                    continue;
                }
            }

            // Regular field comparison
            const currentValue = currentFormData.get(key);
            if (currentValue !== null && currentValue !== undefined) {
                // Convert to string for comparison
                if (String(currentValue) !== String(originalValue)) {
                    return true;
                }
            }
        }

        // Check for new fields that weren't in original (but ignore empty values)
        for (let [key, value] of currentFormData.entries()) {
            if (!originalFormData.has(key) && String(value).trim() !== '') {
                return true;
            }
        }

        return false;
    }

    /**
     * Handle form input/change events
     */
    function handleFormChange(event) {
        // Always recalculate from actual state, never just set to true
        // This ensures reverting to original values clears the dirty flag
        isDirty = hasUnsavedChanges();

        // Update button states based on dirty flag
        updateButtonStates();

        if (isDirty) {
            console.log('Form has unsaved changes');
        } else {
            console.log('Form matches original state');
        }
    }

    /**
     * Update save button enabled/disabled states based on dirty flag
     */
    function updateButtonStates() {
        const container = guardedForm || document.querySelector('[data-unsaved-guard]');
        if (!container) return;

        // Find save buttons by name attribute
        const saveButton = container.querySelector('button[name="save_continue"]');
        const saveExitButton = container.querySelector('button[name="save_exit"]');

        if (saveButton) {
            // Don't override permission-based disabling
            if (!saveButton.hasAttribute('data-permission-disabled')) {
                saveButton.disabled = !isDirty;
            }
        }

        if (saveExitButton) {
            // Don't override permission-based disabling
            if (!saveExitButton.hasAttribute('data-permission-disabled')) {
                saveExitButton.disabled = !isDirty;
            }
        }
    }

    /**
     * Handle form submission
     */
    function handleFormSubmit(event) {
        console.log('Form submitted, allowing navigation');
        isSubmitting = true;
        isDirty = false;
    }

    /**
     * Handle custom save button click (for non-form pages)
     */
    function handleCustomSave(event) {
        console.log('Custom save triggered');

        // Find the save button's form or container
        const container = event.target.closest('[data-unsaved-guard]');
        if (!container) return;

        // If it's a form, submit it
        const form = container.tagName === 'FORM' ? container : container.querySelector('form');
        if (form) {
            isSubmitting = true;
            isDirty = false;
            form.submit();
            return;
        }

        // For non-form saves, mark as not dirty after save completes
        // The page/AJAX should handle the actual save logic
        setTimeout(() => {
            isDirty = false;
            originalFormData.clear();
            console.log('Custom save completed, reset dirty state');
        }, 100);
    }

    /**
     * Intercept all navigation attempts
     */
    function interceptNavigation() {
        // Intercept all link clicks
        document.addEventListener('click', function(event) {
            if (isSubmitting) return;

            const link = event.target.closest('a');
            if (!link || !link.href) return;

            // Skip if it's a same-page hash link
            if (link.getAttribute('href')?.startsWith('#')) return;

            // Skip if it opens in new tab
            if (link.target === '_blank') return;

            // Check if navigation should be blocked
            if (shouldBlockNavigation()) {
                event.preventDefault();
                event.stopPropagation();

                pendingNavigation = {
                    type: 'link',
                    url: link.href,
                    target: link.target
                };

                showUnsavedModal();
            }
        }, true); // Use capture phase to intercept early

        // Intercept browser back/forward
        window.addEventListener('popstate', function(event) {
            if (allowPopstate > 0) {
                allowPopstate--;
                return;
            }
            if (isSubmitting) return;

            if (shouldBlockNavigation()) {
                // cancel back by restoring state
                history.pushState({ page: 'cms_admin_block' }, '', window.location.href);

                pendingNavigation = { type: 'history', direction: 'back' };
                showUnsavedModal();
            }
        });

        // Add a history entry to enable back button detection
        if (history.state === null) {
            history.pushState({ page: 'cms_admin_root' }, '', window.location.href);
        }
    }

    /**
     * Handle browser beforeunload (refresh/close)
     */
    function handleBeforeUnload(event) {
        if (isSubmitting) return;

        if (shouldBlockNavigation()) {
            // Modern browsers ignore custom messages, but we still need to return a value
            event.preventDefault();
            event.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
            return event.returnValue;
        }
    }

    /**
     * Check if navigation should be blocked
     */
    function shouldBlockNavigation() {
        if (isSubmitting) return false;

        // Always check actual form state, not just the flag
        // This prevents false positives from page initialization
        if (guardedForm) {
            return hasUnsavedChanges();
        }

        // For non-form pages, check actual state
        const container = document.querySelector('[data-unsaved-guard]');
        if (container) {
            return hasUnsavedChanges();
        }

        return false;
    }

    /**
     * Show the unsaved changes modal
     */
    function showUnsavedModal() {
        if (!modalInstance) {
            console.error('Modal instance not available');
            return;
        }

        console.log('Showing unsaved changes modal');
        modalInstance.show();
    }

    /**
     * Hide the unsaved changes modal
     */
    function hideUnsavedModal() {
        if (!modalInstance) return;

        modalInstance.hide();
        // Note: pendingNavigation is NOT cleared here
        // It will be cleared in proceedWithNavigation() after navigation completes
    }

    /**
     * Setup modal button handlers
     */
    function setupModalHandlers() {
        // Save button
        const saveBtn = modal.querySelector('[data-action="save"]');
        if (saveBtn) {
            saveBtn.addEventListener('click', handleModalSave);
        }

        // Discard button
        const discardBtn = modal.querySelector('[data-action="discard"]');
        if (discardBtn) {
            discardBtn.addEventListener('click', handleModalDiscard);
        }

        // Cancel button
        const cancelBtn = modal.querySelector('[data-action="cancel"]');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', handleModalCancel);
        }
    }

    /**
     * Handle Save action from modal
     */
    function handleModalSave() {
        console.log('User chose to save changes');

        // If there's a form, submit it
        if (guardedForm) {
            isSubmitting = true;
            isDirty = false;

            // If navigation was pending, allow it after form submits
            if (pendingNavigation && pendingNavigation.type === 'history') {
                allowPopstate = 2; // Allow navigation after save
            }

            hideUnsavedModal();
            guardedForm.submit();
            return;
        }

        // For non-form pages, trigger custom save
        const container = document.querySelector('[data-unsaved-guard]');
        const saveButton = container?.querySelector('[data-unsaved-save]');

        if (saveButton) {
            hideUnsavedModal();
            saveButton.click();

            // After save completes, proceed with navigation
            setTimeout(() => {
                if (pendingNavigation && pendingNavigation.type === 'history') {
                    allowPopstate = 2;
                }
                proceedWithNavigation();
            }, 500);
        } else {
            console.error('No save mechanism found');
            hideUnsavedModal();
        }
    }

    /**
     * Handle Discard action from modal
     */
    /**
     * Handle Discard action from modal
     */
    function handleModalDiscard() {
        console.log('=== DISCARD CLICKED ===');
        console.log('pendingNavigation:', pendingNavigation);

        // Store navigation info before clearing
        const nav = pendingNavigation;

        if (!nav) {
            console.error('❌ No pending navigation found - this is the bug!');
            hideUnsavedModal();
            return;
        }

        console.log('✓ Navigation found:', nav);

        // 1) revert inputs
        revertFormChanges();

        // 2) reset dirty/submitting
        isDirty = false;
        isSubmitting = false;

        // 3) Set allowPopstate BEFORE navigating
        if (nav.type === 'history' && nav.direction === 'back') {
            allowPopstate = 2;
            console.log('✓ Set allowPopstate=2');
        } else if (nav.type === 'history' && nav.direction === 'forward') {
            allowPopstate = 1;
        }

        // 4) Clear pending navigation
        const navToExecute = { ...nav }; // Make a copy before clearing
        pendingNavigation = null;

        // 5) close modal first
        hideUnsavedModal();

        // 6) Execute navigation after brief delay
        setTimeout(() => {
            console.log('✓ Executing navigation:', navToExecute);

            if (navToExecute.type === 'link') {
                console.log('→ Navigating to URL:', navToExecute.url);
                window.location.href = navToExecute.url;
                return;
            }

            if (navToExecute.type === 'history' && navToExecute.direction === 'back') {
                console.log('→ Going back with history.go(-2)');
                history.go(-2);
                return;
            }

            if (navToExecute.type === 'history' && navToExecute.direction === 'forward') {
                console.log('→ Going forward');
                history.forward();
            }
        }, 150);
    }

    /**
     * Revert all form fields to their original values
     */
    function revertFormChanges() {
        if (guardedForm) {
            // Revert form fields
            const inputs = guardedForm.querySelectorAll('input, textarea, select');
            inputs.forEach(input => {
                const key = input.name || input.id;
                if (!key) return;

                // Skip file inputs - they cannot be programmatically set for security reasons
                if (input.type === 'file') {
                    input.value = ''; // Can only clear file inputs
                    return;
                }

                if (input.type === 'checkbox' || input.type === 'radio') {
                    const checkKey = key + '_checked_' + (input.value || 'default');
                    if (originalFormData.has(checkKey)) {
                        input.checked = originalFormData.get(checkKey);
                    }
                } else {
                    if (originalFormData.has(key)) {
                        input.value = originalFormData.get(key);
                    }
                }
            });
        } else {
            // For non-form containers, revert all tracked inputs
            const container = document.querySelector('[data-unsaved-guard]');
            if (container) {
                const inputs = container.querySelectorAll('input, textarea, select');
                inputs.forEach(input => {
                    const key = input.name || input.id;
                    if (!key) return;

                    // Skip file inputs - they cannot be programmatically set for security reasons
                    if (input.type === 'file') {
                        input.value = ''; // Can only clear file inputs
                        return;
                    }

                    if (input.type === 'checkbox' || input.type === 'radio') {
                        const checkKey = key + '_checked_' + (input.value || 'default');
                        if (originalFormData.has(checkKey)) {
                            input.checked = originalFormData.get(checkKey);
                        }
                    } else {
                        if (originalFormData.has(key)) {
                            input.value = originalFormData.get(key);
                        }
                    }
                });
            }
        }

        console.log('Form changes reverted to original state');
    }

    /**
     * Handle Cancel action from modal
     */
    function handleModalCancel() {
        console.log('User chose to stay on page');

        // Clear pending navigation and close modal
        pendingNavigation = null;
        hideUnsavedModal();
    }

    /**
     * Proceed with the pending navigation
     */
    function proceedWithNavigation() {
        if (!pendingNavigation) {
            console.warn('No pending navigation to proceed with');
            return;
        }

        const nav = pendingNavigation;

        // Clear pending navigation AFTER we've saved it locally
        pendingNavigation = null;

        // Small delay to ensure modal is fully hidden and state is settled
        setTimeout(() => {
            if (nav.type === 'link') {
                if (nav.target === '_blank') {
                    window.open(nav.url, '_blank');
                } else {
                    window.location.href = nav.url;
                }
            } else if (nav.type === 'history') {
                if (nav.direction === 'back') {
                    // allowPopstate should already be set by caller
                    // If not set, set it now (defensive)
                    if (allowPopstate === 0) {
                        allowPopstate = 2;
                    }
                    console.log('Executing history.go(-2) with allowPopstate=' + allowPopstate);
                    history.go(-2);
                } else if (nav.direction === 'forward') {
                    if (allowPopstate === 0) {
                        allowPopstate = 1;
                    }
                    history.forward();
                }
            }
        }, 100);
    }

    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Expose public API for testing/debugging
    window.UnsavedChangesGuard = {
        isDirty: () => isDirty,
        hasUnsavedChanges: hasUnsavedChanges,
        reset: () => {
            isDirty = false;
            isSubmitting = false;
            originalFormData.clear();
            console.log('Unsaved changes state reset');
        }
    };

})();
