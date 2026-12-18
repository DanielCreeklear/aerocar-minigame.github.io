// Side elevation in poster coordinates. The wheels share one hub and spoke design.
const ink = "#13141a";
const ivory = "#fff1d1";

function wheel(ctx, x, radius) {
  ctx.save();
  ctx.translate(x, 229);
  ctx.scale(radius / 80, radius / 80);
  function disc(r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  disc(80, ink);
  disc(73, "#39363a");
  disc(71, ink);
  disc(51, ivory);
  disc(48, "#27262c");
  disc(38, "#544b46");
  for (let i = 0; i < 10; i++) {
    ctx.rotate(Math.PI / 5);
    ctx.fillStyle = ink;
    ctx.fillRect(-5, -48, 10, 46);
    ctx.fillStyle = "#998c77";
    ctx.fillRect(-5, -47, 2, 36);
  }
  disc(16, ink);
  disc(8, "#f9ac08");
  ctx.restore();
}

export function drawGridArt(ctx, x, y, width) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 1000, width / 1000);
  const paint = (color, d) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  };
  paint(ink, "M0 291 L850 266 1150 302 210 310Z");
  paint(ink, "M827 74 H1005 V113 H955 L930 207 H887 L893 108 H840Z");
  paint("#dd3021", "M841 80 H984 L955 145 H884Z");
  paint(ivory, "M853 86 H964 L957 98 H867Z");
  paint(
    ink,
    "M25 243 L370 159 476 151 518 118 547 119 561 60 Q568 46 594 57 L826 168 944 206 932 271 315 272 259 222 91 256Z",
  );
  paint(
    "#b82419",
    "M36 242 L365 164 498 157 558 118 569 65 598 66 821 171 918 219 808 256 339 256 260 210Z",
  );
  paint(
    "#ff4726",
    "M50 239 L365 164 512 155 563 120 572 66 597 66 799 167 505 173 392 207 275 203Z",
  );
  paint(ivory, "M90 231 L364 164 465 159 412 173Z M571 66 H596 L803 168 740 163Z");
  paint(ink, "M428 157 L446 124 524 127 544 110 568 102 546 158Z");
  paint(ivory, "M464 133 A31 31 0 0 1 526 133Z");
  paint(ink, "M461 121 L508 116 499 130 H459Z");
  paint("#ffba09", "M469 113 Q488 90 514 110Z");
  paint(ink, "M437 194 Q450 168 521 173 L779 179 810 246 453 251Z");
  paint(ivory, "M506 181 L770 183 798 222 684 244 482 244Z");
  paint("#e5311b", "M718 183 L775 183 807 233 669 244Z");
  paint(ink, "M6 249 H143 L126 280 H0Z M289 255 H979 L962 277 H303Z");
  paint(ivory, "M9 252 H115 L104 265 H9Z");
  ctx.font = "italic 900 62px Arial";
  ctx.fillStyle = ink;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText("07", 541, 235);
  wheel(ctx, 211, 73);
  wheel(ctx, 854, 85);
  ctx.restore();
}
