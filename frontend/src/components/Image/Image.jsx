import classNames from 'classnames';

export function toUrl(src) {
  if (!src || typeof src !== 'string') return src;
  if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:') || src.startsWith('blob:')) {
    return src;
  }
  const base = import.meta.env.BASE_URL || '/';
  if (src.startsWith(base)) return src;
  if (src.startsWith('/')) {
    return `${base}${src.slice(1)}`;
  }
  return src;
}

function Image({src, alt, staticImage, className, fluid, thumbnail}) {
  const compClass = classNames({
    [className]: className,
    [`img-fluid`]: fluid,
    [`img-thumbnail`]: thumbnail
  });

  const resolvedSrc = toUrl(src);

  return (
    <>
      {!staticImage && <img src={resolvedSrc} alt={alt || ''} className={compClass} />}
      {staticImage && <img src={resolvedSrc} alt={alt || ''} className={compClass} />}
    </>
  )
}

export default Image