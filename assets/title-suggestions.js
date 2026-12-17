/* Gợi ý chức vụ dùng chung cho form cấp xã và trang quản trị.
   Ô vẫn là ô nhập tự do: chọn gợi ý hoặc tự gõ chức vụ khác đều được. */
(function () {
  "use strict";

  var TITLE_SUGGESTIONS = [
    /* Lãnh đạo Mặt trận cấp tỉnh, cấp xã */
    "Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang",
    "Phó Chủ tịch Thường trực Ủy ban MTTQ Việt Nam tỉnh An Giang",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang",
    "Ủy viên Ban Thường trực Ủy ban MTTQ Việt Nam tỉnh An Giang",
    "Chủ tịch Ủy ban MTTQ xã",
    "Chủ tịch Ủy ban MTTQ phường",
    "Chủ tịch Ủy ban MTTQ đặc khu",
    "Phó Chủ tịch Ủy ban MTTQ xã",
    "Phó Chủ tịch Ủy ban MTTQ phường",
    "Phó Chủ tịch Ủy ban MTTQ đặc khu",
    "Phó Chủ tịch chuyên trách Ủy ban MTTQ xã",
    "Phó Chủ tịch chuyên trách Ủy ban MTTQ phường",
    "Phó Chủ tịch chuyên trách Ủy ban MTTQ đặc khu",
    "Ủy viên Ban Thường trực Ủy ban MTTQ xã",
    "Ủy viên Ban Thường trực Ủy ban MTTQ phường",
    "Ủy viên Ban Thường trực Ủy ban MTTQ đặc khu",
    "Chủ tịch",
    "Phó Chủ tịch",
    "Phó Chủ tịch Thường trực",
    "Ủy viên Ban Thường trực",

    /* Văn phòng, ban chuyên môn, chuyên viên */
    "Chánh Văn phòng",
    "Phó Chánh Văn phòng",
    "Trưởng ban",
    "Phó Trưởng ban",
    "Trưởng Ban Tổ chức, Kiểm tra",
    "Phó Trưởng Ban Tổ chức, Kiểm tra",
    "Trưởng Ban Dân chủ, Giám sát và Phản biện xã hội",
    "Phó Trưởng Ban Dân chủ, Giám sát và Phản biện xã hội",
    "Trưởng Ban Tuyên giáo, Công tác xã hội, Dân tộc và Tôn giáo",
    "Phó Trưởng Ban Tuyên giáo, Công tác xã hội, Dân tộc và Tôn giáo",
    "Trưởng Ban Công tác Hội quần chúng",
    "Phó Trưởng Ban Công tác Hội quần chúng",
    "Chuyên viên chính",
    "Chuyên viên",
    "Cán bộ Văn phòng",
    "Văn phòng Ủy ban MTTQ xã",
    "Văn phòng Ủy ban MTTQ phường",
    "Văn phòng Ủy ban MTTQ đặc khu",

    /* Tổ chức chính trị - xã hội, hội quần chúng */
    "Chủ tịch Liên đoàn Lao động tỉnh",
    "Phó Chủ tịch Liên đoàn Lao động tỉnh",
    "Chủ tịch Công đoàn",
    "Phó Chủ tịch Công đoàn",
    "Chủ tịch Hội Liên hiệp Phụ nữ tỉnh",
    "Phó Chủ tịch Hội Liên hiệp Phụ nữ tỉnh",
    "Chủ tịch Hội Liên hiệp Phụ nữ xã",
    "Chủ tịch Hội Liên hiệp Phụ nữ phường",
    "Chủ tịch Hội Liên hiệp Phụ nữ đặc khu",
    "Phó Chủ tịch Hội Liên hiệp Phụ nữ",
    "Chủ tịch Hội Nông dân tỉnh",
    "Phó Chủ tịch Hội Nông dân tỉnh",
    "Chủ tịch Hội Nông dân xã",
    "Chủ tịch Hội Nông dân phường",
    "Chủ tịch Hội Nông dân đặc khu",
    "Phó Chủ tịch Hội Nông dân",
    "Chủ tịch Hội Cựu chiến binh tỉnh",
    "Phó Chủ tịch Hội Cựu chiến binh tỉnh",
    "Chủ tịch Hội Cựu chiến binh xã",
    "Chủ tịch Hội Cựu chiến binh phường",
    "Chủ tịch Hội Cựu chiến binh đặc khu",
    "Phó Chủ tịch Hội Cựu chiến binh",
    "Bí thư Tỉnh đoàn",
    "Phó Bí thư Tỉnh đoàn",
    "Bí thư Đoàn Thanh niên xã",
    "Bí thư Đoàn Thanh niên phường",
    "Bí thư Đoàn Thanh niên đặc khu",
    "Phó Bí thư Đoàn Thanh niên",
    "Chủ tịch Hội Chữ thập đỏ",
    "Phó Chủ tịch Hội Chữ thập đỏ",
    "Chủ tịch Hội Khuyến học",
    "Chủ tịch Hội Người cao tuổi",
    "Chủ tịch Hội Liên hiệp Thanh niên",

    /* Chức vụ kiêm nhiệm thường gặp cấp tỉnh */
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, kiêm Chánh Văn phòng",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, kiêm Trưởng ban",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, Chủ tịch Liên đoàn Lao động tỉnh",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, Chủ tịch Hội Liên hiệp Phụ nữ tỉnh",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, Chủ tịch Hội Nông dân tỉnh",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, Chủ tịch Hội Cựu chiến binh tỉnh",
    "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang, Bí thư Tỉnh đoàn",
    "Ủy viên Ban Thường trực, Chánh Văn phòng",
    "Ủy viên Ban Thường trực, Trưởng ban",

    /* Chức vụ kiêm nhiệm thường gặp cấp xã, phường, đặc khu */
    "Phó Chủ tịch Ủy ban MTTQ xã, Chủ tịch Hội Liên hiệp Phụ nữ xã",
    "Phó Chủ tịch Ủy ban MTTQ xã, Chủ tịch Hội Nông dân xã",
    "Phó Chủ tịch Ủy ban MTTQ xã, Chủ tịch Hội Cựu chiến binh xã",
    "Phó Chủ tịch Ủy ban MTTQ xã, Bí thư Đoàn Thanh niên xã",
    "Phó Chủ tịch Ủy ban MTTQ xã, Chủ tịch Công đoàn xã",
    "Phó Chủ tịch Ủy ban MTTQ phường, Chủ tịch Hội Liên hiệp Phụ nữ phường",
    "Phó Chủ tịch Ủy ban MTTQ phường, Chủ tịch Hội Nông dân phường",
    "Phó Chủ tịch Ủy ban MTTQ phường, Chủ tịch Hội Cựu chiến binh phường",
    "Phó Chủ tịch Ủy ban MTTQ phường, Bí thư Đoàn Thanh niên phường",
    "Phó Chủ tịch Ủy ban MTTQ phường, Chủ tịch Công đoàn phường",
    "Phó Chủ tịch Ủy ban MTTQ đặc khu, Chủ tịch Hội Liên hiệp Phụ nữ đặc khu",
    "Phó Chủ tịch Ủy ban MTTQ đặc khu, Chủ tịch Hội Nông dân đặc khu",
    "Phó Chủ tịch Ủy ban MTTQ đặc khu, Chủ tịch Hội Cựu chiến binh đặc khu",
    "Phó Chủ tịch Ủy ban MTTQ đặc khu, Bí thư Đoàn Thanh niên đặc khu",
    "Phó Chủ tịch Ủy ban MTTQ đặc khu, Chủ tịch Công đoàn đặc khu"
  ];

  var sequence = 0;

  function fold(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/\s+/g, " ")
      .trim();
  }

  function matchingTitles(query) {
    var needle = fold(query);
    if (!needle) return TITLE_SUGGESTIONS.slice();
    return TITLE_SUGGESTIONS
      .map(function (title, index) {
        var folded = fold(title);
        var at = folded.indexOf(needle);
        var wordAt = (" " + folded).indexOf(" " + needle);
        var words = needle.split(" ");
        var allWords = words.every(function (word) { return folded.indexOf(word) !== -1; });
        return { title: title, index: index, at: at, wordAt: wordAt, allWords: allWords };
      })
      .filter(function (item) { return item.at !== -1 || item.allWords; })
      .sort(function (a, b) {
        var rankA = a.at === 0 ? 0 : (a.wordAt !== -1 ? 1 : (a.at !== -1 ? 2 : 3));
        var rankB = b.at === 0 ? 0 : (b.wordAt !== -1 ? 1 : (b.at !== -1 ? 2 : 3));
        return rankA - rankB || (a.at === -1 ? 999 : a.at) - (b.at === -1 ? 999 : b.at) || a.index - b.index;
      })
      .map(function (item) { return item.title; });
  }

  function attach(input) {
    if (!input || input.dataset.titleSuggestionsReady === "1") return input;
    input.dataset.titleSuggestionsReady = "1";
    sequence += 1;

    var listId = "titleSuggestions" + sequence;
    var wrapper = document.createElement("span");
    wrapper.className = "title-combobox";
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    input.classList.add("title-combobox-input");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", listId);
    input.setAttribute("autocomplete", "off");
    if (!input.placeholder) input.placeholder = "Chọn chức vụ hoặc tự nhập";

    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "title-combobox-toggle";
    toggle.setAttribute("aria-label", "Mở danh sách chức vụ");
    toggle.setAttribute("aria-haspopup", "listbox");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", listId);
    toggle.tabIndex = -1;
    toggle.innerHTML = '<span aria-hidden="true"></span>';
    wrapper.appendChild(toggle);

    var list = document.createElement("span");
    list.className = "title-suggestions";
    list.id = listId;
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Chức vụ gợi ý");
    list.hidden = true;
    wrapper.appendChild(list);

    var current = [];
    var activeIndex = -1;
    var open = false;

    function setExpanded(value) {
      open = value;
      list.hidden = !value;
      input.setAttribute("aria-expanded", value ? "true" : "false");
      toggle.setAttribute("aria-expanded", value ? "true" : "false");
      toggle.setAttribute("aria-label", value ? "Đóng danh sách chức vụ" : "Mở danh sách chức vụ");
      wrapper.classList.toggle("is-open", value);
      if (!value) {
        activeIndex = -1;
        input.removeAttribute("aria-activedescendant");
      }
    }

    function render(showAll) {
      current = matchingTitles(showAll ? "" : input.value);
      activeIndex = -1;
      input.removeAttribute("aria-activedescendant");
      if (!current.length) {
        list.innerHTML = '<span class="title-suggestions-empty">Không có gợi ý khớp. Cứ tự nhập chức vụ cần dùng.</span>';
        return;
      }
      list.innerHTML = current.map(function (title, index) {
        return '<button type="button" class="title-suggestion" role="option" aria-selected="false" ' +
          'id="' + listId + '-option-' + index + '" data-title-index="' + index + '">' +
          title.replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
          }) + "</button>";
      }).join("");
    }

    function show(showAll) {
      render(!!showAll);
      setExpanded(true);
      var rect = wrapper.getBoundingClientRect();
      var below = window.innerHeight - rect.bottom;
      var above = rect.top;
      wrapper.classList.toggle("is-up", below < 280 && above > below);
    }

    function hide() { setExpanded(false); }

    function markActive(index) {
      var options = list.querySelectorAll(".title-suggestion");
      if (!options.length) return;
      activeIndex = Math.max(0, Math.min(index, options.length - 1));
      options.forEach(function (option, i) {
        var active = i === activeIndex;
        option.classList.toggle("is-active", active);
        option.setAttribute("aria-selected", active ? "true" : "false");
        if (active) {
          input.setAttribute("aria-activedescendant", option.id);
          option.scrollIntoView({ block: "nearest" });
        }
      });
    }

    function choose(index) {
      var title = current[index];
      if (!title) return;
      input.value = title;
      hide();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* bỏ qua */ }
    }

    input.addEventListener("focus", function () { show(false); });
    input.addEventListener("click", function () { if (!open) show(false); });
    input.addEventListener("input", function () { show(false); });
    input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!open) show(false);
        markActive(activeIndex + (event.key === "ArrowDown" ? 1 : -1));
      } else if (event.key === "Enter" && open && activeIndex >= 0) {
        event.preventDefault();
        choose(activeIndex);
      } else if (event.key === "Escape" && open) {
        event.preventDefault();
        hide();
      }
    });

    toggle.addEventListener("mousedown", function (event) { event.preventDefault(); });
    toggle.addEventListener("click", function () {
      if (open) {
        hide();
        input.focus();
      } else {
        input.focus();
        show(true);
      }
    });

    list.addEventListener("mousedown", function (event) { event.preventDefault(); });
    list.addEventListener("click", function (event) {
      var option = event.target.closest("[data-title-index]");
      if (option) choose(Number(option.dataset.titleIndex));
    });
    list.addEventListener("mousemove", function (event) {
      var option = event.target.closest("[data-title-index]");
      if (option) markActive(Number(option.dataset.titleIndex));
    });

    document.addEventListener("mousedown", function (event) {
      if (open && !wrapper.contains(event.target)) hide();
    });
    input.addEventListener("blur", function () {
      window.setTimeout(function () {
        if (!wrapper.contains(document.activeElement)) hide();
      }, 0);
    });

    return input;
  }

  function attachAll(root) {
    var scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll("[data-title-suggestions]").forEach(attach);
    return scope;
  }

  window.TitleSuggestions = {
    titles: TITLE_SUGGESTIONS.slice(),
    matchingTitles: matchingTitles,
    attach: attach,
    attachAll: attachAll
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { attachAll(document); });
  } else {
    attachAll(document);
  }
})();
