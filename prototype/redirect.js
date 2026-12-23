const url = new URL("../race/", window.location.href);
url.search = window.location.search;
url.hash = window.location.hash;
window.location.replace(url);
