import { textLines } from './pdf.js';

const namespace = 'http://www.w3.org/2000/svg';

function svg(tag, attributes, text) {
  const node = document.createElementNS(namespace, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function pointInView(point, from, to) {
  return to.convertToViewportPoint(...from.convertToPdfPoint(...point));
}

export function drawOverlay(layer, page, viewport, marks, selectedId) {
  layer.setAttribute('viewBox', `0 0 ${viewport.width} ${viewport.height}`);
  layer.replaceChildren(...marks.map((mark) => {
    const authored = page.getViewport({ scale: 1, rotation: mark.rotation });
    const [x, y] = pointInView([0, 0], authored, viewport);
    const [rightX, rightY] = pointInView([1, 0], authored, viewport);
    const [downX, downY] = pointInView([0, 1], authored, viewport);
    const group = svg('g', {
      'data-mark': mark.id,
      transform: `matrix(${rightX - x} ${rightY - y} ${downX - x} ${downY - y} ${x} ${y})`,
    });

    if (mark.type === 'text') {
      const text = svg('text', {
        fill: mark.color, 'font-family': 'Arial, Helvetica, sans-serif', 'font-size': mark.size,
        style: 'white-space: pre',
      });
      textLines(mark.text).forEach((line, index) => {
        text.append(svg('tspan', { x: mark.x, y: mark.y + mark.size * (1 + index * 1.25) }, line || ' '));
      });
      group.append(text);
    } else if (mark.type === 'pen') {
      group.append(svg('polyline', {
        points: mark.points.map((point) => point.join(',')).join(' '),
        fill: 'none', stroke: mark.color, 'stroke-width': mark.size,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      }));
    } else {
      const box = { x: mark.x, y: mark.y, width: mark.w, height: mark.h };
      if (mark.type === 'image') {
        group.append(svg('image', { ...box, href: mark.image.url, preserveAspectRatio: 'none' }));
      } else {
        group.append(svg('rect', { ...box, fill: mark.color, opacity: mark.type === 'highlight' ? .35 : 1 }));
      }
    }
    if (mark.id === selectedId) group.dataset.selected = 'true';
    return group;
  }));

  const selected = layer.querySelector('[data-selected]');
  if (selected) {
    const { x, y, width, height } = selected.getBBox();
    selected.prepend(svg('rect', {
      x: x - 3, y: y - 3, width: width + 6, height: height + 6,
      rx: 2, fill: 'transparent', stroke: '#7751cc', 'stroke-width': 1,
      'stroke-dasharray': '4 3', 'vector-effect': 'non-scaling-stroke',
    }));
  }
}
