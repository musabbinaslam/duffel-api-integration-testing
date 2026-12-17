import { useState } from 'react';

/** The airline's logo on a white tile, or its 2-letter code when the image cannot load. */
export function AirlineLogo({
  code,
  name,
  url,
  size,
}: {
  code: string;
  name: string;
  url: string | null;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="alogo" title={name} style={size ? { width: size, height: size } : undefined}>
      {url && !broken ? <img src={url} alt={name} onError={() => setBroken(true)} /> : code}
    </span>
  );
}
