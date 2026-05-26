import { Image } from "lucide-react";
import type { Layer, SlideSpec } from "../../shared/schema";

export function SlideCanvas({
  slide,
  hoveredLayerId,
  onLayerHover
}: {
  slide: SlideSpec;
  hoveredLayerId: string | null;
  onLayerHover: (id: string | null) => void;
}) {
  return (
    <div className="slide-canvas" style={{ backgroundColor: slide.backgroundColor }} onMouseLeave={() => onLayerHover(null)}>
      {slide.layers.map((layer) => (
        <LayerView
          key={layer.id}
          layer={layer}
          isHovered={hoveredLayerId === layer.id}
          onHover={() => onLayerHover(layer.id)}
        />
      ))}
    </div>
  );
}

export function LayerView({ layer, isHovered, onHover }: { layer: Layer; isHovered: boolean; onHover: () => void }) {
  const isPageImageLayer = layer.kind === "image" && (layer.id.endsWith("_page-visual") || (layer.w >= 0.98 && layer.h >= 0.98));
  const style = {
    left: `${layer.x * 100}%`,
    top: `${layer.y * 100}%`,
    width: `${layer.w * 100}%`,
    height: `${layer.h * 100}%`,
    opacity: layer.opacity,
    zIndex: layer.order
  };

  const className = [
    "layer",
    `layer-${layer.kind}`,
    layer.kind === "shape" ? layer.shape : "",
    layer.kind === "text" ? layer.role : "",
    isPageImageLayer ? "layer-image--page" : "",
    isHovered ? "hovered" : ""
  ]
    .filter(Boolean)
    .join(" ");

  if (layer.kind === "shape") {
    return (
      <div
        className={className}
        style={{ ...style, background: layer.fill, borderColor: layer.stroke ?? "transparent" }}
        onMouseEnter={onHover}
      />
    );
  }

  if (layer.kind === "text") {
    return (
      <div
        className={className}
        style={{
          ...style,
          color: layer.color,
          fontWeight: layer.bold ? 700 : 400,
          textAlign: layer.align,
          fontSize: `clamp(9px, ${(layer.fontSize / 760) * 100}cqw, ${layer.fontSize}px)`
        }}
        onMouseEnter={onHover}
      >
        {layer.text}
      </div>
    );
  }

  if (layer.kind === "chart") {
    const values = layer.series[0]?.values ?? [];
    const max = Math.max(...values, 1);
    return (
      <div className={className} style={style} onMouseEnter={onHover}>
        <strong>{layer.title}</strong>
        <div className="chart-bars" aria-label={layer.title}>
          {layer.categories.map((category, index) => (
            <span key={category} title={`${category}: ${values[index] ?? 0}`}>
              <i style={{ height: `${Math.max(12, ((values[index] ?? 0) / max) * 100)}%` }} />
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={className} style={style} onMouseEnter={onHover}>
      {layer.assetUrl ? <img src={layer.assetUrl} alt={layer.alt} /> : <Image size={22} />}
      {!layer.assetUrl && <span>{layer.alt}</span>}
    </div>
  );
}
