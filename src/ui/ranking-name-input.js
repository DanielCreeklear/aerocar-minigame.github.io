class RankingNameInput {
  constructor(canvas, onSubmit) {
    this.canvas = canvas;
    this.onSubmit = onSubmit;
    this.element = document.createElement("input");
    this.element.type = "text";
    this.element.maxLength = 8;
    this.element.autocomplete = "off";
    this.element.spellcheck = false;
    this.element.enterKeyHint = "done";
    this.element.inputMode = "text";
    this.element.setAttribute("autocapitalize", "characters");
    this.element.readOnly = true;
    Object.assign(this.element.style, {
      position: "fixed",
      background: "transparent",
      border: "none",
      outline: "none",
      color: "transparent",
      fontFamily: "'Barlow Condensed', 'Segoe UI', sans-serif",
      fontWeight: "700",
      letterSpacing: "4px",
      textTransform: "uppercase",
      caretColor: "transparent",
      display: "none",
      zIndex: "10",
      padding: "0",
      margin: "0",
    });
    document.body.appendChild(this.element);
    this.element.addEventListener("input", () => {
      this.element.value = this.element.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    });
    this.element.addEventListener("keydown", (event) => this._handleKeyDown(event));
  }

  get value() {
    return this.element.value;
  }

  get isVisible() {
    return this.element.style.display !== "none";
  }

  show() {
    const { width, height } = this.canvas;
    const layout = getEntryLayout(width, height);
    Object.assign(this.element.style, {
      left: `${Math.round(layout.x)}px`,
      top: `${Math.round(layout.y)}px`,
      width: `${Math.round(layout.width)}px`,
      height: `${Math.round(layout.height)}px`,
      lineHeight: `${Math.round(layout.height)}px`,
      fontSize: `${layout.fontSize}px`,
      display: "block",
    });
    this.element.value = "";
    this.element.readOnly = false;
    setTimeout(() => this.element.focus(), 80);
  }

  hide() {
    this.element.style.display = "none";
    this.element.blur();
    this.element.readOnly = true;
  }

  _handleKeyDown(event) {
    event.stopPropagation();
    if (event.key !== "Enter") return;
    event.preventDefault();
    const name = this.element.value.trim().replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 8) || "ACE";
    this.hide();
    this.onSubmit(name);
  }
}

function getEntryLayout(width, height) {
  const isPortrait = height > width;
  const padding = Math.max(20, width * 0.05);
  let x;
  let y;
  let entryWidth;
  let rowHeight;

  if (isPortrait) {
    const rankingY = height * 0.36;
    const availableHeight = height - 40 - (rankingY + 14) - 8;
    rowHeight = Math.max(24, Math.min(34, availableHeight / 5 - 4));
    const firstRowY = rankingY + 14;
    x = padding + 34;
    y = firstRowY + 4 * (rowHeight + 4);
    entryWidth = width - padding * 2 - 34;
  } else {
    const rightStart = Math.round(width * 0.5) + 20;
    const rightWidth = width - rightStart - padding;
    const availableHeight = height - 40 - (padding + 22) - 8;
    rowHeight = Math.max(24, Math.min(42, availableHeight / 5 - 4));
    const firstRowY = padding + 22;
    x = rightStart + 34;
    y = firstRowY + 4 * (rowHeight + 4);
    entryWidth = rightWidth - 34;
  }

  return {
    x,
    y,
    width: entryWidth,
    height: rowHeight,
    fontSize: Math.max(16, Math.min(22, width * 0.022)),
  };
}

export { RankingNameInput };
