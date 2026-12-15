(() => {
  const data = window.FESTIVAL_DATA;
  const form = document.querySelector("#finderForm");
  const input = document.querySelector("#placeInput");
  const results = document.querySelector("#placeResults");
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

  const ignoredSearchWords = new Set(["부스", "테마", "프로그램", "행사", "찾아줘", "찾아", "위치", "장소", "어디"]);

  function matchToken(token, keywords) {
    let exactScore = 0;
    let fuzzyScore = 0;
    for (const keyword of keywords) {
      const term = normalize(keyword);
      if (!term) continue;
      if (term === token || term.includes(token) || (token.length >= 4 && token.includes(term))) {
        exactScore = Math.max(exactScore, 100 + Math.min(token.length, term.length));
        continue;
      }
      const termNumbers = term.match(/\d+/g) || [];
      const tokenNumbers = token.match(/\d+/g) || [];
      if (token.length < 4 || term.length < 4 || termNumbers.join(",") !== tokenNumbers.join(",")) continue;
      if (editDistance(token, term) === 1) fuzzyScore = Math.max(fuzzyScore, 50 + token.length);
    }
    if (exactScore) return { score: exactScore, fuzzy: false };
    return fuzzyScore ? { score: fuzzyScore, fuzzy: true } : null;
  }

  function searchPlaces(query) {
    const tokens = [...new Set((String(query).match(/[\p{L}\p{N}]+/gu) || []).map(normalize).filter((token) => token.length >= 2 && !ignoredSearchWords.has(token)))];
    if (!tokens.length) {
      renderEmpty("부스나 프로그램 이름을 조금 더 구체적으로 입력해 주세요.", true);
      return;
    }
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
      const tokenMatches = tokens.map((token) => matchToken(token, keywords));
      const completeMatch = tokenMatches.every(Boolean);
      return { place, score: completeMatch ? tokenMatches.reduce((sum, item) => sum + item.score, 0) : 0, fuzzy: completeMatch && tokenMatches.some((item) => item.fuzzy) };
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

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
  }
})();

