let currentFilter = "All";
let searchQuery = "";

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

function renderLinks() {
  chrome.storage.local.get({ links: [] }, (data) => {
    const listEl = document.getElementById("linkList");
    const emptyEl = document.getElementById("emptyState");
    listEl.innerHTML = "";

    const filtered = data.links.filter((item) => {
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

    if (filtered.length === 0) {
      emptyEl.classList.remove("hidden");
      return;
    }

    emptyEl.classList.add("hidden");

    filtered.forEach((item) => {
      const li = document.createElement("li");
      li.className = "link-item";

      li.innerHTML = `
        <div class="link-info" title="${item.url}">
          <div class="link-title">${escapeHtml(item.title)}</div>
          <div class="link-meta">
            <span class="badge badge-${item.category}">${item.category}</span>
            <span class="domain-text">${escapeHtml(getDomain(item.url))}</span>
          </div>
        </div>
        <button class="delete-btn" title="Remove link">&times;</button>
      `;

      // Open link & auto-archive if enabled
      li.querySelector(".link-info").addEventListener("click", () => {
        const autoArchive = document.getElementById("autoArchiveToggle").checked;
        if (autoArchive && !item.archived) {
          const updated = data.links.map((l) =>
            l.id === item.id ? { ...l, archived: true } : l
          );
          chrome.storage.local.set({ links: updated }, () => {
            chrome.tabs.create({ url: item.url });
          });
        } else {
          chrome.tabs.create({ url: item.url });
        }
      });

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

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

// Save active tab
document.getElementById("saveCurrentBtn").addEventListener("click", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs[0];
    if (!activeTab || !activeTab.url || activeTab.url.startsWith("chrome://")) return;

    chrome.storage.local.get({ links: [] }, (data) => {
      const links = data.links;
      const exists = links.some((l) => l.url === activeTab.url && !l.archived);

      if (!exists) {
        links.unshift({
          id: Date.now().toString(),
          title: activeTab.title || activeTab.url,
          url: activeTab.url,
          category: detectCategory(activeTab.url),
          createdAt: Date.now(),
          archived: false
        });
        chrome.storage.local.set({ links }, renderLinks);
      }
    });
  });
});

// Category filter tabs
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderLinks();
  });
});

// Real-time search
document.getElementById("searchInput").addEventListener("input", (e) => {
  searchQuery = e.target.value.toLowerCase().trim();
  renderLinks();
});

// Persist auto-archive preference
const autoArchiveToggle = document.getElementById("autoArchiveToggle");
chrome.storage.local.get({ autoArchive: true }, (res) => {
  autoArchiveToggle.checked = res.autoArchive;
});
autoArchiveToggle.addEventListener("change", () => {
  chrome.storage.local.set({ autoArchive: autoArchiveToggle.checked });
});

// Export JSON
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

// Import JSON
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
          chrome.storage.local.set({ links: unique }, renderLinks);
        });
      }
    } catch {
      alert("Invalid JSON backup file.");
    }
  };
  reader.readAsText(file);
});

document.addEventListener("DOMContentLoaded", renderLinks);