/** このブラウザのスクロールバーが占める幅（px） */
export const scrollbarWidth = (): number => {
  const probe = document.createElement("div");
  probe.style.cssText = "position: absolute; width: 100px; overflow-y: scroll";
  document.body.append(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return width;
};
