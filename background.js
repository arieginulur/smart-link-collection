// Auto-categorize helper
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

// Update extension badge count
function updateBadge() {
  chrome.storage.local.get({ links: [] }, (data) => {
    const activeCount = data.links.filter((item) => !item.archived).length;
    chrome.action.setBadgeText({ text: activeCount > 0 ? String(activeCount) : "" });
    chrome.action.setBadgeBackgroundColor({ color: "#3b82f6" });
  });
}

// Initialize Context Menu on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "save-to-smart-link",
    title: "Save to Smart Link Collection",
    contexts: ["page", "link", "video"]
  });
  updateBadge();
});

chrome.runtime.onStartup.addListener(updateBadge);

// Handle Context Menu click
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "save-to-smart-link") {
    const targetUrl = info.linkUrl || info.srcUrl || info.pageUrl;
    const targetTitle = info.selectionText || (tab && tab.title) || targetUrl;

    if (!targetUrl || targetUrl.startsWith("chrome://")) return;

    chrome.storage.local.get({ links: [] }, (data) => {
      const links = data.links;
      const exists = links.some((item) => item.url === targetUrl && !item.archived);

      if (!exists) {
        links.unshift({
          id: Date.now().toString(),
          title: targetTitle.trim(),
          url: targetUrl,
          category: detectCategory(targetUrl),
          createdAt: Date.now(),
          archived: false
        });
        chrome.storage.local.set({ links }, updateBadge);
      }
    });
  }
});

// Listen for storage changes to keep badge synced
chrome.storage.onChanged.addListener((changes) => {
  if (changes.links) updateBadge();
});