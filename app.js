(() => {
  const data = window.FESTIVAL_DATA;
  const form = document.querySelector("#finderForm");
  const input = document.querySelector("#placeInput");
  const results = document.querySelector("#placeResults");
  const installButton = document.querySelector("#installButton");
  let installPrompt;

  document.querySelector("#programList").innerHTML = data.programs
    .map((program) => `<span class="program-chip">${escapeHTML(program)}</span>`)
    .join("");

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function normalize(value) {
    return String(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  }

  function renderEmpty(message, canRetry = false) {
    results.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty-search";
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "⌖";
    const text = document.createElement("p");
    text.textContent = message;
    empty.append(icon, text);
    if (canRetry) {
      const retry = document.createElement("button");
      retry.className = "retry-search-button";
      retry.type = "button";
      retry.textContent = "다시 검색하기";
      retry.addEventListener("click", () => {
        input.value = "";
        renderEmpty("찾고 싶은 부스나 프로그램 이름을 입력해 보세요.");
        input.focus();
      });
      empty.append(retry);
    }
    results.append(empty);
  }

  function showPlace(place) {
    const card = document.createElement("article");
    card.className = "place-result-card";

    const top = document.createElement("div");
    top.className = "place-result-top";
    const title = document.createElement("h3");
    title.textContent = place.title;
    const venue = document.createElement("span");
    venue.className = place.venue === "세부 장소 미기재" ? "venue-badge venue-unknown" : "venue-badge";
    venue.textContent = place.venue;
    top.append(title, venue);

    const date = document.createElement("p");
    date.className = "place-result-date";
    date.textContent = place.date;
    const detail = document.createElement("p");
    detail.className = "place-result-detail";
    detail.textContent = place.detail;
    const source = document.createElement("span");
    source.className = "place-result-source";
    source.textContent = `근거 · ${place.source}`;

    card.append(top, date, detail, source);
    results.append(card);
  }

  function editDistance(left, right) {
    const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let row = 1; row <= left.length; row += 1) {
      const current = [row];
      for (let column = 1; column <= right.length; column += 1) {
        current[column] = Math.min(
          current[column - 1] + 1,
          previous[column] + 1,
          previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1)
        );
      }
      previous.splice(0, previous.length, ...current);
    }
    return previous[right.length];
  }

  function bestKeywordMatch(keyword, tokens, normalizedQuery) {
    const term = normalize(keyword);
    if (!term) return null;
    if (normalizedQuery.includes(term)) return { score: 100 + term.length, fuzzy: false };

    let best = null;
    for (const token of tokens) {
      if (term.includes(token)) {
        const candidate = { score: 50 + token.length, fuzzy: false };
        if (!best || candidate.score > best.score) best = candidate;
        continue;
      }

      // Keep short words exact to avoid unrelated hits; allow one or two typos in longer names.
      if (term.length < 3 || token.length < 3) continue;
      const termNumbers = term.match(/\d+/g) || [];
      const tokenNumbers = token.match(/\d+/g) || [];
      if ((termNumbers.length || tokenNumbers.length) && termNumbers.join(",") !== tokenNumbers.join(",")) continue;
      const maxDistance = Math.min(2, Math.max(1, Math.floor(term.length / 4)));
      for (let windowSize = Math.max(2, term.length - maxDistance); windowSize <= term.length + maxDistance; windowSize += 1) {
        if (windowSize > token.length) continue;
        for (let start = 0; start <= token.length - windowSize; start += 1) {
          const distance = editDistance(term, token.slice(start, start + windowSize));
          if (distance <= maxDistance) {
            const candidate = { score: 30 + term.length - distance * 5, fuzzy: true };
            if (!best || candidate.score > best.score) best = candidate;
          }
        }
      }
    }
    return best;
  }

  function searchPlaces(query) {
    const normalized = normalize(query);
    const tokens = String(query).match(/[\p{L}\p{N}]+/gu)?.map(normalize).filter((token) => token.length >= 2) || [];
    const requestedGrades = tokens.map((token) => token.match(/^([1-3])학년$/)?.[1]).filter(Boolean);
    const searchablePlaces = data.places.filter((place) => {
      const placeGrade = place.id.match(/grade([1-3])/i)?.[1];
      return !requestedGrades.length || !placeGrade || requestedGrades.includes(placeGrade);
    });
    const matches = searchablePlaces.map((place) => {
      const keywords = place.id.startsWith("grade")
        ? [...place.keywords, "테마부스", "학급부스"]
        : place.id.startsWith("community")
          ? [...place.keywords, "어울림부스", "특별부스"]
          : place.keywords;
      const keywordMatches = keywords.map((keyword) => bestKeywordMatch(keyword, tokens, normalized)).filter(Boolean);
      const best = keywordMatches.sort((a, b) => b.score - a.score)[0];
      return { place, score: best?.score || 0, fuzzy: best?.fuzzy || false };
    }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);

    if (!matches.length) {
      renderEmpty("검색한 주제와 맞는 결과를 찾지 못했어요. 다른 키워드로 다시 검색해주세요.", true);
      return;
    }

    results.replaceChildren();
    if (matches.some((item) => item.fuzzy)) {
      const hint = document.createElement("p");
      hint.className = "search-hint";
      hint.textContent = "검색어와 비슷한 프로그램도 찾아봤어요.";
      results.append(hint);
    }
    matches.forEach(({ place }) => showPlace(place));
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    searchPlaces(query);
  });

  document.querySelectorAll("[data-search]").forEach((button) => {
    button.addEventListener("click", () => {
      input.value = button.dataset.search;
      searchPlaces(button.dataset.search);
      input.focus();
    });
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    }
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    window.alert(isIOS
      ? "Safari의 공유 버튼을 누른 뒤 ‘홈 화면에 추가’를 선택하세요."
      : "브라우저 메뉴(⋮ 또는 ⋯)에서 ‘앱 설치’ 또는 ‘홈 화면에 추가’를 선택하세요.");
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
  }
})();

