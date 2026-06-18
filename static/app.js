document.addEventListener('DOMContentLoaded', () => {
    // State management
    let allNotes = [];
    let activeCategory = 'all';
    let searchQuery = '';
    let selectedNoteId = null;
    let activeTemplate = 'bulletin';
    let includeLink = true;

    // DOM Elements
    const btnRefresh = document.getElementById('btn-refresh');
    const refreshIcon = document.getElementById('refresh-icon');
    const syncBadge = document.getElementById('sync-badge');
    const syncText = document.getElementById('sync-text');
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    const notesContent = document.getElementById('notes-content');
    const skeletonLoader = document.getElementById('skeleton-loader');
    const emptyState = document.getElementById('empty-state');
    const btnResetFilters = document.getElementById('btn-reset-filters');
    const categoryFiltersContainer = document.getElementById('category-filters-container');

    // Composer Elements
    const composerPanel = document.getElementById('composer-panel');
    const composerEmpty = document.getElementById('composer-empty');
    const composerActive = document.getElementById('composer-active');
    const composerBadgeType = document.getElementById('composer-badge-type');
    const btnDeselectNote = document.getElementById('btn-deselect-note');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const btnShareTwitter = document.getElementById('btn-share-twitter');
    const chkIncludeLink = document.getElementById('chk-include-link');
    const charCountText = document.getElementById('char-count-text');
    const charProgressCircle = document.getElementById('char-progress-circle');
    const charLimitWarning = document.getElementById('char-limit-warning');
    const tweetPreviewText = document.getElementById('tweet-preview-text');
    const tweetPreviewLinkCard = document.getElementById('tweet-preview-link-card');
    const templateChips = document.querySelectorAll('.template-chip');

    // Progress Ring Properties
    const ringRadius = 10;
    const ringCircumference = 2 * Math.PI * ringRadius;
    if (charProgressCircle) {
        charProgressCircle.style.strokeDasharray = `${ringCircumference} ${ringCircumference}`;
        charProgressCircle.style.strokeDashoffset = ringCircumference;
    }

    // Initialize the app
    fetchNotes(false);

    // Event Listeners
    btnRefresh.addEventListener('click', () => fetchNotes(true));
    
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        searchClear.style.display = searchQuery ? 'block' : 'none';
        renderFeed();
    });

    searchClear.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        searchClear.style.display = 'none';
        renderFeed();
        searchInput.focus();
    });

    btnResetFilters.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        searchClear.style.display = 'none';
        activeCategory = 'all';
        
        // Reset active filter chip UI
        document.querySelectorAll('.filter-chip').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.category === 'all');
        });
        
        renderFeed();
    });

    // Handle filter chip clicks
    categoryFiltersContainer.addEventListener('click', (e) => {
        const chip = e.target.closest('.filter-chip');
        if (!chip) return;

        document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        
        activeCategory = chip.dataset.category;
        renderFeed();
    });

    // Handle Template Changes
    templateChips.forEach(chip => {
        chip.addEventListener('click', () => {
            templateChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeTemplate = chip.dataset.template;
            
            const selectedNote = allNotes.find(n => n.id === selectedNoteId);
            if (selectedNote) {
                applyTemplateAndFormat(selectedNote);
            }
        });
    });

    chkIncludeLink.addEventListener('change', (e) => {
        includeLink = e.target.checked;
        const selectedNote = allNotes.find(n => n.id === selectedNoteId);
        if (selectedNote) {
            applyTemplateAndFormat(selectedNote);
        }
    });

    tweetTextarea.addEventListener('input', () => {
        updateCharCountAndPreview();
    });

    btnDeselectNote.addEventListener('click', deselectNote);

    btnShareTwitter.addEventListener('click', () => {
        if (!selectedNoteId) return;
        const text = tweetTextarea.value;
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    });

    // Fetch notes from Flask API
    async function fetchNotes(force = false) {
        setLoadingState(true);
        try {
            const response = await fetch(`/api/notes?refresh=${force}`);
            if (!response.ok) throw new Error('Failed to fetch release notes.');
            
            const data = await response.json();
            if (data.success) {
                allNotes = data.notes;
                updateSyncStatus(data.source, data.last_updated);
                updateCategoryCounts();
                renderFeed();
            } else {
                showError('API error: ' + data.error);
            }
        } catch (error) {
            console.error(error);
            showError('Unable to connect to the server feed. Please try again.');
        } finally {
            setLoadingState(false);
        }
    }

    // Toggle loading states
    function setLoadingState(isLoading) {
        if (isLoading) {
            btnRefresh.classList.add('spinning');
            btnRefresh.disabled = true;
            skeletonLoader.style.display = 'block';
            notesContent.style.display = 'none';
            emptyState.style.display = 'none';
            syncBadge.classList.add('syncing');
            syncText.innerText = 'Refreshing release notes...';
            const dot = syncBadge.querySelector('.status-dot');
            if (dot) {
                dot.className = 'status-dot orange';
            }
        } else {
            btnRefresh.classList.remove('spinning');
            btnRefresh.disabled = false;
            skeletonLoader.style.display = 'none';
            notesContent.style.display = 'block';
            syncBadge.classList.remove('syncing');
            const dot = syncBadge.querySelector('.status-dot');
            if (dot) {
                dot.className = 'status-dot green';
            }
        }
    }

    // Format epoch to timestamp
    function updateSyncStatus(source, epoch) {
        const date = new Date(epoch * 1000);
        const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const sourceLabel = source === 'cache' ? 'Cached' : source === 'fallback_cache' ? 'Offline (Cache)' : 'Live Feed';
        syncText.innerText = `${sourceLabel} · Synced at ${timeStr}`;
    }

    // Calculate category counts dynamically
    function updateCategoryCounts() {
        const counts = {
            all: allNotes.length,
            Feature: 0,
            Announcement: 0,
            Issue: 0
        };

        allNotes.forEach(note => {
            if (counts[note.category] !== undefined) {
                counts[note.category]++;
            }
        });

        // Update counts in UI
        document.getElementById('count-all').innerText = counts.all;
        document.getElementById('count-feature').innerText = counts.Feature;
        document.getElementById('count-announcement').innerText = counts.Announcement;
        document.getElementById('count-issue').innerText = counts.Issue;
    }

    // Render cards to the feed grid
    function renderFeed() {
        // Filter notes
        const filteredNotes = allNotes.filter(note => {
            const matchesCategory = activeCategory === 'all' || note.category === activeCategory;
            const matchesSearch = !searchQuery || 
                note.date.toLowerCase().includes(searchQuery) ||
                note.category.toLowerCase().includes(searchQuery) ||
                note.text.toLowerCase().includes(searchQuery);
            return matchesCategory && matchesSearch;
        });

        // Toggle empty state
        if (filteredNotes.length === 0) {
            notesContent.innerHTML = '';
            emptyState.style.display = 'block';
            return;
        }
        
        emptyState.style.display = 'none';

        // Render notes HTML
        notesContent.innerHTML = filteredNotes.map(note => {
            const isSelected = note.id === selectedNoteId;
            return `
                <div class="note-card ${isSelected ? 'selected' : ''}" 
                     data-id="${note.id}" 
                     data-category-type="${note.category}"
                     id="card-${note.id}">
                    <div class="card-meta">
                        <div class="card-date-wrapper">
                            <svg class="calendar-icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <span>${note.date}</span>
                        </div>
                        <span class="badge" data-type="${note.category}">
                            <span class="badge-dot"></span>
                            ${note.category}
                        </span>
                    </div>
                    <div class="card-content">
                        ${note.html}
                    </div>
                    <div class="card-footer">
                        <button class="card-action-tweet" data-id="${note.id}">
                            <svg class="tweet-action-icon" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                            </svg>
                            <span>${isSelected ? 'Selected for Tweet' : 'Select to Tweet'}</span>
                        </button>
                        <a href="${note.link}" class="link-source" target="_blank" rel="noopener noreferrer" title="Open source documentation">
                            <span>Docs Link</span>
                            <svg class="external-icon" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2005/svg">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                        </a>
                    </div>
                </div>
            `;
        }).join('');

        // Add Card Click Listeners
        document.querySelectorAll('.note-card').forEach(card => {
            card.addEventListener('click', (e) => {
                // Ignore click if user is clicking an anchor link in the content
                if (e.target.tagName === 'A' || e.target.closest('a') && !e.target.closest('.card-action-tweet')) return;
                
                const noteId = card.dataset.id;
                selectNote(noteId);
            });
        });
    }

    // Select a note and activate the Tweet Composer
    function selectNote(noteId) {
        selectedNoteId = noteId;
        
        // Highlight active card in grid
        document.querySelectorAll('.note-card').forEach(card => {
            const isSelected = card.dataset.id === noteId;
            card.classList.toggle('selected', isSelected);
            const actionBtn = card.querySelector('.card-action-tweet span');
            if (actionBtn) {
                actionBtn.innerText = isSelected ? 'Selected for Tweet' : 'Select to Tweet';
            }
        });

        const selectedNote = allNotes.find(n => n.id === noteId);
        if (!selectedNote) return;

        // Activate composer view
        composerEmpty.style.display = 'none';
        composerActive.style.display = 'flex';
        
        // Update badge category color in composer header
        composerBadgeType.className = `active-badge ${selectedNote.category}`;
        composerBadgeType.innerText = selectedNote.category;

        // Apply formatting based on selected template configuration
        applyTemplateAndFormat(selectedNote);
        
        // On mobile, scroll composer into view smoothly
        if (window.innerWidth <= 1024) {
            composerPanel.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
    }

    // Reset Composer and Deselect
    function deselectNote() {
        selectedNoteId = null;
        composerActive.style.display = 'none';
        composerEmpty.style.display = 'flex';
        
        // Remove active styling from cards
        document.querySelectorAll('.note-card').forEach(card => {
            card.classList.remove('selected');
            const actionBtn = card.querySelector('.card-action-tweet span');
            if (actionBtn) {
                actionBtn.innerText = 'Select to Tweet';
            }
        });
    }

    // Helper to calculate X/Twitter character length
    // X counts any URL as exactly 23 characters.
    function calculateTwitterLength(text) {
        const urlRegex = /https?:\/\/[^\s]+/g;
        const urls = text.match(urlRegex) || [];
        const textWithoutUrls = text.replace(urlRegex, '');
        return textWithoutUrls.length + (urls.length * 23);
    }

    // Truncate text nicely to fit X limits, leaving room for template and link
    function smartTruncate(text, maxLength) {
        if (text.length <= maxLength) return text;
        const truncated = text.substring(0, maxLength - 3).trim();
        // Cut at last word boundary if possible, to avoid half words
        const lastSpace = truncated.lastIndexOf(' ');
        if (lastSpace > maxLength * 0.75) {
            return truncated.substring(0, lastSpace) + '...';
        }
        return truncated + '...';
    }

    // Format & Populate composer inputs
    function applyTemplateAndFormat(note) {
        let prefix = '';
        switch (activeTemplate) {
            case 'bulletin':
                prefix = `🚀 BigQuery ${note.category} Update:\n\n`;
                break;
            case 'breaking':
                prefix = `📢 New in BigQuery (${note.category}):\n\n`;
                break;
            case 'alert':
                prefix = `⚠️ BigQuery Notice - ${note.category}:\n\n`;
                break;
            case 'none':
            default:
                prefix = '';
                break;
        }

        const linkPart = includeLink ? `\n\nLink: ${note.link}` : '';
        
        // Twitter character limit
        const maxTotalLen = 280;
        
        // Room left for content body
        const overheadLength = calculateTwitterLength(prefix + linkPart);
        const maxContentLength = maxTotalLen - overheadLength;

        // Truncate the main text content to fit
        const bodyText = smartTruncate(note.text, maxContentLength);
        
        // Set values
        tweetTextarea.value = `${prefix}${bodyText}${linkPart}`;
        updateCharCountAndPreview();
    }

    // Live update preview, characters, and progress ring
    function updateCharCountAndPreview() {
        const text = tweetTextarea.value;
        const length = calculateTwitterLength(text);
        
        // Update character text
        charCountText.innerText = `${length} / 280`;

        // Update progress ring offset
        if (charProgressCircle) {
            const percentage = Math.min(length / 280, 1);
            const offset = ringCircumference - (percentage * ringCircumference);
            charProgressCircle.style.strokeDashoffset = offset;

            // Progress colors
            if (length > 280) {
                charProgressCircle.style.stroke = '#ef4444'; // Red
                charCountText.style.color = '#ef4444';
                charLimitWarning.style.display = 'block';
                btnShareTwitter.disabled = true;
                btnShareTwitter.style.opacity = '0.5';
                btnShareTwitter.style.cursor = 'not-allowed';
            } else if (length >= 260) {
                charProgressCircle.style.stroke = '#f59e0b'; // Amber yellow
                charCountText.style.color = '#f59e0b';
                charLimitWarning.style.display = 'none';
                btnShareTwitter.disabled = false;
                btnShareTwitter.style.opacity = '1';
                btnShareTwitter.style.cursor = 'pointer';
            } else {
                charProgressCircle.style.stroke = '#1d9bf0'; // X Blue
                charCountText.style.color = 'var(--text-secondary)';
                charLimitWarning.style.display = 'none';
                btnShareTwitter.disabled = false;
                btnShareTwitter.style.opacity = '1';
                btnShareTwitter.style.cursor = 'pointer';
            }
        }

        // Live preview formatting (Highlighting URLs dynamically)
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        const previewHtml = text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(urlRegex, '<a href="$1" target="_blank" rel="noopener">$1</a>');
        
        tweetPreviewText.innerHTML = previewHtml;

        // Toggle mock card link preview inside live tweet container
        if (includeLink && text.includes('https://cloud.google.com/bigquery/docs/release-notes')) {
            tweetPreviewLinkCard.style.display = 'flex';
        } else {
            tweetPreviewLinkCard.style.display = 'none';
        }
    }

    // Display localized errors if anything goes wrong
    function showError(message) {
        notesContent.innerHTML = `
            <div class="empty-state">
                <svg class="empty-icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" style="color: #ef4444;">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h3 style="color: #ef4444;">Connection Error</h3>
                <p>${message}</p>
                <button class="btn btn-secondary" id="btn-error-retry">Retry Fetching Feed</button>
            </div>
        `;
        
        const retryBtn = document.getElementById('btn-error-retry');
        if (retryBtn) {
            retryBtn.addEventListener('click', () => fetchNotes(true));
        }
    }
});
