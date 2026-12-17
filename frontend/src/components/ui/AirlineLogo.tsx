import { useState } from 'react';

/** The airline's logo, or its 2-letter code when the image cannot load. */
export function AirlineLogo({ code, name, url }: { code: string; name: string; url: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="airline-chip" title={name}>
      {url && !broken ? <img src={url} alt={name} onError={() => setBroken(true)} /> : code}
    </div>
  );
}
