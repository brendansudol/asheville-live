// Fit the most image area onto the available monitor without making touch targets unusable.
// On small screens the grid can scroll vertically once the minimum tile size is reached.
export function fitWall(width: number, height: number, count: number, gap = 4) {
  const availableWidth = Math.max(1, width);
  const cells = Math.max(1, count);
  const maxColumns = Math.min(cells, Math.max(1, Math.floor((availableWidth + gap) / (74 + gap))));
  let score = -1;
  let columns = 1;
  for (let cols = 1; cols <= maxColumns; cols++) {
    const rows = Math.ceil(cells / cols);
    const w = (availableWidth + gap) / cols - gap;
    const h = (height + gap) / rows - gap;
    const fit = Math.min(w, (Math.max(0, h) * 16) / 9);
    // A tie favors the arrangement with fewer empty cells.
    const value = fit * fit * (cells / (cols * rows)) ** 0.5;
    if (value > score) {
      score = value;
      columns = cols;
    }
  }
  if ((height + gap) / Math.ceil(cells / columns) - gap < 46) columns = maxColumns;
  const rows = Math.ceil(cells / columns);
  const tileWidth = (availableWidth + gap) / columns - gap;
  const tileHeight = Math.max(46, Math.min(tileWidth / 1.35, (height + gap) / rows - gap));
  return { columns, rows, width: Math.min(tileWidth, tileHeight * 2.15), height: tileHeight };
}
