// A piece is a laid-out part of the graph: { cards, boxes, routes, w, h }, measured from its own top left corner.
const shiftBox = (box, dx, dy) => ({ ...box, x: box.x + dx, y: box.y + dy });

export const shiftRoute = (route, dx, dy) => ({
  ...route,
  points: route.points.map(([x, y]) => [x + dx, y + dy]),
  labelBox: route.labelBox && shiftBox(route.labelBox, dx, dy)
});

export const shiftPiece = (piece, dx, dy) => ({
  ...piece,
  cards: piece.cards.map(card => shiftBox(card, dx, dy)),
  boxes: piece.boxes.map(box => shiftBox(box, dx, dy)),
  routes: piece.routes.map(route => shiftRoute(route, dx, dy))
});

export function trimPiece(piece) {
  const boxes = [...piece.cards, ...piece.boxes, ...piece.routes.flatMap(({ points, labelBox }) => [...points.map(([x, y]) => ({ x, y, w: 0, h: 0 })), ...(labelBox ? [labelBox] : [])])];
  const extent = boxes.reduce((most, { x, y, w, h }) => ({
    left: Math.min(most.left, x),
    top: Math.min(most.top, y),
    right: Math.max(most.right, x + w),
    bottom: Math.max(most.bottom, y + h)
  }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
  return { ...shiftPiece(piece, -extent.left, -extent.top), w: extent.right - extent.left, h: extent.bottom - extent.top };
}
