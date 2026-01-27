/**
 * Quick User Search Module
 *
 * Provides live search functionality for finding users in the admin dashboard.
 */

/**
 * Initialize the quick user search functionality
 */
export function initUserSearch() {
    const quickUserSearch = document.getElementById('quickUserSearch');
    const quickUserResults = document.getElementById('quickUserResults');
    const quickUserModal = document.getElementById('quickUserModal');

    if (!quickUserSearch || !quickUserResults || !quickUserModal) {
        return; // Elements not present on this page
    }

    let searchTimeout;

    // Handle search input
    quickUserSearch.addEventListener('input', function () {
        const query = this.value.trim();

        clearTimeout(searchTimeout);

        if (query.length < 2) {
            quickUserResults.innerHTML = '';
            return;
        }

        searchTimeout = setTimeout(() => {
            performSearch(query, quickUserResults);
        }, 300);
    });

    // Auto-focus search input when modal opens
    quickUserModal.addEventListener('shown.bs.modal', function () {
        requestAnimationFrame(() => {
            quickUserSearch.focus();
            quickUserSearch.setSelectionRange(0, 0);

            // Verification and fallback
            requestAnimationFrame(() => {
                if (document.activeElement !== quickUserSearch) {
                    quickUserSearch.focus();
                    quickUserSearch.click();
                }
            });
        });
    });

    // Enter key triggers search
    quickUserSearch.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            this.dispatchEvent(new Event('input'));
        }
    });

    // Clear results when modal is hidden
    quickUserModal.addEventListener('hidden.bs.modal', function () {
        quickUserSearch.value = '';
        quickUserResults.innerHTML = '';
    });
}

/**
 * Perform the user search
 * @param {string} query - The search query
 * @param {HTMLElement} resultsContainer - The container to display results
 */
function performSearch(query, resultsContainer) {
    fetch(`/dashboard/users/search/?q=${encodeURIComponent(query)}`)
        .then(response => response.json())
        .then(data => {
            resultsContainer.innerHTML = '';

            if (data.users && data.users.length > 0) {
                data.users.forEach(user => {
                    const resultItem = document.createElement('a');
                    resultItem.href = `/dashboard/users/${user.id}/`;
                    resultItem.className = 'list-group-item list-group-item-action';
                    resultItem.innerHTML = `
                        <div class="d-flex justify-content-between align-items-center">
                            <div>
                                <h6 class="mb-1">${user.full_name || user.username}</h6>
                                <small class="text-muted">${user.email} &bull; Joined ${user.date_joined}</small>
                            </div>
                            <span class="badge ${user.is_active ? 'bg-success' : 'bg-secondary'}">
                                ${user.is_active ? 'Active' : 'Inactive'}
                            </span>
                        </div>
                    `;
                    resultsContainer.appendChild(resultItem);
                });
            } else {
                resultsContainer.innerHTML = '<div class="text-center text-muted p-3">No users found</div>';
            }
        })
        .catch(error => {
            console.error('User search error:', error);
            resultsContainer.innerHTML = '<div class="text-center text-danger p-3">Search failed</div>';
        });
}
