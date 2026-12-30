import test from "node:test";
import assert from "node:assert/strict";
import { createLiveCutHud } from "../src/v2/ui/live-cut-hud.js";
import { createVolta8Hud } from "../src/v2/ui/volta8-hud.js";

class MockElement extends EventTarget {
  constructor(document) {
    super();
    this.ownerDocument = document;
    this.children = [];
    this.attributes = new Map();
    this.classes = new Set();
    this.style = {};
    this.classList = {
      toggle: (name, force) => (force ? this.classes.add(name) : this.classes.delete(name)),
    };
  }

  set innerHTML(html) {
    const stack = [this];
    for (const match of html.matchAll(/<(\/?)([a-z\d]+)([^>]*)>/g)) {
      const [, closing, , attributes] = match;
      if (closing) {
        stack.pop();
        continue;
      }
      const element = this.ownerDocument.createElement();
      element.id = attributes.match(/\bid="([^"]+)"/)?.[1];
      element.hidden = /\bhidden\b/.test(attributes);
      stack.at(-1).append(element);
      stack.push(element);
    }
  }

  append(child) {
    child.parent = this;
    this.children.push(child);
  }

  get firstElementChild() {
    return this.children[0];
  }

  querySelector(selector) {
    if (`#${this.id}` === selector) return this;
    for (const child of this.children) {
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  remove() {
    this.parent.children = this.parent.children.filter((child) => child !== this);
  }

  click() {
    this.dispatchEvent(new Event("click"));
  }
}

function fixture() {
  const document = { createElement: () => new MockElement(document) };
  const root = document.createElement();
  return { root, find: (id) => root.querySelector(`#${id}`) };
}

test("live cut combines audience and warning, isolates final bars, and offers retry", () => {
  const { root, find } = fixture();
  const hud = createLiveCutHud(root);
  const model = {
    phase: "warmup",
    audience: 70.2,
    warningActive: false,
    activeCount: 6,
    totalCount: 6,
    playerSp: 91,
    rivalSp: 68,
  };
  assert.equal(find("lc-hud-root").hidden, true);
  hud.setActive(true);
  hud.update(model);
  assert.equal(find("lc-hud-root").hidden, false);
  assert.equal(find("lc-pos-pill").textContent, "6/6");
  assert.equal(find("lc-sp-panel").hidden, true);
  assert.equal(find("lc-audience-meter").getAttribute("aria-valuenow"), "70");

  hud.update({
    ...model,
    phase: "cut",
    countdownDigit: 3,
    warningActive: true,
    isPlayerOnTarget: true,
  });
  assert.equal(find("lc-master-bar").classes.has("lc-warning"), true);
  assert.equal(find("lc-countdown").textContent, "NA MIRA 3");
  hud.update({ ...model, phase: "final", activeCount: 2, positionRank: 1 });
  assert.equal(find("lc-countdown").hidden, true);
  assert.equal(find("lc-pos-pill").textContent, "1/2");
  assert.equal(find("lc-sp-panel").hidden, false);
  assert.equal(find("lc-rival-sp").getAttribute("aria-valuenow"), "68");

  let retries = 0;
  hud.onRetry(() => retries++);
  hud.update({ ...model, phase: "lost_sp", outcomeReason: "Derrota no duelo" });
  const retry = find("lc-retry-btn");
  assert.equal(find("lc-end-title").textContent, "K.O.");
  assert.equal(find("lc-sp-panel").hidden, true);
  assert.equal(find("lc-master-bar").hidden, true);
  assert.equal(root.ownerDocument.activeElement, retry);
  retry.click();
  assert.equal(retries, 1);
  hud.dispose();
  assert.equal(find("lc-hud-root"), null);
  retry.click();
  assert.equal(retries, 1);
});

test("Volta 8 gates the hint by distance and exposes visual feedback on mute", () => {
  const { root, find } = fixture();
  const hud = createVolta8Hud(root);
  const state = { status: "playing", lapIndex: 4 };
  hud.setActive(true);
  for (const distance of [undefined, -1, 261]) {
    hud.update(state, {}, distance);
    assert.equal(find("v8-gate-hint").hidden, true);
  }
  hud.update(state, { muteEngineWithHeartbeat: true, lapLabelOverride: "VOLTA 8/8" }, 260);
  for (const id of ["v8-gate-hint", "v8-mute-cue", "v8-heartbeat-vignette"]) {
    assert.equal(find(id).hidden, false);
  }
  assert.equal(find("v8-lap-badge").textContent, "VOLTA 8/8");
  hud.update(
    { ...state, status: "resetting", lastResult: { messagePt: "Som cortado no túnel" } },
    {},
    0,
  );
  assert.equal(find("v8-reset-message").textContent, "Som cortado no túnel");
  assert.equal(find("v8-reset-overlay").hidden, false);
  assert.equal(find("v8-mute-cue").hidden, true);
  assert.equal(find("v8-heartbeat-vignette").hidden, true);
  assert.equal(find("v8-gate-hint").hidden, true);
  hud.update(state, {}, 0);
  assert.equal(find("v8-reset-overlay").hidden, true);
  assert.equal(find("v8-lap-badge").textContent, "VOLTA 4/8");

  let retries = 0;
  hud.onRetry(() => retries++);
  hud.update({ status: "won", lapIndex: 8 }, {}, 0);
  assert.equal(find("v8-win-overlay").hidden, false);
  const retry = find("v8-retry-btn");
  retry.click();
  assert.equal(retries, 1);
  hud.setActive(false);
  assert.equal(find("v8-hud-root").hidden, true);
  hud.dispose();
  assert.equal(find("v8-hud-root"), null);
  retry.click();
  assert.equal(retries, 1);
});
