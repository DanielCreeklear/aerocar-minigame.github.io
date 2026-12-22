const STORAGE_KEY = "sector26.tutorial.v1";
export function needsTutorial() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "done";
  } catch {
    return true;
  }
}

export function rememberTutorial() {
  try {
    localStorage.setItem(STORAGE_KEY, "done");
  } catch {
    // Private browsing can disable storage. The lesson still works.
  }
}
