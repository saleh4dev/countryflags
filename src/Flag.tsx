export function Flag({
  src,
  fallback,
  alt,
}: {
  src: string;
  fallback: string;
  alt: string;
}) {
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={(event) => {
        const img = event.currentTarget;
        if (img.src !== fallback) img.src = fallback;
        else img.style.opacity = "0.35";
      }}
    />
  );
}
