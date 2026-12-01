const PAGE_SIZE = 20;

let currentFilter = "All";
let currentSort = "newest";
let searchQuery = "";
let visibleCount = PAGE_SIZE;

// Detect Full Tab Mode
if (new URLSearchParams(window.location.search).get("mode") === "full") {
  document.body.classList.add("full-mode");
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 2200);
}

function detectCategory(url) {
  const lowerUrl = url.toLowerCase();
  if (/youtube\.com|youtu\.be|tiktok\.com|vimeo\.com|twitch\.tv|netflix\.com|bilibili\.com/.test(lowerUrl)) {
    return "Video";
  }
  if (/github\.com|gitlab\.com|stackoverflow\.com|dev\.to|medium\.com|npmjs\.com|localhost/.test(lowerUrl)) {
    return "Dev";
  }
  if (/docs\.google\.com|drive\.google\.com|notion\.so|canva\.com|figma\.com|\.pdf$/.test(lowerUrl)) {
    return "Docs";
  }
  return "Article";
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function saveLink(url, title) {
  chrome.storage.local.get({ links: [] }, (data) => {
    const links = data.links;
    const exists = links.some((l) => l.url === url && !l.archived);

    if (exists) {
      showToast("Link already in active queue.");
      return;
    }

    links.unshift({
      id: Date.now().toString(),
      title: (title || url).trim(),
      url: url,
      category: detectCategory(url),
      createdAt: Date.now(),
      archived: false
    });

    chrome.storage.local.set({ links }, () => {
      showToast("Link saved!");
      renderLinks();
    });
  });
}

function renderLinks() {
  chrome.storage.local.get({ links: [] }, (data) => {
    const listEl = document.getElementById("linkList");
    const emptyEl = document.getElementById("emptyState");
    const loadMoreBtn = document.getElementById("loadMoreBtn");
    const clearArchiveBtn = document.getElementById("clearArchiveBtn");

    listEl.innerHTML = "";

    // Filter
    let filtered = data.links.filter((item) => {
      const matchesArchive = currentFilter === "Archived" ? item.archived : !item.archived;
      const matchesCat =
        currentFilter === "All" ||
        currentFilter === "Archived" ||
        item.category === currentFilter;
      const matchesSearch =
        item.title.toLowerCase().includes(searchQuery) ||
        item.url.toLowerCase().includes(searchQuery);

      return matchesArchive && matchesCat && matchesSearch;
    });

    // Show/Hide Clear Archive button
    const hasArchived = data.links.some((l) => l.archived);
    if (currentFilter === "Archived" && hasArchived) {
      clearArchiveBtn.classList.remove("hidden");
    } else {
      clearArchiveBtn.classList.add("hidden");
    }

    // Sort
    filtered.sort((a, b) => {
      if (currentSort === "newest") return (b.createdAt || 0) - (a.createdAt || 0);
      if (currentSort === "oldest") return (a.createdAt || 0) - (b.createdAt || 0);
      if (currentSort === "az") return a.title.localeCompare(b.title);
      if (currentSort === "za") return b.title.localeCompare(a.title);
      return 0;
    });

    if (filtered.length === 0) {
      emptyEl.classList.remove("hidden");
      loadMoreBtn.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");

    // Pagination slice
    const pageItems = filtered.slice(0, visibleCount);
    const remaining = filtered.length - pageItems.length;

    if (remaining > 0) {
      loadMoreBtn.textContent = `Load More (${remaining} remaining)`;
      loadMoreBtn.classList.remove("hidden");
    } else {
      loadMoreBtn.classList.add("hidden");
    }

    pageItems.forEach((item) => {
      const li = document.createElement("li");
      li.className = "link-item";

      const restoreBtnHtml = item.archived
        ? `<button class="action-btn restore-btn" title="Restore to active queue">&#x21BA;</button>`
        : "";

      li.innerHTML = `
        <div class="link-info" title="${escapeHtml(item.url)}">
          <div class="link-title">${escapeHtml(item.title)}</div>
          <div class="link-meta">
            <span class="badge badge-${item.category}">${item.category}</span>
            <span class="domain-text">${escapeHtml(getDomain(item.url))}</span>
          </div>
        </div>
        <div class="item-actions">
          ${restoreBtnHtml}
          <button class="action-btn delete-btn" title="Delete permanently">&times;</button>
        </div>
      `;

      // Open link & auto-archive
      li.querySelector(".link-info").addEventListener("click", () => {
        const autoArchive = document.getElementById("autoArchiveToggle").checked;
        if (autoArchive && !item.archived) {
          const updated = data.links.map((l) =>
            l.id === item.id ? { ...l, archived: true } : l
          );
          chrome.storage.local.set({ links: updated }, () => {
            chrome.tabs.create({ url: item.url });
            renderLinks();
          });
        } else {
          chrome.tabs.create({ url: item.url });
        }
      });

      // Restore from archive
      const restoreBtn = li.querySelector(".restore-btn");
      if (restoreBtn) {
        restoreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const updated = data.links.map((l) =>
            l.id === item.id ? { ...l, archived: false } : l
          );
          chrome.storage.local.set({ links: updated }, () => {
            showToast("Link restored!");
            renderLinks();
          });
        });
      }

      // Delete permanently
      li.querySelector(".delete-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        const updated = data.links.filter((l) => l.id !== item.id);
        chrome.storage.local.set({ links: updated }, renderLinks);
      });

      listEl.appendChild(li);
    });
  });
}

// 1. Save Active Tab
document.getElementById("saveCurrentBtn").addEventListener("click", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs[0];
    if (!activeTab || !activeTab.url || activeTab.url.startsWith("chrome://")) {
      showToast("Cannot save internal Chrome page.");
      return;
    }
    saveLink(activeTab.url, activeTab.title);
  });
});

// 2. Paste URL Directly from Clipboard
document.getElementById("pasteBtn").addEventListener("click", async () => {
  try {
    const text = (await navigator.clipboard.readText()).trim();
    if (!text) {
      showToast("Clipboard is empty.");
      return;
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(text.startsWith("http") ? text : `https://${text}`);
    } catch {
      showToast("Clipboard text is not a valid URL.");
      return;
    }
    saveLink(parsedUrl.href, getDomain(parsedUrl.href) + parsedUrl.pathname);
  } catch {
    showToast("Clipboard access denied.");
  }
});

// 3. Open Full Tab Mode
document.getElementById("fullTabBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?mode=full") });
});

// 4. Category Tabs
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    visibleCount = PAGE_SIZE;
    renderLinks();
  });
});

// 5. Sort Dropdown
document.getElementById("sortSelect").addEventListener("change", (e) => {
  currentSort = e.target.value;
  visibleCount = PAGE_SIZE;
  renderLinks();
});

// 6. Search Input
document.getElementById("searchInput").addEventListener("input", (e) => {
  searchQuery = e.target.value.toLowerCase().trim();
  visibleCount = PAGE_SIZE;
  renderLinks();
});

// 7. Load More Pagination
document.getElementById("loadMoreBtn").addEventListener("click", () => {
  visibleCount += PAGE_SIZE;
  renderLinks();
});

// 8. Clear All Archive
document.getElementById("clearArchiveBtn").addEventListener("click", () => {
  if (!confirm("Delete all archived links permanently?")) return;
  chrome.storage.local.get({ links: [] }, (data) => {
    const activeOnly = data.links.filter((l) => !l.archived);
    chrome.storage.local.set({ links: activeOnly }, () => {
      showToast("Archive cleared.");
      renderLinks();
    });
  });
});

// 9. Auto-Archive Preference
const autoArchiveToggle = document.getElementById("autoArchiveToggle");
chrome.storage.local.get({ autoArchive: true }, (res) => {
  autoArchiveToggle.checked = res.autoArchive;
});
autoArchiveToggle.addEventListener("change", () => {
  chrome.storage.local.set({ autoArchive: autoArchiveToggle.checked });
});

// 10. Export JSON
document.getElementById("exportBtn").addEventListener("click", () => {
  chrome.storage.local.get({ links: [] }, (data) => {
    const blob = new Blob([JSON.stringify(data.links, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smart-link-collection-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
});

// 11. Import JSON
document.getElementById("importBtn").addEventListener("click", () => {
  document.getElementById("importFile").click();
});

document.getElementById("importFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const imported = JSON.parse(event.target.result);
      if (Array.isArray(imported)) {
        chrome.storage.local.get({ links: [] }, (data) => {
          const merged = [...imported, ...data.links];
          const unique = Array.from(new Map(merged.map((item) => [item.url, item])).values());
          chrome.storage.local.set({ links: unique }, () => {
            showToast("Backup imported!");
            renderLinks();
          });
        });
      }
    } catch {
      showToast("Invalid JSON backup file.");
    }
  };
  reader.readAsText(file);
});

document.addEventListener("DOMContentLoaded", renderLinks);