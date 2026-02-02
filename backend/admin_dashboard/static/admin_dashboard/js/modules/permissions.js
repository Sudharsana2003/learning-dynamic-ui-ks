/**
 * Permissions Module
 *
 * Handles disabled menu items and permission tooltips in the admin dashboard.
 */

/**
 * Initialize permission-related UI functionality
 */
export function initPermissions() {
    initDisabledMenuItems();
    initPermissionTooltips();
}

/**
 * Initialize click handlers for disabled menu items
 */
function initDisabledMenuItems() {
    const disabledMenuItems = document.querySelectorAll('.disabled-menu-item');

    disabledMenuItems.forEach(item => {
        item.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();

            // Get the permission requirement text
            const tooltipContent = this.nextElementSibling;
            if (!tooltipContent) return;

            const requiredRole = tooltipContent.querySelector('.required-role span');
            const roleText = requiredRole ? requiredRole.textContent : 'appropriate permissions';

            // Create a styled alert
            const alertDiv = document.createElement('div');
            alertDiv.className = 'alert alert-warning alert-dismissible fade show position-fixed';
            alertDiv.style.cssText = 'top: 80px; right: 20px; z-index: 9999; min-width: 300px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);';
            alertDiv.innerHTML = `
                <div class="d-flex align-items-start">
                    <i class="fas fa-lock me-3 mt-1" style="font-size: 1.5rem; color: #856404;"></i>
                    <div>
                        <h6 class="alert-heading mb-1">Access Restricted</h6>
                        <p class="mb-0" style="font-size: 0.875rem;">${roleText}</p>
                    </div>
                </div>
                <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
            `;

            document.body.appendChild(alertDiv);

            // Auto-dismiss after 4 seconds
            setTimeout(() => {
                if (alertDiv && alertDiv.parentElement) {
                    const bsAlert = new bootstrap.Alert(alertDiv);
                    bsAlert.close();
                }
            }, 4000);
        });
    });
}

/**
 * Initialize permission tooltip positioning and click handling
 */
function initPermissionTooltips() {
    // Global handler for disabled permission buttons (click-to-show tooltip)
    document.addEventListener('click', function (e) {
        const disabledBtn = e.target.closest('.disabled-permission-btn');
        const permissionTooltip = e.target.closest('.permission-tooltip');

        if (disabledBtn || permissionTooltip) {
            const tooltipContainer = disabledBtn || permissionTooltip;
            const wasActive = tooltipContainer.classList.contains('show-tooltip');

            // Close all other tooltips
            document.querySelectorAll('.permission-tooltip.show-tooltip, .disabled-permission-btn.show-tooltip').forEach(t => {
                t.classList.remove('show-tooltip');
            });

            // Toggle this tooltip
            if (!wasActive) {
                tooltipContainer.classList.add('show-tooltip');
            }

            e.stopPropagation();
            e.preventDefault();
        } else {
            // Close all tooltips when clicking outside
            document.querySelectorAll('.permission-tooltip.show-tooltip, .disabled-permission-btn.show-tooltip').forEach(t => {
                t.classList.remove('show-tooltip');
            });
        }
    });

    // Position tooltips dynamically to avoid clipping
    const tooltips = document.querySelectorAll('.permission-tooltip');

    tooltips.forEach(tooltip => {
        const trigger = tooltip.querySelector('.disabled-permission-btn, .disabled-permission-link') || tooltip;
        const content = tooltip.querySelector('.tooltip-content');

        if (!content) return;

        const positionTooltip = () => {
            // Make sure content is rendered to get dimensions
            content.style.visibility = 'hidden';
            content.style.display = 'block';
            content.style.opacity = '0';

            const rect = trigger.getBoundingClientRect();
            const tooltipHeight = content.offsetHeight;
            const tooltipWidth = content.offsetWidth;
            const scrollY = window.scrollY || window.pageYOffset;
            const scrollX = window.scrollX || window.pageXOffset;

            const spaceAbove = rect.top;
            const spaceBelow = window.innerHeight - rect.bottom;
            const padding = 12;

            let top;
            let positionClass = 'position-top';

            // Decide whether to show above or below
            if (spaceAbove >= tooltipHeight + padding || spaceAbove > spaceBelow) {
                // Position above
                top = rect.top + scrollY - tooltipHeight - padding;
                positionClass = 'position-top';

                // If still going off-screen at top, force it down
                if (rect.top - tooltipHeight - padding < 0) {
                    top = scrollY + padding;
                }
            } else {
                // Position below
                top = rect.bottom + scrollY + padding;
                positionClass = 'position-bottom';

                // If going off-screen at bottom, move it up
                if (rect.bottom + tooltipHeight + padding > window.innerHeight) {
                    top = scrollY + window.innerHeight - tooltipHeight - padding;
                }
            }

            // Center horizontally
            let left = rect.left + scrollX + (rect.width / 2) - (tooltipWidth / 2);

            // Check if tooltip goes off left side
            if (left < scrollX + 10) {
                left = scrollX + 10;
            }

            // Check if tooltip goes off right side
            const rightEdge = left + tooltipWidth;
            const viewportRight = scrollX + window.innerWidth;
            if (rightEdge > viewportRight - 10) {
                left = viewportRight - tooltipWidth - 10;
            }

            content.style.top = top + 'px';
            content.style.left = left + 'px';

            // Update arrow direction
            content.classList.remove('position-top', 'position-bottom');
            content.classList.add(positionClass);

            // Reset display
            content.style.display = '';
        };

        trigger.addEventListener('mouseenter', positionTooltip);
        trigger.addEventListener('click', function (e) {
            e.stopPropagation();
            positionTooltip();
        });

        // Reposition on scroll
        let scrollTimeout;
        window.addEventListener('scroll', function () {
            if (content.style.visibility === 'visible' || content.style.opacity === '1') {
                clearTimeout(scrollTimeout);
                scrollTimeout = setTimeout(positionTooltip, 10);
            }
        }, true);
    });
}
