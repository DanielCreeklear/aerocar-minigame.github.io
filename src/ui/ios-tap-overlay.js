class IosTapOverlay {
  constructor(canvas, { requestPermission, onTap }) {
    this.canvas = canvas;
    this.requestPermission = requestPermission;
    this.onTap = onTap;
    this.element = document.createElement("button");
    this.element.type = "button";
    this.element.setAttribute("aria-hidden", "true");
    Object.assign(this.element.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      background: "transparent",
      border: "none",
      outline: "none",
      padding: "0",
      margin: "0",
      cursor: "pointer",
      display: "none",
      zIndex: "5",
      WebkitTapHighlightColor: "transparent",
    });
    document.body.appendChild(this.element);
    this.element.addEventListener("click", (event) => this._handleClick(event));
  }

  setVisible(visible) {
    this.element.style.display = visible ? "block" : "none";
  }

  _handleClick(event) {
    this.setVisible(false);
    const point = getCanvasPoint(this.canvas, event.clientX, event.clientY);
    this.requestPermission().finally(() => this.onTap(point.x, point.y));
  }
}

function getCanvasPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width ? canvas.width / rect.width : 1;
  const scaleY = rect.height ? canvas.height / rect.height : 1;
  return {
    x: clamp(clientX - rect.left, 0, canvas.width / scaleX) * scaleX,
    y: clamp(clientY - rect.top, 0, canvas.height / scaleY) * scaleY,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export { IosTapOverlay };
