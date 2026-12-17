import { FLIGHTS_SCENE } from './flightsScene';

/** The animated night-sky backdrop behind every page. The glass panels blur it. */
export function Backdrop() {
  return (
    <div className="scenes" aria-hidden="true">
      <svg
        className="scene"
        viewBox="0 0 1440 1300"
        preserveAspectRatio="xMidYMin slice"
        dangerouslySetInnerHTML={{ __html: FLIGHTS_SCENE }}
      />
    </div>
  );
}
