// Reads a Facebook Marketplace listing page that the person has open.
// Uses the rules in selectors.js. Never fetches anything; it only looks at the page.
//
// readListingPage(doc, url) returns:
//   { title, priceText, price, locationText, photo, link, id, missing: [names of fields not found] }

var readListingPage = function (doc, url) {
  var R = FB_RULES;
  var result = { title: "", priceText: "", price: null, locationText: "", photo: "", link: "", id: "", missing: [] };

  // --- Link and ID, from the page address -----------------------------------
  var m = String(url || "").match(R.itemLink);
  if (m) {
    result.id = m[1];
    result.link = "https://www.facebook.com/marketplace/item/" + m[1] + "/";
  }

  // --- Title, from the browser tab title -------------------------------------
  var title = (doc.title || "").trim();
  R.titleCleanup.forEach(function (re) { title = title.replace(re, ""); });
  title = title.trim();
  if (!title || R.notTitles.indexOf(title) !== -1) {
    // Backup 1: the photo description "Product photo of Bosch Gas Range"
    var photoEl = doc.querySelector(R.photo);
    var alt = photoEl ? (photoEl.getAttribute("alt") || "") : "";
    title = alt.indexOf(R.photoAltPrefix) === 0 ? alt.slice(R.photoAltPrefix.length).trim() : "";
  }
  if (!title) {
    // Backup 2: the page's share-preview title
    var og = doc.querySelector('meta[property="og:title"]');
    title = og ? (og.getAttribute("content") || "").trim() : "";
  }
  result.title = title;

  // --- All the words on the page, in order -----------------------------------
  var texts = [];
  var walker = doc.createTreeWalker(doc.body || doc, 4 /* text nodes */);
  var node;
  while ((node = walker.nextNode())) {
    var p = node.parentNode;
    var tag = p && p.nodeName ? p.nodeName.toLowerCase() : "";
    if (tag === "script" || tag === "style" || tag === "noscript" || tag === "textarea") continue;
    var t = node.nodeValue.replace(/[​﻿]/g, "").trim();
    if (t) texts.push(t);
  }

  // Where the listing details start: the title text followed closely by a price.
  // (The title can also appear earlier, e.g. in a list of listings behind the details.)
  var start = -1;
  if (title) {
    for (var i = texts.length - 1; i >= 0; i--) {
      if (texts[i] !== title) continue;
      for (var j = i + 1; j <= i + R.priceWithin && j < texts.length; j++) {
        if (R.price.test(texts[j])) { start = i; break; }
      }
      if (start !== -1) break;
    }
    if (start === -1) start = texts.lastIndexOf(title);
  }

  // --- Price: the first price right after the title --------------------------
  if (start !== -1) {
    for (var k = start + 1; k <= start + R.priceWithin && k < texts.length; k++) {
      var pm = texts[k].match(R.price);
      if (pm) { result.priceText = pm[0]; break; }
    }
  }
  if (result.priceText) {
    result.price = /^free$/i.test(result.priceText) ? 0 : Number(result.priceText.replace(/[^0-9.]/g, ""));
  }

  // --- Town: after "Listed ... in", or just before "Location is approximate" --
  var from = start === -1 ? 0 : start;
  for (var a = from; a < texts.length && a <= from + R.listedWithin + 4; a++) {
    if (texts[a] === R.listedWord || texts[a].indexOf(R.listedWord + " ") === 0) {
      // "Listed", "19 hours ago", "in", "Byron Center, MI"  (or all in one piece)
      var joined = texts.slice(a, a + 6).join(" ");
      var lm = joined.match(new RegExp("\\s" + R.inWord + "\\s+([^·•]+?,\\s*[A-Z]{2})\\b"));
      if (lm) { result.locationText = lm[1].trim(); break; }
    }
  }
  if (!result.locationText) {
    for (var b = from; b < texts.length; b++) {
      if (texts[b].indexOf(R.approxText) !== -1 && b > 0) {
        var before = texts[b - 1];
        if (R.town.test(before)) { result.locationText = before; break; }
      }
    }
  }
  if (!result.locationText && start !== -1) {
    for (var c = start + 1; c < texts.length && c <= start + 40; c++) {
      if (R.town.test(texts[c])) { result.locationText = texts[c]; break; }
    }
  }

  // --- Photo -------------------------------------------------------------------
  var img = doc.querySelector(R.photo);
  if (img) result.photo = img.getAttribute("src") || "";
  if (!result.photo) {
    var ogi = doc.querySelector('meta[property="og:image"]');
    if (ogi) result.photo = ogi.getAttribute("content") || "";
  }
  if (result.photo && !/^https?:/i.test(result.photo)) result.photo = ""; // saved copies use local files

  ["title", "priceText", "locationText", "photo", "link"].forEach(function (f) {
    if (!result[f]) result.missing.push(f);
  });
  return result;
};
