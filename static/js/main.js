// APPLICATION STATE
let state = {
    allNotes: [],
    filteredNotes: [],
    selectedNoteIds: new Set(),
    activeCategories: new Set(), // Empty means all categories
    searchQuery: '',
    startDate: '',
    endDate: '',
    theme: 'dark'
};

// DOM ELEMENTS
const DOM = {
    notesContainer: document.getElementById('notes-container'),
    loadingState: document.getElementById('loading-state'),
    emptyState: document.getElementById('empty-state'),
    searchInput: document.getElementById('search-input'),
    clearSearch: document.getElementById('clear-search'),
    startDateInput: document.getElementById('start-date'),
    endDateInput: document.getElementById('end-date'),
    clearDatesBtn: document.getElementById('clear-dates'),
    categoryPills: document.getElementById('category-pills'),
    selectAllCheckbox: document.getElementById('select-all-checkbox'),
    selectedCount: document.getElementById('selected-count'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    refreshBtn: document.getElementById('refresh-btn'),
    themeToggle: document.getElementById('theme-toggle'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    toastContainer: document.getElementById('toast-container'),
    cacheInfo: document.getElementById('cache-info'),
    // Stats
    statTotal: document.getElementById('stat-total'),
    statFeatures: document.getElementById('stat-features'),
    statDeprecations: document.getElementById('stat-deprecations'),
    statIssues: document.getElementById('stat-issues')
};

// INITIALIZATION
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    fetchNotes();
    setupEventListeners();
});

// THEME MANAGEMENT
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    state.theme = savedTheme;
    document.documentElement.setAttribute('data-theme', savedTheme);
}

function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('theme', state.theme);
    showToast(`Switched to ${state.theme} mode`, 'info');
}

// API FETCHING
async function fetchNotes(forceRefresh = false) {
    showLoading(true);
    
    // Animate refresh icon if clicked
    const icon = DOM.refreshBtn.querySelector('i');
    if (forceRefresh && icon) {
        icon.classList.add('fa-spin-fast');
    }

    try {
        const url = `/api/notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.success) {
            state.allNotes = data.notes;
            DOM.cacheInfo.textContent = `Last synced: ${data.last_updated}`;
            
            // Clear selections when fetching new data
            state.selectedNoteIds.clear();
            
            // Extract unique categories and build filters
            buildCategoryFilters();
            
            // Compute Overall Stats
            updateStats();
            
            // Render UI
            filterAndRender();
            
            if (forceRefresh) {
                showToast('Release notes successfully updated!', 'success');
            }
        } else {
            showToast(`Error: ${data.error}`, 'error');
            showEmptyState(true);
        }
    } catch (error) {
        console.error('Fetch error:', error);
        showToast('Network error while fetching release notes.', 'error');
        showEmptyState(true);
    } finally {
        showLoading(false);
        if (icon) {
            icon.classList.remove('fa-spin-fast');
        }
    }
}

// STATS GENERATION
function updateStats() {
    const total = state.allNotes.length;
    const features = state.allNotes.filter(n => n.type.toLowerCase() === 'feature').length;
    const deprecations = state.allNotes.filter(n => n.type.toLowerCase() === 'deprecation').length;
    const others = total - features - deprecations;
    
    animateValue(DOM.statTotal, 0, total, 800);
    animateValue(DOM.statFeatures, 0, features, 800);
    animateValue(DOM.statDeprecations, 0, deprecations, 800);
    animateValue(DOM.statIssues, 0, others, 800);
}

function animateValue(obj, start, end, duration) {
    if (!obj) return;
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        obj.innerHTML = Math.floor(progress * (end - start) + start);
        if (progress < 1) {
            window.requestAnimationFrame(step);
        }
    };
    window.requestAnimationFrame(step);
}

// CATEGORY FILTERS INJECTION
function buildCategoryFilters() {
    // Get unique categories
    const categories = [...new Set(state.allNotes.map(note => note.type))].sort();
    
    DOM.categoryPills.innerHTML = '';
    
    categories.forEach(category => {
        const pill = document.createElement('button');
        pill.className = 'pill';
        pill.dataset.category = category;
        
        // Add matching color class if applicable
        const typeLower = category.toLowerCase();
        let iconHtml = '<i class="fa-solid fa-tag"></i>';
        if (typeLower === 'feature') {
            iconHtml = '<i class="fa-solid fa-star"></i>';
        } else if (typeLower === 'deprecation') {
            iconHtml = '<i class="fa-solid fa-triangle-exclamation"></i>';
        } else if (typeLower === 'issue' || typeLower === 'bug fix' || typeLower === 'fixed') {
            iconHtml = '<i class="fa-solid fa-bug"></i>';
        }
        
        pill.innerHTML = `${iconHtml} <span>${category}</span>`;
        
        pill.addEventListener('click', () => {
            toggleCategoryFilter(category, pill);
        });
        
        DOM.categoryPills.appendChild(pill);
    });
}

function toggleCategoryFilter(category, pillElement) {
    if (state.activeCategories.has(category)) {
        state.activeCategories.delete(category);
        pillElement.classList.remove('active');
    } else {
        state.activeCategories.add(category);
        pillElement.classList.add('active');
    }
    filterAndRender();
}

// FILTER & RENDER LOGIC
function filterAndRender() {
    // Apply filters
    state.filteredNotes = state.allNotes.filter(note => {
        // Search filter
        const matchesSearch = !state.searchQuery || 
            note.type.toLowerCase().includes(state.searchQuery) ||
            note.date_str.toLowerCase().includes(state.searchQuery) ||
            note.text.toLowerCase().includes(state.searchQuery);
            
        // Category filter
        const matchesCategory = state.activeCategories.size === 0 || 
            state.activeCategories.has(note.type);
            
        // Date filter
        let matchesDate = true;
        if (state.startDate) {
            matchesDate = matchesDate && (note.date_iso >= state.startDate);
        }
        if (state.endDate) {
            matchesDate = matchesDate && (note.date_iso <= state.endDate);
        }
        
        return matchesSearch && matchesCategory && matchesDate;
    });
    
    renderNotesGrid();
    updateBatchActionBar();
}

function renderNotesGrid() {
    DOM.notesContainer.innerHTML = '';
    
    if (state.filteredNotes.length === 0) {
        showEmptyState(true);
        DOM.notesContainer.style.display = 'none';
        return;
    }
    
    showEmptyState(false);
    DOM.notesContainer.style.display = 'flex';
    
    state.filteredNotes.forEach(note => {
        const isSelected = state.selectedNoteIds.has(note.id);
        const card = document.createElement('div');
        card.className = `note-card ${isSelected ? 'selected' : ''}`;
        card.dataset.id = note.id;
        
        // Define category class
        const typeLower = note.type.toLowerCase();
        let badgeClass = 'badge-update';
        if (typeLower === 'feature') badgeClass = 'badge-feature';
        else if (typeLower === 'deprecation') badgeClass = 'badge-deprecation';
        else if (typeLower === 'issue' || typeLower === 'bug fix' || typeLower === 'fixed') badgeClass = 'badge-issue';
        
        card.innerHTML = `
            <div class="note-select-col">
                <label class="checkbox-container">
                    <input type="checkbox" class="note-checkbox" ${isSelected ? 'checked' : ''}>
                    <span class="checkmark"></span>
                </label>
            </div>
            <div class="note-content-col">
                <div class="note-header">
                    <div class="note-meta">
                        <span class="note-badge ${badgeClass}">${note.type}</span>
                        <span class="note-date">
                            <i class="fa-regular fa-calendar"></i>
                            ${note.date_str}
                        </span>
                    </div>
                    <div class="note-actions">
                        <button class="action-icon-btn copy-btn" title="Copy Release Note">
                            <i class="fa-regular fa-copy"></i>
                        </button>
                        <a href="${note.link}" target="_blank" rel="noopener noreferrer" class="action-icon-btn" title="View Official Docs">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i>
                        </a>
                    </div>
                </div>
                <div class="note-body">
                    ${note.html}
                </div>
            </div>
        `;
        
        // Event listener for checkbox column click / card select
        const checkbox = card.querySelector('.note-checkbox');
        checkbox.addEventListener('change', (e) => {
            toggleSelectNote(note.id, checkbox.checked, card);
        });
        
        // Event listener for copy button
        const copyBtn = card.querySelector('.copy-btn');
        copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            copyNoteToClipboard(note, copyBtn);
        });
        
        DOM.notesContainer.appendChild(card);
    });
}

// SELECTION MANAGEMENT
function toggleSelectNote(id, isChecked, cardElement) {
    if (isChecked) {
        state.selectedNoteIds.add(id);
        cardElement.classList.add('selected');
    } else {
        state.selectedNoteIds.delete(id);
        cardElement.classList.remove('selected');
    }
    updateBatchActionBar();
}

function updateBatchActionBar() {
    const selectedCount = state.selectedNoteIds.size;
    DOM.selectedCount.textContent = `${selectedCount} selected`;
    
    // Enable/disable export button
    DOM.exportCsvBtn.disabled = selectedCount === 0;
    
    // Update Master checkbox state
    if (state.filteredNotes.length === 0) {
        DOM.selectAllCheckbox.checked = false;
        DOM.selectAllCheckbox.disabled = true;
    } else {
        DOM.selectAllCheckbox.disabled = false;
        const allFilteredSelected = state.filteredNotes.every(note => state.selectedNoteIds.has(note.id));
        DOM.selectAllCheckbox.checked = allFilteredSelected;
    }
}

// BATCH ACTIONS
function handleSelectAll(isChecked) {
    state.filteredNotes.forEach(note => {
        const card = DOM.notesContainer.querySelector(`.note-card[data-id="${note.id}"]`);
        if (isChecked) {
            state.selectedNoteIds.add(note.id);
            if (card) {
                card.classList.add('selected');
                card.querySelector('.note-checkbox').checked = true;
            }
        } else {
            state.selectedNoteIds.delete(note.id);
            if (card) {
                card.classList.remove('selected');
                card.querySelector('.note-checkbox').checked = false;
            }
        }
    });
    updateBatchActionBar();
}

// COPY TO CLIPBOARD
function copyNoteToClipboard(note, btnElement) {
    const header = `[BigQuery Release Note - ${note.type} - ${note.date_str}]\n`;
    const body = `${note.text}\n\nSource: ${note.link}`;
    const fullText = header + body;
    
    navigator.clipboard.writeText(fullText).then(() => {
        showToast('Release note copied to clipboard!', 'success');
        
        // Swap icon temporarily to show success feedback
        const icon = btnElement.querySelector('i');
        icon.className = 'fa-solid fa-check';
        icon.style.color = 'var(--badge-feature-text)';
        
        setTimeout(() => {
            icon.className = 'fa-regular fa-copy';
            icon.style.color = '';
        }, 2000);
    }).catch(err => {
        console.error('Failed to copy: ', err);
        showToast('Failed to copy note to clipboard.', 'error');
    });
}

// CSV EXPORT LOGIC
function exportSelectedToCsv() {
    const selectedNotes = state.allNotes.filter(note => state.selectedNoteIds.has(note.id));
    if (selectedNotes.length === 0) return;
    
    // Sort selected notes by date descending
    selectedNotes.sort((a, b) => b.date_iso.localeCompare(a.date_iso));
    
    // CSV Header
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Date,Category,Link,Description\n";
    
    // Helper to escape values for CSV
    const escapeCsv = (str) => {
        if (!str) return '""';
        // Replace double quotes with two double quotes, wrap string in double quotes
        return `"${str.replace(/"/g, '""').replace(/\r?\n|\r/g, ' ')}"`;
    };
    
    selectedNotes.forEach(note => {
        const row = [
            escapeCsv(note.date_iso),
            escapeCsv(note.type),
            escapeCsv(note.link),
            escapeCsv(note.text)
        ].join(",");
        csvContent += row + "\n";
    });
    
    // Trigger download
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    
    const timestamp = new Date().toISOString().slice(0,10);
    link.setAttribute("download", `bigquery_release_notes_${timestamp}.csv`);
    document.body.appendChild(link); // Required for FF
    
    link.click();
    document.body.removeChild(link);
    
    showToast(`Exported ${selectedNotes.length} notes to CSV`, 'success');
}

// EVENT LISTENERS
function setupEventListeners() {
    // Search
    DOM.searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.toLowerCase().trim();
        DOM.clearSearch.style.display = state.searchQuery ? 'block' : 'none';
        filterAndRender();
    });
    
    DOM.clearSearch.addEventListener('click', () => {
        DOM.searchInput.value = '';
        state.searchQuery = '';
        DOM.clearSearch.style.display = 'none';
        filterAndRender();
    });
    
    // Dates
    DOM.startDateInput.addEventListener('change', (e) => {
        state.startDate = e.target.value;
        filterAndRender();
    });
    
    DOM.endDateInput.addEventListener('change', (e) => {
        state.endDate = e.target.value;
        filterAndRender();
    });
    
    DOM.clearDatesBtn.addEventListener('click', () => {
        DOM.startDateInput.value = '';
        DOM.endDateInput.value = '';
        state.startDate = '';
        state.endDate = '';
        filterAndRender();
    });
    
    // Refresh & Reset
    DOM.refreshBtn.addEventListener('click', () => {
        fetchNotes(true);
    });
    
    DOM.resetFiltersBtn.addEventListener('click', resetAllFilters);
    
    // Select All
    DOM.selectAllCheckbox.addEventListener('change', (e) => {
        handleSelectAll(e.target.checked);
    });
    
    // Export
    DOM.exportCsvBtn.addEventListener('click', exportSelectedToCsv);
    
    // Theme Toggle
    DOM.themeToggle.addEventListener('click', toggleTheme);
}

function resetAllFilters() {
    DOM.searchInput.value = '';
    state.searchQuery = '';
    DOM.clearSearch.style.display = 'none';
    
    DOM.startDateInput.value = '';
    DOM.endDateInput.value = '';
    state.startDate = '';
    state.endDate = '';
    
    state.activeCategories.clear();
    const pills = DOM.categoryPills.querySelectorAll('.pill');
    pills.forEach(p => p.classList.remove('active'));
    
    state.selectedNoteIds.clear();
    
    filterAndRender();
    showToast('Filters have been reset', 'info');
}

// UI HELPERS (LOADING / TOASTS)
function showLoading(isLoading) {
    DOM.loadingState.style.display = isLoading ? 'flex' : 'none';
}

function showEmptyState(isEmpty) {
    DOM.emptyState.style.display = isEmpty ? 'flex' : 'none';
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconClass = 'fa-solid fa-info-circle';
    if (type === 'success') iconClass = 'fa-solid fa-circle-check';
    else if (type === 'error') iconClass = 'fa-solid fa-triangle-exclamation';
    
    toast.innerHTML = `
        <i class="${iconClass}"></i>
        <span>${message}</span>
    `;
    
    DOM.toastContainer.appendChild(toast);
    
    // Trigger auto-remove
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3000);
}
