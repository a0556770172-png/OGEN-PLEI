// סמלים (קווים בגודל 24) - בלי תלות ברשת.
window.ICONS = {
  people: "M12 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5 20a7 7 0 0 1 14 0M4 8.5a2 2 0 1 0 0 .1M20 8.5a2 2 0 1 0 0 .1",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  back: "M5 12h14M13 6l6 6-6 6",
  forward: "M19 12H5M11 6l-6 6 6 6",
  reload: "M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  link: "M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.700-5.600l-1.500 1.500M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.600l1.500-1.500",
  android: "M7 9h10v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM8 6.500a4 4 0 0 1 8 0M9 4l-1-1.500M15 4l1-1.500M10 12.500h.01M14 12.500h.01",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  sparkle: "M12 3l2.2 6.8L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  offline: "M3 3l18 18M8.500 16.500a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.700M14.500 10.500a10 10 0 0 1 4.500 2.500M2 9a15 15 0 0 1 4-2.600M10.500 5.100A15 15 0 0 1 22 9M12 20h.01",
  store: "M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6",
  forum: "M4 5h12v9H9l-5 4zM16 9h4v10l-4-3h-5v-2",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  news: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  users: "M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM3 20a6 6 0 0 1 12 0M16 5.500a3.500 3.500 0 0 1 0 6.500M18 14.500a6 6 0 0 1 3 5.500",
  bot: "M5 8h14v11H5zM12 8V4M9 13h.01M15 13h.01M9 16h6",
  upload: "M12 16V5M7 9l5-5 5 5M5 20h14",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .900-1 1.700M12 17h.01",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  folder: "M3 6h6l2 2h10v11H3z",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"
};

window.icon = function (name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", window.ICONS[name] || "");
  svg.append(p);
  return svg;
};
